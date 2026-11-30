-- LuxChat production-oriented MVP schema. Run in Supabase SQL Editor.
-- Safe to re-run: creates missing objects and replaces policies/functions.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 phone text unique,
 username text unique,
 display_name text not null default 'LuxChat User',
 bio text not null default '',
 avatar_url text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
alter table public.profiles add column if not exists username text;
alter table public.profiles add column if not exists bio text not null default '';
alter table public.profiles add column if not exists updated_at timestamptz not null default now();

create table if not exists public.conversations (
 id uuid primary key default gen_random_uuid(),
 type text not null check(type in ('direct','group','channel')),
 title text,
 description text not null default '',
 visibility text not null default 'private' check(visibility in ('private','public')),
 invite_code text unique default encode(gen_random_bytes(9),'hex'),
 created_by uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now()
);
alter table public.conversations add column if not exists description text not null default '';
alter table public.conversations add column if not exists visibility text not null default 'private';
alter table public.conversations add column if not exists invite_code text;
update public.conversations set invite_code=encode(gen_random_bytes(9),'hex') where invite_code is null;
alter table public.conversations alter column invite_code set default encode(gen_random_bytes(9),'hex');
create unique index if not exists conversations_invite_code_uidx on public.conversations(invite_code);
create index if not exists conversations_discovery_idx on public.conversations(visibility,type,created_at desc);

create table if not exists public.conversation_members (
 conversation_id uuid not null references public.conversations(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 role text not null default 'member' check(role in ('owner','admin','member')),
 joined_at timestamptz not null default now(),
 last_read_at timestamptz,
 primary key(conversation_id,user_id)
);
create index if not exists idx_members_user on public.conversation_members(user_id);
create index if not exists idx_members_conversation on public.conversation_members(conversation_id);

create table if not exists public.messages (
 id uuid primary key default gen_random_uuid(),
 conversation_id uuid not null references public.conversations(id) on delete cascade,
 sender_id uuid not null references auth.users(id) on delete cascade,
 body text not null default '',
 attachment_url text,
 attachment_name text,
 reply_to uuid references public.messages(id) on delete set null,
 edited_at timestamptz,
 created_at timestamptz not null default now(),
 constraint message_has_content check(length(trim(body))>0 or attachment_url is not null)
);
alter table public.messages add column if not exists reply_to uuid references public.messages(id) on delete set null;
create index if not exists idx_messages_conversation_time on public.messages(conversation_id,created_at desc);

create table if not exists public.message_reactions (
 id uuid primary key default gen_random_uuid(),
 message_id uuid not null references public.messages(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 emoji text not null check(emoji in ('👍','❤️','😂','😮','😢','👏')),
 created_at timestamptz not null default now(),
 unique(message_id,user_id,emoji)
);
create index if not exists message_reactions_message_idx on public.message_reactions(message_id);

create or replace function public.is_conversation_member(cid uuid)
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.conversation_members m where m.conversation_id=cid and m.user_id=(select auth.uid())); $$;

create or replace function public.is_conversation_admin(cid uuid)
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.conversation_members m where m.conversation_id=cid and m.user_id=(select auth.uid()) and m.role in ('owner','admin')); $$;

create or replace function public.can_send_message(cid uuid)
returns boolean language sql stable security definer set search_path=public
as $$ select exists(
 select 1 from public.conversations c
 join public.conversation_members m on m.conversation_id=c.id
 where c.id=cid and m.user_id=(select auth.uid())
 and (c.type<>'channel' or m.role in ('owner','admin'))
); $$;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path=public
as $$
declare suggested text;
begin
 suggested := lower(regexp_replace(coalesce(new.phone,'user'),'[^a-zA-Z0-9]','','g')) || '_' || substr(new.id::text,1,6);
 insert into public.profiles(id,phone,username,display_name)
 values(new.id,new.phone,suggested,coalesce(nullif(new.raw_user_meta_data->>'display_name',''),'LuxChat User'))
 on conflict(id) do update set phone=excluded.phone;
 return new;
end; $$;
drop trigger if exists on_auth_user_created_luxchat on auth.users;
create trigger on_auth_user_created_luxchat after insert on auth.users
for each row execute procedure public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.message_reactions enable row level security;

drop policy if exists "profile owner reads own" on public.profiles;
drop policy if exists "profile owner updates own" on public.profiles;
drop policy if exists "authenticated reads profiles" on public.profiles;
create policy "authenticated reads profiles" on public.profiles for select to authenticated using(true);
create policy "profile owner updates own" on public.profiles for update to authenticated using(id=(select auth.uid())) with check(id=(select auth.uid()));

