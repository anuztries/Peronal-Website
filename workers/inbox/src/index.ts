/**
 * inbox: the private page for reading and answering contact messages.
 *
 *   GET  /                    list (tabs: new / replied / archived / spam / all, search)
 *   GET  /m/:id               one message, its history, reply box, notes
 *   POST /m/:id/reply         send a reply by email (Brevo) and log it
 *   POST /m/:id/mark-replied  "I answered from my mail app"
 *   POST /m/:id/status        new | replied | archived | spam
 *   POST /m/:id/notes         private notes
 *   GET  /export.json         everything, for backups (also for the backup service token)
 *
 * Lives at inbox.anujkhatri.com.np behind Cloudflare Access, and checks
 * Access's signed token itself as well (src/auth.ts). Reads and writes the
 * same D1 database as contact-api. Nothing here is public.
 */
import { authenticate, type AuthEnv, type Who } from "./auth";
import { STATUSES, counts, exportAll, getSubmission, listSubmissions, markReplied, addEvent, setNotes, setStatus, type Status } from "./db";
import { detailView, esc, listView, page } from "./views";
import { sendEmail } from "../../contact-api/src/brevo";

export interface Env extends AuthEnv {
  DB: D1Database;
  BREVO_API_KEY?: string;
  REPLY_FROM_EMAIL: string; // contact@anujkhatri.com.np
  REPLY_FROM_NAME: string; // Anuj Khatri
}

const PAGE_SIZE = 30;

const SECURITY_HEADERS = {
  // No scripts at all; styles are inline; forms only post to this site.
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  "X-Content-Type-Options": "nosniff",
  // same-origin, not no-referrer: with no-referrer browsers send "Origin: null"
  // on form posts, which the CSRF check below would refuse.
  "Referrer-Policy": "same-origin",
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex, nofollow",
};

function html(body: string, status = 200): Response {
  return new Response(body, { status, headers: { "Content-Type": "text/html; charset=utf-8", ...SECURITY_HEADERS } });
}
function redirect(to: string): Response {
  return new Response(null, { status: 303, headers: { Location: to, ...SECURITY_HEADERS } });
}
const whoLabel = (w: Who) => (w.kind === "person" ? w.email : w.kind === "service" ? "backup service" : "local dev");

function log(event: Record<string, unknown>) {
  // Never logs message text or replies.
  console.log(JSON.stringify({ svc: "inbox", ...event }));
}

/**
 * A form post must come from this site's own pages. Browsers send Origin
 * (and Sec-Fetch-Site) on POST, so a page elsewhere can't make your
 * signed-in browser submit a form here (cross-site request forgery).
 */
function sameOrigin(request: Request): boolean {
  const url = new URL(request.url);
  const origin = request.headers.get("Origin");
  if (origin) return origin === url.origin;
  return request.headers.get("Sec-Fetch-Site") === "same-origin";
}

async function form(request: Request): Promise<URLSearchParams> {
  const type = request.headers.get("Content-Type") ?? "";
  if (!type.startsWith("application/x-www-form-urlencoded")) return new URLSearchParams();
  const text = await request.text();
  if (text.length > 64 * 1024) return new URLSearchParams();
  return new URLSearchParams(text);
}

function replyText(reply: string, s: { name: string; message: string; created_at: string; subject: string }) {
  const quoted = s.message
    .split("\n")
    .map((l) => "> " + l)
    .join("\n");
  return `${reply.trim()}\n\n— Anuj Khatri\nanujkhatri.com.np\n\nOn ${s.created_at.slice(0, 10)}, ${s.name} wrote:\n${quoted}\n`;
}
function replyHtml(reply: string, s: { name: string; message: string; created_at: string }) {
  const para = (t: string) => esc(t).replace(/\n/g, "<br>");
  return `<div style="font:15px/1.55 -apple-system,Segoe UI,sans-serif;color:#161616">${para(reply.trim())}
<p style="margin-top:20px">— Anuj Khatri<br><a href="https://anujkhatri.com.np">anujkhatri.com.np</a></p>
<p style="color:#5c5c5c;margin-top:24px">On ${esc(s.created_at.slice(0, 10))}, ${esc(s.name)} wrote:</p>
<blockquote style="margin:0;padding-left:12px;border-left:2px solid #ccc;color:#5c5c5c">${para(s.message)}</blockquote></div>`;
}

