create table facility (
  id   integer primary key default 1 check (id = 1),
  name text not null
);
create table department (
  id     serial primary key,
  name   text not null unique,
  active boolean not null default true
);
-- a module is on unless it is listed here
create table module_off (module text primary key);
alter table app_user add column department_id integer references department (id);
