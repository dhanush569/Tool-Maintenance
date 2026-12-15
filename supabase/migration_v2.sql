-- =====================================================================
--  TOOL STORE  –  Migration v3  (run ONCE in Supabase → SQL Editor,
--  after migration_v2.sql)
--  • Repairs old tools that were wrongly shown as "waiting for approval"
--  • Reject only deletes tools that have no stock history
--  • Master can remove a user (login deleted, name kept in history)
-- =====================================================================

-- ---------- 1. Repair: tools created before v2 (no creator) or with stock history are approved
update public.tools t
   set approved = true, approved_at = coalesce(approved_at, now())
 where not approved
   and (created_by is null or exists (select 1 from public.movements m where m.tool_id = t.id));

-- ---------- 2. Reject: clear message instead of a database error
create or replace function public.reject_tool(p_tool bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._require('master');
  if not exists (select 1 from public.tools where id = p_tool and not approved) then
    raise exception 'Tool not found or already approved';
  end if;
  if exists (select 1 from public.movements where tool_id = p_tool)
     or exists (select 1 from public.tokens where tool_id = p_tool)
     or exists (select 1 from public.issues where tool_id = p_tool) then
    raise exception 'This tool already has stock history, so it cannot be deleted. Approve it and set it Inactive instead.';
  end if;
  delete from public.tools where id = p_tool;
end $$;

-- ---------- 3. Remove user
-- Keep the profile row (so names stay in History) but delete the login.
alter table public.profiles drop constraint if exists profiles_id_fkey;
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('pending','storekeeper','master','removed'));

create or replace function public.remove_user(p_user uuid)
returns void language plpgsql security definer set search_path = public, auth as $$
declare r text;
begin
  perform public._require('master');
  if p_user = auth.uid() then raise exception 'You cannot remove yourself'; end if;
  select role into r from public.profiles where id = p_user;
  if r is null then raise exception 'User not found'; end if;
  if r = 'master' and (select count(*) from public.profiles where role = 'master') <= 1 then
    raise exception 'There must always be at least one master';
  end if;
  update public.profiles set role = 'removed' where id = p_user;
  delete from auth.users where id = p_user;   -- they can no longer sign in
end $$;

-- set_user_role must not be used to bring back a removed user
create or replace function public.set_user_role(p_user uuid, p_role text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._require('master');
  if p_role not in ('pending','storekeeper','master') then raise exception 'Unknown role %', p_role; end if;
  if exists (select 1 from public.profiles where id = p_user and role = 'removed') then
    raise exception 'This user was removed. They can sign up again and you can approve the new account.';
  end if;
  if p_role <> 'master'
     and exists (select 1 from public.profiles where id = p_user and role = 'master')
     and (select count(*) from public.profiles where role = 'master') <= 1 then
    raise exception 'There must always be at least one master';
  end if;
  update public.profiles set role = p_role where id = p_user;
end $$;

-- ---------- 4. Make the API see the new / changed functions right away
notify pgrst, 'reload schema';