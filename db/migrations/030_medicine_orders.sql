create table med_order (
  id           serial primary key,
  admission_id integer not null references admission (id),
  record_id    text not null,
  item         jsonb not null,
  checks       jsonb not null,
  ordered_by   integer not null references app_user (id),
  ordered_at   timestamptz not null default now(),
  stopped_by   integer references app_user (id),
  stopped_at   timestamptz,
  stop_reason  text
);
create index med_order_admission_idx on med_order (admission_id);

-- what happened to each dose. A dose not given always says why.
create table administration (
  id           serial primary key,
  med_order_id integer not null references med_order (id),
  outcome      text not null check (outcome in ('given', 'missed', 'held')),
  reason       text,
  at           timestamptz not null default now(),
  recorded_by  integer not null references app_user (id),
  check (outcome = 'given' or length(trim(coalesce(reason, ''))) > 0)
);
create index administration_order_idx on administration (med_order_id);

create function administration_is_append_only() returns trigger language plpgsql as $$
begin
  raise exception 'the administration record cannot be changed';
end $$;
create trigger administration_no_change before update or delete or truncate on administration
  for each statement execute function administration_is_append_only();