drop policy if exists "members read conversations" on public.conversations;
drop policy if exists "authenticated creates conversation" on public.conversations;
create policy "members and public listings read conversations" on public.conversations for select to authenticated
using(public.is_conversation_member(id) or visibility='public');
create policy "creator adds conversation" on public.conversations for insert to authenticated with check(created_by=(select auth.uid()));

drop policy if exists "members read memberships" on public.conversation_members;
drop policy if exists "creator adds self" on public.conversation_members;
create policy "conversation members read member list" on public.conversation_members for select to authenticated
using(public.is_conversation_member(conversation_id));
-- Membership writes are performed only by SECURITY DEFINER RPCs.

drop policy if exists "members read messages" on public.messages;
drop policy if exists "members send messages" on public.messages;
drop policy if exists "sender edits own messages" on public.messages;
drop policy if exists "sender deletes own messages" on public.messages;
create policy "members read messages" on public.messages for select to authenticated using(public.is_conversation_member(conversation_id));
create policy "members send messages" on public.messages for insert to authenticated with check(sender_id=(select auth.uid()) and public.can_send_message(conversation_id));
create policy "sender or admin edits messages" on public.messages for update to authenticated
using(sender_id=(select auth.uid()) or public.is_conversation_admin(conversation_id))
with check(public.is_conversation_member(conversation_id));
create policy "sender or admin deletes messages" on public.messages for delete to authenticated
using(sender_id=(select auth.uid()) or public.is_conversation_admin(conversation_id));

drop policy if exists "members read reactions" on public.message_reactions;
drop policy if exists "users add own reactions" on public.message_reactions;
drop policy if exists "users remove own reactions" on public.message_reactions;
create policy "members read reactions" on public.message_reactions for select to authenticated
using(exists(select 1 from public.messages m where m.id=message_id and public.is_conversation_member(m.conversation_id)));
create policy "users add own reactions" on public.message_reactions for insert to authenticated
with check(user_id=(select auth.uid()) and exists(select 1 from public.messages m where m.id=message_id and public.is_conversation_member(m.conversation_id)));
create policy "users remove own reactions" on public.message_reactions for delete to authenticated using(user_id=(select auth.uid()));

create or replace function public.get_public_profiles(p_ids uuid[])
returns table(id uuid,display_name text,avatar_url text,username text,bio text)
language sql stable security definer set search_path=public
as $$ select p.id,p.display_name,p.avatar_url,p.username,p.bio from public.profiles p where p.id=any(p_ids) and auth.uid() is not null; $$;

create or replace function public.search_profiles(p_query text)
returns table(id uuid,username text,display_name text,avatar_url text,bio text)
language sql stable security definer set search_path=public
as $$ select p.id,p.username,p.display_name,p.avatar_url,p.bio from public.profiles p
where auth.uid() is not null and length(trim(coalesce(p_query,'')))>=2
and (p.username ilike '%'||trim(p_query)||'%' or p.display_name ilike '%'||trim(p_query)||'%')
order by case when lower(p.username)=lower(trim(p_query)) then 0 else 1 end,p.display_name limit 30; $$;

create or replace function public.update_my_profile(p_username text,p_display_name text,p_bio text)
returns void language plpgsql security definer set search_path=public
as $$
declare uname text;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 uname:=lower(trim(p_username));
 if uname !~ '^[a-z0-9_]{3,24}$' then raise exception 'Username must be 3-24 characters: letters, numbers or underscore'; end if;
 if length(trim(coalesce(p_display_name,''))) not between 1 and 50 then raise exception 'Display name must be 1-50 characters'; end if;
 update public.profiles set username=uname,display_name=trim(p_display_name),bio=left(trim(coalesce(p_bio,'')),160),updated_at=now() where id=auth.uid();
end; $$;

create or replace function public.create_direct_conversation(p_phone text)
returns uuid language plpgsql security definer set search_path=public
as $$
declare target_id uuid; existing_id uuid; new_id uuid;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 select id into target_id from auth.users where phone=trim(p_phone) and id<>auth.uid() limit 1;
 if target_id is null then raise exception 'No account found for this phone number'; end if;
 select c.id into existing_id from public.conversations c
 where c.type='direct'
 and exists(select 1 from public.conversation_members a where a.conversation_id=c.id and a.user_id=auth.uid())
 and exists(select 1 from public.conversation_members b where b.conversation_id=c.id and b.user_id=target_id)
 and (select count(*) from public.conversation_members x where x.conversation_id=c.id)=2 limit 1;
 if existing_id is not null then return existing_id; end if;
 insert into public.conversations(type,created_by,visibility) values('direct',auth.uid(),'private') returning id into new_id;
 insert into public.conversation_members(conversation_id,user_id,role)
 values(new_id,auth.uid(),'owner'),(new_id,target_id,'member');
 return new_id;
