-- Every delete made through the site is kept for 30 days, together with everything that went with it.
create table public.at_trash (
  id bigint generated always as identity primary key,
  farm_id uuid not null references public.at_farms on delete cascade,
  batch uuid not null,          -- one tap on Delete = one batch
  is_root boolean not null,     -- the record that was tapped; the rest went with it
  tbl text not null,
  row_data jsonb not null,
  photo bytea,
  links jsonb,                  -- records that pointed at the root, to be joined up again
  deleted_by text,
  deleted_at timestamptz not null default now()
);
alter table public.at_trash alter column photo set storage external;
create index on public.at_trash (farm_id, deleted_at);
create index on public.at_trash (batch);
alter table public.at_trash enable row level security;
revoke all on public.at_trash from anon, authenticated;

-- Does nothing unless at_trash_delete started the delete, so removing a whole farm by script still works.
create function public.at_keep_deleted() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_batch text := nullif(current_setting('agritracker.batch', true), '');
begin
  if v_batch is not null then
    insert into public.at_trash (farm_id, batch, is_root, tbl, row_data, photo, deleted_by)
    values (old.farm_id, v_batch::uuid, old.id::text = current_setting('agritracker.root', true), tg_table_name,
      to_jsonb(old), null, nullif(current_setting('agritracker.by', true), ''));
  end if;
  return null;
end $$;

create function public.at_keep_photo() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_batch text := nullif(current_setting('agritracker.batch', true), '');
begin
  if v_batch is not null then
    insert into public.at_trash (farm_id, batch, is_root, tbl, row_data, photo, deleted_by)
    values (old.farm_id, v_batch::uuid, old.id::text = current_setting('agritracker.root', true), 'at_photos',
      jsonb_build_object('id', old.id, 'farm_id', old.farm_id, 'plot_id', old.plot_id, 'money_id', old.money_id,
        'animal_id', old.animal_id, 'by_name', old.by_name, 'created_at', old.created_at),
      old.data, nullif(current_setting('agritracker.by', true), ''));
  end if;
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['crops','plots','plantings','harvests','workers','work','money','tasks',
    'animals','animal_logs','supplies','supply_moves'] loop
    execute format('create trigger keep_deleted after delete on public.%I for each row execute function public.at_keep_deleted()', 'at_' || t);
  end loop;
end $$;
create trigger keep_deleted after delete on public.at_photos for each row execute function public.at_keep_photo();

