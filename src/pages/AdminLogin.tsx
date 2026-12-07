import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, LockKeyhole } from 'lucide-react';
import { supabase } from '../lib/supabase';

export default function AdminLogin() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);

  async function isAdmin() {
    const { data, error: roleError } = await supabase.rpc('is_admin');
    if (roleError) throw roleError;
    return data === true;
  }

  useEffect(() => {
    let active = true;
    let recovering = new URLSearchParams(window.location.search).has('code') || window.location.hash.includes('type=recovery');
    if (recovering) setResetMode(true);
    const checkSession = async (session: { user: { is_anonymous?: boolean } } | null, recovery = false) => {
      if (recovery) { if (active) setResetMode(true); return; }
      if (!session || session.user.is_anonymous) return;
      try {
        if (await isAdmin()) { if (active) navigate('/admin/dashboard', { replace: true }); }
        else if (active) setError('This Supabase account is not set up as an administrator.');
      } catch (reason: any) { if (active) setError(reason?.message || 'Unable to check administrator access.'); }
    };
    void supabase.auth.getSession().then(({ data }: { data: { session: { user: { is_anonymous?: boolean } } | null } }) => checkSession(data.session, recovering));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event: string, session: { user: { is_anonymous?: boolean } } | null) => {
      if (event === 'PASSWORD_RECOVERY') { recovering = true; void checkSession(session, true); return; }
      if (event === 'SIGNED_IN') setTimeout(() => { void checkSession(session, recovering); }, 0);
    });
    return () => { active = false; subscription.unsubscribe(); };
  }, [navigate]);

  async function submit(event: FormEvent) {
    event.preventDefault(); setLoading(true); setError(''); setNotice('');
    try {
      const { error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (authError) throw authError;
      if (!await isAdmin()) {
        await supabase.auth.signOut();
        throw new Error('This Supabase account is not set up as an administrator.');
      }
      navigate('/admin/dashboard');
    } catch (reason: any) { setError(reason?.message || 'Unable to sign in. Check your email and password.'); }
    finally { setLoading(false); }
  }

  async function sendReset() {
    setLoading(true); setError(''); setNotice('');
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/admin` });
      if (resetError) throw resetError;
      setNotice('If this email belongs to an account, a password reset link has been sent.');
    } catch (reason: any) { setError(reason?.message || 'Could not request a password reset.'); }
    finally { setLoading(false); }
  }

  async function finishReset(event: FormEvent) {
    event.preventDefault(); setLoading(true); setError('');
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
      if (updateError) throw updateError;
      setResetMode(false); setNewPassword(''); setPassword('');
      setNotice('Password updated. Sign in with your new password.');
      window.history.replaceState({}, '', '/admin');
      await supabase.auth.signOut();
    } catch (reason: any) { setError(reason?.message || 'Could not update the password.'); }
    finally { setLoading(false); }
  }

  return <div className="admin-login-page page-transition"><div className="admin-login-card"><img src="/logo.png" alt="Marafiki Muziki"/><span className="section-tag">PRIVATE ADMIN ACCESS</span><h1>{resetMode ? 'Reset password.' : 'Welcome back.'}</h1><p>Sign in with your Supabase administrator account.</p>
    {resetMode ? <form onSubmit={finishReset}><label>New password<span className="password-field"><input type={showNewPassword ? 'text' : 'password'} minLength={8} required value={newPassword} onChange={(e) => setNewPassword(e.target.value)}/><button type="button" className="password-toggle" aria-label={showNewPassword ? 'Hide password' : 'Show password'} aria-pressed={showNewPassword} onClick={() => setShowNewPassword((value) => !value)}>{showNewPassword ? <EyeOff size={19}/> : <Eye size={19}/>}</button></span></label>{error&&<div className="error-box">{error}</div>}<button className="button primary full" disabled={loading}>{loading?'Updating…':'Update Password'}</button></form> : <form onSubmit={submit}><label>Email<input type="email" required value={email} onChange={(e)=>setEmail(e.target.value)}/></label><label>Password<span className="password-field"><input type={showPassword ? 'text' : 'password'} required value={password} onChange={(e)=>setPassword(e.target.value)}/><button type="button" className="password-toggle" aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} onClick={() => setShowPassword((value) => !value)}>{showPassword ? <EyeOff size={19}/> : <Eye size={19}/>}</button></span></label>{error&&<div className="error-box">{error}</div>}{notice&&<div className="success-box">{notice}</div>}<button className="button primary full" disabled={loading}><LockKeyhole size={18}/>{loading?'Signing in…':'Admin Sign In'}</button><button className="text-link" type="button" disabled={loading||!email} onClick={sendReset}>Forgot password?</button></form>}
  </div></div>;
}
