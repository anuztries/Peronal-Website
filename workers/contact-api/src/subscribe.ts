/**
 * POST /subscribe: the newsletter form on the Writing page.
 *
 *   {name, email, token, website, elapsed, page}  →  checks  →  Sender.net group
 *
 * Same order of checks as the contact form, cheapest first: size/format →
 * honeypot → IP rate limit → fields → MX lookup → Turnstile → duplicate
 * guard → Sender. Turnstile matters more here than it looks: without it a
 * bot can sign up other people's addresses and make the welcome email spam
 * them ("list bombing").
 */
import { isEmail, LIMITS } from "./validate";
import { verifyTurnstile } from "./turnstile";
import { domainAcceptsMail } from "./mx";
import { subscribe } from "./sender";
import { corsHeaders, json, log, sha256, type Env, type SiteEnv } from "./index";

const MAX_BODY = 4 * 1024;
const MIN_FILL_MS = 1500; // a name and an email can be typed (or autofilled) fast

export type SubscribeError =
  | "bad_request"
  | "too_large"
  | "invalid_fields"
  | "email_domain"
  | "rate_limited"
  | "duplicate"
  | "captcha_failed"
  | "inactive"
  | "server_error";

const STATUS: Record<SubscribeError, number> = {
  bad_request: 400,
  too_large: 413,
  invalid_fields: 422,
  email_domain: 422,
  rate_limited: 429,
  duplicate: 409,
  captcha_failed: 403,
  inactive: 409,
  server_error: 500,
};

// Same clean-up as validate.ts uses for one-line fields.
const CONTROL = /[\u0000-\u001F\u007F\u200B-\u200F\u2028\u2029\uFEFF]/g;
const line = (v: unknown) => (typeof v === "string" ? v.replace(CONTROL, " ").replace(/ {2,}/g, " ").trim() : "");

export function validateSignup(input: Record<string, unknown>) {
  const data = { name: line(input.name), email: line(input.email).toLowerCase() };
  const errors: Partial<Record<"name" | "email", "required" | "too_long" | "invalid">> = {};
  const n = [...data.name].length;
  if (n === 0) errors.name = "required";
  else if (n > LIMITS.name.max) errors.name = "too_long";
  // Names go into the welcome email's greeting: no links or markup.
  else if (/[<>]|https?:|www\./i.test(data.name)) errors.name = "invalid";
  if (!data.email) errors.email = "required";
  else if (!isEmail(data.email)) errors.email = "invalid";
  return { data, errors };
}

export async function handleSubscribe(request: Request, env: Env, site: SiteEnv, origin: string): Promise<Response> {
  const cors = corsHeaders(origin);
  const fail = (code: SubscribeError, extra: Record<string, unknown> = {}, h: Record<string, string> = {}) =>
    json({ ok: false, error: code, ...extra }, STATUS[code], { ...cors, ...h });
  const ip = request.headers.get("CF-Connecting-IP");

  if (!(request.headers.get("Content-Type") ?? "").toLowerCase().startsWith("application/json")) return fail("bad_request");
  if (Number(request.headers.get("Content-Length") ?? 0) > MAX_BODY) return fail("too_large");
  const raw = await request.text();
  if (raw.length > MAX_BODY) return fail("too_large");

  let input: Record<string, unknown>;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
    input = parsed;
  } catch {
    return fail("bad_request");
  }

  // Honeypot and speed trap: pretend it worked so a bot learns nothing.
  const elapsed = Number(input.elapsed);
  if ((typeof input.website === "string" && input.website.trim() !== "") || (Number.isFinite(elapsed) && elapsed < MIN_FILL_MS)) {
    log({ route: "subscribe", site, outcome: "dropped_bot", honeypot: Boolean(input.website), elapsed });
    return json({ ok: true, status: "subscribed" }, 200, cors);
  }

  if (ip && env.IP_LIMITER) {
    const { success } = await env.IP_LIMITER.limit({ key: `sub:${ip}` });
    if (!success) {
      log({ route: "subscribe", site, outcome: "rate_limited" });
      return fail("rate_limited", {}, { "Retry-After": "60" });
    }
  }

  const { data, errors } = validateSignup(input);
  if (Object.keys(errors).length) return fail("invalid_fields", { fields: errors });

  if ((await domainAcceptsMail(data.email)) === "no") return fail("email_domain", { fields: { email: "invalid" } });

  const secret = site === "prod" ? env.TURNSTILE_SECRET_PROD : env.TURNSTILE_SECRET_TEST;
  if (!secret) {
    log({ route: "subscribe", site, outcome: "config_missing", what: "turnstile secret" });
    return fail("server_error");
  }
  const ts = await verifyTurnstile(String(input.token ?? ""), secret, ip, site === "local" ? null : new URL(origin).hostname);
  if (!ts.ok) {
    log({ route: "subscribe", site, outcome: "captcha_failed", codes: ts.codes });
    return fail("captcha_failed");
  }

  // The same address twice within a minute: a double click that slipped
  // through, or a script. Sender would dedupe anyway; this saves the call.
  if (env.DUP_LIMITER) {
    const { success } = await env.DUP_LIMITER.limit({ key: await sha256(`subscribe\n${data.email}`) });
    if (!success) {
      log({ route: "subscribe", site, outcome: "duplicate" });
      return fail("duplicate");
    }
  }

  if (env.SENDER_DRY_RUN === "1" && site === "local") {
    log({ route: "subscribe", site, outcome: "dry_run" });
    return json({ ok: true, status: "subscribed", dryRun: true }, 200, cors);
  }
  if (!env.SENDER_API_TOKEN || !env.SENDER_GROUP_ID) {
    log({ route: "subscribe", site, outcome: "config_missing", what: "SENDER_API_TOKEN or SENDER_GROUP_ID" });
    return fail("server_error");
  }

  const out = await subscribe(env.SENDER_API_TOKEN, env.SENDER_GROUP_ID, data.email, data.name);
  if (out.ok) {
    // Email addresses are never logged.
    log({ route: "subscribe", site, outcome: out.status });
    return json({ ok: true, status: out.status }, 200, cors);
  }
  if (out.reason === "inactive") {
    log({ route: "subscribe", site, outcome: "inactive" });
    return fail("inactive");
  }
  log({ route: "subscribe", site, outcome: `sender_${out.reason}`, status: out.status, detail: out.detail.replaceAll(data.email, "<email>") });
  return fail("server_error");
}
