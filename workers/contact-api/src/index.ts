/**
 * contact-api: the backend of the contact form on anujkhatri.com.np.
 *
 *   POST /contact     JSON from the form  →  checks  →  email via Brevo
 *   POST /subscribe   newsletter signup   →  checks  →  Sender.net (src/subscribe.ts)
 *   OPTIONS …         CORS preflight
 *   GET  /          health check
 *
 * Checks run cheapest first, so junk is thrown out before anything costs
 * money or quota: origin → size/format → honeypot → IP rate limit →
 * field validation → MX lookup → Turnstile → duplicate guard → send.
 */
import { validate, type FieldErrors } from "./validate";
import { verifyTurnstile } from "./turnstile";
import { domainAcceptsMail } from "./mx";
import { sendEmail } from "./brevo";
import { emailSubject, renderHtml, renderText, type EmailContext } from "./email";
import { saveSubmission, markEmail, type Saved } from "./store";
import { handleSubscribe } from "./subscribe";

export type SiteEnv = "test" | "prod" | "local";

export interface Env {
  // plain variables (wrangler.jsonc)
  CONTACT_FROM_EMAIL: string;
  CONTACT_FROM_NAME: string;
  TIMEZONE: string;
  SITES: Record<string, "test" | "prod">;
  // secrets (dashboard / `wrangler secret put` / .dev.vars locally)
  BREVO_API_KEY: string;
  TURNSTILE_SECRET_TEST: string;
  TURNSTILE_SECRET_PROD: string;
  CONTACT_TO_EMAIL: string;
  SENDER_API_TOKEN?: string; // newsletter: Sender.net → Settings → API access tokens
  SENDER_GROUP_ID?: string; // newsletter: the Sender group new subscribers join
  // local development only (.dev.vars)
  LOCAL_DEV?: string; // "1" allows http://localhost:4321 with Turnstile's dummy keys
  EMAIL_DRY_RUN?: string; // "1" logs the email instead of sending it
  // D1 database with the contact records (optional until it is set up)
  DB?: D1Database;
  SENDER_DRY_RUN?: string; // "1" skips the Sender call for local signups
  // rate limiting bindings
  IP_LIMITER?: RateLimit;
  DUP_LIMITER?: RateLimit;
}

const MAX_BODY = 16 * 1024; // bytes; a 5,000-character message in Chinese is ~15 KB
const MIN_FILL_MS = 3000; // nobody types a real message in under 3 seconds
const LOCAL_ORIGINS = ["http://localhost:4321", "http://127.0.0.1:4321"];

type ErrorCode =
  | "origin_not_allowed"
  | "bad_request"
  | "too_large"
  | "invalid_fields"
  | "email_domain"
  | "rate_limited"
  | "duplicate"
  | "captcha_failed"
  | "send_failed"
  | "server_error"
  | "not_found";

const STATUS: Record<ErrorCode, number> = {
  origin_not_allowed: 403,
  bad_request: 400,
  too_large: 413,
  invalid_fields: 422,
  email_domain: 422,
  rate_limited: 429,
  duplicate: 409,
  captcha_failed: 403,
  send_failed: 502,
  server_error: 500,
  not_found: 404,
};

/** Which site is calling, and is it allowed at all? */
function siteFor(origin: string | null, env: Env): SiteEnv | null {
  if (!origin) return null;
  if (env.LOCAL_DEV === "1" && LOCAL_ORIGINS.includes(origin)) return "local";
  return env.SITES?.[origin] ?? null;
}

export function corsHeaders(origin: string): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

export function json(body: unknown, status: number, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra },
  });
}

function fail(code: ErrorCode, cors: Record<string, string>, fields?: FieldErrors): Response {
  return json({ ok: false, error: code, ...(fields ? { fields } : {}) }, STATUS[code], cors);
}

export async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function formatTime(date: Date, timeZone: string): string {
  let local: string;
  try {
    local = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZoneName: "short",
    }).format(date);
  } catch {
    local = "";
  }
  const utc = date.toISOString().slice(0, 16).replace("T", " ") + " UTC";
  return local ? `${local} (${utc})` : utc;
}

function newRef(): string {
  const n = crypto.getRandomValues(new Uint32Array(1))[0];
  return "TX-" + n.toString(36).toUpperCase().padStart(6, "0").slice(-6);
}

export function log(event: Record<string, unknown>) {
  // Shows in Cloudflare → Worker → Observability. Never logs message text.
  console.log(JSON.stringify({ svc: "contact-api", ...event }));
}

