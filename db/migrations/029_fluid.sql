-- a wrong entry is struck out with a reason and stays visible
create table fluid_entry (
  id            serial primary key,
  admission_id  integer not null references admission (id),
  direction     text not null check (direction in ('in', 'out')),
  kind          text not null,
  ml            integer not null check (ml between 1 and 5000),
  at            timestamptz not null default now(),
  recorded_by   integer not null references app_user (id),
  struck_by     integer references app_user (id),
  struck_at     timestamptz,
  strike_reason text
);
create index fluid_entry_admission_idx on fluid_entry (admission_id, at);
