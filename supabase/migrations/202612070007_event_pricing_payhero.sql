alter table public.events
  add column price_kes integer not null default 0 check (price_kes between 0 and 10000000);

alter table public.payments
  add column expires_at timestamptz;

-- The original free booking RPC must not be usable to bypass payment on paid events.
create or replace function public.create_booking(p_event_id uuid, p_full_name text, p_email text, p_phone text, p_quantity integer)
returns table(ticket_id uuid, booking_code text)
language plpgsql security definer set search_path = '' as $$
declare v_event public.events%rowtype; v_booking_id uuid; v_ticket_id uuid; v_code text;
begin
  if auth.uid() is null then raise exception 'Sign in before booking.'; end if;
  if coalesce((auth.jwt()->>'is_anonymous')::boolean, false) is false then
    if public.is_admin() then raise exception 'Sign out of the admin account before booking.'; end if;
  end if;
  if length(trim(p_full_name)) < 2 or length(trim(p_email)) < 5 or length(trim(p_phone)) < 7 then raise exception 'Enter valid contact details.'; end if;
  select * into v_event from public.events where id = p_event_id for update;
  if not found or v_event.status <> 'published' then raise exception 'This event is not available for booking.'; end if;
  if v_event.poster_path is null then raise exception 'This event ticket poster is not available.'; end if;
  if v_event.price_kes > 0 then raise exception 'This is a paid event. Use the payment checkout.'; end if;
  if not v_event.booking_open then raise exception 'Bookings are currently closed.'; end if;
  if p_quantity < 1 or p_quantity > v_event.max_tickets_per_booking then raise exception 'Ticket quantity is outside the allowed range.'; end if;
  if v_event.capacity - v_event.reserved < p_quantity then raise exception 'Not enough tickets remain.'; end if;
  if exists(select 1 from public.bookings b where b.event_id = p_event_id and b.user_id = auth.uid()) then raise exception 'A booking already exists for this account and event.'; end if;
  v_code := upper(substr(regexp_replace(v_event.slug, '[^a-zA-Z0-9]', '', 'g'), 1, 3)) || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  insert into public.bookings(event_id, user_id, booking_code, full_name, email, phone, quantity)
  values(p_event_id, auth.uid(), v_code, trim(p_full_name), lower(trim(p_email)), trim(p_phone), p_quantity)
  returning id into v_booking_id;
  insert into public.tickets(event_id, booking_id, ticket_code, guest_name, quantity)
  values(p_event_id, v_booking_id, v_code, trim(p_full_name), p_quantity)
  returning id into v_ticket_id;
  update public.events set reserved = reserved + p_quantity where id = p_event_id;
  return query select v_ticket_id, v_code;
end;
$$;

create or replace function public.start_event_booking(
  p_event_id uuid,
  p_full_name text,
  p_email text,
  p_phone text,
  p_quantity integer
)
returns table(booking_id uuid, ticket_id uuid, payment_id uuid, booking_code text, payment_required boolean, amount_kes integer)
language plpgsql security definer set search_path = '' as $$
declare
  v_event public.events%rowtype;
  v_booking public.bookings%rowtype;
  v_payment public.payments%rowtype;
  v_booking_id uuid;
  v_ticket_id uuid;
  v_payment_id uuid;
  v_code text;
  v_existing boolean := false;
  v_expired record;
