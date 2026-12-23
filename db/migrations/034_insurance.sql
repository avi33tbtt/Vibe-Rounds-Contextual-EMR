create table insurer (
  id   serial primary key,
  name text not null unique
);
create table policy (
  id            serial primary key,
  patient_id    text not null,
  insurer_id    integer not null references insurer (id),
  member_number text not null,
  valid_from    date not null,
  valid_to      date not null check (valid_to >= valid_from)
);
create index policy_patient_idx on policy (patient_id);
-- the claim as sent. It is kept as written even if the record changes later.
create table claim (
  id           serial primary key,
  invoice_id   integer not null references invoice (id),
  policy_id    integer not null references policy (id),
  format       text not null,
  content      jsonb not null,
  created_by   integer not null references app_user (id),
  created_at   timestamptz not null default now(),
  cancelled_at timestamptz,
  cancelled_by integer references app_user (id)
);
create unique index claim_live_idx on claim (invoice_id) where cancelled_at is null;
create trigger claim_no_delete before delete on claim for each row execute function money_is_kept();
