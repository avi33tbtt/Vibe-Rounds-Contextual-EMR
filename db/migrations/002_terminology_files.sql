alter table concept_source
  add column release text,
  add column file_name text,
  add column sha256 text,
  add column concept_count integer not null default 0,
  add column link_count integer not null default 0,
  add column skipped_count integer not null default 0;

-- parent links from releases that have a hierarchy
create table concept_link (
  source_id   integer not null references concept_source (id) on delete cascade,
  system      text not null,
  child_code  text not null,
  parent_code text not null,
  primary key (source_id, system, child_code, parent_code)
);

create index concept_link_parent_idx on concept_link (system, parent_code);
