-- Carry administrator roles onto the existing Supabase Auth profiles before
-- removing the Firebase UID allowlist.
update public.profiles p
set role = 'admin'::public.account_role
where lower(coalesce(p.email, '')) in (
  select lower(a.email) from public.firebase_admins a
);

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'admin'::public.account_role
  )
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

drop policy if exists profiles_read_self_or_admin on public.profiles;
create policy profiles_read_self_or_admin on public.profiles for select to authenticated
using ((select auth.uid()) = id or (select public.is_admin()));

drop policy if exists bookings_owner_or_admin_read on public.bookings;
create policy bookings_owner_or_admin_read on public.bookings for select to authenticated
using (user_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists tickets_owner_read on public.tickets;
create policy tickets_owner_read on public.tickets for select to authenticated
using (exists (
  select 1 from public.bookings b
  where b.id = booking_id and b.user_id = (select auth.uid())
));

drop policy if exists ticket_owner_or_admin_read on storage.objects;
create policy ticket_owner_or_admin_read on storage.objects for select to authenticated
using (bucket_id = 'generated-tickets' and (
  (select public.is_admin()) or exists (
    select 1 from public.tickets t join public.bookings b on b.id = t.booking_id
    where b.user_id = (select auth.uid())
      and (storage.objects.name = t.pdf_path or storage.objects.name = t.png_path)
  )
));

-- Restore administrator-only poster writes under Supabase Auth/RLS.
drop policy if exists firebase_admin_upload_event_posters on storage.objects;
drop policy if exists firebase_admin_update_event_posters on storage.objects;
drop policy if exists firebase_admin_delete_event_posters on storage.objects;
drop policy if exists admin_upload_event_posters on storage.objects;
drop policy if exists admin_update_event_posters on storage.objects;
drop policy if exists admin_delete_event_posters on storage.objects;
create policy admin_upload_event_posters on storage.objects for insert to authenticated
with check (bucket_id = 'event-posters' and (select public.is_admin()));
create policy admin_update_event_posters on storage.objects for update to authenticated
using (bucket_id = 'event-posters' and (select public.is_admin()))
with check (bucket_id = 'event-posters' and (select public.is_admin()));
create policy admin_delete_event_posters on storage.objects for delete to authenticated
using (bucket_id = 'event-posters' and (select public.is_admin()));

-- Keep imported event, booking, and ticket legacy IDs for old links, but remove
-- Firebase-only identity columns and tables from the running schema.
update public.artwork_generations g
set requested_by = m.supabase_user_id
from public.legacy_identity_map m
where g.requested_by_firebase_uid = m.firebase_uid and g.requested_by is null;
alter table public.profiles drop column if exists legacy_firebase_uid;
alter table public.bookings drop column if exists legacy_owner_uid;
alter table public.artwork_generations drop column if exists requested_by_firebase_uid;
update auth.users
set raw_app_meta_data = raw_app_meta_data - 'legacy_firebase_uid'
where raw_app_meta_data ? 'legacy_firebase_uid';
update auth.users
set raw_user_meta_data = raw_user_meta_data - 'migrated_from_firebase'
where raw_user_meta_data ? 'migrated_from_firebase';
drop policy if exists firebase_admin_read_self on public.firebase_admins;
drop table if exists public.firebase_admins;
drop table if exists public.legacy_identity_map;
