-- one row per value a patient sent; the id is chosen by the sending app, so a repeat is recognised
create table patient_entry (
  patient_id     text not null,
  entry_id       text not null,
  assignment_id  integer not null references assignment (id),
  channel        text not null check (channel in ('phr', 'cip')),
  sent           jsonb not null,
  value          jsonb not null,
  unit           text,
  record_kind    text,
  record_id      text,
  flags          jsonb not null default '[]',
  effective_date timestamp not null,
  created_at     timestamptz not null default now(),
  primary key (patient_id, entry_id)
);
create index patient_entry_record_idx on patient_entry (record_id);
