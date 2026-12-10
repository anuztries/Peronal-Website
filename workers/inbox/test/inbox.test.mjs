// Tests for the inbox Worker, run with plain Node: `npm test`.
// D1 is the real schema on Node's SQLite; Cloudflare Access is faked with
// our own RSA key pair, so the token checks run for real.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { fakeD1 } from "../../test-support/fake-d1.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
mkdirSync(here + "../.test-build", { recursive: true });
const out = here + "../.test-build/worker.mjs";
await build({ entryPoints: [here + "../src/index.ts"], bundle: true, format: "esm", platform: "neutral", outfile: out, logLevel: "silent" });
const worker = (await import(out)).default;

const TEAM = "https://anuj-test.cloudflareaccess.com";
const AUD = "aud-1234";
const ME = "owner@example.com";
const BASE = "https://inbox.anujkhatri.com.np";

const { publicKey, privateKey } = await crypto.subtle.generateKey(
  { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
  true,
  ["sign", "verify"],
);
const pubJwk = await crypto.subtle.exportKey("jwk", publicKey);
const other = await crypto.subtle.generateKey(
  { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
  true,
  ["sign", "verify"],
);

const b64u = (buf) => Buffer.from(buf).toString("base64url");
async function jwt(claims, { key = privateKey, kid = "k1", alg = "RS256" } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const h = b64u(JSON.stringify({ alg, kid, typ: "JWT" }));
  const p = b64u(JSON.stringify({ aud: [AUD], iss: TEAM, iat: now, exp: now + 600, ...claims }));
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${h}.${p}`));
  return `${h}.${p}.${b64u(sig)}`;
}

let env, brevo, brevoStatus;
beforeEach(async () => {
  brevo = [];
  brevoStatus = 201;
  env = {
    DB: fakeD1(here + "../../contact-api/migrations"),
    ACCESS_TEAM_DOMAIN: TEAM,
    ACCESS_AUD: AUD,
    ALLOWED_EMAILS: `${ME}, second@example.com`,
    BACKUP_CLIENT_ID: "backup-client.access",
    BREVO_API_KEY: "xkeysib-test",
    REPLY_FROM_EMAIL: "contact@anujkhatri.com.np",
    REPLY_FROM_NAME: "Anuj Khatri",
  };
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u === `${TEAM}/cdn-cgi/access/certs`) return Response.json({ keys: [{ ...pubJwk, kid: "k1" }] });
    if (u.includes("api.brevo.com")) {
      brevo.push(JSON.parse(init.body));
      return brevoStatus === 201 ? Response.json({ messageId: "<r1@brevo>" }, { status: 201 }) : new Response("no", { status: brevoStatus });
    }
    throw new Error("unexpected fetch " + u);
  };
  // two messages, one with hostile content
  const ins = (ref, name, email, subject, message, at) =>
    env.DB.raw
      .prepare(`INSERT INTO submissions (ref, created_at, updated_at, site, name, email, subject, type, message, page) VALUES (?,?,?,?,?,?,?,?,?,?)`)
      .run(ref, at, at, "prod", name, email, subject, "project", message, "/contact");
  ins("TX-AAAAAA", "Alex Johnson", "alex@example.com", "ESP32 project", "Hello Anuj,\nCan we talk?", "2026-12-01T10:00:00Z");
  ins("TX-BBBBBB", "<script>alert(1)</script>", "evil@example.com", "<img src=x onerror=alert(2)>", "</textarea><script>alert(3)</script>", "2026-12-02T10:00:00Z");
});

async function req(path, { method = "GET", token, body, origin = BASE, headers = {} } = {}) {
  const h = { ...headers };
  if (token !== undefined) h["Cf-Access-Jwt-Assertion"] = token;
  if (method === "POST") {
    h["Content-Type"] = "application/x-www-form-urlencoded";
    if (origin) h.Origin = origin;
  }
  const res = await worker.fetch(new Request(BASE + path, { method, headers: h, body: body ? new URLSearchParams(body).toString() : undefined }), env);
  return { status: res.status, headers: res.headers, text: await res.text() };
}
const me = () => jwt({ email: ME });

test("no token, forged token, wrong audience, wrong issuer, expired: all refused", async () => {
  assert.equal((await req("/")).status, 403);
  assert.equal((await req("/", { token: "abc.def.ghi" })).status, 403);
  assert.equal((await req("/", { token: await jwt({ email: ME }, { key: other.privateKey }) })).status, 403, "signed by someone else");
  assert.equal((await req("/", { token: await jwt({ email: ME, aud: ["other-app"] }) })).status, 403);
  assert.equal((await req("/", { token: await jwt({ email: ME, iss: "https://evil.cloudflareaccess.com" }) })).status, 403);
  assert.equal((await req("/", { token: await jwt({ email: ME, exp: Math.floor(Date.now() / 1000) - 3600 }) })).status, 403);
  assert.equal((await req("/", { token: await jwt({ email: ME }, { alg: "none" }) })).status, 403);
});

test("only the allowed email addresses get in", async () => {
  assert.equal((await req("/", { token: await jwt({ email: "stranger@example.com" }) })).status, 403);
  assert.equal((await req("/", { token: await jwt({ email: "Second@Example.com" }) })).status, 200);
  env.ALLOWED_EMAILS = "";
  assert.equal((await req("/", { token: await me() })).status, 403, "an empty allow-list lets nobody in");
});

test("not configured means closed, and the localhost bypass only works on localhost", async () => {
  delete env.ACCESS_AUD;
  assert.equal((await req("/", { token: await me() })).status, 403);
  env.DEV_NO_AUTH = "1";
  assert.equal((await req("/")).status, 403, "DEV_NO_AUTH is ignored on the real domain");
  const res = await worker.fetch(new Request("http://localhost:8788/"), env);
  assert.equal(res.status, 200);
});

test("the list shows messages newest first, escapes visitor text, and sets strict headers", async () => {
  const r = await req("/?status=all", { token: await me() });
  assert.equal(r.status, 200);
  assert.ok(r.text.indexOf("TX-BBBBBB") < r.text.indexOf("TX-AAAAAA"));
  assert.ok(!r.text.includes("<script>alert"), "no raw script from a visitor");
  assert.ok(r.text.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.match(r.headers.get("Content-Security-Policy"), /default-src 'none'/);
  assert.equal(r.headers.get("Cache-Control"), "no-store");
});

test("search and status tabs filter the list", async () => {
  let r = await req("/?status=all&q=ESP32", { token: await me() });
  assert.ok(r.text.includes("TX-AAAAAA") && !r.text.includes("TX-BBBBBB"));
  r = await req("/?status=all&q=%25", { token: await me() });
  assert.ok(!r.text.includes("TX-AAAAAA"), "% is searched literally, not as a wildcard");
  r = await req("/?status=replied", { token: await me() });
  assert.ok(r.text.includes("Nothing here"));
});

test("the detail page escapes everything, including inside the reply box", async () => {
  const r = await req("/m/2", { token: await me() });
  assert.equal(r.status, 200);
  assert.ok(!r.text.includes("</textarea><script>"));
  assert.ok(!r.text.includes("<img src=x"));
});

test("reply: sent through Brevo to the visitor, logged, status becomes replied", async () => {
  const r = await req("/m/1/reply", { method: "POST", token: await me(), body: { body: "Hi Alex,\nSure, let's talk." } });
  assert.equal(r.status, 303);
  assert.equal(r.headers.get("Location"), "/m/1?f=sent");
  assert.equal(brevo.length, 1);
  assert.deepEqual(brevo[0].to, [{ email: "alex@example.com" }]);
  assert.equal(brevo[0].sender.email, "contact@anujkhatri.com.np");
  assert.equal(brevo[0].subject, "Re: ESP32 project");
  assert.ok(brevo[0].textContent.includes("> Can we talk?"), "their message is quoted");
  const row = await env.DB.prepare("SELECT status FROM submissions WHERE id = 1").bind().first();
  assert.equal(row.status, "replied");
  const ev = await env.DB.prepare("SELECT kind, body FROM events WHERE submission_id = 1").bind().all();
  assert.deepEqual(ev.results.map((e) => e.kind), ["reply_sent"]);
  const page = await req("/m/1", { token: await me() });
  assert.ok(page.text.includes("Reply sent from the inbox"));
});

test("reply: a Brevo failure is logged and the status does not change", async () => {
  brevoStatus = 500;
  const r = await req("/m/1/reply", { method: "POST", token: await me(), body: { body: "Hello" } });
  assert.equal(r.headers.get("Location"), "/m/1?f=fail");
  const row = await env.DB.prepare("SELECT status FROM submissions WHERE id = 1").bind().first();
  assert.equal(row.status, "new");
  const ev = await env.DB.prepare("SELECT kind FROM events WHERE submission_id = 1").bind().all();
  assert.deepEqual(ev.results.map((e) => e.kind), ["reply_failed"]);
});

test("visitor subjects with line breaks can't inject email headers", async () => {
  env.DB.raw.prepare("UPDATE submissions SET subject = ? WHERE id = 1").run("Hi\r\nBcc: victim@example.com");
  await req("/m/1/reply", { method: "POST", token: await me(), body: { body: "x" } });
  assert.ok(!/[\r\n]/.test(brevo[0].subject));
});

test("status, notes and 'replied elsewhere' are saved", async () => {
  const t = await me();
  await req("/m/1/status", { method: "POST", token: t, body: { status: "archived" } });
  await req("/m/1/notes", { method: "POST", token: t, body: { notes: "Follow up in January" } });
  let row = await env.DB.prepare("SELECT status, notes FROM submissions WHERE id = 1").bind().first();
  assert.deepEqual(row, { status: "archived", notes: "Follow up in January" });
  assert.equal((await req("/m/1/status", { method: "POST", token: t, body: { status: "deleted" } })).status, 400);
  await req("/m/2/mark-replied", { method: "POST", token: t });
  row = await env.DB.prepare("SELECT status FROM submissions WHERE id = 2").bind().first();
  assert.equal(row.status, "replied");
});

test("forms posted from another site are refused (CSRF)", async () => {
  const r = await req("/m/1/status", { method: "POST", token: await me(), body: { status: "spam" }, origin: "https://evil.example" });
  assert.equal(r.status, 403);
  const row = await env.DB.prepare("SELECT status FROM submissions WHERE id = 1").bind().first();
  assert.equal(row.status, "new");
});

test("export: everything as JSON; the backup token may export and nothing else", async () => {
  const svc = await jwt({ common_name: "backup-client.access" });
  const r = await req("/export.json", { token: svc });
  assert.equal(r.status, 200);
  const data = JSON.parse(r.text);
  assert.equal(data.submissions.length, 2);
  assert.ok(Array.isArray(data.events) && Array.isArray(data.attachments));
  assert.equal((await req("/", { token: svc })).status, 403);
  assert.equal((await req("/m/1/reply", { method: "POST", token: svc, body: { body: "x" } })).status, 403);
  assert.equal((await req("/export.json", { token: await jwt({ common_name: "some-other-token" }) })).status, 403);
});
