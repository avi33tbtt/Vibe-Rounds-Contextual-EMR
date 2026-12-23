#!/bin/sh
# Backs up, then pulls, installs, builds and migrates. A failed step puts the old code back.
# Usage: DATABASE_URL=... tools/upgrade.sh backup-folder ; then restart the service
set -eu
: "${DATABASE_URL:?Set DATABASE_URL}"
dir=${1:?Give the backup folder}
cd "$(dirname "$0")/.."
git diff --quiet HEAD || { echo "There are local changes. Nothing was changed." >&2; exit 1; }
old=$(git rev-parse HEAD)
tools/backup.sh "$dir"

build() { npm ci && npm run build -w @emr/web; }
# migrations are one transaction, so a failed run leaves the database as it was
if git pull --ff-only && build && npm run migrate; then
  echo "upgraded from $old. Restart the service."
else
  echo "upgrade failed, going back to $old" >&2
  git reset --hard -q "$old"
  build
  echo "old version restored; the backup is in $dir" >&2
  exit 1
fi
