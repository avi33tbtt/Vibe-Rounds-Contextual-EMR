-- what was entered, tied to the exact form version used; append only
create table form_response (
  id                 text primary key,
  form_definition_id integer not null references form_definition (id),
  patient_id         text not null,
  encounter_id       text,
  answers            jsonb not null,
  units              jsonb not null,
  records            jsonb not null,
  flags              jsonb not null default '[]',
  effective_date     timestamp not null,
  created_by         integer not null references app_user (id),
  created_at         timestamptz not null default now()
);
create index form_response_patient_idx on form_response (patient_id);

create function form_response_is_append_only() returns trigger language plpgsql as $$
begin
  raise exception 'form responses cannot be changed';
end $$;

create trigger form_response_no_change before update or delete or truncate on form_response
  for each statement execute function form_response_is_append_only();
