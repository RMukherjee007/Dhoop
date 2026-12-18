-- Fixed-size rolling snapshot. Public visitors can read only the latest day.
create table public.campus_air (
  id integer primary key check (id = 1),
  refreshed timestamptz not null default now(),
  stations jsonb not null check (jsonb_typeof(stations) = 'array')
);
alter table public.campus_air enable row level security;
revoke all on public.campus_air from public, anon, authenticated;
grant select on public.campus_air to anon, authenticated;
create policy recent_air on public.campus_air for select to anon, authenticated
  using (refreshed >= now() - interval '24 hours');

-- The independent writer credential lives only in the collector's secret store.
create function public.refresh_campus_air(writer text, readings jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(writer, 'UTF8')), 'hex')
    is distinct from '2ea9db6155203f733b2a4288efd02b190f9e77c49579d9dcfd0df8159b3ce42e' then
    raise insufficient_privilege using message = 'Invalid writer';
  end if;
  if readings is null or jsonb_typeof(readings) <> 'array' or jsonb_array_length(readings) > 128
     or octet_length(readings::text)>1000000 then
    raise exception 'Invalid snapshot';
  end if;
  insert into public.campus_air(id,stations,refreshed) values(1,readings,now())
    on conflict(id) do update set stations=excluded.stations, refreshed=excluded.refreshed;
  return true;
end;
$$;
revoke all on function public.refresh_campus_air(text,jsonb) from public,anon,authenticated;
