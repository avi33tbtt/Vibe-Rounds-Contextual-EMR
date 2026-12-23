-- one price per thing that can be ordered. No prices are shipped.
create table price_item (
  id      serial primary key,
  name    text not null,
  system  text,
  code    text,
  price   numeric(12, 2) not null check (price >= 0),
  active  boolean not null default true
);
create unique index price_item_code_idx on price_item (system, code) where active and code is not null;
create unique index price_item_name_idx on price_item (lower(name)) where active;

-- order_id is unique: an order is never charged twice. A cancelled order's charge is marked void, not removed.
create table charge (
  id            serial primary key,
  patient_id    text not null,
  order_id      integer not null unique references clinical_order (id),
  price_item_id integer not null references price_item (id),
  description   text not null,
  amount        numeric(12, 2) not null,
  created_by    integer not null references app_user (id),
  created_at    timestamptz not null default now(),
  voided_at     timestamptz,
  void_reason   text
);
create index charge_patient_idx on charge (patient_id);

create function charge_is_kept() returns trigger language plpgsql as $$
begin
  raise exception 'a charge cannot be removed';
end $$;
create trigger charge_no_delete before delete or truncate on charge
  for each statement execute function charge_is_kept();
