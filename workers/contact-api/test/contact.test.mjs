// Tests for the contact Worker, run with plain Node: `npm test`.
// The Worker is bundled with esbuild (installed with wrangler) and run with
// fake versions of the outside world: Turnstile, DNS and Brevo are replaced
// by a stub `fetch`, and the rate limiters by small in-memory counters.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
mkdirSync(here + "../.test-build", { recursive: true });
const out = here + "../.test-build/worker.mjs";
await build({ entryPoints: [here + "../src/index.ts"], bundle: true, format: "esm", platform: "neutral", outfile: out, logLevel: "silent" });
const worker = (await import(out)).default;

const TEST = "https://anuzclaude1.netlify.app";
const PROD = "https://anujkhatri.com.np";

function limiter(limit) {
  const seen = new Map();
  return { limit: async ({ key }) => { const n = (seen.get(key) ?? 0) + 1; seen.set(key, n); return { success: n <= limit }; } };
}

let env, calls, world;
beforeEach(() => {
  calls = { brevo: [], siteverify: [], dns: [] };
  world = { turnstile: { success: true, hostname: "anuzclaude1.netlify.app" }, mx: "yes", brevoStatus: 201 };
  env = {
    CONTACT_FROM_EMAIL: "website@anujkhatri.com.np",
    CONTACT_FROM_NAME: "anujkhatri.com.np contact form",
    TIMEZONE: "Asia/Kathmandu",
    SITES: { [TEST]: "test", [PROD]: "prod", "https://www.anujkhatri.com.np": "prod" },
    BREVO_API_KEY: "xkeysib-test",
    TURNSTILE_SECRET_TEST: "secret-test",
    TURNSTILE_SECRET_PROD: "secret-prod",
    CONTACT_TO_EMAIL: "owner@example.com",
    IP_LIMITER: limiter(3),
    DUP_LIMITER: limiter(1),
  };
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.includes("siteverify")) {
      calls.siteverify.push(Object.fromEntries(init.body.entries()));
      return Response.json({ success: world.turnstile.success, hostname: world.turnstile.hostname, "error-codes": world.turnstile.success ? [] : ["invalid-input-response"] });
    }
    if (u.includes("dns-query")) {
      calls.dns.push(u);
      if (world.mx === "down") throw new Error("network down");
      if (world.mx === "nxdomain") return Response.json({ Status: 3 });
      return Response.json({ Status: 0, Answer: [{ type: 15, data: "10 mx.example.com." }] });
    }
    if (u.includes("api.brevo.com")) {
      calls.brevo.push({ headers: init.headers, body: JSON.parse(init.body) });
      return world.brevoStatus === 201 ? Response.json({ messageId: "<abc@brevo>" }, { status: 201 }) : Response.json({ code: "unauthorized" }, { status: world.brevoStatus });
    }
    throw new Error("unexpected fetch " + u);
  };
});

const good = () => ({ name: "Alex Johnson", email: "alex@example.com", subject: "Project collaboration", type: "collaboration", message: "Hello Anuj, I'd like to talk about an ESP32 project.", token: "tok", website: "", elapsed: 20000, page: "/contact" });

async function send(body, { origin = TEST, ip = "1.2.3.4", method = "POST", raw } = {}) {
  const headers = { "Content-Type": "application/json", "CF-Connecting-IP": ip, "CF-IPCountry": "NP" };
  if (origin) headers.Origin = origin;
  const req = new Request("https://api.anujkhatri.com.np/contact", { method, headers, body: method === "POST" ? (raw ?? JSON.stringify(body)) : undefined });
  const res = await worker.fetch(req, env);
  const text = await res.text();
  return { status: res.status, headers: res.headers, body: text ? JSON.parse(text) : null };
}

test("valid submission from the test site sends one email with the right headers", async () => {
  const r = await send(good());
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  assert.match(r.body.ref, /^TX-[0-9A-Z]{6}$/);
  assert.equal(r.headers.get("Access-Control-Allow-Origin"), TEST);
  assert.equal(calls.brevo.length, 1);
  const { body, headers } = calls.brevo[0];
  assert.equal(headers["api-key"], "xkeysib-test");
  assert.deepEqual(body.sender, { email: "website@anujkhatri.com.np", name: "anujkhatri.com.np contact form" });
  assert.deepEqual(body.to, [{ email: "owner@example.com" }]);
  assert.deepEqual(body.replyTo, { email: "alex@example.com", name: "Alex Johnson" });
  assert.equal(body.subject, "[TEST] New message: Project collaboration — Alex Johnson");
  for (const s of ["Alex Johnson", "alex@example.com", "Project collaboration", "Collaboration Request", "ESP32 project", "GMT+5:45", "UTC", "mailto:alex@example.com?subject=Re%3A%20Project%20collaboration"]) {
    assert.ok(body.htmlContent.includes(s), "html contains " + s);
  }
  assert.ok(body.textContent.includes("Email:    alex@example.com"));
  assert.equal(calls.siteverify[0].secret, "secret-test");
  assert.equal(calls.siteverify[0].remoteip, "1.2.3.4");
  writeFileSync(here + "../.test-build/email-test.html", body.htmlContent);
});

