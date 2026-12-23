#!/bin/sh
# Writes one dump of the whole database. It holds patient data: keep it encrypted and off this machine.
# Usage: DATABASE_URL=... tools/backup.sh [folder]
set -eu
: "${DATABASE_URL:?Set DATABASE_URL}"
dir=${1:-backups}
umask 077
mkdir -p "$dir"
file="$dir/emr-$(date -u +%Y%m%dT%H%M%SZ).dump"
pg_dump --format=custom --no-owner --file="$file.part" "$DATABASE_URL"
mv "$file.part" "$file"
echo "$file"