create function public.at_trash_delete(p_farm uuid, p_tbl text, p_id uuid, p_by text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_batch uuid := gen_random_uuid();
  v_links jsonb := '[]';
  v_ids jsonb;
  l record;
begin
  delete from public.at_trash where farm_id = p_farm and deleted_at < now() - interval '30 days';
  for l in select * from (values ('at_plots','at_money','plot_id'), ('at_plots','at_tasks','plot_id'),
      ('at_crops','at_money','crop_id'), ('at_workers','at_money','worker_id')) v(parent, child, col) where parent = p_tbl loop
    execute format('select jsonb_agg(id) from public.%I where farm_id = $1 and %I = $2', l.child, l.col)
      into v_ids using p_farm, p_id;
    if v_ids is not null then
      v_links := v_links || jsonb_build_array(jsonb_build_object('table', l.child, 'col', l.col, 'ids', v_ids));
    end if;
  end loop;
  perform set_config('agritracker.batch', v_batch::text, true), set_config('agritracker.root', p_id::text, true),
    set_config('agritracker.by', coalesce(left(p_by, 80), ''), true);
  execute format('delete from public.%I where id = $1 and farm_id = $2', p_tbl) using p_id, p_farm;
  perform set_config('agritracker.batch', '', true);
  update public.at_trash set links = v_links where batch = v_batch and is_root;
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
      perform public.at_trash_delete(v_farm, t, (op->>'id')::uuid, op->>'by');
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

create or replace function public.at_delete_photo(p_key text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public.at_trash_delete(public.at_farm_id(p_key), 'at_photos', p_id, null);
  return public.at_load(p_key);
end $$;

-- Deleted photos count too (500 in all), or adding and deleting could fill the shared database.
create or replace function public.at_add_photo(p_key text, p_id uuid, p_owner text, p_owner_id uuid, p_by text, p_data text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_farm uuid := public.at_farm_id(p_key);
  v_img bytea;
  v_live int; v_gone int;
begin
  if p_owner is null or p_owner not in ('plot','money','animal') then raise exception 'bad_owner'; end if;
  if p_data is null or length(p_data) > 400000 then raise exception 'photo_too_big'; end if;
  v_img := decode(p_data, 'base64');
  if length(v_img) < 100 or substring(v_img from 1 for 3) <> '\xffd8ff'::bytea then raise exception 'not_a_jpeg'; end if;
  perform 1 from public.at_farms where id = v_farm for update; -- one upload at a time, so the count holds
  delete from public.at_trash where farm_id = v_farm and deleted_at < now() - interval '30 days';
  select count(*) into v_live from public.at_photos where farm_id = v_farm and id <> p_id;
  select count(*) into v_gone from public.at_trash where farm_id = v_farm and tbl = 'at_photos';
  if v_live >= 400 or v_live + v_gone >= 500 then raise exception 'photo_limit'; end if;
  insert into public.at_photos (id, farm_id, plot_id, money_id, animal_id, data, by_name)
  values (p_id, v_farm, case when p_owner = 'plot' then p_owner_id end, case when p_owner = 'money' then p_owner_id end,
    case when p_owner = 'animal' then p_owner_id end, v_img, left(p_by, 80))
  on conflict (id) do nothing; -- a repeated upload after a lost reply is harmless
  return public.at_load(p_key);
end $$;

create function public.at_deleted(p_key text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('batch', r.batch, 'table', substr(r.tbl, 4), 'row', r.row_data - 'farm_id',
      'with_it', (select count(*) from public.at_trash c where c.batch = r.batch and not c.is_root),
      'deleted_by', r.deleted_by, 'deleted_at', r.deleted_at) order by r.id desc), '[]')
    from (select * from public.at_trash where farm_id = public.at_farm_id(p_key) and is_root
      and deleted_at >= now() - interval '30 days' order by id desc limit 300) r
$$;

create function public.at_undelete(p_key text, p_batch uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_farm uuid := public.at_farm_id(p_key);
  x record; l record; r jsonb; n int; v_there boolean;
begin
  for x in select * from public.at_trash where farm_id = v_farm and batch = p_batch
    order by array_position(array['at_crops','at_plots','at_workers','at_animals','at_supplies','at_plantings','at_harvests',
      'at_work','at_money','at_tasks','at_animal_logs','at_supply_moves','at_photos'], tbl) for update loop
    r := x.row_data;
    -- A link to something deleted since then is dropped; the record itself still comes back.
    for l in select * from (values ('at_money','crop_id','at_crops'), ('at_money','plot_id','at_plots'),
        ('at_money','worker_id','at_workers'), ('at_tasks','plot_id','at_plots')) v(tbl, col, parent) where v.tbl = x.tbl loop
      if r->>l.col is not null then
        execute format('select exists (select 1 from public.%I where farm_id = $1 and id = $2)', l.parent)
          into v_there using v_farm, (r->>l.col)::uuid;
        if not v_there then r := r || jsonb_build_object(l.col, null); end if;
      end if;
    end loop;
    if x.tbl = 'at_photos' then
      insert into public.at_photos (id, farm_id, plot_id, money_id, animal_id, data, by_name, created_at)
      values ((r->>'id')::uuid, v_farm, (r->>'plot_id')::uuid, (r->>'money_id')::uuid, (r->>'animal_id')::uuid,
        x.photo, r->>'by_name', (r->>'created_at')::timestamptz) on conflict do nothing;
    else
      execute format('insert into public.%1$I select * from jsonb_populate_record(null::public.%1$I, $1) on conflict do nothing', x.tbl) using r;
    end if;
    get diagnostics n = row_count;
    if n = 0 and x.is_root then
      execute format('select exists (select 1 from public.%I where farm_id = $1 and id = $2)', x.tbl)
        into v_there using v_farm, (r->>'id')::uuid;
      if not v_there then raise exception 'already_replaced'; end if;
    end if;
  end loop;
  for l in select e->>'table' as tbl, e->>'col' as col, e->'ids' as ids, t.row_data->>'id' as root
      from public.at_trash t, jsonb_array_elements(coalesce(t.links, '[]')) e
     where t.farm_id = v_farm and t.batch = p_batch and t.is_root loop
    execute format('update public.%1$I set %2$I = $1 where farm_id = $2 and %2$I is null
      and id in (select value::uuid from jsonb_array_elements_text($3))', l.tbl, l.col) using l.root::uuid, v_farm, l.ids;
  end loop;
  delete from public.at_trash where farm_id = v_farm and batch = p_batch;
  return public.at_load(p_key);
exception when foreign_key_violation then
  raise exception 'needs_parent';
end $$;

revoke all on function public.at_keep_deleted(), public.at_keep_photo(), public.at_trash_delete(uuid, text, uuid, text)
  from public, anon, authenticated;
revoke all on function public.at_deleted(text), public.at_undelete(text, uuid) from public, authenticated;
grant execute on function public.at_deleted(text), public.at_undelete(text, uuid) to anon;
