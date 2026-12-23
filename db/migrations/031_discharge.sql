-- a discharge and its summary are written once
create function admission_guard() returns trigger language plpgsql as $$
begin
  if current_setting('emr.merge', true) = 'on' and to_jsonb(new) - 'patient_id' = to_jsonb(old) - 'patient_id' then
    return new;
  end if;
  if old.discharged_at is null then
    return new;
  end if;
  raise exception 'a discharged admission cannot be changed';
end $$;
create trigger admission_no_change before update on admission
  for each row execute function admission_guard();
