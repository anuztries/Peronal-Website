/**
 * The inbox's HTML. Server-rendered, no JavaScript at all, so the page's
 * Content-Security-Policy can forbid scripts entirely. Every value that
 * came from a visitor goes through esc() before it touches the HTML.
 */
import { STATUSES, type Event, type Submission } from "./db";

export function esc(v: unknown): string {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const TZ = "Asia/Kathmandu";
export function when(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", { timeZone: TZ, day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
  } catch {
    return iso;
  }
}

const CSS = `
:root{--bg:#0d1117;--card:#161b22;--line:rgba(255,255,255,.14);--text:#e6edf3;--dim:#8b949e;--blue:#60a5fa;--red:#f87171;--green:#4ade80;--mono:"IBM Plex Mono",ui-monospace,Menlo,monospace;color-scheme:dark}
@media (prefers-color-scheme:light){:root{--bg:#f7f7f4;--card:#fff;--line:rgba(0,0,0,.14);--text:#161616;--dim:#5c5c5c;--blue:#1d4ed8;--red:#b91c1c;--green:#15803d;color-scheme:light}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:15px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif}
a{color:var(--blue)}header{display:flex;flex-wrap:wrap;gap:12px 24px;align-items:baseline;justify-content:space-between;padding:16px 20px;border-bottom:1px solid var(--line)}
.brand{font-family:var(--mono);font-size:13px;letter-spacing:.12em;text-transform:uppercase}.who{font-family:var(--mono);font-size:12px;color:var(--dim)}
main{max-width:980px;margin:0 auto;padding:20px}
nav.tabs{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px}nav.tabs a{font-family:var(--mono);font-size:12px;letter-spacing:.08em;text-transform:uppercase;text-decoration:none;color:var(--dim);border:1px solid var(--line);padding:6px 10px}
nav.tabs a.on{color:var(--text);border-color:var(--blue)}
form.search{display:flex;gap:8px;margin-bottom:16px}input,textarea,select,button{font:inherit;color:inherit;background:var(--card);border:1px solid var(--line);border-radius:2px;padding:8px 10px}
input[type=search]{flex:1;min-width:0}textarea{width:100%;min-height:9em;resize:vertical}
button{cursor:pointer;font-family:var(--mono);font-size:12px;letter-spacing:.08em;text-transform:uppercase}button.primary{border-color:var(--blue);color:var(--blue)}
ul.list{list-style:none;margin:0;padding:0;border-top:1px solid var(--line)}ul.list li{border-bottom:1px solid var(--line)}
ul.list a{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 16px;padding:12px 4px;text-decoration:none;color:inherit}
ul.list a:hover{background:color-mix(in srgb,var(--blue) 6%,transparent)}
.from{font-weight:600}.subj{grid-column:1}.snip{grid-column:1;color:var(--dim);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.meta{grid-row:1/span 3;grid-column:2;text-align:right;font-family:var(--mono);font-size:12px;color:var(--dim)}
.tag{display:inline-block;font-family:var(--mono);font-size:11px;letter-spacing:.08em;text-transform:uppercase;border:1px solid var(--line);padding:1px 6px;margin-left:4px}
.tag.new{border-color:var(--blue);color:var(--blue)}.tag.replied{border-color:var(--green);color:var(--green)}.tag.spam,.tag.failed{border-color:var(--red);color:var(--red)}
.card{background:var(--card);border:1px solid var(--line);border-radius:2px;padding:16px;margin-bottom:16px}
dl{display:grid;grid-template-columns:max-content 1fr;gap:4px 16px;margin:0}dt{font-family:var(--mono);font-size:12px;color:var(--dim);text-transform:uppercase;letter-spacing:.06em}dd{margin:0;overflow-wrap:anywhere}
.msg{white-space:pre-wrap;overflow-wrap:anywhere}h1{font-size:22px;margin:0 0 12px}h2{font-family:var(--mono);font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:var(--dim);margin:0 0 10px}
.row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}ol.hist{margin:0;padding-left:18px}ol.hist li{margin-bottom:8px}
.flash{border:1px solid var(--green);color:var(--green);padding:8px 12px;margin-bottom:16px}.flash.err{border-color:var(--red);color:var(--red)}
.pager{display:flex;justify-content:space-between;margin-top:14px;font-family:var(--mono);font-size:12px}
.empty{color:var(--dim);padding:24px 0}.meta .m{display:block}
@media (max-width:600px){ul.list a{grid-template-columns:minmax(0,1fr)}.meta{grid-row:auto;grid-column:1;text-align:left}.meta .m{display:inline-block;margin-right:10px}.meta .tag{margin:0 4px 0 0}.from span{display:block}}
`;

