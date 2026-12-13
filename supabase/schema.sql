-- =====================================================================
--  TOOL STORE  –  Supabase database schema
--  Run ONCE in: Supabase dashboard → SQL Editor → New query → Run
--
--  Flow:  Supplier → MASTER storage → (token / transfer) → ACTIVE store
--         (secondary) → issue → SHOP FLOOR → return / exchange → ACTIVE
--
--  Roles:  master       full control (tools, purchases, transfers,
--                       tokens, users)
--          storekeeper  runs the Active store: issue / return / exchange,
--                       raises tokens, confirms receipt
--          viewer       read only
--          pending      newly signed-up user waiting for approval
--  The FIRST user who signs up automatically becomes master.
-- =====================================================================

-- ---------------------------------------------------------------- tables
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text,
  full_name   text,
  role        text not null default 'pending'
              check (role in ('pending','viewer','storekeeper','master')),
  created_at  timestamptz not null default now()
);

create table if not exists public.tools (
  id             bigint generated always as identity primary key,
  code           text not null unique,
  name           text not null,
  -- 'insert'     : lent out, worn/damaged ones are exchanged for new
  -- 'returnable' : drills / taps / cutters – used and given back
  tool_class     text not null check (tool_class in ('insert','returnable')),
  tool_type      text not null default 'Other',
  spec           text,
  unit           text not null default 'pcs',
  master_qty     int  not null default 0 check (master_qty >= 0),
  secondary_qty  int  not null default 0 check (secondary_qty >= 0),
  master_min     int  not null default 5 check (master_min >= 0),
  secondary_min  int  not null default 2 check (secondary_min >= 0),
  active         boolean not null default true,
  created_at     timestamptz not null default now()
);

-- Tools currently out on the shop floor
create table if not exists public.issues (
  id               bigint generated always as identity primary key,
  tool_id          bigint not null references public.tools(id),
  qty              int not null check (qty > 0),
  issued_to        text not null,          -- employee
  machine          text,
  job              text,
  status           text not null default 'open' check (status in ('open','closed')),
  exchanged_qty    int not null default 0,
  returned_ok_qty  int not null default 0,
  damaged_qty      int not null default 0,
  remark           text,
  issued_by        uuid references public.profiles(id) default auth.uid(),
  issued_at        timestamptz not null default now(),
  closed_by        uuid,
  closed_at        timestamptz
);
create index if not exists issues_tool_status on public.issues(tool_id, status);

-- Stock requests from the Active store to Master
create table if not exists public.tokens (
  id              bigint generated always as identity primary key,
  tool_id         bigint not null references public.tools(id),
  qty_requested   int not null check (qty_requested > 0),
  qty_dispatched  int not null default 0,
  status          text not null default 'open'
                  check (status in ('open','dispatched','received','closed','rejected')),
  note            text,
  master_note     text,
  requested_by    uuid references public.profiles(id) default auth.uid(),
  requested_at    timestamptz not null default now(),
  dispatched_by   uuid, dispatched_at timestamptz,
  received_by     uuid, received_at   timestamptz,
  closed_by       uuid, closed_at     timestamptz
);
create index if not exists tokens_status on public.tokens(status);

-- Automatic low-stock notes for the master
create table if not exists public.notes (
  id               bigint generated always as identity primary key,
  tool_id          bigint references public.tools(id) on delete cascade,
  kind             text not null check (kind in ('secondary_low','master_low','info')),
  message          text not null,
  acknowledged     boolean not null default false,
  acknowledged_by  uuid,
  acknowledged_at  timestamptz,
  created_at       timestamptz not null default now()
);

-- Every stock movement (audit trail)
create table if not exists public.movements (
  id          bigint generated always as identity primary key,
  tool_id     bigint references public.tools(id),
  kind        text not null check (kind in ('purchase','transfer','issue','return','damage','exchange','adjust')),
  qty         int not null,
  from_loc    text,   -- supplier | master | active | shop | scrap
  to_loc      text,
  ref         text,
  remark      text,
  user_id     uuid references public.profiles(id) default auth.uid(),
  created_at  timestamptz not null default now()
);
create index if not exists movements_created on public.movements(created_at desc);

