// Tests for POST /subscribe (newsletter signup), run with `npm test`.
// Sender.net, Turnstile and DNS are replaced by a stub `fetch` that plays a
// tiny fake Sender account, so no network or keys are needed.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
mkdirSync(here + "../.test-build", { recursive: true });
const out = here + "../.test-build/worker-subscribe.mjs";
await build({ entryPoints: [here + "../src/index.ts"], bundle: true, format: "esm", platform: "neutral", outfile: out, logLevel: "silent" });
const worker = (await import(out)).default;

const TEST = "https://anuzclaude1.netlify.app";
const PROD = "https://anujkhatri.com.np";
const GROUP = "grp123";

function limiter(limit) {
  const seen = new Map();
  return { limit: async ({ key }) => { const n = (seen.get(key) ?? 0) + 1; seen.set(key, n); return { success: n <= limit }; } };
}

let env, calls, world, logs;
beforeEach(() => {
  calls = { sender: [], siteverify: [] };
  logs = [];
  // world.subscribers: email -> { groups: [ids], status }
  world = { turnstile: { success: true, hostname: "anuzclaude1.netlify.app" }, subscribers: new Map(), senderDown: false, getBroken: false, createExistsCode: 0, auth: true };
  env = {
    CONTACT_FROM_EMAIL: "website@anujkhatri.com.np",
    CONTACT_FROM_NAME: "x",
    TIMEZONE: "Asia/Kathmandu",
    SITES: { [TEST]: "test", [PROD]: "prod" },
    BREVO_API_KEY: "xkeysib-test",
    TURNSTILE_SECRET_TEST: "secret-test",
    TURNSTILE_SECRET_PROD: "secret-prod",
    CONTACT_TO_EMAIL: "owner@example.com",
    SENDER_API_TOKEN: "sender-token",
    SENDER_GROUP_ID: GROUP,
    IP_LIMITER: limiter(3),
    DUP_LIMITER: limiter(1),
  };
  const origLog = console.log;
  console.log = (s) => logs.push(String(s));
  process.on("exit", () => (console.log = origLog));

  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.includes("siteverify")) {
      calls.siteverify.push(Object.fromEntries(init.body.entries()));
      return Response.json({ success: world.turnstile.success, hostname: world.turnstile.hostname, "error-codes": [] });
    }
    if (u.includes("dns-query")) {
      if (u.includes("nomail.invalid")) return Response.json({ Status: 3 });
      return Response.json({ Status: 0, Answer: [{ type: 15, data: "10 mx.example.com." }] });
    }
    if (u.startsWith("https://api.sender.net/v2/")) {
      const path = u.slice("https://api.sender.net/v2".length);
      const method = init.method ?? "GET";
      const body = init.body ? JSON.parse(init.body) : undefined;
      calls.sender.push({ method, path, body, auth: init.headers?.Authorization });
      if (world.senderDown) return new Response("bad gateway", { status: 502 });
      if (!world.auth) return Response.json({ message: "Unauthenticated." }, { status: 401 });
      if (method === "GET" && path.startsWith("/subscribers/")) {
        if (world.getBroken) return new Response("oops", { status: 500 });
        const email = decodeURIComponent(path.slice("/subscribers/".length));
        const s = world.subscribers.get(email);
        if (!s) return Response.json({ message: "Not found" }, { status: 404 });
        return Response.json({ data: { id: "s1", email, subscriber_tags: s.groups.map((id) => ({ id, title: "Newsletter" })), status: { email: s.status } } });
      }
      if (method === "POST" && path === "/subscribers") {
        if (world.subscribers.has(body.email)) {
          return Response.json({ message: "Subscriber already exists" }, { status: world.createExistsCode || 422 });
        }
        world.subscribers.set(body.email, { groups: [...body.groups], status: "active", firstname: body.firstname });
        return Response.json({ success: true, data: { email: body.email } });
      }
      if (method === "POST" && path === `/subscribers/groups/${GROUP}`) {
        for (const e of body.subscribers) world.subscribers.get(e)?.groups.push(GROUP);
        return Response.json({ success: true });
      }
      return new Response("unexpected", { status: 404 });
    }
    throw new Error("unexpected fetch " + u);
  };
});

const good = () => ({ name: "Sita Sharma", email: "sita@example.com", token: "tok", website: "", elapsed: 9000, page: "/writing" });

async function send(body, { origin = TEST, ip = "1.2.3.4", method = "POST", path = "/subscribe" } = {}) {
  const headers = { "Content-Type": "application/json", "CF-Connecting-IP": ip };
  if (origin) headers.Origin = origin;
  const req = new Request("https://api.anujkhatri.com.np" + path, { method, headers, body: method === "POST" ? JSON.stringify(body) : undefined });
  const res = await worker.fetch(req, env);
  const text = await res.text();
  return { status: res.status, headers: res.headers, body: text ? JSON.parse(text) : null };
}

test("a new subscriber is created in the newsletter group with the welcome automation on", async () => {
  const r = await send(good());
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { ok: true, status: "subscribed" });
  assert.equal(r.headers.get("Access-Control-Allow-Origin"), TEST);
  const create = calls.sender.find((c) => c.method === "POST" && c.path === "/subscribers");
  assert.deepEqual(create.body, { email: "sita@example.com", firstname: "Sita Sharma", groups: [GROUP], trigger_automation: true });
  assert.equal(create.auth, "Bearer sender-token");
  assert.equal(calls.siteverify[0].secret, "secret-test");
});

