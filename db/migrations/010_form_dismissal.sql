-- a form offer someone turned down for this patient; the form can still be chosen by hand
create table form_dismissal (
  patient_id   text not null,
  form_id      text not null,
  dismissed_by integer not null references app_user (id),
  dismissed_at timestamptz not null default now(),
  primary key (patient_id, form_id)
);