async function route(request: Request, env: Env, who: Who): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const by = whoLabel(who);

  // The backup service token may only export.
  if (who.kind === "service" && !(request.method === "GET" && path === "/export.json")) {
    return new Response("Forbidden", { status: 403, headers: SECURITY_HEADERS });
  }

  if (request.method === "GET" && path === "/export.json") {
    const data = await exportAll(env.DB);
    log({ outcome: "export", by, submissions: data.submissions.length });
    return new Response(JSON.stringify(data, null, 1), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="contact-export-${data.exported_at.slice(0, 10)}.json"`,
        ...SECURITY_HEADERS,
      },
    });
  }

  if (request.method === "GET" && path === "/") {
    const status = (url.searchParams.get("status") ?? "new") as Status | "all";
    const st = status === "all" || STATUSES.includes(status as Status) ? status : "new";
    const q = (url.searchParams.get("q") ?? "").trim().slice(0, 200);
    const pg = Math.max(1, Number.parseInt(url.searchParams.get("page") ?? "1", 10) || 1);
    const rows = await listSubmissions(env.DB, { status: st, q, limit: PAGE_SIZE + 1, offset: (pg - 1) * PAGE_SIZE });
    const c = await counts(env.DB);
    return html(page("Messages", by, listView({ rows: rows.slice(0, PAGE_SIZE), counts: c, status: st, q, page: pg, more: rows.length > PAGE_SIZE })));
  }

  const m = path.match(/^\/m\/(\d{1,12})(?:\/(reply|mark-replied|status|notes))?$/);
  if (!m) return html(page("Not found", by, `<p>Not found. <a href="/">Back to the inbox</a></p>`), 404);
  const id = Number(m[1]);
  const action = m[2];

  if (request.method === "GET" && !action) {
    const d = await getSubmission(env.DB, id);
    if (!d) return html(page("Not found", by, `<p>No such message. <a href="/">Back</a></p>`), 404);
    const f = url.searchParams.get("f");
    const flash =
      f === "sent" ? { ok: true, text: "Reply sent." } : f === "fail" ? { ok: false, text: "The reply could not be sent. It is saved in the history; try again or use your mail app." } : f === "saved" ? { ok: true, text: "Saved." } : undefined;
    return html(page(d.sub.subject, by, detailView(d, flash)));
  }

  if (request.method !== "POST" || !action) return new Response("Method not allowed", { status: 405, headers: SECURITY_HEADERS });
  if (!sameOrigin(request)) return new Response("Forbidden (cross-site form)", { status: 403, headers: SECURITY_HEADERS });
  const d = await getSubmission(env.DB, id);
  if (!d) return html(page("Not found", by, `<p>No such message.</p>`), 404);
  const f = await form(request);

  if (action === "status") {
    const s = f.get("status") as Status;
    if (!STATUSES.includes(s)) return new Response("Bad status", { status: 400, headers: SECURITY_HEADERS });
    await setStatus(env.DB, id, s, by);
    return redirect(`/m/${id}?f=saved`);
  }
  if (action === "notes") {
    await setNotes(env.DB, id, (f.get("notes") ?? "").slice(0, 20000));
    return redirect(`/m/${id}?f=saved`);
  }
  if (action === "mark-replied") {
    await markReplied(env.DB, id, "marked_replied", null, { by });
    return redirect(`/m/${id}?f=saved`);
  }
  // reply
  const body = (f.get("body") ?? "").replace(/\r\n?/g, "\n").trim().slice(0, 20000);
  if (!body) return redirect(`/m/${id}`);
  if (!env.BREVO_API_KEY) {
    await addEvent(env.DB, id, "reply_failed", body, { by, error: "BREVO_API_KEY is not set" });
    return redirect(`/m/${id}?f=fail`);
  }
  const s = d.sub;
  const subject = (/^re:/i.test(s.subject) ? s.subject : `Re: ${s.subject}`).replace(/[\r\n]+/g, " ").slice(0, 200);
  const sent = await sendEmail(env.BREVO_API_KEY, {
    from: { email: env.REPLY_FROM_EMAIL, name: env.REPLY_FROM_NAME },
    to: s.email,
    replyTo: { email: env.REPLY_FROM_EMAIL, name: env.REPLY_FROM_NAME },
    subject,
    text: replyText(body, s),
    html: replyHtml(body, s),
    tags: ["inbox-reply"],
  });
  if (!sent.ok) {
    await addEvent(env.DB, id, "reply_failed", body, { by, error: `Brevo ${sent.status}` });
    log({ outcome: "reply_failed", ref: s.ref, status: sent.status });
    return redirect(`/m/${id}?f=fail`);
  }
  await markReplied(env.DB, id, "reply_sent", body, { by, brevoId: sent.id, subject });
  log({ outcome: "reply_sent", ref: s.ref });
  return redirect(`/m/${id}?f=sent`);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const who = await authenticate(request, env);
    if (!who) {
      log({ outcome: "denied", path: new URL(request.url).pathname });
      return new Response("Not authorised. Sign in through Cloudflare Access.", { status: 403, headers: SECURITY_HEADERS });
    }
    if (!env.DB) return html(page("Setup needed", whoLabel(who), "<p>The D1 database is not bound to this Worker yet. See workers/inbox/README.md.</p>"), 500);
    try {
      return await route(request, env, who);
    } catch (err) {
      log({ outcome: "exception", error: String(err) });
      return html(page("Error", whoLabel(who), "<p>Something went wrong. Details are in the Worker's logs.</p>"), 500);
    }
  },
} satisfies ExportedHandler<Env>;
