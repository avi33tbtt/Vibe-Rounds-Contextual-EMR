-- an area is allowed to a role unless it is listed here
create table role_deny (
  role text not null check (role in ('doctor', 'nurse', 'frontdesk')),
  area text not null,
  primary key (role, area)
);

create table emergency_access (
  id          serial primary key,
  user_id     integer not null references app_user (id),
  area        text not null,
  reason      text not null,
  at          timestamptz not null default now(),
  expires_at  timestamptz not null,
  reviewed_by integer references app_user (id),
  reviewed_at timestamptz,
  review_note text
);
