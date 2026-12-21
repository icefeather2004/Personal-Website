#!/usr/bin/env bash
# Nightly backup for frostedleaves.com data (SQLite + uploads).
# Uses `sqlite3 .backup` (safe while WAL is live; never plain-copy the db file).
# Retention: last 14 daily backups, last 8 weekly (Sunday) backups.
# Cron (root): 15 3 * * * /var/www/website/deploy/backup.sh >> /var/log/frostedleaves-backup.log 2>&1
set -euo pipefail

DATA_DIR="${DATA_DIR:-/var/lib/frostedleaves}"
BACKUP_ROOT="${BACKUP_ROOT:-/var/backups/frostedleaves}"
STAMP="$(date +%Y%m%d-%H%M%S)"
DAY_DIR="$BACKUP_ROOT/daily/$STAMP"

mkdir -p "$DAY_DIR"
sqlite3 "$DATA_DIR/site.db" ".backup '$DAY_DIR/site.db'"
if [ -d "$DATA_DIR/uploads" ]; then
    cp -a "$DATA_DIR/uploads" "$DAY_DIR/uploads"
fi
printf 'integrity: %s\n' "$(sqlite3 "$DAY_DIR/site.db" 'PRAGMA integrity_check;')" > "$DAY_DIR/CHECK.txt"

# prune dailies beyond 14
find "$BACKUP_ROOT/daily" -mindepth 1 -maxdepth 1 -type d | sort | head -n -14 | xargs -r rm -rf

# weekly snapshot on Sundays, prune beyond 8
if [ "$(date +%w)" = "0" ]; then
    mkdir -p "$BACKUP_ROOT/weekly"
    cp -a "$DAY_DIR" "$BACKUP_ROOT/weekly/$STAMP"
    find "$BACKUP_ROOT/weekly" -mindepth 1 -maxdepth 1 -type d | sort | head -n -8 | xargs -r rm -rf
fi

echo "backup ok: $DAY_DIR"
