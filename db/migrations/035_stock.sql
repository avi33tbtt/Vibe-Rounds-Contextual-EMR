create table stock_batch (
  id        serial primary key,
  medicine  text not null,
  system    text,
  code      text,
  batch_no  text not null,
  expiry    date not null,
  remaining integer not null check (remaining >= 0),
  unique (medicine, batch_no)
);
-- every change of stock. The history is never edited.
create table stock_movement (
  id              serial primary key,
  batch_id        integer not null references stock_batch (id),
  delta           integer not null check (delta <> 0),
  kind            text not null check (kind in ('receive', 'dispense', 'adjust')),
  prescription_id integer references prescription (id),
  line            integer,
  reason          text,
  user_id         integer not null references app_user (id),
  at              timestamptz not null default now()
);
create index stock_movement_rx_idx on stock_movement (prescription_id);
create function stock_history_is_kept() returns trigger language plpgsql as $$
begin
  raise exception 'stock history cannot be changed';
end $$;
create trigger stock_movement_kept before update or delete or truncate on stock_movement
  for each statement execute function stock_history_is_kept();
