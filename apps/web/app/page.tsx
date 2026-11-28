'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { useSession } from '../lib/use-session';

export default function SignInPage() {
  const session = useSession();
  const router = useRouter();
  const [mode, setMode] = useState<'sign-in' | 'sign-up'>('sign-in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'error' | 'info'; text: string } | null>(null);

  useEffect(() => { if (session) router.replace('/missions'); }, [session, router]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    const auth = supabase().auth;
    const { data, error } = mode === 'sign-in'
      ? await auth.signInWithPassword({ email, password })
      : await auth.signUp({ email, password });
    setBusy(false);
    if (error) setMessage({ tone: 'error', text: error.message });
    else if (!data.session) setMessage({ tone: 'info', text: 'Check your email to confirm the account, then sign in.' });
  }

  return (
    <main className="auth">
      <div className="auth__card panel">
        <div className="brand"><span className="brand__mark" aria-hidden>◆</span><span>Agent<span className="brand__light">Verse</span></span></div>
        <h1>{mode === 'sign-in' ? 'Sign in' : 'Create an account'}</h1>
        <p className="muted">Give ATLAS a mission and a capped budget. Every hire, result and devnet payment is recorded.</p>
        <form onSubmit={submit} className="stack">
          <label>Email<input className="field" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <label>Password<input className="field" type="password" autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'} required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          {message && <p className={message.tone === 'error' ? 'error' : 'muted'} role="alert">{message.text}</p>}
          <button className="button button--primary" type="submit" disabled={busy}>{busy ? 'Working…' : mode === 'sign-in' ? 'Sign in' : 'Create account'}</button>
        </form>
        <p className="muted small">
          {mode === 'sign-in' ? 'New here? ' : 'Have an account? '}
          <button className="link" type="button" onClick={() => setMode(mode === 'sign-in' ? 'sign-up' : 'sign-in')}>
            {mode === 'sign-in' ? 'Create an account' : 'Sign in'}
          </button>
          {' · '}<Link className="link" href="/demo">Offline preview</Link>
        </p>
      </div>
    </main>
  );
}
