-- one row per loaded source: the demo set now, file releases later
create table concept_source (
  id         serial primary key,
  name       text not null unique,
  kind       text not null check (kind in ('demo', 'file', 'data', 'server')),
  licence    text,
  loader     text not null,
  loaded_at  timestamptz not null default now()
);

create table concept (
  id         serial primary key,
  source_id  integer not null references concept_source (id) on delete cascade,
  system     text not null,
  code       text not null,
  display    text not null,
  category   text,
  unit       text,
  active     boolean not null default true,
  unique (source_id, system, code)
);

create index concept_code_idx on concept (system, code);

create table concept_synonym (
  concept_id integer not null references concept (id) on delete cascade,
  term       text not null,
  primary key (concept_id, term)
);
