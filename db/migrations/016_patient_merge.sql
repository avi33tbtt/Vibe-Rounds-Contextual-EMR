alter table patient_identity add column merged_into text references patient_identity (patient_id);

-- moved names every row that changed owner, so a merge can be taken back exactly
create table patient_merge (
  id          serial primary key,
  source_id   text not null references patient_identity (patient_id),
  target_id   text not null references patient_identity (patient_id),
  reason      text not null,
  moved       jsonb not null,
  merged_by   integer not null references app_user (id),
  merged_at   timestamptz not null default now(),
  undone_by   integer references app_user (id),
  undone_at   timestamptz
);

-- filled forms stay unchangeable, except that a merge may move one to another patient
drop trigger form_response_no_change on form_response;
create function form_response_guard() returns trigger language plpgsql as $$
begin
  if current_setting('emr.merge', true) = 'on' and to_jsonb(new) - 'patient_id' = to_jsonb(old) - 'patient_id' then
    return new;
  end if;
  raise exception 'form responses cannot be changed';
end $$;
create trigger form_response_no_update before update on form_response
  for each row execute function form_response_guard();
create trigger form_response_no_change before delete or truncate on form_response
  for each statement execute function form_response_is_append_only();
