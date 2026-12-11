-- Contact form records (Cloudflare D1, which is SQLite).
-- Written by contact-api (one row per message), read and updated by the
-- private inbox Worker (workers/inbox). Apply with:
--   npx wrangler d1 migrations apply contact --remote
--
-- Privacy: only what the visitor typed, plus country and page. No IP
-- addresses are stored.

CREATE TABLE submissions (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  ref           TEXT    NOT NULL UNIQUE,          -- TX-7Q2K9A, also in the email
  created_at    TEXT    NOT NULL,                 -- ISO 8601, UTC
  updated_at    TEXT    NOT NULL,
  site          TEXT    NOT NULL,                 -- prod | test | local
  name          TEXT    NOT NULL,
  email         TEXT    NOT NULL,
  subject       TEXT    NOT NULL,
  type          TEXT    NOT NULL DEFAULT '',
  message       TEXT    NOT NULL,
  page          TEXT    NOT NULL DEFAULT '',
  country       TEXT,
  email_status  TEXT    NOT NULL DEFAULT 'pending', -- pending | sent | failed | dry_run
  email_id      TEXT,
  status        TEXT    NOT NULL DEFAULT 'new',     -- new | replied | archived | spam
  notes         TEXT    NOT NULL DEFAULT ''
);
CREATE INDEX submissions_status_created ON submissions (status, created_at DESC);
CREATE INDEX submissions_email ON submissions (email);

-- Everything that happens to a message, oldest first: received, replies
-- sent from the inbox, status changes, "replied elsewhere" marks.
CREATE TABLE events (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id  INTEGER NOT NULL REFERENCES submissions (id) ON DELETE CASCADE,
  at             TEXT    NOT NULL,
  kind           TEXT    NOT NULL,  -- received | reply_sent | reply_failed | status | marked_replied
  body           TEXT,              -- reply text, or the new status
  meta           TEXT               -- JSON: Brevo message id, error, …
);
CREATE INDEX events_submission ON events (submission_id, at);

-- Files sent with a message. Not used yet: the upload field on the contact
-- page is a planned follow-up. Files would live in a private R2 bucket.
CREATE TABLE attachments (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id  INTEGER NOT NULL REFERENCES submissions (id) ON DELETE CASCADE,
  r2_key         TEXT    NOT NULL UNIQUE,  -- random name, never the visitor's
  filename       TEXT    NOT NULL,         -- original name, shown only
  content_type   TEXT    NOT NULL,
  size           INTEGER NOT NULL,
  sha256         TEXT    NOT NULL,
  created_at     TEXT    NOT NULL
);
CREATE INDEX attachments_submission ON attachments (submission_id);