async function handleContact(request: Request, env: Env, site: SiteEnv, origin: string): Promise<Response> {
  const cors = corsHeaders(origin);
  const ip = request.headers.get("CF-Connecting-IP");

  if (!(request.headers.get("Content-Type") ?? "").toLowerCase().startsWith("application/json")) {
    return fail("bad_request", cors);
  }
  const declared = Number(request.headers.get("Content-Length") ?? 0);
  if (declared > MAX_BODY) return fail("too_large", cors);
  const raw = await request.text();
  if (raw.length > MAX_BODY) return fail("too_large", cors);

  let input: Record<string, unknown>;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
    input = parsed;
  } catch {
    return fail("bad_request", cors);
  }

  // Honeypot and speed trap: answer "success" so a bot learns nothing.
  const elapsed = Number(input.elapsed);
  if ((typeof input.website === "string" && input.website.trim() !== "") || (Number.isFinite(elapsed) && elapsed < MIN_FILL_MS)) {
    log({ site, outcome: "dropped_bot", honeypot: Boolean(input.website), elapsed });
    return json({ ok: true }, 200, cors);
  }

  if (ip && env.IP_LIMITER) {
    const { success } = await env.IP_LIMITER.limit({ key: ip });
    if (!success) {
      log({ site, outcome: "rate_limited" });
      return fail("rate_limited", { ...cors, "Retry-After": "60" });
    }
  }

  const { data, errors } = validate(input);
  if (Object.keys(errors).length) return fail("invalid_fields", cors, errors);

  if ((await domainAcceptsMail(data.email)) === "no") {
    return fail("email_domain", cors, { email: "invalid" });
  }

  const secret = site === "prod" ? env.TURNSTILE_SECRET_PROD : env.TURNSTILE_SECRET_TEST;
  if (!secret) {
    log({ site, outcome: "config_missing", what: "turnstile secret" });
    return fail("server_error", cors);
  }
  const ts = await verifyTurnstile(
    String(input.token ?? ""),
    secret,
    ip,
    site === "local" ? null : new URL(origin).hostname,
  );
  if (!ts.ok) {
    log({ site, outcome: "captcha_failed", codes: ts.codes });
    return fail("captcha_failed", cors);
  }

  // Same sender + same message within a minute = a double send.
  if (env.DUP_LIMITER) {
    const { success } = await env.DUP_LIMITER.limit({ key: await sha256(`${data.email}\n${data.message}`) });
    if (!success) {
      log({ site, outcome: "duplicate" });
      return fail("duplicate", cors);
    }
  }

  const ctx: EmailContext = {
    sub: data,
    env: site,
    origin,
    receivedAt: formatTime(new Date(), env.TIMEZONE || "UTC"),
    ref: newRef(),
    country: request.headers.get("CF-IPCountry"),
  };
  const mail = {
    from: { email: env.CONTACT_FROM_EMAIL, name: env.CONTACT_FROM_NAME },
    to: env.CONTACT_TO_EMAIL,
    replyTo: { email: data.email, name: data.name },
    subject: emailSubject(ctx),
    html: renderHtml(ctx),
    text: renderText(ctx),
    tags: ["contact-form", site],
  };

  // Keep a copy first (D1), then email. Either one alone is enough for the
  // message to reach Anuj, so a failure of one never stops the other.
  let saved: Saved | null = null;
  try {
    saved = await saveSubmission(env.DB, { ref: ctx.ref, site, sub: data, country: ctx.country });
  } catch (err) {
    log({ site, outcome: "store_failed", ref: ctx.ref, error: String(err) });
  }
  const mark = async (status: "sent" | "failed" | "dry_run", id?: string) => {
    try {
      await markEmail(env.DB, saved, status, id);
    } catch (err) {
      log({ site, outcome: "store_update_failed", ref: ctx.ref, error: String(err) });
    }
  };

  if (site === "local" && env.EMAIL_DRY_RUN === "1") {
    await mark("dry_run");
    log({ site, outcome: "dry_run", ref: ctx.ref, subject: mail.subject, to: mail.to, stored: Boolean(saved) });
    return json({ ok: true, ref: ctx.ref, dryRun: true }, 200, cors);
  }
  if (!env.BREVO_API_KEY || !env.CONTACT_TO_EMAIL) {
    log({ site, outcome: "config_missing", what: "BREVO_API_KEY or CONTACT_TO_EMAIL", stored: Boolean(saved) });
    if (saved) return json({ ok: true, ref: ctx.ref }, 200, cors);
    return fail("server_error", cors);
  }

  const sent = await sendEmail(env.BREVO_API_KEY, mail);
  if (!sent.ok) {
    await mark("failed");
    log({ site, outcome: "send_failed", ref: ctx.ref, status: sent.status, detail: sent.detail, stored: Boolean(saved) });
    // The message is safe in the inbox, so the visitor's job is done.
    if (saved) return json({ ok: true, ref: ctx.ref }, 200, cors);
    return fail("send_failed", cors);
  }
  await mark("sent", sent.id);
  log({ site, outcome: "sent", ref: ctx.ref, brevoId: sent.id, stored: Boolean(saved) });
  return json({ ok: true, ref: ctx.ref }, 200, cors);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");

    if (url.pathname === "/" && request.method === "GET") {
      return json({ service: "contact-api", ok: true, routes: ["/contact", "/subscribe"] }, 200);
    }
    const route = url.pathname === "/contact" ? "contact" : url.pathname === "/subscribe" ? "subscribe" : null;
    if (!route) return json({ ok: false, error: "not_found" }, 404);

    const site = siteFor(origin, env);
    if (!site || !origin) {
      // Not one of our sites (or not a browser): no CORS headers, so a
      // browser on another site can't read the answer either.
      log({ outcome: "origin_not_allowed", origin });
      return json({ ok: false, error: "origin_not_allowed" }, 403);
    }
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
    if (request.method !== "POST") {
      return json({ ok: false, error: "bad_request" }, 405, { ...corsHeaders(origin), Allow: "POST, OPTIONS" });
    }

    try {
      if (route === "subscribe") return await handleSubscribe(request, env, site, origin);
      return await handleContact(request, env, site, origin);
    } catch (err) {
      log({ site, outcome: "exception", error: String(err) });
      return fail("server_error", corsHeaders(origin));
    }
  },
} satisfies ExportedHandler<Env>;