end; $$;

create or replace function public.create_group_conversation(p_title text,p_phones text[],p_type text default 'group')
returns uuid language plpgsql security definer set search_path=public
as $$
declare new_id uuid; item text; target_id uuid;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 if p_type not in ('group','channel') then raise exception 'Invalid conversation type'; end if;
 if length(trim(coalesce(p_title,'')))=0 then raise exception 'A title is required'; end if;
 insert into public.conversations(type,title,created_by,visibility) values(p_type,trim(p_title),auth.uid(),'private') returning id into new_id;
 insert into public.conversation_members(conversation_id,user_id,role) values(new_id,auth.uid(),'owner');
 foreach item in array coalesce(p_phones,'{}'::text[]) loop
  select id into target_id from auth.users where phone=trim(item) and id<>auth.uid() limit 1;
  if target_id is not null then insert into public.conversation_members(conversation_id,user_id,role) values(new_id,target_id,'member') on conflict do nothing; end if;
 end loop;
 return new_id;
end; $$;

create or replace function public.create_community(p_title text,p_type text,p_visibility text,p_description text,p_phones text[] default '{}')
returns uuid language plpgsql security definer set search_path=public
as $$
declare new_id uuid; item text; target_id uuid;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 if p_type not in ('group','channel') then raise exception 'Choose group or channel'; end if;
 if p_visibility not in ('public','private') then raise exception 'Invalid visibility'; end if;
 if length(trim(coalesce(p_title,''))) not between 2 and 60 then raise exception 'Name must be 2-60 characters'; end if;
 insert into public.conversations(type,title,description,visibility,created_by)
 values(p_type,trim(p_title),left(trim(coalesce(p_description,'')),300),p_visibility,auth.uid()) returning id into new_id;
 insert into public.conversation_members(conversation_id,user_id,role) values(new_id,auth.uid(),'owner');
 foreach item in array coalesce(p_phones,'{}'::text[]) loop
  select id into target_id from auth.users where phone=trim(item) and id<>auth.uid() limit 1;
  if target_id is not null then insert into public.conversation_members(conversation_id,user_id,role) values(new_id,target_id,'member') on conflict do nothing; end if;
 end loop;
 return new_id;
end; $$;

create or replace function public.search_public_conversations(p_query text,p_type text default 'all')
returns table(id uuid,type text,title text,description text,member_count bigint,created_at timestamptz)
language sql stable security definer set search_path=public
as $$ select c.id,c.type,c.title,c.description,count(m.user_id) as member_count,c.created_at
from public.conversations c left join public.conversation_members m on m.conversation_id=c.id
where auth.uid() is not null and c.visibility='public' and c.type in ('group','channel')
and (p_type='all' or c.type=p_type)
and (length(trim(coalesce(p_query,'')))=0 or c.title ilike '%'||trim(p_query)||'%' or c.description ilike '%'||trim(p_query)||'%')
group by c.id order by count(m.user_id) desc,c.created_at desc limit 50; $$;

create or replace function public.join_public_conversation(p_conversation_id uuid)
returns uuid language plpgsql security definer set search_path=public
as $$
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 if not exists(select 1 from public.conversations where id=p_conversation_id and visibility='public' and type in ('group','channel')) then raise exception 'This community is private or unavailable'; end if;
 insert into public.conversation_members(conversation_id,user_id,role) values(p_conversation_id,auth.uid(),'member') on conflict do nothing;
 return p_conversation_id;
end; $$;

create or replace function public.join_by_invite(p_code text)
returns uuid language plpgsql security definer set search_path=public
as $$
declare cid uuid;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 select id into cid from public.conversations where invite_code=trim(p_code) and visibility='private' and type in ('group','channel');
 if cid is null then raise exception 'Invite link is invalid or expired'; end if;
 insert into public.conversation_members(conversation_id,user_id,role) values(cid,auth.uid(),'member') on conflict do nothing;
 return cid;
end; $$;

create or replace function public.get_invite_code(p_conversation_id uuid)
returns text language plpgsql stable security definer set search_path=public
as $$ declare code text; begin
 if not public.is_conversation_admin(p_conversation_id) then raise exception 'Only admins can create invite links'; end if;
 select invite_code into code from public.conversations where id=p_conversation_id;
 return code;
end; $$;

