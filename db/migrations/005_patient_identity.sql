-- names and phone numbers stay out of the clinical tables, which feed the analytics apps
create sequence patient_mrn start 1001;

create table patient_identity (
  patient_id text primary key,
  mrn        text not null unique default 'MRN' || nextval('patient_mrn'),
  name       text not null,
  phone      text,
  created_at timestamptz not null default now()
);
