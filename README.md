# Vibe Rounds Contextual EMR

**Demo data only. Not yet for clinical use.** Early build: terminology, sign-in, patients, clinical records and form import.

A complete EMR (front desk to billing) with contextual entry forms, a patient PHR app, and a feed to the Vibe Rounds analytics apps.

- [Plan](PLAN.md)
- [Deploy, back up and restore](docs/deploy.md)
- [Patient API](docs/patient-api.md)
- [Security](docs/security.md) and [limits](docs/limits.md)

## Run

Needs Node 22 and PostgreSQL 16.

```sh
npm ci
createdb emr
export DATABASE_URL=postgres://USER:PASSWORD@localhost:5432/emr
npm run load:demo   # creates the tables and loads the demo codes
# optional, real files you hold a licence for (put them in terminology-files/ or EMR_TERMINOLOGY_DIR):
# npm run load:file -- --file Loinc.csv --type loinc --release 2.x --licence "..."
# optional online suggestions from public test servers (sends the typed search text): export EMR_ONLINE_TERMINOLOGY=on
EMR_PASSWORD='choose-10-or-more' npm run create:user -- admin admin   # roles: admin, doctor, nurse, frontdesk
# or, for a ready demo in an empty database: EMR_PASSWORD='choose-10-or-more' npm run seed:demo
npm run dev         # API on :3000, web on http://localhost:5173
```

## Check

`npm run lint` and `npm test`. Database tests are skipped unless `TEST_DATABASE_URL` is set; they create and drop
their own schema, but use a database you can spare.