begin
  if auth.uid() is null then raise exception 'Sign in before booking.'; end if;
  if coalesce((auth.jwt()->>'is_anonymous')::boolean, false) is false and public.is_admin() then
    raise exception 'Sign out of the admin account before booking.';
  end if;
  if length(trim(p_full_name)) < 2 or length(trim(p_email)) < 5 or length(trim(p_phone)) < 7 then raise exception 'Enter valid contact details.'; end if;
  select * into v_event from public.events where id = p_event_id for update;
  if not found or v_event.status <> 'published' then raise exception 'This event is not available for booking.'; end if;
  if v_event.poster_path is null then raise exception 'This event ticket poster is not available.'; end if;
  if not v_event.booking_open then raise exception 'Bookings are currently closed.'; end if;
  if p_quantity < 1 or p_quantity > v_event.max_tickets_per_booking then raise exception 'Ticket quantity is outside the allowed range.'; end if;

  -- Release holds for payment requests whose M-Pesa prompt window elapsed.
  for v_expired in
    select b.id as booking_id, b.quantity, p.id as payment_id
    from public.bookings b
    join public.payments p on p.booking_id = b.id and p.status = 'pending'
    where b.event_id = p_event_id and b.status = 'pending_payment'
      and p.expires_at is not null and p.expires_at <= now()
      and not (p.metadata ? 'stk_requested_at')
    for update of b, p
  loop
    update public.payments set status = 'failed', metadata = metadata || jsonb_build_object('failure_reason', 'Payment request expired') where id = v_expired.payment_id;
    update public.bookings set status = 'cancelled' where id = v_expired.booking_id;
    v_event.reserved := greatest(v_event.reserved - v_expired.quantity, 0);
  end loop;
  update public.events set reserved = v_event.reserved where id = p_event_id;

  select * into v_booking from public.bookings b
  where b.event_id = p_event_id and b.user_id = auth.uid() for update;
  v_existing := found;

  if v_existing and v_booking.status = 'confirmed' then
    raise exception 'A booking already exists for this account and event.';
  end if;

  if v_existing and v_booking.status = 'pending_payment' then
    select * into v_payment from public.payments p
    where p.booking_id = v_booking.id order by p.created_at desc limit 1 for update;
    if found and v_payment.status = 'pending' and (v_payment.expires_at is null or v_payment.expires_at > now() or v_payment.metadata ? 'stk_requested_at') then
      return query select v_booking.id, null::uuid, v_payment.id, v_booking.booking_code, true, v_payment.amount::integer;
      return;
    end if;
    if found and v_payment.status = 'pending' then
      update public.payments set status = 'failed', metadata = metadata || jsonb_build_object('failure_reason', 'Payment request expired') where id = v_payment.id;
      update public.events set reserved = greatest(reserved - v_booking.quantity, 0) where id = p_event_id;
      v_event.reserved := greatest(v_event.reserved - v_booking.quantity, 0);
      update public.bookings set status = 'cancelled' where id = v_booking.id;
      v_booking.status := 'cancelled';
    end if;
  end if;

  if v_existing and v_booking.status = 'cancelled' then
    select * into v_payment from public.payments p
    where p.booking_id = v_booking.id order by p.created_at desc limit 1;
    if not found or v_payment.status <> 'failed' then
      raise exception 'A booking already exists for this account and event.';
    end if;
  elsif v_existing and v_booking.status <> 'pending_payment' then
    raise exception 'A booking already exists for this account and event.';
  end if;

  if v_event.capacity - v_event.reserved < p_quantity then raise exception 'Not enough tickets remain.'; end if;
  if v_existing then
    v_booking_id := v_booking.id;
    v_code := v_booking.booking_code;
    update public.bookings set full_name = trim(p_full_name), email = lower(trim(p_email)), phone = trim(p_phone), quantity = p_quantity,
      status = case when v_event.price_kes = 0 then 'confirmed'::public.booking_status else 'pending_payment'::public.booking_status end
    where id = v_booking_id;
  else
    v_code := upper(substr(regexp_replace(v_event.slug, '[^a-zA-Z0-9]', '', 'g'), 1, 3)) || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    insert into public.bookings(event_id, user_id, booking_code, full_name, email, phone, quantity, status)
    values(p_event_id, auth.uid(), v_code, trim(p_full_name), lower(trim(p_email)), trim(p_phone), p_quantity,
      case when v_event.price_kes = 0 then 'confirmed'::public.booking_status else 'pending_payment'::public.booking_status end)
    returning id into v_booking_id;
  end if;

  update public.events set reserved = reserved + p_quantity where id = p_event_id;
  if v_event.price_kes = 0 then
    insert into public.tickets(event_id, booking_id, ticket_code, guest_name, quantity)
    values(p_event_id, v_booking_id, v_code, trim(p_full_name), p_quantity)
    returning id into v_ticket_id;
    return query select v_booking_id, v_ticket_id, null::uuid, v_code, false, 0;
    return;
  end if;

  insert into public.payments(booking_id, amount, currency, status, provider, expires_at, metadata)
  values(v_booking_id, v_event.price_kes::numeric * p_quantity, 'KES', 'pending', 'payhero', now() + interval '15 minutes',
    jsonb_build_object('event_name', v_event.title))
  returning id into v_payment_id;
  return query select v_booking_id, null::uuid, v_payment_id, v_code, true, (v_event.price_kes * p_quantity);