test("production origin uses the production secret and no [TEST] prefix", async () => {
  world.turnstile.hostname = "anujkhatri.com.np";
  const r = await send(good(), { origin: PROD });
  assert.equal(r.status, 200);
  assert.equal(calls.siteverify[0].secret, "secret-prod");
  assert.equal(calls.brevo[0].body.subject, "New message: Project collaboration — Alex Johnson");
  writeFileSync(here + "../.test-build/email-prod.html", calls.brevo[0].body.htmlContent);
});

test("a token solved on the test site is refused on the production path", async () => {
  const r = await send(good(), { origin: PROD }); // turnstile says hostname = netlify
  assert.equal(r.status, 403);
  assert.equal(r.body.error, "captcha_failed");
  assert.equal(calls.brevo.length, 0);
});

test("missing required fields are reported per field", async () => {
  const r = await send({ ...good(), name: "  ", subject: "", message: "" });
  assert.equal(r.status, 422);
  assert.deepEqual(r.body.fields, { name: "required", subject: "required", message: "required" });
  assert.equal(calls.siteverify.length, 0, "Turnstile not called for invalid input");
});

test("invalid email formats are rejected", async () => {
  for (const email of ["alex", "alex@", "alex@example", "a b@example.com", "alex@@example.com", "alex..j@example.com", ".alex@example.com"]) {
    const r = await send({ ...good(), email }, { ip: "10.0.0." + email.length });
    assert.equal(r.status, 422, email);
    assert.equal(r.body.fields.email, "invalid", email);
  }
});

test("too short and too long fields, and oversized bodies", async () => {
  let r = await send({ ...good(), message: "hi" });
  assert.equal(r.body.fields.message, "too_short");
  r = await send({ ...good(), name: "x".repeat(101), subject: "y".repeat(151), message: "z".repeat(5001) });
  assert.deepEqual(r.body.fields, { name: "too_long", subject: "too_long", message: "too_long" });
  r = await send(null, { raw: JSON.stringify({ ...good(), message: "z".repeat(20000) }) });
  assert.equal(r.status, 413);
  r = await send(null, { raw: "{not json" });
  assert.equal(r.status, 400);
});

test("5,000 Chinese characters are allowed (characters, not bytes)", async () => {
  const r = await send({ ...good(), message: "中".repeat(5000) });
  assert.equal(r.status, 200);
});

test("unknown transmission type is rejected; empty type is allowed", async () => {
  let r = await send({ ...good(), type: "<script>" });
  assert.equal(r.body.fields.type, "invalid");
  r = await send({ ...good(), type: "" });
  assert.equal(r.status, 200);
  assert.ok(calls.brevo[0].body.htmlContent.includes("Not specified"));
});

test("failed Turnstile verification blocks sending", async () => {
  world.turnstile.success = false;
  const r = await send(good());
  assert.equal(r.status, 403);
  assert.equal(r.body.error, "captcha_failed");
  assert.equal(calls.brevo.length, 0);
  const r2 = await send({ ...good(), token: "" , email: "b@example.com"});
  assert.equal(r2.body.error, "captcha_failed");
});

test("honeypot and too-fast submissions look successful but send nothing", async () => {
  let r = await send({ ...good(), website: "http://spam.example" });
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  r = await send({ ...good(), elapsed: 800 });
  assert.equal(r.body.ok, true);
  assert.equal(calls.brevo.length, 0);
  assert.equal(calls.siteverify.length, 0);
});

test("the fourth request in a minute from one IP is rate limited", async () => {
  for (let i = 0; i < 3; i++) assert.equal((await send({ ...good(), message: "Different message number " + i })).status, 200);
  const r = await send({ ...good(), message: "One more different message" });
  assert.equal(r.status, 429);
  assert.equal(r.headers.get("Retry-After"), "60");
  assert.equal((await send({ ...good(), message: "From another network entirely" }, { ip: "5.6.7.8" })).status, 200);
});

test("an identical resend within a minute is refused as a duplicate", async () => {
  assert.equal((await send(good())).status, 200);
  const r = await send(good(), { ip: "9.9.9.9" });
  assert.equal(r.status, 409);
  assert.equal(r.body.error, "duplicate");
  assert.equal(calls.brevo.length, 1);
});

