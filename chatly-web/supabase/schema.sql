-- Chatly: run this whole file once in Supabase's SQL Editor (Dashboard → SQL Editor → New query).
-- Safe to re-run: every object uses "if not exists" / "or replace" / "on conflict do nothing".

create extension if not exists pgcrypto;

-- ============================================================= tables =====

create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null check (username ~ '^[a-z0-9_]{3,20}$'),
  display_name text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists chats (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('direct', 'group', 'channel')),
  title text,
  handle text unique,
  invite_code text unique,
  owner uuid references profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists chat_members (
  chat_id uuid not null references chats(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  joined_at timestamptz not null default now(),
  primary key (chat_id, user_id)
);

create table if not exists messages (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references chats(id) on delete cascade,
  sender uuid not null references profiles(id),
  text text,
  kind text not null default 'text' check (kind in ('text', 'image', 'video')),
  media_url text,
  created_at timestamptz not null default now()
);
create index if not exists messages_chat_idx on messages (chat_id, created_at);

-- ====================================================== new-user trigger ===
-- Populates profiles from the username/display_name passed in supabase.auth.signUp()'s
-- `options.data`. If the username is taken or badly formed, this raises and signUp fails
-- with a readable error — nothing half-created.

create or replace function handle_new_user()
returns trigger language plpgsql security definer as $$
begin
  insert into public.profiles (id, username, display_name)
  values (
    new.id,
    lower(new.raw_user_meta_data->>'username'),
    coalesce(nullif(new.raw_user_meta_data->>'display_name', ''), new.raw_user_meta_data->>'username')
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure handle_new_user();

-- ========================================================== helper fns ====
-- security definer + owned by the migration role (postgres), which bypasses RLS —
-- this is what lets these two checks safely "see" chat_members rows that belong to
-- other people, without opening that table up to the client directly.

create or replace function is_member(p_chat_id uuid)
returns boolean language sql security definer stable as $$
  select exists(select 1 from chat_members where chat_id = p_chat_id and user_id = auth.uid());
$$;

create or replace function member_role(p_chat_id uuid)
returns text language sql security definer stable as $$
  select role from chat_members where chat_id = p_chat_id and user_id = auth.uid();
$$;

-- ============================================================ row security =

alter table profiles enable row level security;
drop policy if exists "profiles are publicly readable" on profiles;
create policy "profiles are publicly readable" on profiles for select using (true);
drop policy if exists "users can update their own profile" on profiles;
create policy "users can update their own profile" on profiles for update using (id = auth.uid());

alter table chats enable row level security;
drop policy if exists "members can read their chats" on chats;
create policy "members can read their chats" on chats for select using (is_member(id));
-- No direct insert/update policy: chats are only ever created via the security-definer
-- functions below, which also create the first membership row atomically.

alter table chat_members enable row level security;
drop policy if exists "members can read chat membership" on chat_members;
create policy "members can read chat membership" on chat_members for select using (is_member(chat_id));

alter table messages enable row level security;
drop policy if exists "members can read messages" on messages;
create policy "members can read messages" on messages for select using (is_member(chat_id));
drop policy if exists "members can send messages" on messages;
create policy "members can send messages" on messages for insert with check (
  is_member(chat_id)
  and sender = auth.uid()
  and (
    (select type from chats where id = chat_id) <> 'channel'
    or member_role(chat_id) in ('owner', 'admin')
  )
);

-- ========================================================= write-side RPCs =
-- Everything that needs to touch another user's row (creating a chat and seeding its
-- membership, adding someone to a group) goes through one of these instead of a raw
-- client-side insert, so the cross-user part only ever happens inside a controlled,
-- validated function rather than being exposed as a generic policy.

create or replace function create_direct_chat(p_peer_username text)
returns uuid language plpgsql security definer as $$
declare
  v_peer uuid;
  v_chat uuid;
begin
  select id into v_peer from profiles where username = lower(trim(p_peer_username));
  if v_peer is null then raise exception 'User not found'; end if;
  if v_peer = auth.uid() then raise exception 'That is your own account'; end if;

  select c.id into v_chat
  from chats c
  join chat_members a on a.chat_id = c.id and a.user_id = auth.uid()
  join chat_members b on b.chat_id = c.id and b.user_id = v_peer
  where c.type = 'direct';

  if v_chat is not null then return v_chat; end if;

  insert into chats(type, owner) values ('direct', auth.uid()) returning id into v_chat;
  insert into chat_members(chat_id, user_id, role) values
    (v_chat, auth.uid(), 'owner'),
    (v_chat, v_peer, 'member');
  return v_chat;
end;
$$;

create or replace function create_group_chat(p_title text, p_type text, p_handle text default null)
returns uuid language plpgsql security definer as $$
declare
  v_chat uuid;
begin
  if p_type not in ('group', 'channel') then raise exception 'Bad chat type'; end if;
  if coalesce(trim(p_title), '') = '' then raise exception 'Title required'; end if;
  if p_type = 'channel' and coalesce(trim(p_handle), '') = '' then
    raise exception 'Channels need a public handle';
  end if;
  if p_handle is not null and p_handle !~ '^[a-z0-9_]{4,32}$' then
    raise exception 'Handle: 4-32 lowercase letters/digits/_';
  end if;

  insert into chats(type, title, handle, invite_code, owner)
  values (p_type, trim(p_title), lower(nullif(trim(p_handle), '')), encode(gen_random_bytes(6), 'hex'), auth.uid())
  returning id into v_chat;
  insert into chat_members(chat_id, user_id, role) values (v_chat, auth.uid(), 'owner');
  return v_chat;
end;
$$;

create or replace function join_chat(p_code text)
returns uuid language plpgsql security definer as $$
declare
  v_chat uuid;
begin
  select id into v_chat from chats
  where type <> 'direct' and (handle = lower(trim(p_code)) or invite_code = trim(p_code));
  if v_chat is null then raise exception 'Chat not found'; end if;
  insert into chat_members(chat_id, user_id, role) values (v_chat, auth.uid(), 'member')
  on conflict do nothing;
  return v_chat;
end;
$$;

create or replace function add_chat_member(p_chat_id uuid, p_username text)
returns void language plpgsql security definer as $$
declare
  v_role text;
  v_user uuid;
begin
  select role into v_role from chat_members where chat_id = p_chat_id and user_id = auth.uid();
  if v_role is null or v_role not in ('owner', 'admin') then raise exception 'Admins only'; end if;
  select id into v_user from profiles where username = lower(trim(p_username));
  if v_user is null then raise exception 'User not found'; end if;
  insert into chat_members(chat_id, user_id, role) values (p_chat_id, v_user, 'member')
  on conflict do nothing;
end;
$$;

-- Read-side RPC: one round trip for the whole chat list (title resolution for direct
-- chats, invite code only shown to admins/owners, last-message preview).
create or replace function get_my_chats()
returns table (
  id uuid, type text, title text, handle text, invite_code text, role text,
  last_text text, last_kind text, last_at timestamptz
) language sql security definer stable as $$
  select
    c.id, c.type,
    case when c.type = 'direct' then (
      select p.display_name from chat_members cm2
      join profiles p on p.id = cm2.user_id
      where cm2.chat_id = c.id and cm2.user_id <> auth.uid() limit 1
    ) else c.title end as title,
    c.handle,
    case when cm.role in ('owner', 'admin') then c.invite_code else null end as invite_code,
    cm.role,
    lm.text, lm.kind, lm.created_at
  from chat_members cm
  join chats c on c.id = cm.chat_id
  left join lateral (
    select m.text, m.kind, m.created_at from messages m
    where m.chat_id = c.id order by m.created_at desc limit 1
  ) lm on true
  where cm.user_id = auth.uid()
  order by coalesce(lm.created_at, c.created_at) desc;
$$;

grant execute on function
  create_direct_chat(text), create_group_chat(text, text, text), join_chat(text),
  add_chat_member(uuid, text), get_my_chats(), is_member(uuid), member_role(uuid)
  to authenticated;

-- ================================================================ storage ==
insert into storage.buckets (id, name, public)
values ('media', 'media', true)
on conflict (id) do nothing;

drop policy if exists "authenticated users can upload media" on storage.objects;
create policy "authenticated users can upload media" on storage.objects
  for insert with check (bucket_id = 'media' and auth.role() = 'authenticated');

drop policy if exists "anyone can view media" on storage.objects;
create policy "anyone can view media" on storage.objects
  for select using (bucket_id = 'media');

-- ================================================================ realtime ==
-- Lets browsers subscribe to new rows in `messages`. If this errors saying the table is
-- already a member, that's fine — it means it's already on (or toggle it on manually at
-- Database → Replication in the dashboard).
alter publication supabase_realtime add table messages;