end;
$$;
revoke all on function public.start_event_booking(uuid,text,text,text,integer) from public, anon;
grant execute on function public.start_event_booking(uuid,text,text,text,integer) to authenticated;

create or replace function public.finalize_payhero_payment(
  p_payment_id uuid,
  p_gateway_status text,
  p_amount numeric,
  p_provider_reference text,
  p_gateway_payload jsonb default '{}'::jsonb
)
returns table(payment_state public.payment_status, ticket_id uuid)
language plpgsql security definer set search_path = '' as $$
declare
  v_payment public.payments%rowtype;
  v_booking public.bookings%rowtype;
  v_ticket_id uuid;
  v_state text := upper(coalesce(p_gateway_status, ''));
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Not allowed.'; end if;
  select * into v_payment from public.payments where id = p_payment_id for update;
  if not found then raise exception 'Payment not found.'; end if;
  select * into v_booking from public.bookings where id = v_payment.booking_id for update;
  if v_payment.status <> 'pending' then
    select t.id into v_ticket_id from public.tickets t where t.booking_id = v_booking.id;
    return query select v_payment.status, v_ticket_id;
    return;
  end if;

  if v_state in ('SUCCESS', 'SUCCESSFUL', 'PAID', 'COMPLETED') and p_amount = v_payment.amount then
    update public.payments set status = 'paid', provider_reference = coalesce(p_provider_reference, provider_reference),
      metadata = metadata || coalesce(p_gateway_payload, '{}'::jsonb) where id = v_payment.id;
    update public.bookings set status = 'confirmed' where id = v_booking.id;
    insert into public.tickets(event_id, booking_id, ticket_code, guest_name, quantity)
    values(v_booking.event_id, v_booking.id, v_booking.booking_code, v_booking.full_name, v_booking.quantity)
    on conflict (booking_id) do nothing;
    select t.id into v_ticket_id from public.tickets t where t.booking_id = v_booking.id;
    return query select 'paid'::public.payment_status, v_ticket_id;
    return;
  end if;

  if v_state in ('FAILED', 'FAILURE', 'CANCELLED', 'CANCELED', 'REJECTED', 'DECLINED', 'EXPIRED')
     or v_state in ('SUCCESS', 'SUCCESSFUL', 'PAID', 'COMPLETED') then
    update public.payments set status = 'failed', provider_reference = coalesce(p_provider_reference, provider_reference),
      metadata = metadata || coalesce(p_gateway_payload, '{}'::jsonb) where id = v_payment.id;
    update public.bookings set status = 'cancelled' where id = v_booking.id;
    update public.events set reserved = greatest(reserved - v_booking.quantity, 0) where id = v_booking.event_id;
    return query select 'failed'::public.payment_status, null::uuid;
    return;
  end if;
  return query select 'pending'::public.payment_status, null::uuid;
end;
$$;
revoke all on function public.finalize_payhero_payment(uuid,text,numeric,text,jsonb) from public, anon, authenticated;
grant execute on function public.finalize_payhero_payment(uuid,text,numeric,text,jsonb) to service_role;

create policy payments_owner_read on public.payments for select to authenticated
using (exists (select 1 from public.bookings b where b.id = booking_id and b.user_id = (select auth.uid())));
grant select on public.payments to authenticated;
