create table ward (
  id   serial primary key,
  name text not null unique
);
create table bed (
  id      serial primary key,
  ward_id integer not null references ward (id),
  label   text not null,
  unique (ward_id, label)
);
create table admission (
  id            serial primary key,
  patient_id    text not null,
  encounter_id  text not null,
  bed_id        integer not null references bed (id),
  reason        text not null,
  admitted_by   integer not null references app_user (id),
  admitted_at   timestamptz not null default now(),
  discharged_by integer references app_user (id),
  discharged_at timestamptz,
  summary       jsonb
);
-- the database, not the screen, keeps one patient to a bed and one bed to a patient
create unique index admission_bed_taken on admission (bed_id) where discharged_at is null;
create unique index admission_patient_in on admission (patient_id) where discharged_at is null;

create table bed_move (
  id           serial primary key,
  admission_id integer not null references admission (id),
  bed_id       integer not null references bed (id),
  reason       text,
  user_id      integer not null references app_user (id),
  at           timestamptz not null default now()
);
