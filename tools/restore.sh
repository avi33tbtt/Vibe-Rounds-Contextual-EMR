#!/bin/sh
# Loads a dump into an EMPTY database, all or nothing. It never overwrites one in use.
# Usage: RESTORE_URL=... tools/restore.sh file.dump
set -eu
: "${RESTORE_URL:?Set RESTORE_URL to an empty database}"
file=${1:?Give the dump file}
tables=$(psql "$RESTORE_URL" -Atc "select count(*) from pg_tables where schemaname not in ('pg_catalog','information_schema')")
[ "$tables" = 0 ] || { echo "That database is not empty. Nothing was changed." >&2; exit 1; }
case $file in
  *.enc)
    : "${BACKUP_KEY_FILE:?Set BACKUP_KEY_FILE to open an encrypted backup}"
    plain=$(mktemp)
    trap 'rm -f "$plain"' EXIT
    openssl enc -d -aes-256-cbc -pbkdf2 -pass "file:$BACKUP_KEY_FILE" -in "$file" -out "$plain"
    file=$plain ;;
esac
pg_restore --no-owner --exit-on-error --single-transaction --dbname="$RESTORE_URL" "$file"
echo restored
