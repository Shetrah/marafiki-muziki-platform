-- Paid bookings reserve capacity while M-Pesa payment is pending.
alter type public.booking_status add value if not exists 'pending_payment';
