-- Execute no SQL Editor de um projeto Supabase novo. A etapa 1 não publica perfis.
create extension if not exists pgcrypto;
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  role text not null default 'player' check (role in ('player','school','scout','admin')),
  created_at timestamptz not null default now()
);
create table if not exists public.athletes (
  id uuid primary key default gen_random_uuid(), owner_id uuid not null unique references auth.users(id) on delete cascade,
  sporting_name text not null check (length(trim(sporting_name)) between 1 and 100),
  birth_date date not null check (birth_date <= current_date),
  nationality text not null default '', city text not null default '', state text not null default '',
  height_cm numeric check (height_cm between 50 and 250), weight_kg numeric check (weight_kg between 10 and 250),
  dominant_foot text not null default '', primary_position text not null default '', secondary_positions text[] not null default '{}',
  current_club text not null default '', category text not null default '', availability text not null default '', history text not null default '',
  guardian_consent boolean not null default false, photo_path text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  constraint minor_consent check (birth_date <= (current_date - interval '18 years')::date or guardian_consent)
);
-- Somente o próprio titular enxerga seus dados. Olheiros ainda não têm acesso.
alter table public.profiles enable row level security;
alter table public.athletes enable row level security;
create policy "profiles_select_own" on public.profiles for select to authenticated using (id = auth.uid());
create policy "profiles_update_own" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy "athletes_select_own" on public.athletes for select to authenticated using (owner_id = auth.uid());
create policy "athletes_insert_own" on public.athletes for insert to authenticated with check (owner_id = auth.uid() and exists (select 1 from public.profiles where id = auth.uid() and role = 'player'));
create policy "athletes_update_own" on public.athletes for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid() and exists (select 1 from public.profiles where id = auth.uid() and role = 'player'));
-- Não concedemos DELETE nesta etapa. A exclusão deve ser tratada de forma supervisionada.
create or replace function public.create_profile() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles(id, display_name, role) values (new.id, left(coalesce(new.raw_user_meta_data->>'display_name',''),100), case when new.raw_user_meta_data->>'role' in ('player','school','scout') then new.raw_user_meta_data->>'role' else 'player' end);
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.create_profile();
-- Metadados e alterações no navegador nunca podem elevar privilégios.
create or replace function public.protect_profile_role() returns trigger language plpgsql set search_path = public as $$
begin
  if new.role is distinct from old.role and current_user not in ('postgres', 'service_role', 'supabase_admin') then raise exception 'Alteração de modalidade não permitida'; end if;
  return new;
end $$;
drop trigger if exists protect_profile_role on public.profiles;
create trigger protect_profile_role before update on public.profiles for each row execute function public.protect_profile_role();
create or replace function public.touch_athlete() returns trigger language plpgsql set search_path = public as $$ begin new.updated_at = now(); return new; end $$;
drop trigger if exists touch_athlete on public.athletes;
create trigger touch_athlete before update on public.athletes for each row execute function public.touch_athlete();
-- Fotos privadas: somente o dono pode ler ou gravar objetos dentro de sua pasta.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('athlete-photos','athlete-photos',false,5242880,array['image/jpeg','image/png','image/webp']) on conflict (id) do update set public=false, file_size_limit=5242880, allowed_mime_types=array['image/jpeg','image/png','image/webp'];
create policy "photo_read_own" on storage.objects for select to authenticated using (bucket_id = 'athlete-photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "photo_insert_own" on storage.objects for insert to authenticated with check (bucket_id = 'athlete-photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "photo_update_own" on storage.objects for update to authenticated using (bucket_id = 'athlete-photos' and (storage.foldername(name))[1] = auth.uid()::text) with check (bucket_id = 'athlete-photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "photo_delete_own" on storage.objects for delete to authenticated using (bucket_id = 'athlete-photos' and (storage.foldername(name))[1] = auth.uid()::text);
