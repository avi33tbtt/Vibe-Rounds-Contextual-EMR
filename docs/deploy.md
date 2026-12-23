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

## Upgrade

Back up, `git pull`, `npm ci`, build the web app, restart. New migrations run at start. There are no down
migrations: to go back, restore the backup into an empty database and run the old version.

## Back up

```sh
tools/backup.sh /path/to/backups
```

The dump is the whole database, including password hashes and the key behind export pseudonyms. Encrypt it,
copy it off the machine and limit who can read it. Schedule it daily; automatic backups are E15.3.

## Restore

```sh
createdb emr_restored
RESTORE_URL=postgres://USER:PASSWORD@localhost:5432/emr_restored tools/restore.sh /path/to/emr-<time>.dump
```

Then start the API with `DATABASE_URL` set to the restored database, sign in and open a patient. Anything
entered after the backup is lost.

## Restore drill record

2026-12-23: a demo database was dumped and restored into an empty database on one machine (PostgreSQL 16).
Row counts of every table matched, the API started on the copy, a doctor signed in and opened a patient, and a
second restore into the now full database was refused. Not tried: another machine, large data, the HTTPS proxy.