test("an address already in the group gets 'already' and no second create", async () => {
  world.subscribers.set("sita@example.com", { groups: [GROUP], status: "active" });
  const r = await send({ ...good(), email: "  Sita@Example.com " });
  assert.equal(r.status, 200);
  assert.equal(r.body.status, "already");
  assert.equal(calls.sender.filter((c) => c.method === "POST").length, 0);
});

test("an existing contact outside the group is added to the group, not duplicated", async () => {
  world.subscribers.set("sita@example.com", { groups: ["other"], status: "active" });
  const r = await send(good());
  assert.equal(r.body.status, "subscribed");
  const posts = calls.sender.filter((c) => c.method === "POST");
  assert.equal(posts.length, 1);
  assert.equal(posts[0].path, `/subscribers/groups/${GROUP}`);
  assert.deepEqual(posts[0].body, { subscribers: ["sita@example.com"], trigger_automation: true });
  assert.equal(world.subscribers.size, 1);
});

test("if the lookup fails, an 'already exists' create falls back to adding to the group", async () => {
  world.subscribers.set("sita@example.com", { groups: [], status: "active" });
  world.getBroken = true;
  for (const code of [400, 409, 422]) {
    world.createExistsCode = code;
    world.subscribers.get("sita@example.com").groups = [];
    env.DUP_LIMITER = limiter(1);
    env.IP_LIMITER = limiter(3);
    const r = await send(good());
    assert.equal(r.status, 200, `code ${code}`);
    assert.equal(r.body.status, "subscribed");
    assert.ok(world.subscribers.get("sita@example.com").groups.includes(GROUP));
  }
});

test("people who unsubscribed or bounced are not re-added silently", async () => {
  world.subscribers.set("sita@example.com", { groups: [GROUP], status: "unsubscribed" });
  const r = await send(good());
  assert.equal(r.status, 409);
  assert.equal(r.body.error, "inactive");
  assert.equal(calls.sender.filter((c) => c.method === "POST").length, 0);
});

test("name and email are validated", async () => {
  let r = await send({ ...good(), name: "", email: "" });
  assert.equal(r.status, 422);
  assert.deepEqual(r.body.fields, { name: "required", email: "required" });
  r = await send({ ...good(), email: "not-an-email" });
  assert.equal(r.body.fields.email, "invalid");
  r = await send({ ...good(), name: "Win big at https://spam.example" }, { ip: "9.9.9.9" });
  assert.equal(r.body.fields.name, "invalid");
  r = await send({ ...good(), name: "x".repeat(101) }, { ip: "9.9.9.8" });
  assert.equal(r.body.fields.name, "too_long");
  assert.equal(calls.sender.length, 0);
});

test("a domain without mail servers is refused before Turnstile or Sender", async () => {
  const r = await send({ ...good(), email: "a@nomail.invalid" });
  assert.equal(r.status, 422);
  assert.equal(r.body.error, "email_domain");
  assert.equal(calls.siteverify.length, 0);
  assert.equal(calls.sender.length, 0);
});

test("failed Turnstile blocks the signup; a test-site token is refused on production", async () => {
  world.turnstile.success = false;
  let r = await send(good());
  assert.equal(r.body.error, "captcha_failed");
  world.turnstile = { success: true, hostname: "anuzclaude1.netlify.app" };
  r = await send(good(), { origin: PROD, ip: "5.5.5.5" });
  assert.equal(r.body.error, "captcha_failed");
  assert.equal(calls.sender.length, 0);
});

test("honeypot and instant submissions look fine but reach nobody", async () => {
  let r = await send({ ...good(), website: "http://spam" });
  assert.equal(r.status, 200);
  r = await send({ ...good(), elapsed: 200 });
  assert.equal(r.status, 200);
  assert.equal(calls.sender.length, 0);
  assert.equal(calls.siteverify.length, 0);
});

test("double submit within a minute is a duplicate; 4th request per IP is rate limited", async () => {
  assert.equal((await send(good())).status, 200);
  const dup = await send(good());
  assert.equal(dup.status, 409);
  assert.equal(dup.body.error, "duplicate");
  await send({ ...good(), email: "b@example.com" });
  const r = await send({ ...good(), email: "c@example.com" });
  assert.equal(r.status, 429);
  assert.equal(r.headers.get("Retry-After"), "60");
});

test("Sender outages, bad tokens and missing settings fail safely without leaking details", async () => {
  world.senderDown = true;
  let r = await send(good());
  assert.equal(r.status, 500);
  assert.deepEqual(r.body, { ok: false, error: "server_error" });
  world.senderDown = false;
  world.auth = false;
  r = await send({ ...good(), email: "d@example.com" });
  assert.equal(r.body.error, "server_error");
  assert.ok(logs.some((l) => l.includes("sender_auth")));
  world.auth = true;
  delete env.SENDER_GROUP_ID;
  r = await send({ ...good(), email: "e@example.com" }, { ip: "7.7.7.7" });
  assert.equal(r.body.error, "server_error");
  assert.ok(logs.some((l) => l.includes("config_missing")));
});

test("email addresses never appear in the logs", async () => {
  world.senderDown = true;
  await send(good());
  world.senderDown = false;
  await send({ ...good(), email: "x2@example.com" });
  assert.ok(logs.length > 0);
  for (const l of logs) assert.ok(!/@example\.com/.test(l), l);
});

test("routing: unknown paths 404, other origins get no CORS, preflight works", async () => {
  assert.equal((await send(good(), { path: "/nope" })).status, 404);
  const evil = await send(good(), { origin: "https://evil.example" });
  assert.equal(evil.status, 403);
  assert.equal(evil.headers.get("Access-Control-Allow-Origin"), null);
  const pre = await send(null, { method: "OPTIONS" });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get("Access-Control-Allow-Origin"), TEST);
});
