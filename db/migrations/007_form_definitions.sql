-- one row per imported version; rows are never changed, so old responses keep their form
create table form_definition (
  id          serial primary key,
  form_id     text not null,
  version     text not null,
  status      text not null,
  title       text not null,
  checksum    text not null,
  body        text not null,
  imported_by integer references app_user (id),
  imported_at timestamptz not null default now(),
  unique (form_id, version)
);
