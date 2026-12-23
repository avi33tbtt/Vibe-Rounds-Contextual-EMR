-- times are clinic wall-clock time; weekday 0 is Sunday
create table doctor_schedule (
  id           serial primary key,
  doctor_id    integer not null references app_user (id),
  weekday      integer not null check (weekday between 0 and 6),
  start_time   time not null,
  end_time     time not null,
  slot_minutes integer not null check (slot_minutes between 5 and 120),
  check (end_time > start_time),
  unique (doctor_id, weekday, start_time)
);

create table appointment (
  id           serial primary key,
  patient_id   text not null,
  doctor_id    integer not null references app_user (id),
  starts_at    timestamp not null,
  minutes      integer not null,
  status       text not null default 'booked' check (status in ('booked', 'cancelled')),
  created_by   integer not null references app_user (id),
  created_at   timestamptz not null default now(),
  cancelled_by integer references app_user (id),
  cancelled_at timestamptz
);
create index appointment_doctor_idx on appointment (doctor_id, starts_at);
create index appointment_patient_idx on appointment (patient_id);
