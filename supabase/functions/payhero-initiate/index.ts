import { jsonResponse, normalizeKenyanPhone, payheroRequest, requireUser, serviceClient } from '../_shared/payhero.ts';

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
      .select('id,booking_id,amount,currency,status,provider_reference,expires_at,metadata')
      .eq('id', paymentId).maybeSingle();
    if (paymentError) throw paymentError;
    if (!payment) return jsonResponse({ ok: false, error: 'Payment not found.' }, 404);

    const { data: booking, error: bookingError } = await admin.from('bookings')
      .select('id,event_id,user_id,full_name,phone,status')
      .eq('id', payment.booking_id).maybeSingle();
    if (bookingError) throw bookingError;
    if (!booking || booking.user_id !== user.id) return jsonResponse({ ok: false, error: 'You cannot access this payment.' }, 403);
    const { data: event, error: eventError } = await admin.from('events').select('title').eq('id', booking.event_id).single();
    if (eventError) throw eventError;
    const amount = Number(payment.amount);
    if (payment.status !== 'pending' || booking.status !== 'pending_payment') return jsonResponse({ ok: false, error: 'This payment is no longer pending.' }, 409);
    if (!Number.isSafeInteger(amount) || amount < 1 || payment.currency.trim() !== 'KES') throw new Error('The event has an invalid payment amount.');

    if (payment.provider_reference) {
      return jsonResponse({ ok: true, status: 'QUEUED', reference: payment.provider_reference, eventName: event.title, amountKes: amount, alreadyStarted: true });
    }
    if (payment.expires_at && new Date(payment.expires_at).getTime() <= Date.now() && !payment.metadata?.stk_requested_at) {
      await admin.rpc('finalize_payhero_payment', {
        p_payment_id: payment.id,
        p_gateway_status: 'FAILED',
        p_amount: null,
        p_provider_reference: null,
        p_gateway_payload: { failure_reason: 'Payment request expired before checkout started' },
      });
      return jsonResponse({ ok: false, error: 'This payment request expired. Start the booking again to retry.' }, 409);
    }
    if (payment.metadata?.stk_requested_at) {
      return jsonResponse({ ok: true, status: 'QUEUED', reference: null, eventName: event.title, amountKes: amount, alreadyStarted: true });
    }

    const channelsResponse = await payheroRequest('payment_channels');
    const channelPayload = await channelsResponse.json().catch(() => ({}));
    if (!channelsResponse.ok) throw new Error('PayHero could not load its active payment channels.');
    const channels = Array.isArray(channelPayload.payment_channels) ? channelPayload.payment_channels : [];
    const channel = channels.find((item: Record<string, unknown>) => {
      const active = item.is_active === true || String(item.is_active).toLowerCase() === 'true' || Number(item.is_active) === 1;
      const type = String(item.channel_type ?? '').toLowerCase();
      const transactionType = String(item.transaction_type ?? '');
      return active && (['till', 'paybill', 'wallet'].includes(type) || transactionType !== '');
    });
    const channelId = Number(channel?.id ?? 0);
    if (!channelId) return jsonResponse({ ok: false, error: 'No active PayHero M-Pesa channel is configured.' }, 503);

    const { data: claim, error: claimError } = await admin.from('payments').update({
      metadata: { ...payment.metadata, event_name: event.title, stk_requested_at: new Date().toISOString() },
    }).eq('id', payment.id).eq('status', 'pending').is('metadata->>stk_requested_at', null).select('id').maybeSingle();
    if (claimError) throw claimError;
    if (!claim) return jsonResponse({ ok: true, status: 'QUEUED', reference: null, eventName: event.title, amountKes: amount, alreadyStarted: true });

    const projectUrl = Deno.env.get('SUPABASE_URL')?.replace(/\/+$/, '');
    if (!projectUrl) throw new Error('Supabase callback URL is not configured.');
    const callbackUrl = `${projectUrl}/functions/v1/payhero-callback`;
    const phone = normalizeKenyanPhone(booking.phone);
    const gatewayResponse = await payheroRequest('payments', {
      method: 'POST',
      body: JSON.stringify({
        amount,
        phone_number: phone,
        channel_id: channelId,
        provider: 'm-pesa',
        external_reference: payment.id,
        customer_name: booking.full_name,
        callback_url: callbackUrl,
      }),
    });
    const gatewayData = await gatewayResponse.json().catch(() => ({}));
    if (!gatewayResponse.ok || gatewayData.success === false) {
      await admin.rpc('finalize_payhero_payment', {
        p_payment_id: payment.id,
        p_gateway_status: 'FAILED',
        p_amount: null,
        p_provider_reference: null,
        p_gateway_payload: { initiation_error: String(gatewayData.error_message ?? gatewayData.message ?? 'PayHero rejected the request.') },
      });
      return jsonResponse({ ok: false, error: String(gatewayData.error_message ?? gatewayData.message ?? 'Could not start the M-Pesa payment.') }, 502);
    }

    const reference = String(gatewayData.reference ?? gatewayData.CheckoutRequestID ?? '');
    if (!reference) throw new Error('PayHero did not return a payment reference.');
    const { error: saveError } = await admin.from('payments').update({
      provider_reference: reference,
      metadata: { ...payment.metadata, event_name: event.title, stk_requested_at: new Date().toISOString(), checkout_request_id: gatewayData.CheckoutRequestID ?? null },
    }).eq('id', payment.id);
    if (saveError) throw saveError;

    return jsonResponse({ ok: true, status: String(gatewayData.status ?? 'QUEUED'), reference, eventName: event.title, amountKes: amount });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not start the M-Pesa payment.';
    return jsonResponse({ ok: false, error: message }, /session|sign in/i.test(message) ? 401 : 500);
  }
});
