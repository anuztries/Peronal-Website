/** All the inbox's SQL, in one place. Tables: contact-api/migrations. */

export const STATUSES = ["new", "replied", "archived", "spam"] as const;
export type Status = (typeof STATUSES)[number];

export interface Submission {
  id: number;
  ref: string;
  created_at: string;
  updated_at: string;
  site: string;
  name: string;
  email: string;
  subject: string;
  type: string;
  message: string;
  page: string;
  country: string | null;
  email_status: string;
  email_id: string | null;
  status: Status;
  notes: string;
}
export interface Event {
  id: number;
  submission_id: number;
  at: string;
  kind: string;
  body: string | null;
  meta: string | null;
}

const now = () => new Date().toISOString();

export async function counts(db: D1Database): Promise<Record<string, number>> {
  const { results } = await db.prepare(`SELECT status, COUNT(*) AS n FROM submissions GROUP BY status`).bind().all<{ status: string; n: number }>();
  const out: Record<string, number> = { new: 0, replied: 0, archived: 0, spam: 0 };
  for (const r of results) out[r.status] = r.n;
  return out;
}

export async function listSubmissions(db: D1Database, opts: { status: Status | "all"; q: string; limit: number; offset: number }) {
  const where: string[] = [];
  const args: unknown[] = [];
  if (opts.status !== "all") {
    args.push(opts.status);
    where.push(`status = ?${args.length}`);
  }
  if (opts.q) {
    args.push(`%${opts.q.replace(/[\\%_]/g, (c) => "\\" + c)}%`);
    const n = args.length;
    where.push(`(name LIKE ?${n} ESCAPE '\\' OR email LIKE ?${n} ESCAPE '\\' OR subject LIKE ?${n} ESCAPE '\\' OR message LIKE ?${n} ESCAPE '\\' OR ref LIKE ?${n} ESCAPE '\\')`);
  }
  args.push(opts.limit, opts.offset);
  const sql = `SELECT id, ref, created_at, site, name, email, subject, type, status, email_status, substr(message, 1, 160) AS message
    FROM submissions ${where.length ? "WHERE " + where.join(" AND ") : ""}
    ORDER BY created_at DESC, id DESC LIMIT ?${args.length - 1} OFFSET ?${args.length}`;
  const { results } = await db.prepare(sql).bind(...args).all<Submission>();
  return results;
}

export async function getSubmission(db: D1Database, id: number) {
  const sub = await db.prepare(`SELECT * FROM submissions WHERE id = ?1`).bind(id).first<Submission>();
  if (!sub) return null;
  const { results: events } = await db.prepare(`SELECT * FROM events WHERE submission_id = ?1 ORDER BY at, id`).bind(id).all<Event>();
  const { results: others } = await db
    .prepare(`SELECT id, ref, created_at, subject, status FROM submissions WHERE email = ?1 AND id != ?2 ORDER BY created_at DESC LIMIT 20`)
    .bind(sub.email, id)
    .all<Pick<Submission, "id" | "ref" | "created_at" | "subject" | "status">>();
  return { sub, events, others };
}

export async function setStatus(db: D1Database, id: number, status: Status, by: string) {
  const t = now();
  await db.batch([
    db.prepare(`UPDATE submissions SET status = ?1, updated_at = ?2 WHERE id = ?3`).bind(status, t, id),
    db.prepare(`INSERT INTO events (submission_id, at, kind, body, meta) VALUES (?1, ?2, 'status', ?3, ?4)`).bind(id, t, status, JSON.stringify({ by })),
  ]);
}

export async function setNotes(db: D1Database, id: number, notes: string) {
  await db.prepare(`UPDATE submissions SET notes = ?1, updated_at = ?2 WHERE id = ?3`).bind(notes, now(), id).run();
}

export async function addEvent(db: D1Database, id: number, kind: string, body: string | null, meta: Record<string, unknown>) {
  await db.prepare(`INSERT INTO events (submission_id, at, kind, body, meta) VALUES (?1, ?2, ?3, ?4, ?5)`).bind(id, now(), kind, body, JSON.stringify(meta)).run();
}

export async function markReplied(db: D1Database, id: number, kind: "reply_sent" | "marked_replied", body: string | null, meta: Record<string, unknown>) {
  const t = now();
  await db.batch([
    db.prepare(`INSERT INTO events (submission_id, at, kind, body, meta) VALUES (?1, ?2, ?3, ?4, ?5)`).bind(id, t, kind, body, JSON.stringify(meta)),
    db.prepare(`UPDATE submissions SET status = 'replied', updated_at = ?1 WHERE id = ?2`).bind(t, id),
  ]);
}

/** Everything, for backups. Small enough to send in one response for years. */
export async function exportAll(db: D1Database) {
  const [s, e, a] = await Promise.all([
    db.prepare(`SELECT * FROM submissions ORDER BY id`).bind().all(),
    db.prepare(`SELECT * FROM events ORDER BY id`).bind().all(),
    db.prepare(`SELECT * FROM attachments ORDER BY id`).bind().all(),
  ]);
  return { exported_at: now(), schema: 1, submissions: s.results, events: e.results, attachments: a.results };
}
