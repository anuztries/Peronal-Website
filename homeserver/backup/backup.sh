#!/bin/sh
# One backup run. Every step is pull-only and safe to repeat: if a run
# fails half-way (power cut, no internet), the next run just finishes the
# job, because git and rclone only fetch what is missing or changed.
#
#   1. Content + history:  git mirror of the website repo
#   2. Media:              rclone copy of the R2 buckets (read-only key)
#   3. Contact records:    JSON export from the inbox (Access service token)
#   4. Bookkeeping:        retention, last-success marker, optional ping
set -u
DATA=/backup
TODAY=$(date -u +%F)
FAILED=""
log() { echo "$(date -u +%FT%TZ) [backup] $*"; }
mkdir -p "$DATA" && chmod 700 "$DATA"

# ── 1. Git mirror ────────────────────────────────────────────────────────
if [ -n "${GIT_REPO:-}" ]; then
  url="https://github.com/${GIT_REPO}.git"
  # A private repo needs a read-only token; it is passed to git in a header
  # (never written into the saved remote URL or the logs).
  auth=""
  [ -n "${GIT_TOKEN:-}" ] && auth="http.extraHeader=Authorization: Basic $(printf 'x-access-token:%s' "$GIT_TOKEN" | base64 | tr -d '\n')"
  if [ -d "$DATA/repo.git" ]; then
    if [ -n "$auth" ]; then git -C "$DATA/repo.git" -c "$auth" remote update --prune >/dev/null 2>&1; else git -C "$DATA/repo.git" remote update --prune >/dev/null 2>&1; fi \
      && log "git: updated" || { log "git: FAILED"; FAILED="$FAILED git"; }
  else
    if [ -n "$auth" ]; then git -c "$auth" clone --mirror "$url" "$DATA/repo.git" >/dev/null 2>&1; else git clone --mirror "$url" "$DATA/repo.git" >/dev/null 2>&1; fi \
      && log "git: cloned" || { log "git: FAILED"; FAILED="$FAILED git"; }
  fi
fi

# ── 2. R2 buckets ────────────────────────────────────────────────────────
# rclone reads the remote "r2" from RCLONE_CONFIG_R2_* environment
# variables (see .env.example). The key should be READ-ONLY, so even a
# bug here can never delete anything in Cloudflare.
for bucket in ${R2_BUCKETS:-}; do
  # sync makes the copy match R2; anything R2 deleted or changed is moved
  # to r2-history/ instead of being lost, so a mistake in R2 is recoverable.
  if rclone sync "r2:$bucket" "$DATA/r2/$bucket" \
      --backup-dir "$DATA/r2-history/$bucket/$TODAY" \
      --fast-list --transfers 4 --retries 5 --low-level-retries 10 --stats 0 >/dev/null 2>&1; then
    log "r2: $bucket synced"
  else
    log "r2: $bucket FAILED"; FAILED="$FAILED r2:$bucket"
  fi
done

# ── 3. Contact records (D1) ──────────────────────────────────────────────
if [ -n "${INBOX_URL:-}" ] && [ -n "${ACCESS_CLIENT_ID:-}" ]; then
  mkdir -p "$DATA/d1"
  tmp="$DATA/d1/.partial.json"
  if curl -fsS --max-time 60 --retry 3 \
      -H "CF-Access-Client-Id: $ACCESS_CLIENT_ID" \
      -H "CF-Access-Client-Secret: $ACCESS_CLIENT_SECRET" \
      "$INBOX_URL/export.json" -o "$tmp" \
     && jq -e '.submissions | type == "array"' "$tmp" >/dev/null; then
    mv "$tmp" "$DATA/d1/contact-$TODAY.json"
    log "d1: exported $(jq '.submissions | length' "$DATA/d1/contact-$TODAY.json") messages"
  else
    rm -f "$tmp"; log "d1: FAILED"; FAILED="$FAILED d1"
  fi
  # Keep daily copies for 30 days, and the 1st of each month for a year.
  find "$DATA/d1" -name 'contact-*.json' -mtime +30 ! -name 'contact-*-01.json' -delete
  find "$DATA/d1" -name 'contact-*-01.json' -mtime +366 -delete
fi
find "$DATA/r2-history" -mindepth 2 -maxdepth 2 -type d -mtime +90 -exec rm -rf {} + 2>/dev/null

# ── 4. Done ──────────────────────────────────────────────────────────────
if [ -z "$FAILED" ]; then
  date -u +%FT%TZ > "$DATA/last-success.txt"
  log "all done"
  [ -n "${HEALTHCHECK_URL:-}" ] && curl -fsS --max-time 10 "$HEALTHCHECK_URL" >/dev/null 2>&1
else
  log "finished with failures:$FAILED (will retry next run)"
  [ -n "${HEALTHCHECK_URL:-}" ] && curl -fsS --max-time 10 "$HEALTHCHECK_URL/fail" >/dev/null 2>&1
fi
exit 0
