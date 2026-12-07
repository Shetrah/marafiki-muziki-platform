import { finalizePayment, getPayheroStatus, jsonResponse, normalizedGatewayState, requireUser, serviceClient } from '../_shared/payhero.ts';

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return jsonResponse({ ok: true });
  if (request.method !== 'POST') return jsonResponse({ ok: false, error: 'POST required.' }, 405);
  try {
    const user = await requireUser(request);
    const body = await request.json();
    const paymentId = String(body.paymentId ?? '');
    if (!/^[0-9a-f-]{36}$/i.test(paymentId)) return jsonResponse({ ok: false, error: 'Payment request is invalid.' }, 422);

    const admin = serviceClient();
    const { data: payment, error: paymentError } = await admin.from('payments')
      .select('id,booking_id,amount,currency,status,provider_reference,metadata,expires_at').eq('id', paymentId).maybeSingle();
    if (paymentError) throw paymentError;
    if (!payment) return jsonResponse({ ok: false, error: 'Payment not found.' }, 404);
    const { data: booking, error: bookingError } = await admin.from('bookings')
      .select('id,event_id,user_id').eq('id', payment.booking_id).maybeSingle();
    if (bookingError) throw bookingError;
    if (!booking || booking.user_id !== user.id) return jsonResponse({ ok: false, error: 'You cannot access this payment.' }, 403);
    const { data: event, error: eventError } = await admin.from('events').select('title').eq('id', booking.event_id).single();
    if (eventError) throw eventError;

    if (payment.status !== 'pending') {
      const { data: ticket } = await admin.from('tickets').select('id').eq('booking_id', booking.id).maybeSingle();
      return jsonResponse({ ok: true, status: payment.status, ticketId: ticket?.id ?? null, eventName: event.title, amountKes: Number(payment.amount) });
    }
    if (!payment.provider_reference) return jsonResponse({ ok: true, status: 'pending', eventName: event.title, amountKes: Number(payment.amount) });

    const gateway = await getPayheroStatus(payment.provider_reference);
    const state = normalizedGatewayState(gateway);
    const returnedReference = String(gateway.reference ?? '');
    if (returnedReference && returnedReference !== payment.provider_reference) throw new Error('PayHero returned a different payment reference.');
    let ticketId: string | null = null;
    let paymentState = 'pending';
    if (state !== 'PENDING') {
      const rawAmount = gateway.Amount ?? gateway.amount;
      const amount = rawAmount === undefined || rawAmount === null ? Number(payment.amount) : Number(rawAmount);
      const finalized = await finalizePayment(payment.id, state, amount, payment.provider_reference, { payhero_status: gateway });
      paymentState = finalized.payment_state;
      ticketId = finalized.ticket_id;
    } else if (payment.expires_at && new Date(payment.expires_at).getTime() <= Date.now()) {
      const finalized = await finalizePayment(payment.id, 'FAILED', null, payment.provider_reference, {
        payhero_status: gateway,
        failure_reason: 'M-Pesa request expired without confirmation',
      });
      paymentState = finalized.payment_state;
    }
    return jsonResponse({ ok: true, status: paymentState, ticketId, eventName: event.title, amountKes: Number(payment.amount) });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not check payment status.';
    return jsonResponse({ ok: false, error: message }, /session|sign in/i.test(message) ? 401 : 502);
  }
});
