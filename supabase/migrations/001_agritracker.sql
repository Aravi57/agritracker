-- AgriTracker. Tables are closed to API roles; the only way in is through the
-- at_* functions at the bottom, which check the farm's secret key.
create table public.at_farms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 80),
  key_hash text not null unique,
  created_at timestamptz not null default now()
);

create table public.at_crops (
  id uuid primary key,
  farm_id uuid not null references public.at_farms on delete cascade,
  code text,
  name text not null check (length(name) between 1 and 80),
  name_ta text,
  products text[] not null default '{}',
  units text[] not null check (cardinality(units) > 0),
  by_name text, created_at timestamptz not null default now(),
  unique (farm_id, id)
);

create table public.at_plots (
  id uuid primary key,
  farm_id uuid not null references public.at_farms on delete cascade,
  name text not null check (length(name) between 1 and 80),
  area numeric(10,2) check (area > 0),
  area_unit text not null default 'cent' check (area_unit in ('cent','acre')),
  notes text,
  by_name text, created_at timestamptz not null default now(),
  unique (farm_id, id)
);

create table public.at_plantings (
  id uuid primary key,
  farm_id uuid not null,
  plot_id uuid not null,
  crop_id uuid not null,
  plants int check (plants > 0),
  planted_on date,
  cycle int not null default 1 check (cycle between 1 and 50),
  notes text,
  by_name text, created_at timestamptz not null default now(),
  unique (farm_id, id),
  foreign key (farm_id, plot_id) references public.at_plots (farm_id, id) on delete cascade,
  foreign key (farm_id, crop_id) references public.at_crops (farm_id, id) on delete cascade
);

create table public.at_harvests (
  id uuid primary key,
  farm_id uuid not null,
  planting_id uuid not null,
  on_date date not null,
  product text,
  qty numeric(12,2) not null check (qty > 0),
  unit text not null,
  cycle int not null default 1,
  notes text,
  by_name text, created_at timestamptz not null default now(),
  foreign key (farm_id, planting_id) references public.at_plantings (farm_id, id) on delete cascade
);

create table public.at_money (
  id uuid primary key,
  farm_id uuid not null references public.at_farms on delete cascade,
  kind text not null check (kind in ('expense','income')),
  amount numeric(12,2) not null check (amount > 0),
  on_date date not null,
  category text not null,
  crop_id uuid,
  plot_id uuid,
  product text,
  qty numeric(12,2) check (qty > 0),
  unit text,
  party text,
  notes text,
  by_name text, created_at timestamptz not null default now(),
  foreign key (farm_id, crop_id) references public.at_crops (farm_id, id) on delete set null (crop_id),
  foreign key (farm_id, plot_id) references public.at_plots (farm_id, id) on delete set null (plot_id)
);

create table public.at_tasks (
  id uuid primary key,
  farm_id uuid not null references public.at_farms on delete cascade,
  title text not null check (length(title) between 1 and 200),
  due_on date not null,
  repeat_n int check (repeat_n between 1 and 365),
  repeat_unit text check (repeat_unit in ('day','week','month','year')),
  plot_id uuid,
  done_on date,        -- set only on one-off tasks
  last_done_on date,   -- repeating tasks move due_on forward instead
  last_done_by text,
  notes text,
  by_name text, created_at timestamptz not null default now(),
  check ((repeat_n is null) = (repeat_unit is null)),
  foreign key (farm_id, plot_id) references public.at_plots (farm_id, id) on delete set null (plot_id)
);

create table public.at_animals (
  id uuid primary key,
  farm_id uuid not null references public.at_farms on delete cascade,
  name text not null check (length(name) between 1 and 80),
  kind text not null check (kind in ('cow','buffalo','goat','poultry','other')),
  heads int not null default 1 check (heads >= 0),
  born_on date,
  notes text,
  by_name text, created_at timestamptz not null default now(),
  unique (farm_id, id)
);

