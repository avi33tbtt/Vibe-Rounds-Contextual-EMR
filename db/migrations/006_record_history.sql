-- the row as it was before each correction; append only
create table record_history (
  id               bigserial primary key,
  kind             text not null,
  fhir_resource_id text not null,
  action           text not null check (action in ('correct', 'entered-in-error')),
  reason           text not null,
  old_row          jsonb not null,
  changed_by       integer not null references app_user (id),
  changed_at       timestamptz not null default now()
);

create index record_history_record_idx on record_history (kind, fhir_resource_id);

create function record_history_is_append_only() returns trigger language plpgsql as $$
begin
  raise exception 'record history cannot be changed';
end $$;

create trigger record_history_no_change before update or delete or truncate on record_history
  for each statement execute function record_history_is_append_only();
