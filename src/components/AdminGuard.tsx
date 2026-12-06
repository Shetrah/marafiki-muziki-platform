import { useEffect, useState } from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { getIdTokenResult, onAuthStateChanged } from 'firebase/auth';
import { firebaseAuth } from '../lib/firebase';
import { supabase } from '../lib/supabase';

export default function AdminGuard() {
  const [state, setState] = useState<'loading'|'ok'|'no'>('loading');
  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(firebaseAuth, async (user) => {
      if (!user) { if (active) setState('no'); return; }
      try {
        const token = await getIdTokenResult(user);
        if (token.claims.role !== 'authenticated') { if (active) setState('no'); return; }
        const { data, error } = await supabase.from('firebase_admins').select('firebase_uid').eq('firebase_uid', user.uid).maybeSingle();
        if (active) setState(!error && Boolean(data) ? 'ok' : 'no');
      } catch { if (active) setState('no'); }
    });
    return () => { active = false; unsubscribe(); };
  }, []);
  if (state === 'loading') return <div className="center-screen">Checking admin access…</div>;
  if (state === 'no') return <Navigate to="/admin" replace/>;
  return <Outlet/>;
}
