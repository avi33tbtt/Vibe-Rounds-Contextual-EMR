-- secret behind the pseudonymous ids of exports; it never leaves the EMR
create table export_key (
  one boolean primary key default true check (one),
  key text not null
);
insert into export_key (key) values (gen_random_uuid()::text || gen_random_uuid()::text);
