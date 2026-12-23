-- the written part of a visit; vitals, problems and medicines stay in the clinical tables
create table visit_note (
  id           serial primary key,
  encounter_id text not null unique references encounter (fhir_resource_id),
  patient_id   text not null,
  complaint    text not null default '',
  history      text not null default '',
  examination  text not null default '',
  plan         text not null default '',
  updated_by   integer not null references app_user (id),
  updated_at   timestamptz not null default now()
);
create index visit_note_patient_idx on visit_note (patient_id);
