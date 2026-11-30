-- Hakem Ücret Takibi — şema + RLS + RPC
-- Supabase SQL editöründe BİR KERE çalıştırın (sonra seed.sql).

create extension if not exists pgcrypto;

-- ============ TABLOLAR ============
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.seasons (
  id serial primary key,
  label text not null unique            -- ör. '2026-2027'
);

create table if not exists public.fee_categories (
  id serial primary key,
  season_id int not null references public.seasons(id) on delete cascade,
  key text not null,
  label text not null,
  referee numeric(10,2) not null,
  assistant numeric(10,2) not null,
  fourth numeric(10,2) not null,        -- 0 olabilir (Futsal İl grubu)
  sort_order int not null default 0,
  unique (season_id, key)
);

create table if not exists public.travel_bands (
  id serial primary key,
  season_id int not null references public.seasons(id) on delete cascade,
  code text not null,                   -- '1'..'6'
  label text not null,                  -- '0–20 km'
  min_km int, max_km int,               -- 200+ için max_km null
  fee numeric(10,2) not null,
  unique (season_id, code)
);

create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  season_id int not null references public.seasons(id),
  match_date date not null,
  category_id int not null references public.fee_categories(id),
  role text not null check (role in ('referee','assistant','fourth')),
  venue text not null check (venue in ('home','away')),
  second_same_day boolean not null default false,
  travel_band_id int references public.travel_bands(id),   -- null → yol ücreti yok
  match_fee numeric(10,2) not null,                         -- maç anında kopya
  harcirah numeric(10,2) not null,
  travel_fee numeric(10,2) not null,
  note text,
  created_at timestamptz not null default now()
);

create index if not exists matches_user_date_idx on public.matches(user_id, match_date);
create index if not exists fee_categories_season_idx on public.fee_categories(season_id);
create index if not exists travel_bands_season_idx on public.travel_bands(season_id);

-- ============ YENİ KULLANICI TETİKLEYİCİSİ ============
-- Not: Supabase SQL editöründeki rolünüz (genelde postgres) "create schema private" yapabilir.
-- Hata alırsanız: aşağıdaki 'create schema private' satırını silin, ve RPC'leri dosyanın
-- en başındaki 'public' alternatifine geri getirmek için bana haber verin.
create schema if not exists private;

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  uname text;
begin
  uname := lower(trim(coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1))));
  insert into public.profiles (id, username) values (new.id, uname)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- ============ KULLANICI ADI İLE GİRİŞ ============
-- Kullanıcı adı → e-posta çözümlemesi güvenlik gereği istemciye (RPC) açılmaz;
-- supabase/functions/login-with-username Edge Function içinde sunucu tarafında yapılır.
drop function if exists public.get_email_by_username(text);
drop function if exists private.get_email_by_username(text);

-- ============ GRANT (Data API katmanı) ============
-- RLS zaten satır düzeyini kısıtlıyor; buradaki grant tablo erişimini en dar yetkiyle açar.
grant usage on schema public to authenticated;
revoke select on public.seasons, public.fee_categories, public.travel_bands from anon;
grant select on public.seasons, public.fee_categories, public.travel_bands to authenticated;
grant select, insert, update, delete on public.matches to authenticated;
revoke update on public.profiles from authenticated;
grant select, update (username) on public.profiles to authenticated;
grant usage, select on sequence public.seasons_id_seq, public.fee_categories_id_seq, public.travel_bands_id_seq to authenticated;

-- ============ RLS ============
alter table public.profiles       enable row level security;
alter table public.seasons        enable row level security;
alter table public.fee_categories enable row level security;
alter table public.travel_bands   enable row level security;
alter table public.matches        enable row level security;

-- profiles: yalnız kendi satırı, is_admin değiştirilemez
drop policy if exists profiles_self_select on public.profiles;
create policy profiles_self_select on public.profiles
  for select to authenticated using ( (select auth.uid()) = id );
drop policy if exists profiles_self_update on public.profiles;
create policy profiles_self_update on public.profiles
  for update to authenticated
  using ( (select auth.uid()) = id )
  with check (
    (select auth.uid()) = id
    and is_admin = (select p.is_admin from public.profiles p where p.id = (select auth.uid()))
  );

-- seasons / fee_categories / travel_bands: herkes okur, yalnız admin değiştirir
drop policy if exists seasons_read on public.seasons;
create policy seasons_read on public.seasons for select to authenticated using ( true );
drop policy if exists seasons_admin on public.seasons;
create policy seasons_admin on public.seasons for all to authenticated
  using ( exists (select 1 from public.profiles where id = (select auth.uid()) and is_admin) )
  with check ( exists (select 1 from public.profiles where id = (select auth.uid()) and is_admin) );

drop policy if exists fee_categories_read on public.fee_categories;
create policy fee_categories_read on public.fee_categories for select to authenticated using ( true );
drop policy if exists fee_categories_admin on public.fee_categories;
create policy fee_categories_admin on public.fee_categories for all to authenticated
  using ( exists (select 1 from public.profiles where id = (select auth.uid()) and is_admin) )
  with check ( exists (select 1 from public.profiles where id = (select auth.uid()) and is_admin) );

drop policy if exists travel_bands_read on public.travel_bands;
create policy travel_bands_read on public.travel_bands for select to authenticated using ( true );
drop policy if exists travel_bands_admin on public.travel_bands;
create policy travel_bands_admin on public.travel_bands for all to authenticated
  using ( exists (select 1 from public.profiles where id = (select auth.uid()) and is_admin) )
  with check ( exists (select 1 from public.profiles where id = (select auth.uid()) and is_admin) );

-- matches: yalnız sahibi CRUD
drop policy if exists matches_own_select on public.matches;
create policy matches_own_select on public.matches
  for select to authenticated using ( (select auth.uid()) = user_id );
drop policy if exists matches_own_insert on public.matches;
create policy matches_own_insert on public.matches
  for insert to authenticated with check ( (select auth.uid()) = user_id );
drop policy if exists matches_own_update on public.matches;
create policy matches_own_update on public.matches
  for update to authenticated using ( (select auth.uid()) = user_id ) with check ( (select auth.uid()) = user_id );
drop policy if exists matches_own_delete on public.matches;
create policy matches_own_delete on public.matches
  for delete to authenticated using ( (select auth.uid()) = user_id );

-- ============ İLK YÖNETİCİ ============
-- Kayıt olduktan sonra çalıştırın:
--   update public.profiles set is_admin = true where username = 'KULLANICI_ADINIZ';
