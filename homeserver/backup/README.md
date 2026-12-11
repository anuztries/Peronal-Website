# Home-server backup (optional)

A small Docker container that keeps an **independent copy** of the
website's data on the home server:

| What | How | Where it ends up |
| --- | --- | --- |
| Posts, projects, small images, the whole history | `git clone --mirror` / `remote update` | `/srv/site-backup/repo.git` |
| Big media in R2 | `rclone sync` with a **read-only** key | `/srv/site-backup/r2/<bucket>` (changed or deleted files kept 90 days in `r2-history/`) |
| Contact messages + history | `GET inbox/export.json` with an Access service token | `/srv/site-backup/d1/contact-YYYY-MM-DD.json` (daily for 30 days, monthly for a year) |

## Why it's built this way

- **Pull, never push.** The server reaches out to GitHub and Cloudflare.
  Nothing on the internet ever connects to your house, so no ports are
  opened, and the website never waits for, or even knows about, the server.
- **Safe to be off.** It runs at start-up and then every 6 hours. If the
  server was off for a week, the first run after boot catches up. Every
  step is incremental and safe to repeat, so a run cut short by a power cut
  is simply finished by the next run. No "what did I already copy" database
  is needed.
- **Can't break anything.** The R2 key is read-only and the service token
  can only read the export. A bug in this container can't delete website
  data.
- **It's other people's data.** Contact messages contain names and emails.
  Keep `/srv/site-backup` on an encrypted disk (for example LUKS, set up
  when you installed Ubuntu), readable only by you.

## Setup (on the server, when you're ready)

I haven't touched your server. These are the steps for you to run:

1. Do steps 3, 5 and 6 in `docs/CMS_SETUP.md` first (R2, D1, inbox).
2. Create the credentials:
   - **R2 read-only key:** Cloudflare → R2 → Manage API tokens → Create →
     **Object Read only**, limited to `site-media`.
   - **Access service token:** Zero Trust → Access → Service credentials →
     Service tokens → Create (name `home-backup`). Copy the Client ID and
     Secret. Then edit the **Inbox** application → add a policy with action
     **Service Auth**, Include → Service Token → `home-backup`. Finally run
     `npx wrangler secret put BACKUP_CLIENT_ID` in `workers/inbox` with the
     Client ID.
3. Copy this folder to the server (or clone the repo there), then:
   ```sh
   cd homeserver/backup
   cp .env.example .env && chmod 600 .env && nano .env   # fill it in
   sudo mkdir -p /srv/site-backup && sudo chown 1000:1000 /srv/site-backup
   docker compose up -d --build
   docker logs -f site-backup     # watch the first run
   ```
   Or in Portainer: **Stacks → Add stack → Repository** (or upload this
   folder), and add the `.env` values as environment variables.
4. Optional: create a free check at https://healthchecks.io (period 6 h,
   grace 1 day) and put its URL in `HEALTHCHECK_URL`. You'll get an email if
   backups stop.

## Restoring

| Lost | Restore |
| --- | --- |
| The GitHub repo | `git -C /srv/site-backup/repo.git push --mirror https://github.com/<owner>/<new-repo>.git` |
| R2 files | `rclone sync /srv/site-backup/r2/site-media r2:site-media` (needs a read-write key) |
| Contact messages from the last 7 days | Cloudflare's D1 Time Travel: `npx wrangler d1 time-travel restore contact --timestamp=…` |
| Older contact messages | Import the JSON: convert it to `INSERT` statements and run `npx wrangler d1 execute contact --remote --file=restore.sql` |
