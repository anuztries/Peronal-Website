/**
 * Saving each message to D1 (the `DB` binding), so nothing is lost if an
 * email bounces, and so the private inbox (workers/inbox) can list them.
 *
 * Fail-open in both directions: if D1 is down or not set up yet, the email
 * is still sent; if the email fails, the record is still kept. A visitor
 * never sees an error because of this file.
 */
import type { Submission } from "./validate";

export interface Saved {
  id: number;
}

export async function saveSubmission(
  db: D1Database | undefined,
  rec: { ref: string; site: string; sub: Submission; country: string | null },
): Promise<Saved | null> {
  if (!db) return null; // D1 not configured yet (see README)
  const now = new Date().toISOString();
  const { sub } = rec;
  const row = await db
    .prepare(
      `INSERT INTO submissions (ref, created_at, updated_at, site, name, email, subject, type, message, page, country)
       VALUES (?1, ?2, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10) RETURNING id`,
    )
    .bind(rec.ref, now, rec.site, sub.name, sub.email, sub.subject, sub.type, sub.message, sub.page, rec.country)
    .first<{ id: number }>();
  if (!row) return null;
  await db
    .prepare(`INSERT INTO events (submission_id, at, kind) VALUES (?1, ?2, 'received')`)
    .bind(row.id, now)
    .run();
  return { id: row.id };
}

export async function markEmail(
  db: D1Database | undefined,
  saved: Saved | null,
  status: "sent" | "failed" | "dry_run",
  emailId?: string,
): Promise<void> {
  if (!db || !saved) return;
  await db
    .prepare(`UPDATE submissions SET email_status = ?1, email_id = ?2 WHERE id = ?3`)
    .bind(status, emailId ?? null, saved.id)
    .run();
}
