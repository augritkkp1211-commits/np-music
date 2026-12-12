-- NP MUSIC database schema for Supabase
-- Run the whole file in Supabase SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'NP MUSIC',
  active boolean not null default true,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create table if not exists public.queue (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  youtube_id text not null check (youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  title text not null,
  thumbnail text,
  sender_name text not null default 'ไม่ระบุชื่อ',
  guest_token text,
  status text not null default 'queued' check (status in ('queued','playing','played')),
  created_at timestamptz not null default now(),
  played_at timestamptz
);
create index if not exists queue_room_status_created on public.queue(room_id,status,created_at);
create unique index if not exists queue_no_duplicate_active on public.queue(room_id,youtube_id) where status in ('queued','playing');

alter table public.admins enable row level security;
alter table public.rooms enable row level security;
alter table public.queue enable row level security;

drop policy if exists "admins read own admin record" on public.admins;
create policy "admins read own admin record" on public.admins for select to authenticated using (user_id = auth.uid());

drop policy if exists "public read active rooms" on public.rooms;
create policy "public read active rooms" on public.rooms for select to anon,authenticated using (active = true);
drop policy if exists "admins manage rooms" on public.rooms;
create policy "admins manage rooms" on public.rooms for all to authenticated
using (exists(select 1 from public.admins a where a.user_id=auth.uid()))
with check (exists(select 1 from public.admins a where a.user_id=auth.uid()));

drop policy if exists "public read queue" on public.queue;
create policy "public read queue" on public.queue for select to anon,authenticated
using (exists(select 1 from public.rooms r where r.id=room_id and r.active=true));
drop policy if exists "admins manage queue" on public.queue;
create policy "admins manage queue" on public.queue for all to authenticated
using (exists(select 1 from public.admins a where a.user_id=auth.uid()))
with check (exists(select 1 from public.admins a where a.user_id=auth.uid()));

create or replace function public.is_np_admin() returns boolean
language sql security definer set search_path=public
as $$ select exists(select 1 from public.admins where user_id=auth.uid()); $$;

create or replace function public.create_np_room()
returns public.rooms language plpgsql security definer set search_path=public
as $$
declare r public.rooms;
begin
 if not public.is_np_admin() then raise exception 'ไม่มีสิทธิ์ผู้ดูแล'; end if;
 update public.rooms set active=false where active=true;
 insert into public.rooms(name,created_by) values('NP MUSIC',auth.uid()) returning * into r;
 return r;
end; $$;

create or replace function public.guest_enqueue(
 p_room_id uuid, p_youtube_id text, p_title text, p_thumbnail text,
 p_sender_name text, p_guest_token text
) returns uuid language plpgsql security definer set search_path=public
as $$
declare new_id uuid; recent_count int;
begin
 if not exists(select 1 from public.rooms where id=p_room_id and active=true) then raise exception 'ห้องเพลงนี้ไม่เปิดใช้งาน'; end if;
 if p_youtube_id !~ '^[A-Za-z0-9_-]{11}$' then raise exception 'รหัส YouTube ไม่ถูกต้อง'; end if;
 if length(coalesce(p_guest_token,'')) < 20 then raise exception 'ไม่พบรหัสอุปกรณ์ กรุณารีเฟรชหน้า'; end if;
 select count(*) into recent_count from public.queue
  where guest_token=p_guest_token and created_at > now()-interval '60 seconds';
 if recent_count >= 3 then raise exception 'ส่งเพลงเร็วเกินไป กรุณารอ 1 นาที'; end if;
 if exists(select 1 from public.queue where room_id=p_room_id and youtube_id=p_youtube_id and status in ('queued','playing')) then
  raise exception 'เพลงนี้อยู่ในคิวแล้ว';
 end if;
 insert into public.queue(room_id,youtube_id,title,thumbnail,sender_name,guest_token)
 values(p_room_id,p_youtube_id,left(coalesce(nullif(p_title,''),'YouTube video'),180),
 left(coalesce(p_thumbnail,''),500),left(coalesce(nullif(trim(p_sender_name),''),'ไม่ระบุชื่อ'),40),p_guest_token)
 returning id into new_id;
 return new_id;
end; $$;

create or replace function public.admin_next_song(p_room_id uuid)
returns uuid language plpgsql security definer set search_path=public
as $$
declare next_id uuid;
begin
 if not public.is_np_admin() then raise exception 'ไม่มีสิทธิ์ผู้ดูแล'; end if;
 update public.queue set status='played',played_at=now() where room_id=p_room_id and status='playing';
 select id into next_id from public.queue where room_id=p_room_id and status='queued' order by created_at asc limit 1 for update;
 if next_id is not null then update public.queue set status='playing' where id=next_id; end if;
 return next_id;
end; $$;

grant execute on function public.guest_enqueue(uuid,text,text,text,text,text) to anon,authenticated;
grant execute on function public.create_np_room() to authenticated;
grant execute on function public.admin_next_song(uuid) to authenticated;
grant select on public.rooms,public.queue to anon,authenticated;
grant select on public.admins to authenticated;

-- Enable Realtime for the queue table (safe to run if already included).
do $$ begin
 alter publication supabase_realtime add table public.queue;
exception when duplicate_object then null;
when undefined_object then null;
end $$;
