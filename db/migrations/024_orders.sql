-- lab and imaging orders; every change of state is kept in order_event
create table clinical_order (
  id           serial primary key,
  patient_id   text not null,
  encounter_id text not null,
  category     text not null check (category in ('lab', 'imaging')),
  system       text,
  code         text,
  display      text not null,
  priority     text not null check (priority in ('routine', 'urgent')),
  note         text,
  status       text not null default 'ordered'
    check (status in ('ordered', 'collected', 'received', 'resulted', 'verified', 'cancelled')),
  ordered_by   integer not null references app_user (id),
  ordered_at   timestamptz not null default now()
);
create index clinical_order_patient_idx on clinical_order (patient_id);
create index clinical_order_status_idx on clinical_order (category, status);

create table order_event (
  id        bigserial primary key,
  order_id  integer not null references clinical_order (id),
  status    text not null,
  detail    text,
  user_id   integer not null references app_user (id),
  at        timestamptz not null default now()
);
create index order_event_order_idx on order_event (order_id);

create function order_event_is_append_only() returns trigger language plpgsql as $$
begin
  raise exception 'order history cannot be changed';
end $$;
create trigger order_event_no_change before update or delete or truncate on order_event
  for each statement execute function order_event_is_append_only();
