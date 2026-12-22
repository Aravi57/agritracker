-- Labour register, part-paid sales and photos. New columns are nullable so older backups still restore.
create table public.at_workers (
  id uuid primary key,
  farm_id uuid not null references public.at_farms on delete cascade,
  name text not null check (length(name) between 1 and 80),
  daily_wage numeric(10,2) not null check (daily_wage > 0),
  notes text,
  by_name text, created_at timestamptz not null default now(),
  unique (farm_id, id)
);

-- One record per worker per day, so two phones cannot count the same day twice.
create table public.at_work (
  id uuid primary key,
  farm_id uuid not null,
  worker_id uuid not null,
  on_date date not null,
  days numeric(3,1) not null check (days > 0 and days <= 3),
  wage numeric(10,2) not null check (wage > 0),
  notes text,
  by_name text, created_at timestamptz not null default now(),
  unique (farm_id, worker_id, on_date),
  foreign key (farm_id, worker_id) references public.at_workers (farm_id, id) on delete cascade
);

alter table public.at_money
  add column worker_id uuid,
  add column received numeric(12,2),  -- null means paid in full
  add column pay_due date,
  add constraint at_money_received_ok check (received >= 0 and received <= amount),
  add constraint at_money_farm_id_key unique (farm_id, id),
  add constraint at_money_worker_fk foreign key (farm_id, worker_id)
    references public.at_workers (farm_id, id) on delete set null (worker_id);
create index on public.at_money (farm_id, worker_id);

create table public.at_photos (
  id uuid primary key,
  farm_id uuid not null references public.at_farms on delete cascade,
  plot_id uuid, money_id uuid, animal_id uuid,
  data bytea not null,
  by_name text, created_at timestamptz not null default now(),
  check (num_nonnulls(plot_id, money_id, animal_id) = 1),
  foreign key (farm_id, plot_id) references public.at_plots (farm_id, id) on delete cascade,
  foreign key (farm_id, money_id) references public.at_money (farm_id, id) on delete cascade,
  foreign key (farm_id, animal_id) references public.at_animals (farm_id, id) on delete cascade
);
alter table public.at_photos alter column data set storage external; -- JPEG is already compressed
create index on public.at_photos (farm_id, plot_id);
create index on public.at_photos (farm_id, money_id);
create index on public.at_photos (farm_id, animal_id);

do $$
declare t text;
begin
  foreach t in array array['at_workers','at_work','at_photos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

create or replace function public.at_load(p_key text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_farm uuid := public.at_farm_id(p_key);
  v_out jsonb;
  v_rows jsonb;
  t text;
begin
  select jsonb_build_object('farm', jsonb_build_object('name', name)) into v_out
    from public.at_farms where id = v_farm;
  foreach t in array array['crops','plots','plantings','harvests','workers','work','money','tasks',
    'animals','animal_logs','supplies','supply_moves'] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x) - ''farm_id'' order by x.created_at, x.id), ''[]'')
      from public.%I x where farm_id = $1', 'at_' || t) into v_rows using v_farm;
    v_out := v_out || jsonb_build_object(t, v_rows);
  end loop;
  -- Pictures themselves are fetched one at a time by at_photo.
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'plot_id', plot_id, 'money_id', money_id,
      'animal_id', animal_id, 'by_name', by_name, 'created_at', created_at) order by created_at, id), '[]')
    into v_rows from public.at_photos where farm_id = v_farm;
  return v_out || jsonb_build_object('photos', v_rows);
end $$;

create or replace function public.at_apply(p_key text, p_ops jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_farm uuid := public.at_farm_id(p_key);
  op jsonb; t text; r jsonb; cols text; n int;
begin
  if jsonb_typeof(p_ops) is distinct from 'array' or jsonb_array_length(p_ops) > 20
     or length(p_ops::text) > 50000 then
    raise exception 'bad_ops';
  end if;
  for op in select value from jsonb_array_elements(p_ops) loop
    t := op->>'table';
    if t is null or t <> all (array['crops','plots','plantings','harvests','workers','work','money','tasks',
      'animals','animal_logs','supplies','supply_moves']) then
      raise exception 'bad_table';
    end if;
    t := 'at_' || t;
    if op->>'op' = 'delete' then
      execute format('delete from public.%I where id = $1 and farm_id = $2', t)
        using (op->>'id')::uuid, v_farm;
    elsif op->>'op' = 'save' then
      r := (op->'row') || jsonb_build_object('farm_id', v_farm, 'created_at', now());
      select string_agg(format('%1$I = excluded.%1$I', attname), ', ') into cols
        from pg_attribute
       where attrelid = format('public.%I', t)::regclass and attnum > 0 and not attisdropped
         and attname not in ('id','farm_id','created_at','by_name');
      execute format('insert into public.%1$I as x select * from jsonb_populate_record(null::public.%1$I, $1)
        on conflict (id) do update set %2$s where x.farm_id = $2', t, cols) using r, v_farm;
      get diagnostics n = row_count;
      if n = 0 then raise exception 'not_found'; end if;
    else
      raise exception 'bad_op';
    end if;
  end loop;
  return public.at_load(p_key);
end $$;

-- p_data is base64 JPEG. Limits keep an open site from filling the shared database (about 120 MB at most).
create function public.at_add_photo(p_key text, p_id uuid, p_owner text, p_owner_id uuid, p_by text, p_data text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_farm uuid := public.at_farm_id(p_key);
  v_img bytea;
begin
  if p_owner is null or p_owner not in ('plot','money','animal') then raise exception 'bad_owner'; end if;
  if p_data is null or length(p_data) > 400000 then raise exception 'photo_too_big'; end if;
  v_img := decode(p_data, 'base64');
  if length(v_img) < 100 or substring(v_img from 1 for 3) <> '\xffd8ff'::bytea then raise exception 'not_a_jpeg'; end if;
  perform 1 from public.at_farms where id = v_farm for update; -- one upload at a time, so the count holds
  if (select count(*) from public.at_photos where farm_id = v_farm and id <> p_id) >= 400 then
    raise exception 'photo_limit';
  end if;
  insert into public.at_photos (id, farm_id, plot_id, money_id, animal_id, data, by_name)
  values (p_id, v_farm, case when p_owner = 'plot' then p_owner_id end, case when p_owner = 'money' then p_owner_id end,
    case when p_owner = 'animal' then p_owner_id end, v_img, left(p_by, 80))
  on conflict (id) do nothing; -- a repeated upload after a lost reply is harmless
  return public.at_load(p_key);
end $$;

create function public.at_photo(p_key text, p_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select replace(encode(data, 'base64'), chr(10), '') from public.at_photos
   where id = p_id and farm_id = public.at_farm_id(p_key)
$$;

create function public.at_delete_photo(p_key text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.at_photos where id = p_id and farm_id = public.at_farm_id(p_key);
  return public.at_load(p_key);
end $$;

revoke all on function public.at_add_photo(text, uuid, text, uuid, text, text), public.at_photo(text, uuid),
  public.at_delete_photo(text, uuid) from public, authenticated;
grant execute on function public.at_add_photo(text, uuid, text, uuid, text, text), public.at_photo(text, uuid),
  public.at_delete_photo(text, uuid) to anon;
