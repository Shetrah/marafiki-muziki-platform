-- Allow admins to permanently delete an event and its booking/ticket records.
alter table public.bookings
  drop constraint if exists bookings_event_id_fkey,
  add constraint bookings_event_id_fkey
    foreign key (event_id) references public.events(id) on delete cascade;

alter table public.tickets
  drop constraint if exists tickets_event_id_fkey,
  add constraint tickets_event_id_fkey
    foreign key (event_id) references public.events(id) on delete cascade;

drop policy if exists admin_delete_generated_tickets on storage.objects;
create policy admin_delete_generated_tickets on storage.objects for delete to authenticated
using (bucket_id = 'generated-tickets' and (select public.is_admin()));
