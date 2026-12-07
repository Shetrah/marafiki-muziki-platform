import { finalizePayment, getPayheroStatus, jsonResponse, normalizedGatewayState, serviceClient } from '../_shared/payhero.ts';

Deno.serve(async (request) => {
  if (request.method !== 'POST') return jsonResponse({ status: false, error: 'POST required.' }, 405);
  try {
    const callback = await request.json();
    const details = callback?.response && typeof callback.response === 'object' ? callback.response : callback;
    const paymentId = String(details.ExternalReference ?? details.external_reference ?? callback.external_reference ?? '');
    if (!/^[0-9a-f-]{36}$/i.test(paymentId)) return jsonResponse({ status: false, error: 'Unknown payment reference.' }, 422);

    const admin = serviceClient();
    const { data: payment, error: paymentError } = await admin.from('payments')
      .select('id,booking_id,amount,status,provider_reference').eq('id', paymentId).maybeSingle();
    if (paymentError) throw paymentError;
    if (!payment) return jsonResponse({ status: false, error: 'Payment was not found.' }, 404);
    if (payment.status !== 'pending') return jsonResponse({ status: true, received: true });

    const gatewayReference = payment.provider_reference || String(details.CheckoutRequestID ?? '');
    if (!gatewayReference) return jsonResponse({ status: false, error: 'Payment reference is not ready yet.' }, 503);
    const gateway = await getPayheroStatus(gatewayReference);
    const state = normalizedGatewayState(gateway);
    const returnedReference = String(gateway.reference ?? '');
    if (payment.provider_reference && returnedReference && returnedReference !== payment.provider_reference) {
      return jsonResponse({ status: false, error: 'PayHero reference did not match.' }, 409);
    }
    if (state !== 'PENDING') {
      const callbackAmount = details.Amount === undefined ? null : Number(details.Amount);
      const gatewayAmount = gateway.Amount ?? gateway.amount;
      const amount = gatewayAmount === undefined || gatewayAmount === null
        ? (callbackAmount ?? (state === 'SUCCESS' ? Number(payment.amount) : null))
        : Number(gatewayAmount);
      await finalizePayment(payment.id, state, amount, payment.provider_reference || gatewayReference, {
        payhero_status: gateway,
        callback_status: details.Status ?? callback.status ?? null,
        callback_receipt: details.MpesaReceiptNumber ?? null,
      });
    }
    return jsonResponse({ status: true, received: true });
  } catch {
    // A non-2xx response lets PayHero retry if its status API is temporarily unavailable.
    return jsonResponse({ status: false, error: 'Could not verify the payment callback.' }, 502);
  }
});
