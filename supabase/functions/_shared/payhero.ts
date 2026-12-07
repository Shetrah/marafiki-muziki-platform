import { createClient } from 'npm:@supabase/supabase-js@2';

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

export function serviceClient() {
  return createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

export async function requireUser(request: Request) {
  const token = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  if (!token) throw new Error('Sign in before starting a payment.');
  const { data, error } = await serviceClient().auth.getUser(token);
  if (error || !data.user) throw new Error('Your session has expired. Sign in and try again.');
  return data.user;
}

function authHeader() {
  const credential = Deno.env.get('PAYHERO_BASIC_AUTH')?.trim();
  if (!credential) throw new Error('PayHero is not configured on the server.');
  return /^Basic\s/i.test(credential) ? credential : `Basic ${credential}`;
}

export async function payheroRequest(path: string, init: RequestInit = {}) {
  return await fetch(`https://backend.payhero.co.ke/api/v2/${path}`, {
    ...init,
    signal: init.signal ?? AbortSignal.timeout(25000),
    headers: {
      Authorization: authHeader(),
      Accept: 'application/json',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
  });
}

export function normalizeKenyanPhone(input: string) {
  let phone = input.replace(/\D/g, '');
  if (/^(7|1)\d{8}$/.test(phone)) phone = `254${phone}`;
  if (/^0(7|1)\d{8}$/.test(phone)) phone = `254${phone.slice(1)}`;
  if (!/^254(7|1)\d{8}$/.test(phone)) throw new Error('Enter a valid Kenyan M-Pesa number.');
  return phone;
}

export async function getPayheroStatus(reference: string) {
  const response = await payheroRequest(`transaction-status?reference=${encodeURIComponent(reference)}`);
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload || typeof payload !== 'object') {
    throw new Error((payload as Record<string, unknown>)?.error_message as string || 'Could not confirm payment status with PayHero.');
  }
  return payload as Record<string, unknown>;
}

export function normalizedGatewayState(payload: Record<string, unknown>) {
  const status = String(payload.status ?? payload.payment_status ?? payload.transaction_status ?? payload.state ?? '').toLowerCase();
  if (['success', 'successful', 'paid', 'complete', 'completed', 'settled'].includes(status) || payload.success === true) return 'SUCCESS';
  if (['failed', 'failure', 'cancelled', 'canceled', 'rejected', 'declined', 'expired'].includes(status) || payload.success === false) return 'FAILED';
  return 'PENDING';
}

export async function finalizePayment(paymentId: string, state: string, amount: number | null, reference: string | null, gatewayPayload: Record<string, unknown>) {
  const admin = serviceClient();
  const { data, error } = await admin.rpc('finalize_payhero_payment', {
    p_payment_id: paymentId,
    p_gateway_status: state,
    p_amount: amount,
    p_provider_reference: reference,
    p_gateway_payload: gatewayPayload,
  });
  if (error) throw error;
  const result = Array.isArray(data) ? data[0] : data;
  return result as { payment_state: string; ticket_id: string | null };
}