create or replace function public.manage_conversation_member(p_conversation_id uuid,p_user_id uuid,p_action text)
returns void language plpgsql security definer set search_path=public
as $$
declare target_role text;
begin
 if not public.is_conversation_admin(p_conversation_id) then raise exception 'Admin permission required'; end if;
 if p_user_id=(select auth.uid()) then raise exception 'Use leave conversation to leave'; end if;
 select role into target_role from public.conversation_members where conversation_id=p_conversation_id and user_id=p_user_id;
 if target_role is null then raise exception 'Member not found'; end if;
 if target_role='owner' then raise exception 'The owner cannot be changed here'; end if;
 if p_action='promote' then update public.conversation_members set role='admin' where conversation_id=p_conversation_id and user_id=p_user_id and role='member';
 elsif p_action='demote' then update public.conversation_members set role='member' where conversation_id=p_conversation_id and user_id=p_user_id and role='admin';
 elsif p_action='remove' then delete from public.conversation_members where conversation_id=p_conversation_id and user_id=p_user_id;
 else raise exception 'Invalid action'; end if;
end; $$;

create or replace function public.leave_conversation(p_conversation_id uuid)
returns void language plpgsql security definer set search_path=public
as $$ begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 if exists(select 1 from public.conversation_members where conversation_id=p_conversation_id and user_id=auth.uid() and role='owner') then
  raise exception 'Transfer ownership or delete this community before leaving';
 end if;
 delete from public.conversation_members where conversation_id=p_conversation_id and user_id=auth.uid();
end; $$;

grant execute on function public.get_public_profiles(uuid[]) to authenticated;
grant execute on function public.search_profiles(text) to authenticated;
grant execute on function public.update_my_profile(text,text,text) to authenticated;
grant execute on function public.create_direct_conversation(text) to authenticated;
grant execute on function public.create_group_conversation(text,text[],text) to authenticated;
grant execute on function public.create_community(text,text,text,text,text[]) to authenticated;
grant execute on function public.search_public_conversations(text,text) to authenticated;
grant execute on function public.join_public_conversation(uuid) to authenticated;
grant execute on function public.join_by_invite(text) to authenticated;
grant execute on function public.get_invite_code(uuid) to authenticated;
grant execute on function public.manage_conversation_member(uuid,uuid,text) to authenticated;
grant execute on function public.leave_conversation(uuid) to authenticated;

do $$ begin alter publication supabase_realtime add table public.messages; exception when duplicate_object then null; when undefined_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.message_reactions; exception when duplicate_object then null; when undefined_object then null; end $$;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('chat-files','chat-files',false,26214400,array['image/*','video/*','audio/*','application/pdf','text/plain'])
on conflict(id) do update set public=false,file_size_limit=26214400;

drop policy if exists "members upload chat files" on storage.objects;
drop policy if exists "members read chat files" on storage.objects;
create policy "members upload chat files" on storage.objects for insert to authenticated
with check(bucket_id='chat-files' and public.is_conversation_member((storage.foldername(name))[1]::uuid));
create policy "members read chat files" on storage.objects for select to authenticated
using(bucket_id='chat-files' and public.is_conversation_member((storage.foldername(name))[1]::uuid));

-- Client roles receive only the operations used by LuxChat. RLS remains authoritative.
revoke all on public.profiles,public.conversations,public.conversation_members,public.messages,public.message_reactions from anon;
grant select,update on public.profiles to authenticated;
grant select,insert on public.conversations to authenticated;
grant select on public.conversation_members to authenticated;
grant select,insert,update,delete on public.messages to authenticated;
grant select,insert,delete on public.message_reactions to authenticated;


-- Start a private chat from a public username/profile search without revealing phone numbers.
create or replace function public.create_direct_conversation_by_user(p_user_id uuid)
returns uuid language plpgsql security definer set search_path=public
as $$
declare existing_id uuid; new_id uuid;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 if p_user_id is null or p_user_id=auth.uid() then raise exception 'Choose another user'; end if;
 if not exists(select 1 from auth.users where id=p_user_id) then raise exception 'User not found'; end if;
 select c.id into existing_id from public.conversations c
 where c.type='direct'
 and exists(select 1 from public.conversation_members a where a.conversation_id=c.id and a.user_id=auth.uid())
 and exists(select 1 from public.conversation_members b where b.conversation_id=c.id and b.user_id=p_user_id)
 and (select count(*) from public.conversation_members x where x.conversation_id=c.id)=2
 limit 1;
 if existing_id is not null then return existing_id; end if;
 insert into public.conversations(type,created_by,visibility) values('direct',auth.uid(),'private') returning id into new_id;
 insert into public.conversation_members(conversation_id,user_id,role)
 values(new_id,auth.uid(),'owner'),(new_id,p_user_id,'member');
 return new_id;
end; $$;
grant execute on function public.create_direct_conversation_by_user(uuid) to authenticated;
