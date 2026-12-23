#!/bin/sh
# Times a restore of the newest backup into a scratch database, compares row counts, then drops it.
# Usage: DATABASE_URL=... DRILL_ADMIN_URL=postgres://.../postgres [BACKUP_KEY_FILE=...] tools/restore-drill.sh backup-folder
set -eu
: "${DATABASE_URL:?Set DATABASE_URL}" "${DRILL_ADMIN_URL:?Set DRILL_ADMIN_URL to a database that may create databases}"
file=$(ls "${1:?Give the backup folder}"/emr-*.dump* | grep -v part | sort | tail -n 1)
name=emr_drill_$$
copy="${DRILL_ADMIN_URL%/*}/$name"
psql "$DRILL_ADMIN_URL" -qc "create database $name"
trap 'psql "$DRILL_ADMIN_URL" -qc "drop database $name"' EXIT
start=$(date +%s%N)
RESTORE_URL=$copy "$(dirname "$0")/restore.sh" "$file" >/dev/null
seconds=$(( ($(date +%s%N) - start) / 1000000 ))
count() {
  for t in $(psql "$1" -Atc "select tablename from pg_tables where schemaname = 'public' order by 1"); do
    echo "$t $(psql "$1" -Atc "select count(*) from \"$t\"")"
  done
}
live=$(count "$DATABASE_URL")
restored=$(count "$copy")
age=$(( $(date +%s) - $(stat -c %Y "$file") ))
echo "backup: $(basename "$file")"
echo "recovery time (restore only): ${seconds} ms"
echo "data loss window: ${age} s since the backup was taken"
echo "tables whose row count differs from the live database:"
printf '%s\n' "$live" | while read -r table rows; do
  got=$(printf '%s\n' "$restored" | awk -v t="$table" '$1 == t { print $2 }')
  [ "$got" = "$rows" ] || echo "  $table: live $rows, restored ${got:-missing}"
done
