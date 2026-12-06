import { createClient } from '@supabase/supabase-js';
import { firebaseAuth } from './firebase';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY before starting the app.');
}

// Authenticated admin data requests use Firebase ID tokens. Keep a second
// client for anonymous guest booking sessions, which still use Supabase Auth.
export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  accessToken: async () => (await firebaseAuth.currentUser?.getIdToken()) ?? null,
});

export const supabaseAuth = createClient(supabaseUrl, supabaseAnonKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});
