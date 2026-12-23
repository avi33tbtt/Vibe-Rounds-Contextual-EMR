-- files live in the database, so the same permission checks, backup and merge cover them
create table attachment (
  id            serial primary key,
  patient_id    text not null,
  name          text not null,
  media_type    text not null,
  content       bytea not null,
  uploaded_by   integer not null references app_user (id),
  uploaded_at   timestamptz not null default now(),
  removed_by    integer references app_user (id),
  removed_at    timestamptz,
  remove_reason text
);
create index attachment_patient_idx on attachment (patient_id);

-- a referral or certificate as written; a wrong one is cancelled and written again
create table letter (
  id            serial primary key,
  patient_id    text not null,
  kind          text not null check (kind in ('referral', 'certificate')),
  content       jsonb not null,
  written_by    integer not null references app_user (id),
  written_at    timestamptz not null default now(),
  cancelled_by  integer references app_user (id),
  cancelled_at  timestamptz,
  cancel_reason text
);
create index letter_patient_idx on letter (patient_id);

create function letter_guard() returns trigger language plpgsql as $$
begin
  if current_setting('emr.merge', true) = 'on' and to_jsonb(new) - 'patient_id' = to_jsonb(old) - 'patient_id' then
    return new;
  end if;
  if old.cancelled_at is null
     and to_jsonb(new) - '{cancelled_by,cancelled_at,cancel_reason}'::text[] = to_jsonb(old) - '{cancelled_by,cancelled_at,cancel_reason}'::text[] then
    return new;
  end if;
  raise exception 'a written letter cannot be changed';
end $$;
create trigger letter_no_update before update on letter for each row execute function letter_guard();