-- ---------------------------------------------------------------- helpers
create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select role from public.profiles where id = auth.uid()), 'anon')
$$;

create or replace function public._require(variadic roles text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.my_role() = any(roles)) then
    raise exception 'Not allowed: this action needs role %', array_to_string(roles, ' or ');
  end if;
end $$;

create or replace function public._token_no(p_id bigint) returns text
language sql immutable as $$ select 'TK-' || lpad(p_id::text, 4, '0') $$;

-- Create / clear low-stock notes for a tool
create or replace function public._check_low(p_tool bigint, p_reason text, p_scope text default 'both') returns void
language plpgsql security definer set search_path = public as $$
declare t public.tools%rowtype;
begin
  select * into t from public.tools where id = p_tool;
  if not found then return; end if;

  if p_scope in ('both','active') and t.secondary_qty <= t.secondary_min then
    if not exists (select 1 from public.notes
                   where tool_id = p_tool and kind = 'secondary_low' and not acknowledged) then
      insert into public.notes(tool_id, kind, message) values (p_tool, 'secondary_low',
        format('%s (%s): Active store has %s %s left (minimum %s) after %s. Raise a token to get stock from Master.',
               t.name, t.code, t.secondary_qty, t.unit, t.secondary_min, p_reason));
    end if;
  elsif t.secondary_qty > t.secondary_min then
    update public.notes set acknowledged = true, acknowledged_at = now()
     where tool_id = p_tool and kind = 'secondary_low' and not acknowledged;
  end if;

  if p_scope in ('both','master') and t.master_qty <= t.master_min then
    if not exists (select 1 from public.notes
                   where tool_id = p_tool and kind = 'master_low' and not acknowledged) then
      insert into public.notes(tool_id, kind, message) values (p_tool, 'master_low',
        format('%s (%s): Master storage has %s %s left (minimum %s) after %s. Purchase / reorder required.',
               t.name, t.code, t.master_qty, t.unit, t.master_min, p_reason));
    end if;
  elsif t.master_qty > t.master_min then
    update public.notes set acknowledged = true, acknowledged_at = now()
     where tool_id = p_tool and kind = 'master_low' and not acknowledged;
  end if;
end $$;

create or replace function public._move_master_to_active(p_tool bigint, p_qty int, p_ref text, p_remark text)
returns void language plpgsql security definer set search_path = public as $$
declare v int;
begin
  if p_qty is null or p_qty <= 0 then raise exception 'Quantity must be more than 0'; end if;
  select master_qty into v from public.tools where id = p_tool for update;
  if v is null then raise exception 'Tool not found'; end if;
  if v < p_qty then
    raise exception 'Master storage has only % – cannot send %', v, p_qty;
  end if;
  update public.tools set master_qty = master_qty - p_qty, secondary_qty = secondary_qty + p_qty
   where id = p_tool;
  insert into public.movements(tool_id, kind, qty, from_loc, to_loc, ref, remark)
  values (p_tool, 'transfer', p_qty, 'master', 'active', p_ref, p_remark);
  perform public._check_low(p_tool, 'transfer to Active store');
end $$;