test("email domains without mail servers are rejected; a DNS outage fails open", async () => {
  world.mx = "nxdomain";
  let r = await send({ ...good(), email: "someone@no-such-domain-zz.com" });
  assert.equal(r.status, 422);
  assert.equal(r.body.error, "email_domain");
  world.mx = "down";
  r = await send(good());
  assert.equal(r.status, 200);
});

test("Brevo errors become a 502 the page can explain", async () => {
  world.brevoStatus = 401;
  const r = await send(good());
  assert.equal(r.status, 502);
  assert.equal(r.body.error, "send_failed");
});

test("missing secrets fail safely", async () => {
  delete env.BREVO_API_KEY;
  const r = await send(good());
  assert.equal(r.status, 500);
  assert.equal(r.body.error, "server_error");
});

test("CORS: allowed preflight, refused origins get no CORS headers", async () => {
  let r = await send(null, { method: "OPTIONS" });
  assert.equal(r.status, 204);
  assert.equal(r.headers.get("Access-Control-Allow-Origin"), TEST);
  assert.equal(r.headers.get("Access-Control-Allow-Methods"), "POST, OPTIONS");
  r = await send(good(), { origin: "https://evil.example" });
  assert.equal(r.status, 403);
  assert.equal(r.headers.get("Access-Control-Allow-Origin"), null);
  r = await send(good(), { origin: "https://deploy-preview-3--anuzclaude1.netlify.app" });
  assert.equal(r.status, 403);
  r = await send(good(), { origin: null });
  assert.equal(r.status, 403);
  r = await send(good(), { origin: "http://localhost:4321" });
  assert.equal(r.status, 403, "localhost is refused unless LOCAL_DEV=1");
});

test("visitor text cannot inject HTML or headers", async () => {
  const r = await send({ ...good(), name: "<img src=x onerror=alert(1)>", subject: "Hi\r\nBcc: victim@example.com", message: "<a href='http://phish'>click</a> & more" });
  assert.equal(r.status, 200);
  const { body } = calls.brevo[0];
  assert.ok(!body.htmlContent.includes("<img src=x"));
  assert.ok(body.htmlContent.includes("&lt;img src=x onerror=alert(1)&gt;"));
  assert.ok(!body.htmlContent.includes("<a href='http://phish'>"));
  assert.ok(!/[\r\n]/.test(body.subject), "no line breaks in the subject");
  writeFileSync(here + "../.test-build/email-hostile.html", body.htmlContent);
});

// ── Contact records in D1 (src/store.ts) ────────────────────────────────
// The real migrations run on Node's built-in SQLite (test-support/fake-d1).
import { fakeD1 } from "../../test-support/fake-d1.mjs";
const MIGRATIONS = here + "../migrations";

test("D1: a valid message is stored, with its history, and marked sent", async () => {
  env.DB = fakeD1(MIGRATIONS);
  const r = await send(good());
  assert.equal(r.status, 200);
  const row = await env.DB.prepare("SELECT * FROM submissions").bind().first();
  assert.equal(row.ref, r.body.ref);
  assert.equal(row.email, "alex@example.com");
  assert.equal(row.site, "test");
  assert.equal(row.country, "NP");
  assert.equal(row.status, "new");
  assert.equal(row.email_status, "sent");
  assert.equal(row.email_id, "<abc@brevo>");
  assert.ok(!JSON.stringify(row).includes("1.2.3.4"), "no IP address is stored");
  const ev = await env.DB.prepare("SELECT kind FROM events WHERE submission_id = ?1").bind(row.id).all();
  assert.deepEqual(ev.results.map((e) => e.kind), ["received"]);
});

test("D1: if Brevo fails, the stored message still counts as received", async () => {
  env.DB = fakeD1(MIGRATIONS);
  world.brevoStatus = 500;
  const r = await send(good());
  assert.equal(r.status, 200, "the visitor sees success: the message is safe in the inbox");
  const row = await env.DB.prepare("SELECT email_status FROM submissions").bind().first();
  assert.equal(row.email_status, "failed");
});

test("D1: if D1 is down, the email is still sent (fail open)", async () => {
  env.DB = fakeD1(MIGRATIONS);
  env.DB.broken = true;
  const r = await send(good());
  assert.equal(r.status, 200);
  assert.equal(calls.brevo.length, 1);
});

test("D1: bots, rejected and failed-captcha messages are not stored", async () => {
  env.DB = fakeD1(MIGRATIONS);
  await send({ ...good(), website: "spam" });
  await send({ ...good(), email: "nope" });
  world.turnstile.success = false;
  await send(good());
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM submissions").bind().first("n");
  assert.equal(n, 0);
});
