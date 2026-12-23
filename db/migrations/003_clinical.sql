-- Same column shape as the analytics apps (Case app FHIR_TABLES), so export needs no mapping of columns.

create table patient (
  id serial primary key,
  fhir_resource_id varchar(255) unique not null,
  fhir_resource_type varchar(50) not null default 'Patient',
  patient_id varchar(255) not null,
  gender varchar(50),
  birth_date date,
  address jsonb,
  json_content jsonb,
  imported_at timestamp default now(),
  ingestion_batch_id varchar(255)
);
create index patient_patient_id_idx on patient (patient_id);

create table encounter (
  id serial primary key,
  fhir_resource_id varchar(255) unique not null,
  fhir_resource_type varchar(50) not null default 'Encounter',
  patient_id varchar(255) not null,
  encounter_type varchar(50),
  start_date timestamp,
  end_date timestamp,
  json_content jsonb,
  imported_at timestamp default now(),
  ingestion_batch_id varchar(255)
);
create index encounter_patient_id_idx on encounter (patient_id);

create table observation (
  id serial primary key,
  fhir_resource_id varchar(255) unique not null,
  fhir_resource_type varchar(50) not null default 'Observation',
  patient_id varchar(255) not null,
  code varchar(50),
  code_system varchar(255),
  value numeric,
  unit varchar(50),
  effective_date timestamp,
  json_content jsonb,
  imported_at timestamp default now(),
  ingestion_batch_id varchar(255)
);
create index observation_patient_id_idx on observation (patient_id);
create index observation_code_idx on observation (code);

create table diagnosis (
  id serial primary key,
  fhir_resource_id varchar(255) unique not null,
  fhir_resource_type varchar(50) not null default 'Condition',
  patient_id varchar(255) not null,
  code varchar(50),
  code_system varchar(255),
  onset_date date,
  json_content jsonb,
  imported_at timestamp default now(),
  ingestion_batch_id varchar(255)
);
create index diagnosis_patient_id_idx on diagnosis (patient_id);
create index diagnosis_code_idx on diagnosis (code);

create table procedure (
  id serial primary key,
  fhir_resource_id varchar(255) unique not null,
  fhir_resource_type varchar(50) not null default 'Procedure',
  patient_id varchar(255) not null,
  code varchar(50),
  performed_date timestamp,
  json_content jsonb,
  imported_at timestamp default now(),
  ingestion_batch_id varchar(255)
);
create index procedure_patient_id_idx on procedure (patient_id);

create table immunization (
  id serial primary key,
  fhir_resource_id varchar(255) unique not null,
  fhir_resource_type varchar(50) not null default 'Immunization',
  patient_id varchar(255) not null,
  vaccine_code varchar(50),
  occurrence_date timestamp,
  json_content jsonb,
  imported_at timestamp default now(),
  ingestion_batch_id varchar(255)
);
create index immunization_patient_id_idx on immunization (patient_id);

create table medication (
  id serial primary key,
  fhir_resource_id varchar(255) unique not null,
  fhir_resource_type varchar(50) not null default 'MedicationStatement',
  patient_id varchar(255) not null,
  medication_code varchar(50),
  prescribed_date timestamp,
  json_content jsonb,
  imported_at timestamp default now(),
  ingestion_batch_id varchar(255)
);
create index medication_patient_id_idx on medication (patient_id);

create table allergy (
  id serial primary key,
  fhir_resource_id varchar(255) unique not null,
  fhir_resource_type varchar(50) not null default 'AllergyIntolerance',
  patient_id varchar(255) not null,
  substance varchar(255),
  reaction varchar(255),
  severity varchar(50),
  json_content jsonb,
  imported_at timestamp default now(),
  ingestion_batch_id varchar(255)
);
create index allergy_patient_id_idx on allergy (patient_id);
