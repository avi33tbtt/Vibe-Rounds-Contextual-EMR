-- opened when a critical value is entered; only an acknowledgement closes it
create table critical_alert (
  id              serial primary key,
  result_id       integer not null unique references order_result (id),
  opened_at       timestamptz not null default now(),
  acknowledged_by integer references app_user (id),
  acknowledged_at timestamptz,
  action_taken    text,
  check ((acknowledged_by is null) = (acknowledged_at is null) and (acknowledged_by is null) = (action_taken is null))
);

create function critical_alert_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and old.acknowledged_at is null and new.result_id = old.result_id and new.opened_at = old.opened_at then
    return new;
  end if;
  raise exception 'a critical alert cannot be changed or removed';
end $$;
create trigger critical_alert_no_change before update or delete on critical_alert
  for each row execute function critical_alert_guard();
