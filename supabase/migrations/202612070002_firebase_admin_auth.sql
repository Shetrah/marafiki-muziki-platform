-- Use Firebase Auth for administrator sign-in while retaining Supabase
-- Database, Storage, Realtime, and Edge Functions for application data.
create table if not exists public.firebase_admins (
  firebase_uid text primary key,
  email text not null,
  created_at timestamptz not null default now()
);

alter table public.firebase_admins enable row level security;
create policy firebase_admin_read_self on public.firebase_admins
  for select to authenticated
  using (firebase_uid = (select auth.jwt()->>'sub'));
grant select on public.firebase_admins to authenticated;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when coalesce((select auth.jwt()->>'iss'), '') like 'https://securetoken.google.com/%' then
      exists (
        select 1 from public.firebase_admins a
        where a.firebase_uid = (select auth.jwt()->>'sub')
      )
    else
      exists (
        select 1 from public.profiles p
        where p.id = (select auth.uid()) and p.role = 'admin'::public.account_role
      )
  end
$$;

drop policy if exists profiles_read_self_or_admin on public.profiles;
create policy profiles_read_self_or_admin on public.profiles for select to authenticated using (
  case when coalesce((select auth.jwt()->>'iss'), '') like 'https://securetoken.google.com/%'
    then (select public.is_admin())
    else (select auth.uid()) = id or (select public.is_admin())
  end
);

drop policy if exists bookings_owner_or_admin_read on public.bookings;
create policy bookings_owner_or_admin_read on public.bookings for select to authenticated using (
  case when coalesce((select auth.jwt()->>'iss'), '') like 'https://securetoken.google.com/%'
    then (select public.is_admin())
    else user_id = (select auth.uid()) or (select public.is_admin())
  end
);

drop policy if exists tickets_owner_read on public.tickets;
create policy tickets_owner_read on public.tickets for select to authenticated using (
  case when coalesce((select auth.jwt()->>'iss'), '') like 'https://securetoken.google.com/%'
    then (select public.is_admin())
    else exists(select 1 from public.bookings b where b.id = booking_id and b.user_id = (select auth.uid()))
  end
);

drop policy if exists ticket_owner_or_admin_read on storage.objects;
create policy ticket_owner_or_admin_read on storage.objects for select to authenticated using (
  case when coalesce((select auth.jwt()->>'iss'), '') like 'https://securetoken.google.com/%'
    then bucket_id = 'generated-tickets' and (select public.is_admin())
    else bucket_id = 'generated-tickets' and (
      (select public.is_admin()) or exists(
        select 1 from public.tickets t join public.bookings b on b.id = t.booking_id
        where b.user_id = (select auth.uid()) and (storage.objects.name = t.pdf_path or storage.objects.name = t.png_path)
      )
    )
  end
);

-- Firebase UIDs are text, not Supabase Auth UUIDs.
alter table public.bookings alter column checked_in_by drop not null;
create or replace function public.check_in_ticket(p_event_id uuid, p_ticket_id uuid)
returns public.bookings language plpgsql security definer set search_path = '' as $$
declare v_booking public.bookings%rowtype;
begin
  if not public.is_admin() then raise exception 'Administrator access required.'; end if;
  select b.* into v_booking from public.bookings b join public.tickets t on t.booking_id = b.id
    where b.event_id = p_event_id and t.id = p_ticket_id for update of b;
  if not found or v_booking.status <> 'confirmed' then raise exception 'Ticket is invalid.'; end if;
  if v_booking.checked_in then raise exception 'Ticket has already been checked in.'; end if;
  update public.bookings set checked_in = true, checked_in_at = now(),
    checked_in_by = case when coalesce(auth.jwt()->>'iss', '') like 'https://securetoken.google.com/%' then null else auth.uid() end
    where id = v_booking.id returning * into v_booking;
  update public.tickets set checked_in = true, checked_in_at = now() where booking_id = v_booking.id;
  update public.events set checked_in = least(reserved, checked_in + v_booking.quantity) where id = p_event_id;
  return v_booking;
end;
$$;
revoke all on function public.check_in_ticket(uuid,uuid) from public;
grant execute on function public.check_in_ticket(uuid,uuid) to authenticated;

alter table public.artwork_generations alter column requested_by drop not null;
alter table public.artwork_generations add column if not exists requested_by_firebase_uid text;
