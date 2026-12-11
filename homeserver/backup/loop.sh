#!/bin/sh
# Run once now (so a server that was switched off catches up as soon as it
# is back), then every BACKUP_INTERVAL_HOURS. Docker restarts this
# container at boot (restart: unless-stopped), which is the "once now".
INTERVAL_H="${BACKUP_INTERVAL_HOURS:-6}"
while true; do
  /usr/local/bin/backup.sh
  sleep "$((INTERVAL_H * 3600))"
done
