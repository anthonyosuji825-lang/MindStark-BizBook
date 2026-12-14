import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';

function friendly(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('failed to fetch') || m.includes('network')) {
    return 'No network. You need data or Wi-Fi once to sign in.';
  }
  if (m.includes('invalid login')) return 'Wrong email or password.';
  if (m.includes('already registered')) return 'This email already has an account. Try signing in.';
  if (m.includes('password')) return 'Password is too short. Use at least 8 characters.';
  return message;
}

export default function AuthScreen() {
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const { data, error } =
        mode === 'in'
          ? await supabase.auth.signInWithPassword({ email: email.trim(), password })
          : await supabase.auth.signUp({ email: email.trim(), password });
      if (error) {
        setMessage(friendly(error.message));
      } else if (mode === 'up' && !data.session) {
        setMessage('Account created. Check your email to confirm it, then sign in.');
      }
    } catch (err) {
      setMessage(friendly(err instanceof Error ? err.message : String(err)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 p-6">
      <header className="rounded-3xl bg-[#0F4A2C] p-5 text-white">
        <h1 className="text-3xl font-bold">BizBook</h1>
        <p className="mt-1 text-[#C4E3CF]">Know if you really made profit this week.</p>
      </header>

      <form onSubmit={submit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-lg">
          Email
          <input
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="rounded-xl border border-[#B9C6B8] bg-white p-3 text-lg"
          />
        </label>
        <label className="flex flex-col gap-1 text-lg">
          Password
          <input
            type="password"
            required
            minLength={8}
            autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="rounded-xl border border-[#B9C6B8] bg-white p-3 text-lg"
          />
        </label>

        {message && <p className="rounded-2xl bg-amber-100 p-3 text-amber-900">{message}</p>}

        <button
          type="submit"
          disabled={busy}
          className="rounded-2xl bg-[#14653A] p-4 text-xl font-semibold text-white disabled:opacity-60"
        >
          {busy ? 'Please wait…' : mode === 'in' ? 'Sign in' : 'Create account'}
        </button>
      </form>

      <button
        type="button"
        onClick={() => {
          setMode(mode === 'in' ? 'up' : 'in');
          setMessage(null);
        }}
        className="text-lg text-green-800 underline"
      >
        {mode === 'in' ? 'New here? Create an account' : 'Already have an account? Sign in'}
      </button>
    </main>
  );
}