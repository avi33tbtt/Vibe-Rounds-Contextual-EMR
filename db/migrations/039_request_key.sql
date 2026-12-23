-- the answer to a save, kept for a day so that sending it again does not save twice
create table request_key (
  key    text primary key,
  status integer,
  body   text,
  at     timestamptz not null default now()
);
