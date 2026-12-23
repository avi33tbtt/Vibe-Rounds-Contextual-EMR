create table imaging_report (
  id            serial primary key,
  order_id      integer not null references clinical_order (id),
  report        text not null,
  attachment_id integer references attachment (id),
  written_by    integer not null references app_user (id),
  written_at    timestamptz not null default now(),
  verified_by   integer references app_user (id),
  verified_at   timestamptz,
  replaced_at   timestamptz
);
-- a corrected report replaces the draft; the earlier text stays
create unique index imaging_report_current_idx on imaging_report (order_id) where replaced_at is null;
