alter table patient_identity add column address text;
-- true when only an age was known: the birth year is then a guess
alter table patient_identity add column birth_estimated boolean not null default false;
