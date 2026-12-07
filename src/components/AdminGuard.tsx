import { useEffect, useState } from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { supabase } from '../lib/supabase';

export default function AdminGuard() {
  const [state, setState] = useState<'loading'|'ok'|'no'>('loading');
  useEffect(() => {
    let active = true;
    const check = async (session: { user: { is_anonymous?: boolean } } | null) => {
      if (!session || session.user.is_anonymous) { if (active) setState('no'); return; }
      try {
        const { data, error } = await supabase.rpc('is_admin');
        if (active) setState(!error && data === true ? 'ok' : 'no');
      } catch { if (active) setState('no'); }
    };
    void supabase.auth.getSession().then(({ data }: { data: { session: { user: { is_anonymous?: boolean } } | null } }) => check(data.session));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event: string, session: { user: { is_anonymous?: boolean } } | null) => { setTimeout(() => { void check(session); }, 0); });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);
  if (state === 'loading') return <div className="center-screen">Checking admin access…</div>;
  if (state === 'no') return <Navigate to="/admin" replace/>;
  return <Outlet/>;
}