-- ---------------------------------------------------------------- new users
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles(id, email, full_name, role)
  values (new.id, new.email,
          coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name',
                   split_part(new.email, '@', 1)),
          case when exists (select 1 from public.profiles where role = 'master')
               then 'pending' else 'master' end)
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- ================================================================ MASTER
create or replace function public.receive_purchase(p_tool bigint, p_qty int, p_ref text default null, p_remark text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._require('master');
  if p_qty is null or p_qty <= 0 then raise exception 'Quantity must be more than 0'; end if;
  update public.tools set master_qty = master_qty + p_qty where id = p_tool;
  if not found then raise exception 'Tool not found'; end if;
  insert into public.movements(tool_id, kind, qty, from_loc, to_loc, ref, remark)
  values (p_tool, 'purchase', p_qty, 'supplier', 'master', p_ref, p_remark);
  perform public._check_low(p_tool, 'purchase', 'master');
end $$;

create or replace function public.transfer_to_active(p_tool bigint, p_qty int, p_remark text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._require('master');
  perform public._move_master_to_active(p_tool, p_qty, 'Direct transfer', p_remark);
end $$;

create or replace function public.adjust_stock(p_tool bigint, p_location text, p_new_qty int, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare old int;
begin
  perform public._require('master');
  if p_location not in ('master','active') then raise exception 'Location must be master or active'; end if;
  if p_new_qty is null or p_new_qty < 0 then raise exception 'Quantity cannot be negative'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Give a reason for the adjustment'; end if;
  if p_location = 'master' then
    select master_qty into old from public.tools where id = p_tool for update;
    update public.tools set master_qty = p_new_qty where id = p_tool;
  else
    select secondary_qty into old from public.tools where id = p_tool for update;
    update public.tools set secondary_qty = p_new_qty where id = p_tool;
  end if;
  if old is null then raise exception 'Tool not found'; end if;
  insert into public.movements(tool_id, kind, qty, from_loc, to_loc, ref, remark)
  values (p_tool, 'adjust', p_new_qty - old, p_location, p_location, format('%s → %s', old, p_new_qty), p_reason);
  perform public._check_low(p_tool, 'stock adjustment');
end $$;

create or replace function public.acknowledge_note(p_note bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._require('master');
  update public.notes set acknowledged = true, acknowledged_by = auth.uid(), acknowledged_at = now()
   where id = p_note;
end $$;

create or replace function public.set_user_role(p_user uuid, p_role text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._require('master');
  if p_role not in ('pending','viewer','storekeeper','master') then raise exception 'Unknown role %', p_role; end if;
  if p_role <> 'master'
     and exists (select 1 from public.profiles where id = p_user and role = 'master')
     and (select count(*) from public.profiles where role = 'master') <= 1 then
    raise exception 'There must always be at least one master';
  end if;
  update public.profiles set role = p_role where id = p_user;
end $$;

-- ================================================================ TOKENS
create or replace function public.raise_token(p_tool bigint, p_qty int, p_note text default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare new_id bigint;
begin
  perform public._require('storekeeper','master');
  if p_qty is null or p_qty <= 0 then raise exception 'Quantity must be more than 0'; end if;
  if not exists (select 1 from public.tools where id = p_tool) then raise exception 'Tool not found'; end if;
  insert into public.tokens(tool_id, qty_requested, note, requested_by)
  values (p_tool, p_qty, p_note, auth.uid()) returning id into new_id;
  return new_id;
end $$;

create or replace function public.dispatch_token(p_token bigint, p_qty int, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare tk public.tokens%rowtype;
begin
  perform public._require('master');
  select * into tk from public.tokens where id = p_token for update;
  if not found then raise exception 'Token not found'; end if;
  if tk.status <> 'open' then raise exception 'Token % is already %', public._token_no(tk.id), tk.status; end if;
  perform public._move_master_to_active(tk.tool_id, p_qty, public._token_no(tk.id), p_note);
  update public.tokens set status = 'dispatched', qty_dispatched = p_qty, master_note = p_note,
         dispatched_by = auth.uid(), dispatched_at = now()
   where id = p_token;
end $$;

create or replace function public.mark_token_received(p_token bigint)
returns void language plpgsql security definer set search_path = public as $$
declare st text;
begin
  perform public._require('storekeeper','master');
  select status into st from public.tokens where id = p_token for update;
  if st is null then raise exception 'Token not found'; end if;
  if st <> 'dispatched' then raise exception 'Only a dispatched token can be marked received (now: %)', st; end if;
  update public.tokens set status = 'received', received_by = auth.uid(), received_at = now() where id = p_token;
end $$;

create or replace function public.close_token(p_token bigint, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare st text;
begin
  perform public._require('master');
  select status into st from public.tokens where id = p_token for update;
  if st is null then raise exception 'Token not found'; end if;
  if st not in ('dispatched','received') then raise exception 'Only a dispatched/received token can be closed (now: %)', st; end if;
  update public.tokens set status = 'closed', closed_by = auth.uid(), closed_at = now(),
         master_note = coalesce(nullif(p_note, ''), master_note)
   where id = p_token;
end $$;

create or replace function public.reject_token(p_token bigint, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare st text;
begin
  perform public._require('master');
  select status into st from public.tokens where id = p_token for update;
  if st is null then raise exception 'Token not found'; end if;
  if st <> 'open' then raise exception 'Only an open token can be rejected (now: %)', st; end if;
  update public.tokens set status = 'rejected', master_note = p_note, closed_by = auth.uid(), closed_at = now()
   where id = p_token;
end $$;

-- ================================================================ SHOP FLOOR
create or replace function public.issue_tool(p_tool bigint, p_qty int, p_issued_to text,
                                             p_machine text default null, p_job text default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare t public.tools%rowtype; new_id bigint;
begin
  perform public._require('storekeeper','master');
  if p_qty is null or p_qty <= 0 then raise exception 'Quantity must be more than 0'; end if;
  if coalesce(trim(p_issued_to), '') = '' then raise exception 'Enter who the tool is issued to'; end if;
  select * into t from public.tools where id = p_tool for update;
  if not found or not t.active then raise exception 'Tool not found or inactive'; end if;
  if t.secondary_qty < p_qty then
    raise exception 'Active store has only % % of % – raise a token to get more from Master', t.secondary_qty, t.unit, t.name;
  end if;
  update public.tools set secondary_qty = secondary_qty - p_qty where id = p_tool;
  insert into public.issues(tool_id, qty, issued_to, machine, job, issued_by)
  values (p_tool, p_qty, trim(p_issued_to), p_machine, p_job, auth.uid()) returning id into new_id;
  insert into public.movements(tool_id, kind, qty, from_loc, to_loc, ref, remark)
  values (p_tool, 'issue', p_qty, 'active', 'shop', 'Issue #' || new_id,
          concat_ws(' / ', trim(p_issued_to), p_machine, p_job));
  perform public._check_low(p_tool, 'issue to shop floor');
  return new_id;
end $$;

-- Give tools back. Good pcs go back to the Active store, damaged pcs to scrap.
create or replace function public.return_issue(p_issue bigint, p_ok int, p_damaged int, p_remark text default null)
returns void language plpgsql security definer set search_path = public as $$
declare i public.issues%rowtype;
begin
  perform public._require('storekeeper','master');
  select * into i from public.issues where id = p_issue for update;
  if not found then raise exception 'Issue not found'; end if;
  if i.status <> 'open' then raise exception 'This issue is already closed'; end if;
  p_ok := coalesce(p_ok, 0); p_damaged := coalesce(p_damaged, 0);
  if p_ok < 0 or p_damaged < 0 or p_ok + p_damaged <> i.qty then
    raise exception 'Good + damaged must equal the % pcs on the shop floor', i.qty;
  end if;
  if p_ok > 0 then
    update public.tools set secondary_qty = secondary_qty + p_ok where id = i.tool_id;
    insert into public.movements(tool_id, kind, qty, from_loc, to_loc, ref, remark)
    values (i.tool_id, 'return', p_ok, 'shop', 'active', 'Issue #' || i.id, p_remark);
  end if;
  if p_damaged > 0 then
    insert into public.movements(tool_id, kind, qty, from_loc, to_loc, ref, remark)
    values (i.tool_id, 'damage', p_damaged, 'shop', 'scrap', 'Issue #' || i.id, p_remark);
  end if;
  update public.issues
     set status = 'closed', returned_ok_qty = returned_ok_qty + p_ok, damaged_qty = damaged_qty + p_damaged,
         remark = coalesce(nullif(p_remark, ''), remark), closed_by = auth.uid(), closed_at = now()
   where id = p_issue;
  perform public._check_low(i.tool_id,
    case when p_damaged > 0 then format('%s pcs returned damaged', p_damaged) else 'return' end);
end $$;

-- Damaged pcs are scrapped and the same number of new pcs is issued from the Active store.
create or replace function public.exchange_issue(p_issue bigint, p_damaged int, p_remark text default null)
returns void language plpgsql security definer set search_path = public as $$
declare i public.issues%rowtype; v int;
begin
  perform public._require('storekeeper','master');
  select * into i from public.issues where id = p_issue for update;
  if not found then raise exception 'Issue not found'; end if;
  if i.status <> 'open' then raise exception 'This issue is already closed'; end if;
  if p_damaged is null or p_damaged < 1 or p_damaged > i.qty then
    raise exception 'Damaged quantity must be between 1 and %', i.qty;
  end if;
  select secondary_qty into v from public.tools where id = i.tool_id for update;
  if v < p_damaged then
    raise exception 'Active store has only % – cannot exchange %. Raise a token first.', v, p_damaged;
  end if;
  update public.tools set secondary_qty = secondary_qty - p_damaged where id = i.tool_id;
  insert into public.movements(tool_id, kind, qty, from_loc, to_loc, ref, remark) values
    (i.tool_id, 'damage',   p_damaged, 'shop',   'scrap', 'Issue #' || i.id, p_remark),
    (i.tool_id, 'exchange', p_damaged, 'active', 'shop',  'Issue #' || i.id, 'Replacement for damaged');
  update public.issues
     set exchanged_qty = exchanged_qty + p_damaged, damaged_qty = damaged_qty + p_damaged,
         remark = coalesce(nullif(p_remark, ''), remark)
   where id = p_issue;
  perform public._check_low(i.tool_id, format('exchange of %s damaged pcs', p_damaged));
end $$;

-- ================================================================ SECURITY
alter table public.profiles  enable row level security;
alter table public.tools     enable row level security;
alter table public.issues    enable row level security;
alter table public.tokens    enable row level security;
alter table public.notes     enable row level security;
alter table public.movements enable row level security;

drop policy if exists profiles_read  on public.profiles;
drop policy if exists tools_read     on public.tools;
drop policy if exists tools_insert   on public.tools;
drop policy if exists tools_update   on public.tools;
drop policy if exists issues_read    on public.issues;
drop policy if exists tokens_read    on public.tokens;
drop policy if exists notes_read     on public.notes;
drop policy if exists movements_read on public.movements;

create policy profiles_read  on public.profiles  for select to authenticated
  using (id = auth.uid() or public.my_role() in ('viewer','storekeeper','master'));
create policy tools_read     on public.tools     for select to authenticated
  using (public.my_role() in ('viewer','storekeeper','master'));
create policy tools_insert   on public.tools     for insert to authenticated
  with check (public.my_role() = 'master');
create policy tools_update   on public.tools     for update to authenticated
  using (public.my_role() = 'master') with check (public.my_role() = 'master');
create policy issues_read    on public.issues    for select to authenticated
  using (public.my_role() in ('viewer','storekeeper','master'));
create policy tokens_read    on public.tokens    for select to authenticated
  using (public.my_role() in ('viewer','storekeeper','master'));
create policy notes_read     on public.notes     for select to authenticated
  using (public.my_role() in ('viewer','storekeeper','master'));
create policy movements_read on public.movements for select to authenticated
  using (public.my_role() in ('viewer','storekeeper','master'));

-- Tables are read-only from the app; every stock change goes through the
-- functions above so it is checked and logged. Master may add / edit tool
-- details (but not quantities) directly.
revoke all on public.profiles, public.tools, public.issues, public.tokens, public.notes, public.movements from anon;
revoke insert, update, delete, truncate on public.profiles, public.tools, public.issues, public.tokens, public.notes, public.movements from authenticated;
grant select on public.profiles, public.tools, public.issues, public.tokens, public.notes, public.movements to authenticated;
grant insert (code, name, tool_class, tool_type, spec, unit, master_min, secondary_min) on public.tools to authenticated;
grant update (code, name, tool_class, tool_type, spec, unit, master_min, secondary_min, active) on public.tools to authenticated;

revoke execute on function public._require(text[])                              from public, anon, authenticated;
revoke execute on function public._check_low(bigint, text, text)                     from public, anon, authenticated;
revoke execute on function public._move_master_to_active(bigint, int, text, text) from public, anon, authenticated;
revoke execute on function public.handle_new_user()                             from public, anon, authenticated;
