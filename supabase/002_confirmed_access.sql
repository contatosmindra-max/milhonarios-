-- Migração para instalações existentes após schema.sql. Não altera nem apaga dados.
-- Exige confirmação no Auth e também em todas as operações existentes de perfil/foto.
create or replace function public.has_confirmed_email() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.users where id = auth.uid() and email_confirmed_at is not null);
$$;
revoke all on function public.has_confirmed_email() from public;
grant execute on function public.has_confirmed_email() to authenticated;

drop policy if exists confirmed_email_required on public.profiles;
create policy confirmed_email_required on public.profiles as restrictive for all to authenticated
  using (public.has_confirmed_email()) with check (public.has_confirmed_email());
drop policy if exists confirmed_email_required on public.athletes;
create policy confirmed_email_required on public.athletes as restrictive for all to authenticated
  using (public.has_confirmed_email()) with check (public.has_confirmed_email());
drop policy if exists confirmed_email_required on storage.objects;
create policy confirmed_email_required on storage.objects as restrictive for all to authenticated
  using (bucket_id <> 'athlete-photos' or public.has_confirmed_email())
  with check (bucket_id <> 'athlete-photos' or public.has_confirmed_email());
