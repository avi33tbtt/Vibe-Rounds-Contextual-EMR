-- walk-in tokens; numbers start again each day of the clinic
create table queue_token (
  id         serial primary key,
  day        date not null,
  number     integer not null,
  patient_id text not null,
  doctor_id  integer references app_user (id),
  status     text not null default 'waiting' check (status in ('waiting', 'with_doctor', 'done', 'left')),
  created_by integer not null references app_user (id),
  created_at timestamptz not null default now(),
  called_at  timestamptz,
  closed_at  timestamptz,
  unique (day, number)
);
create index queue_token_patient_idx on queue_token (patient_id);
