#!/bin/sh
# Writes one dump of the whole database. With BACKUP_KEY_FILE set the dump is encrypted (AES-256).
# Usage: DATABASE_URL=... [BACKUP_KEY_FILE=...] tools/backup.sh [folder]
set -eu
: "${DATABASE_URL:?Set DATABASE_URL}"
dir=${1:-backups}
umask 077
mkdir -p "$dir"
file="$dir/emr-$(date -u +%Y%m%dT%H%M%SZ).dump"
plain="$file.part"
sealed="$file.enc.part"
# no half-written or unencrypted file is left behind
trap 'rm -f "$plain" "$sealed"' EXIT
pg_dump --format=custom --no-owner --file="$plain" "$DATABASE_URL"
if [ -n "${BACKUP_KEY_FILE:-}" ]; then
  openssl enc -aes-256-cbc -pbkdf2 -salt -pass "file:$BACKUP_KEY_FILE" -in "$plain" -out "$sealed"
  file="$file.enc"
  mv "$sealed" "$file"
else
  mv "$plain" "$file"
fi
echo "$file"
