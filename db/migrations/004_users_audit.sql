create table app_user (
  id            serial primary key,
  username      text not null unique,
  password_hash text not null,
  role          text not null check (role in ('admin', 'doctor', 'nurse', 'frontdesk')),
  active        boolean not null default true,
  failed_count  integer not null default 0,
  locked_until  timestamptz,
  created_at    timestamptz not null default now()
);

create table session (
  token_hash text primary key,
  user_id    integer not null references app_user (id) on delete cascade,
  expires_at timestamptz not null
);

-- append only: rows are never changed or deleted
create table audit_log (
  id       bigserial primary key,
  at       timestamptz not null default now(),
  user_id  integer references app_user (id),
  username text,
  action   text not null,
  detail   jsonb
);

create function audit_log_is_append_only() returns trigger language plpgsql as $$
begin
  raise exception 'the audit log cannot be changed';
end $$;

create trigger audit_log_no_change before update or delete or truncate on audit_log
  for each statement execute function audit_log_is_append_only();
