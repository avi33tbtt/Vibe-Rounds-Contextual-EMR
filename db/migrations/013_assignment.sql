create table assignment (
  id                 serial primary key,
  patient_id         text not null,
  form_definition_id integer not null references form_definition (id),
  field_id           text not null,
  frequency          text not null check (frequency in ('once', 'daily', 'weekly', 'monthly')),
  start_date         date not null,
  end_date           date,
  stopped_at         timestamptz,
  created_by         integer not null references app_user (id),
  stopped_by         integer references app_user (id),
  created_at         timestamptz not null default now()
);
create index assignment_patient_idx on assignment (patient_id);
-- one running assignment per field
create unique index assignment_running_idx on assignment (patient_id, form_definition_id, field_id) where stopped_at is null;
