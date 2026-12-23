-- an issued prescription is never edited: a wrong one is cancelled and a new one written
create table prescription (
  id            serial primary key,
  patient_id    text not null,
  encounter_id  text references encounter (fhir_resource_id),
  items         jsonb not null,
  prescribed_by integer not null references app_user (id),
  issued_at     timestamptz not null default now(),
  cancelled_by  integer references app_user (id),
  cancelled_at  timestamptz,
  cancel_reason text
);
create index prescription_patient_idx on prescription (patient_id);

create function prescription_guard() returns trigger language plpgsql as $$
begin
  if current_setting('emr.merge', true) = 'on' and to_jsonb(new) - 'patient_id' = to_jsonb(old) - 'patient_id' then
    return new;
  end if;
  if old.cancelled_at is null
     and to_jsonb(new) - '{cancelled_by,cancelled_at,cancel_reason}'::text[] = to_jsonb(old) - '{cancelled_by,cancelled_at,cancel_reason}'::text[] then
    return new;
  end if;
  raise exception 'an issued prescription cannot be changed';
end $$;
create trigger prescription_no_update before update on prescription
  for each row execute function prescription_guard();

create function prescription_is_kept() returns trigger language plpgsql as $$
begin
  raise exception 'an issued prescription cannot be removed';
end $$;
create trigger prescription_no_delete before delete or truncate on prescription
  for each statement execute function prescription_is_kept();
