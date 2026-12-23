-- patient sign-in is separate from staff sign-in; only hashes of codes and tokens are stored
create table patient_invite (
  token_hash text primary key,
  patient_id text not null,
  expires_at timestamptz not null,
  used_at    timestamptz,
  created_by integer not null references app_user (id),
  created_at timestamptz not null default now()
);

create table patient_account (
  patient_id    text primary key,
  username      text not null unique,
  password_hash text not null,
  failed_count  integer not null default 0,
  locked_until  timestamptz,
  created_at    timestamptz not null default now()
);

create table patient_session (
  token_hash text primary key,
  patient_id text not null references patient_account (patient_id) on delete cascade,
  expires_at timestamptz not null
);
