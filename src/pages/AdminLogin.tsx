import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { confirmPasswordReset, getIdTokenResult, onAuthStateChanged, sendPasswordResetEmail, signInWithEmailAndPassword, signOut, verifyPasswordResetCode } from 'firebase/auth';
import { Eye, EyeOff, LockKeyhole } from 'lucide-react';
import { firebaseAuth } from '../lib/firebase';
import { supabase } from '../lib/supabase';

export default function AdminLogin() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);

  async function checkAdmin(userId: string) {
    const { data, error: lookupError } = await supabase
      .from('firebase_admins')
      .select('firebase_uid')
      .eq('firebase_uid', userId)
      .maybeSingle();
    if (lookupError) throw lookupError;
    return Boolean(data);
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('oobCode');
    if (params.get('mode') !== 'resetPassword' || !code) return;
    setResetCode(code);
    setResetMode(true);
    verifyPasswordResetCode(firebaseAuth, code).catch(() => setError('This password reset link is invalid or expired. Request a new one.'));
  }, []);

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(firebaseAuth, async (user) => {
      if (!user || resetMode) return;
      try {
        const token = await getIdTokenResult(user);
        if (token.claims.role !== 'authenticated') return;
        if (await checkAdmin(user.uid) && active) navigate('/admin/dashboard', { replace: true });
      } catch { /* Sign-in below displays a clear error if Firebase or the admin registry is not configured. */ }
    });
    return () => { active = false; unsubscribe(); };
  }, [navigate, resetMode]);

  async function submit(event: FormEvent) {
    event.preventDefault(); setLoading(true); setError(''); setNotice('');
    try {
      const { user } = await signInWithEmailAndPassword(firebaseAuth, email.trim(), password);
      const token = await getIdTokenResult(user, true);
      if (token.claims.role !== 'authenticated') {
        await signOut(firebaseAuth);
        throw new Error('Firebase sign-in worked, but this account is missing the authenticated access claim required by Supabase. Follow the Firebase setup in README.md.');
      }
      if (!await checkAdmin(user.uid)) {
        await signOut(firebaseAuth);
        throw new Error('This Firebase account is not listed as an administrator in Supabase. Add its Firebase UID to public.firebase_admins.');
      }
      navigate('/admin/dashboard');
    } catch (reason: any) { setError(reason?.message || 'Unable to sign in with Firebase.'); }
    finally { setLoading(false); }
  }

  async function sendReset() {
    setLoading(true); setError(''); setNotice('');
    try {
      await sendPasswordResetEmail(firebaseAuth, email.trim(), { url: `${window.location.origin}/admin` });
      setNotice('If this email belongs to a Firebase account, a password reset link has been sent.');
    } catch (reason: any) { setError(reason?.message || 'Could not request a password reset.'); }
    finally { setLoading(false); }
  }

  async function finishReset(event: FormEvent) {
    event.preventDefault(); setLoading(true); setError('');
    try {
      await confirmPasswordReset(firebaseAuth, resetCode, newPassword);
      setResetMode(false); setResetCode(''); setNewPassword(''); setPassword('');
      window.history.replaceState({}, '', '/admin');
      setNotice('Password updated. Sign in with your new password.');
    } catch (reason: any) { setError(reason?.message || 'Could not update the Firebase password.'); }
    finally { setLoading(false); }
  }

  return <div className="admin-login-page page-transition"><div className="admin-login-card"><img src="/logo.png" alt="Marafiki Muziki"/><span className="section-tag">PRIVATE ADMIN ACCESS</span><h1>{resetMode ? 'Reset password.' : 'Welcome back.'}</h1><p>Sign in with your Firebase administrator account.</p>
    {resetMode ? <form onSubmit={finishReset}><label>New password<span className="password-field"><input type={showNewPassword ? 'text' : 'password'} minLength={8} required value={newPassword} onChange={(e) => setNewPassword(e.target.value)}/><button type="button" className="password-toggle" aria-label={showNewPassword ? 'Hide password' : 'Show password'} aria-pressed={showNewPassword} onClick={() => setShowNewPassword((value) => !value)}>{showNewPassword ? <EyeOff size={19}/> : <Eye size={19}/>}</button></span></label>{error&&<div className="error-box">{error}</div>}<button className="button primary full" disabled={loading}>{loading?'Updating…':'Update Password'}</button></form> : <form onSubmit={submit}><label>Email<input type="email" required value={email} onChange={(e)=>setEmail(e.target.value)}/></label><label>Password<span className="password-field"><input type={showPassword ? 'text' : 'password'} required value={password} onChange={(e)=>setPassword(e.target.value)}/><button type="button" className="password-toggle" aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} onClick={() => setShowPassword((value) => !value)}>{showPassword ? <EyeOff size={19}/> : <Eye size={19}/>}</button></span></label>{error&&<div className="error-box">{error}</div>}{notice&&<div className="success-box">{notice}</div>}<button className="button primary full" disabled={loading}><LockKeyhole size={18}/>{loading?'Signing in…':'Admin Sign In'}</button><button className="text-link" type="button" disabled={loading||!email} onClick={sendReset}>Forgot password?</button></form>}
  </div></div>;
}
