-- invoices and payments are never deleted or edited. A wrong invoice is cancelled, money is returned by a refund.
create table invoice (
  id            serial primary key,
  patient_id    text not null,
  lines         jsonb not null,
  total         numeric(12, 2) not null check (total >= 0),
  created_by    integer not null references app_user (id),
  created_at    timestamptz not null default now(),
  cancelled_by  integer references app_user (id),
  cancelled_at  timestamptz,
  cancel_reason text
);
create index invoice_patient_idx on invoice (patient_id);
alter table charge add column invoice_id integer references invoice (id);

create table day_close (
  id           serial primary key,
  expected     jsonb not null,
  counted_cash numeric(12, 2) not null,
  difference   numeric(12, 2) not null,
  note         text,
  closed_by    integer not null references app_user (id),
  closed_at    timestamptz not null default now()
);

create table payment (
  id           serial primary key,
  invoice_id   integer not null references invoice (id),
  kind         text not null check (kind in ('payment', 'refund')),
  method       text not null check (method in ('cash', 'card', 'transfer', 'insurance')),
  amount       numeric(12, 2) not null check (amount > 0),
  reason       text,
  recorded_by  integer not null references app_user (id),
  recorded_at  timestamptz not null default now(),
  day_close_id integer references day_close (id),
  check (kind = 'payment' or length(trim(coalesce(reason, ''))) > 0)
);
create index payment_invoice_idx on payment (invoice_id);

create function money_is_kept() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and tg_table_name = 'payment' then
    if old.day_close_id is null and to_jsonb(new) - 'day_close_id' = to_jsonb(old) - 'day_close_id' then return new; end if;
  elsif tg_op = 'UPDATE' and tg_table_name = 'invoice' then
    if current_setting('emr.merge', true) = 'on' and to_jsonb(new) - 'patient_id' = to_jsonb(old) - 'patient_id' then return new; end if;
    if old.cancelled_at is null
       and to_jsonb(new) - '{cancelled_by,cancelled_at,cancel_reason}'::text[] = to_jsonb(old) - '{cancelled_by,cancelled_at,cancel_reason}'::text[] then return new; end if;
  end if;
  raise exception 'money records cannot be changed or removed';
end $$;
create trigger invoice_kept before update or delete on invoice for each row execute function money_is_kept();
create trigger payment_kept before update or delete on payment for each row execute function money_is_kept();
create trigger day_close_kept before update or delete on day_close for each row execute function money_is_kept();
