-- mfa_secret is encrypted with EMR_DATA_KEY; mfa_step is the last time step used, so a code works once
alter table app_user add column mfa_secret text;
alter table app_user add column mfa_on boolean not null default false;
alter table app_user add column mfa_step bigint not null default 0;
alter table session add column last_seen timestamptz not null default now();
