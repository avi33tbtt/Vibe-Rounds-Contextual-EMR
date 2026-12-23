-- every signed text is kept; an amendment adds a version and never rewrites one
alter table visit_note add column signed_version integer not null default 0;

create table visit_note_version (
  id           serial primary key,
  encounter_id text not null references visit_note (encounter_id),
  version      integer not null check (version > 0),
  content      jsonb not null,
  reason       text,
  signed_by    integer not null references app_user (id),
  signed_at    timestamptz not null default now(),
  unique (encounter_id, version),
  check (version = 1 or reason is not null)
);

create function visit_note_version_is_append_only() returns trigger language plpgsql as $$
begin
  raise exception 'signed visit versions cannot be changed';
end $$;
create trigger visit_note_version_no_change before update or delete or truncate on visit_note_version
  for each statement execute function visit_note_version_is_append_only();

create table visit_template (
  id          serial primary key,
  name        text not null unique,
  complaint   text not null default '',
  history     text not null default '',
  examination text not null default '',
  plan        text not null default '',
  created_by  integer not null references app_user (id)
);