create table public.at_animal_logs (
  id uuid primary key,
  farm_id uuid not null,
  animal_id uuid not null,
  kind text not null check (kind in ('milk','eggs','vaccine','health')),
  on_date date not null,
  qty numeric(10,2) check (qty > 0),
  title text,
  next_due date,
  notes text,
  by_name text, created_at timestamptz not null default now(),
  foreign key (farm_id, animal_id) references public.at_animals (farm_id, id) on delete cascade
);

create table public.at_supplies (
  id uuid primary key,
  farm_id uuid not null references public.at_farms on delete cascade,
  name text not null check (length(name) between 1 and 80),
  unit text not null,
  low_at numeric(12,2) check (low_at >= 0),
  notes text,
  by_name text, created_at timestamptz not null default now(),
  unique (farm_id, id)
);

-- Quantity left is always the sum of moves, so two phones never overwrite a balance.
create table public.at_supply_moves (
  id uuid primary key,
  farm_id uuid not null,
  supply_id uuid not null,
  delta numeric(12,2) not null check (delta <> 0),
  on_date date not null,
  notes text,
  by_name text, created_at timestamptz not null default now(),
  foreign key (farm_id, supply_id) references public.at_supplies (farm_id, id) on delete cascade
);

create index on public.at_plantings (farm_id, plot_id);
create index on public.at_plantings (farm_id, crop_id);
create index on public.at_harvests (farm_id, planting_id);
create index on public.at_money (farm_id, crop_id);
create index on public.at_money (farm_id, plot_id);
create index on public.at_tasks (farm_id, plot_id);
create index on public.at_animal_logs (farm_id, animal_id);
create index on public.at_supply_moves (farm_id, supply_id);

do $$
declare t text;
begin
  foreach t in array array['at_farms','at_crops','at_plots','at_plantings','at_harvests','at_money',
    'at_tasks','at_animals','at_animal_logs','at_supplies','at_supply_moves'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

create function public.at_farm_id(p_key text) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v uuid;
begin
  select id into v from public.at_farms
   where key_hash = encode(sha256(convert_to(p_key, 'UTF8')), 'hex');
  if v is null then raise exception 'bad_key'; end if;
  return v;
end $$;

create function public.at_load(p_key text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_farm uuid := public.at_farm_id(p_key);
  v_out jsonb;
  v_rows jsonb;
  t text;
begin
  select jsonb_build_object('farm', jsonb_build_object('name', name)) into v_out
    from public.at_farms where id = v_farm;
  foreach t in array array['crops','plots','plantings','harvests','money','tasks',
    'animals','animal_logs','supplies','supply_moves'] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x) - ''farm_id'' order by x.created_at, x.id), ''[]'')
      from public.%I x where farm_id = $1', 'at_' || t) into v_rows using v_farm;
    v_out := v_out || jsonb_build_object(t, v_rows);
  end loop;
  return v_out;
end $$;

-- Applies a list of saves/deletes as one unit and returns the fresh farm.
create function public.at_apply(p_key text, p_ops jsonb) returns jsonb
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
    if t is null or t <> all (array['crops','plots','plantings','harvests','money','tasks',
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

create function public.at_rename_farm(p_key text, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.at_farms set name = trim(p_name) where id = public.at_farm_id(p_key);
end $$;

-- Replaces the family link. The browser makes the new key; only its hash is stored.
create function public.at_change_key(p_key text, p_new_key text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_new_key is null or length(p_new_key) < 40 then raise exception 'weak_key'; end if;
  update public.at_farms set key_hash = encode(sha256(convert_to(p_new_key, 'UTF8')), 'hex')
   where id = public.at_farm_id(p_key);
end $$;

revoke all on function public.at_farm_id(text) from public, anon, authenticated;
revoke all on function public.at_load(text), public.at_apply(text, jsonb),
  public.at_rename_farm(text, text), public.at_change_key(text, text) from public, authenticated;
grant execute on function public.at_load(text), public.at_apply(text, jsonb),
  public.at_rename_farm(text, text), public.at_change_key(text, text) to anon;
