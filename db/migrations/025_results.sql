-- a lab result as entered. It reaches the patient's observations only when verified.
create table order_result (
  id           serial primary key,
  order_id     integer not null references clinical_order (id),
  value        numeric,
  value_text   text,
  unit         text,
  low          numeric,
  high         numeric,
  critical_low numeric,
  critical_high numeric,
  flag         text check (flag in ('normal', 'low', 'high', 'critical-low', 'critical-high')),
  range_source text,
  entered_by   integer not null references app_user (id),
  entered_at   timestamptz not null default now(),
  verified_by  integer references app_user (id),
  verified_at  timestamptz,
  rejected_by  integer references app_user (id),
  rejected_at  timestamptz,
  observation_id text,
  check ((value is null) <> (value_text is null))
);
-- one result in force per order; a sent-back one stays as history
create unique index order_result_current_idx on order_result (order_id) where rejected_at is null;
