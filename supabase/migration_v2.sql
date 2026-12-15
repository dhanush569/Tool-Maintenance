-- =====================================================================
--  TOOL STORE  –  Migration v2  (run ONCE in Supabase → SQL Editor)
--  • Only two user types: master + active store user ('storekeeper')
--  • Active store users can add tools; master must approve them
-- =====================================================================

-- ---------- 1. Roles: remove 'viewer'
update public.profiles set role = 'pending' where role = 'viewer';
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('pending','storekeeper','master'));

create or replace function public.set_user_role(p_user uuid, p_role text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._require('master');
  if p_role not in ('pending','storekeeper','master') then raise exception 'Unknown role %', p_role; end if;
  if p_role <> 'master'
     and exists (select 1 from public.profiles where id = p_user and role = 'master')
     and (select count(*) from public.profiles where role = 'master') <= 1 then
    raise exception 'There must always be at least one master';
  end if;
  update public.profiles set role = p_role where id = p_user;
end $$;

-- ---------- 2. Tool approval
alter table public.tools add column if not exists approved    boolean not null default true;  -- existing tools stay approved
alter table public.tools add column if not exists created_by  uuid default auth.uid();
alter table public.tools add column if not exists approved_by uuid;
alter table public.tools add column if not exists approved_at timestamptz;
alter table public.tools alter column approved set default false;

-- Tools are now created only through add_tool()
revoke insert on public.tools from authenticated;
drop policy if exists tools_insert on public.tools;

create or replace function public.add_tool(
  p_code text, p_name text, p_type text, p_spec text, p_unit text,
  p_master_min int, p_secondary_min int, p_opening int default 0)
returns bigint language plpgsql security definer set search_path = public as $$
declare r text := public.my_role(); new_id bigint;
begin
  perform public._require('storekeeper','master');
  if coalesce(trim(p_code),'') = '' or coalesce(trim(p_name),'') = '' then
    raise exception 'Tool code and name are required';
  end if;
  if exists (select 1 from public.tools where lower(code) = lower(trim(p_code))) then
    raise exception 'Tool code % already exists', trim(p_code);
  end if;
  insert into public.tools(code, name, tool_class, tool_type, spec, unit, master_min, secondary_min,
                           approved, created_by, approved_by, approved_at)
  values (trim(p_code), trim(p_name),
          case when p_type = 'Insert' then 'insert' else 'returnable' end,
          coalesce(nullif(p_type, ''), 'Other'), nullif(trim(p_spec), ''),
          coalesce(nullif(trim(p_unit), ''), 'pcs'),
          greatest(coalesce(p_master_min, 0), 0), greatest(coalesce(p_secondary_min, 0), 0),
          r = 'master', auth.uid(),
          case when r = 'master' then auth.uid() end,
          case when r = 'master' then now() end)
  returning id into new_id;
  if r = 'master' and coalesce(p_opening, 0) > 0 then
    perform public.receive_purchase(new_id, p_opening, 'Opening stock', null);
  end if;
  return new_id;
end $$;

create or replace function public.approve_tool(p_tool bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._require('master');
  update public.tools set approved = true, approved_by = auth.uid(), approved_at = now()
   where id = p_tool and not approved;
  if not found then raise exception 'Tool not found or already approved'; end if;
end $$;

create or replace function public.reject_tool(p_tool bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._require('master');
  delete from public.tools where id = p_tool and not approved;
  if not found then raise exception 'Tool not found or already approved'; end if;
end $$;

-- No stock can move and no token can be raised until a tool is approved
create or replace function public._block_unapproved_stock() returns trigger
language plpgsql as $$
begin
  if not new.approved and (new.master_qty <> old.master_qty or new.secondary_qty <> old.secondary_qty) then
    raise exception 'Tool % is waiting for master approval', new.code;
  end if;
  return new;
end $$;
drop trigger if exists tools_block_unapproved on public.tools;
create trigger tools_block_unapproved before update on public.tools
for each row execute function public._block_unapproved_stock();

create or replace function public._block_unapproved_token() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.tools where id = new.tool_id and not approved) then
    raise exception 'This tool is waiting for master approval';
  end if;
  return new;
end $$;
drop trigger if exists tokens_block_unapproved on public.tokens;
create trigger tokens_block_unapproved before insert on public.tokens
for each row execute function public._block_unapproved_token();

revoke execute on function public._block_unapproved_stock() from public, anon, authenticated;
revoke execute on function public._block_unapproved_token() from public, anon, authenticated;