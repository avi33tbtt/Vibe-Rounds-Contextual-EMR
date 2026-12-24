# Deploy, back up, restore

One facility per install, on a local server. **Demo data only** until E16 passes.

Needs Node 22, PostgreSQL 16 (server and client tools) and an HTTPS reverse proxy.

## Install

```sh
git clone <this repo> emr && cd emr
npm ci
npm run build -w @emr/web
export DATABASE_URL=postgres://USER:PASSWORD@localhost:5432/emr   # an empty database
export EMR_WEB_DIR="$PWD/apps/web/dist"
export EMR_SECURE_COOKIE=on                                       # sign-in cookie over HTTPS only
EMR_PASSWORD='choose-10-or-more' npm run create:user -- admin admin
export EMR_FACILITY_NAME="Clinic name"                           # printed on patient ID cards
npm run start -w @emr/api                                         # listens on 127.0.0.1:3000
```

For a demo, use `npm run seed:demo` in place of `create:user` (see the README).

- Keep the API on 127.0.0.1 and put the HTTPS proxy in front of it. `HOST` and `PORT` change where it listens.
- Keep the variables in a file only the service account can read, never in the repo. Run it under a service
  manager that restarts it.

## Hosting behind a TLS proxy (Render)

On Render (`RENDER=true`), or with `EMR_BEHIND_PROXY=on`, the API listens on 0.0.0.0 over HTTP, sends the sign-in
cookie over HTTPS only and serves `apps/web/dist`. Use it only where nothing but the HTTPS proxy can reach the port.
Set `DATABASE_URL`, and `EMR_PASSWORD` for the demo seed. **Demo data only.**

## Upgrade

```sh
tools/upgrade.sh /path/to/backups   # then restart the service
```

It backs up, pulls, installs, builds and applies migrations. If any step fails it puts the old code back and
rebuilds it. Migrations run in one transaction, so a failed one leaves the database as it was. There are no down
migrations: to undo an upgrade that succeeded, restore the backup into an empty database and run the old version.

## Slow or lost network, and load

A save that gets no answer in 20 seconds shows an error and keeps what was typed. Saving again is safe: the server
does it once (for a day, unless the page was reloaded). There is no offline entry.

`node tools/load-run.js 1000 30` on a demo install: on 2026-12-23, one machine, 1000 registrations by 30 callers
took 4.6 s, none failed or lost, 95th percentile 201 ms. This is not a test of the real server or network.

## Monitor

- Have a monitor call `/api/health` every minute. It answers 503 when the database is down; no answer means the
  server is down, which only an outside monitor can tell.
- Set `EMR_ALERT_URL` to a webhook. Server errors and failed backups are posted there, without patient data.

## Back up

```sh
tools/backup.sh /path/to/backups
```

The dump is the whole database, including password hashes and the key behind export pseudonyms. Set
`BACKUP_KEY_FILE` (a file holding a long random passphrase, also kept off the server) to encrypt it, copy it off
the machine and limit who can read it.

For automatic backups set `EMR_BACKUP_DIR`. The running server then takes one whenever the newest is older than
`EMR_BACKUP_HOURS` (default 24) and keeps the last `EMR_BACKUP_KEEP` (default 14). Up to that many hours of work
can be lost. Nothing copies the files off the machine; arrange that separately.

## Restore

```sh
createdb emr_restored
RESTORE_URL=postgres://USER:PASSWORD@localhost:5432/emr_restored tools/restore.sh /path/to/emr-<time>.dump
```

Then start the API with `DATABASE_URL` set to the restored database, sign in and open a patient. Anything
entered after the backup is lost.

## Restore drill

```sh
DRILL_ADMIN_URL=postgres://USER:PASSWORD@localhost:5432/postgres tools/restore-drill.sh /path/to/backups
```

It restores the newest backup into a scratch database, prints the restore time, the age of the backup and any
table whose row count differs, then drops the copy. Run it monthly and write the result below.

## Restore drill record

2026-12-23: encrypted backup of the 3-patient demo database, restored in about 0.3 s on one machine. All row
counts matched; a row added after the backup was reported as lost, as expected. Says nothing about large data or
another machine.

2026-12-23: a demo database was dumped and restored into an empty database on one machine (PostgreSQL 16).
Row counts of every table matched, the API started on the copy, a doctor signed in and opened a patient, and a
second restore into the now full database was refused. Not tried: another machine, large data, the HTTPS proxy.
