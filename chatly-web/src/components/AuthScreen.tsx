import { useState, type FormEvent } from 'react';
import { supabase } from '../supabaseClient';

export default function AuthScreen() {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      if (mode === 'register') {
        const { error: signUpError } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              username: username.trim().toLowerCase(),
              display_name: displayName.trim() || username.trim(),
            },
          },
        });
        if (signUpError) throw signUpError;
        setInfo('Check your email for a confirmation link, then log in.');
        setMode('login');
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
        if (signInError) throw signInError;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="center-screen">
      <form className="auth-card" onSubmit={submit}>
        <h1>Chatly</h1>
        <input value={email} onChange={e => setEmail(e.target.value)} placeholder="Email" type="email" required />
        {mode === 'register' && (
          <>
            <input value={username} onChange={e => setUsername(e.target.value)} placeholder="Username" required />
            <input
              value={displayName}
              onChange={e => setDisplayName(e.target.value)}
              placeholder="Display name"
            />
          </>
        )}
        <input
          value={password}
          onChange={e => setPassword(e.target.value)}
          placeholder="Password"
          type="password"
          required
          minLength={6}
        />
        {error && <div className="error-text">{error}</div>}
        {info && <div className="info-text">{info}</div>}
        <button className="primary-btn" disabled={busy}>
          {mode === 'register' ? 'Create account' : 'Log in'}
        </button>
        <button
          type="button"
          className="link-btn"
          onClick={() => setMode(mode === 'register' ? 'login' : 'register')}
        >
          {mode === 'register' ? 'I have an account' : 'Create an account'}
        </button>
      </form>
    </div>
  );
}
