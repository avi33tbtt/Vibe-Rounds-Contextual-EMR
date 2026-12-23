-- verified Marketplace forms kept locally, so patient codes are matched here; being listed does not install a form
create table marketplace_form (
  form_id  text not null,
  version  text not null,
  title    text not null,
  contexts jsonb not null,
  checksum text not null,
  body     text not null,
  fetched_at timestamptz not null default now(),
  primary key (form_id, version)
);