export function page(title: string, who: string, body: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>${esc(title)} · Inbox</title><style>${CSS}</style></head>
<body><header><a class="brand" href="/" style="text-decoration:none;color:inherit">anujkhatri.com.np / inbox</a><span class="who">${esc(who)} · <a href="/cdn-cgi/access/logout">sign out</a></span></header>
<main>${body}</main></body></html>`;
}

function tag(s: string, extra = "") {
  return `<span class="tag ${esc(s)}">${esc(extra || s)}</span>`;
}

export function listView(opts: {
  rows: Submission[];
  counts: Record<string, number>;
  status: string;
  q: string;
  page: number;
  more: boolean;
  flash?: string;
}): string {
  const qs = (o: Record<string, string | number>) => "?" + new URLSearchParams(Object.entries(o).filter(([, v]) => v !== "" && v !== 1).map(([k, v]) => [k, String(v)])).toString();
  const tabs = ["new", "replied", "archived", "spam", "all"]
    .map((s) => `<a class="${s === opts.status ? "on" : ""}" href="/${qs({ status: s, q: opts.q })}">${esc(s)}${s in opts.counts ? ` (${opts.counts[s]})` : ""}</a>`)
    .join("");
  const items = opts.rows.length
    ? `<ul class="list">${opts.rows
        .map(
          (r) => `<li><a href="/m/${r.id}">
<span class="from">${esc(r.name)} <span style="font-weight:400;color:var(--dim)">&lt;${esc(r.email)}&gt;</span></span>
<span class="subj">${esc(r.subject)}</span><span class="snip">${esc(r.message)}</span>
<span class="meta"><span class="m">${esc(when(r.created_at))}</span><span class="m">${esc(r.ref)}</span><span class="m">${tag(r.status)}${r.site !== "prod" ? tag("test", r.site) : ""}${r.email_status === "failed" ? tag("failed", "email failed") : ""}</span></span></a></li>`,
        )
        .join("")}</ul>`
    : `<p class="empty">Nothing here.</p>`;
  const pager = `<div class="pager"><span>${opts.page > 1 ? `<a href="/${qs({ status: opts.status, q: opts.q, page: opts.page - 1 })}">← newer</a>` : ""}</span><span>${
    opts.more ? `<a href="/${qs({ status: opts.status, q: opts.q, page: opts.page + 1 })}">older →</a>` : ""
  }</span></div>`;
  return `${opts.flash ? `<p class="flash">${esc(opts.flash)}</p>` : ""}<nav class="tabs">${tabs}</nav>
<form class="search" method="get" action="/"><input type="hidden" name="status" value="${esc(opts.status)}"><input type="search" name="q" value="${esc(opts.q)}" placeholder="Search name, email, subject, message or TX-ref"><button>Search</button></form>
${items}${pager}<p style="margin-top:24px;font-family:var(--mono);font-size:12px"><a href="/export.json">Download everything (JSON)</a></p>`;
}

const KIND: Record<string, string> = {
  received: "Received through the contact form",
  reply_sent: "Reply sent from the inbox",
  reply_failed: "Reply failed to send",
  status: "Status changed",
  marked_replied: "Marked as replied (answered elsewhere)",
};

export function detailView(d: { sub: Submission; events: Event[]; others: Pick<Submission, "id" | "ref" | "created_at" | "subject" | "status">[] }, flash?: { ok: boolean; text: string }): string {
  const s = d.sub;
  const statusForm = `<form method="post" action="/m/${s.id}/status" class="row"><select name="status">${STATUSES.map((x) => `<option${x === s.status ? " selected" : ""}>${x}</option>`).join("")}</select><button>Set status</button></form>`;
  const hist = d.events
    .map((e) => {
      let meta: Record<string, unknown> = {};
      try {
        meta = e.meta ? JSON.parse(e.meta) : {};
      } catch {
        /* ignore */
      }
      const by = meta.by ? ` by ${esc(meta.by)}` : "";
      const body = e.kind === "status" ? ` → ${tag(String(e.body))}` : e.body ? `<div class="msg card" style="margin:6px 0 0">${esc(e.body)}</div>` : "";
      const err = meta.error ? ` <span style="color:var(--red)">${esc(meta.error)}</span>` : "";
      return `<li><span style="font-family:var(--mono);font-size:12px;color:var(--dim)">${esc(when(e.at))}</span> ${esc(KIND[e.kind] ?? e.kind)}${by}${err}${body}</li>`;
    })
    .join("");
  const others = d.others.length
    ? `<div class="card"><h2>Earlier messages from this address</h2><ul style="margin:0;padding-left:18px">${d.others
        .map((o) => `<li><a href="/m/${o.id}">${esc(o.subject)}</a> · ${esc(when(o.created_at))} ${tag(o.status)}</li>`)
        .join("")}</ul></div>`
    : "";
  return `${flash ? `<p class="flash${flash.ok ? "" : " err"}">${esc(flash.text)}</p>` : ""}
<p style="margin:0 0 10px"><a href="/">← all messages</a></p>
<div class="card"><h1>${esc(s.subject)}</h1>
<dl><dt>From</dt><dd>${esc(s.name)} &lt;<a href="mailto:${esc(s.email)}">${esc(s.email)}</a>&gt;</dd>
<dt>Received</dt><dd>${esc(when(s.created_at))} (Kathmandu)</dd><dt>Reference</dt><dd>${esc(s.ref)}</dd>
<dt>Type</dt><dd>${esc(s.type || "—")}</dd><dt>Sent from</dt><dd>${esc(s.page || "—")} on ${esc(s.site)}${s.country ? ` · ${esc(s.country)}` : ""}</dd>
<dt>Email alert</dt><dd>${tag(s.email_status === "failed" ? "failed" : s.email_status, s.email_status)}</dd><dt>Status</dt><dd>${tag(s.status)}</dd></dl></div>
<div class="card"><h2>Message</h2><div class="msg">${esc(s.message)}</div></div>
<div class="card"><h2>Reply by email</h2>
<form method="post" action="/m/${s.id}/reply"><p style="margin:0 0 8px;color:var(--dim)">Sent through Brevo from your contact address to ${esc(s.email)}, with their message quoted below it. Saved in the history and the status becomes “replied”.</p>
<textarea name="body" required maxlength="20000" placeholder="Hi ${esc(s.name.split(" ")[0])},"></textarea>
<div class="row" style="margin-top:8px"><button class="primary">Send reply</button></div></form>
<form method="post" action="/m/${s.id}/mark-replied" class="row" style="margin-top:12px"><button>I replied from my mail app</button></form></div>
<div class="card"><h2>Status</h2>${statusForm}</div>
<div class="card"><h2>Private notes</h2><form method="post" action="/m/${s.id}/notes"><textarea name="notes" maxlength="20000">${esc(s.notes)}</textarea><div class="row" style="margin-top:8px"><button>Save notes</button></div></form></div>
<div class="card"><h2>History</h2><ol class="hist">${hist}</ol></div>${others}`;
}
