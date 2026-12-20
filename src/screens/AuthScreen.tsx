import { useState, type FormEvent, type ReactNode } from 'react';
import { supabase } from '../lib/supabase';
import BrandMark from '../components/BrandMark';
import LegalSheet from '../components/LegalSheet';
import { PRIVACY, TERMS, type LegalDoc } from '../lib/legal';

function friendly(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('failed to fetch') || m.includes('network')) {
    return 'No network. You need data or Wi-Fi once to sign in.';
  }
  if (m.includes('rate limit') || m.includes('too many')) return 'Too many tries. Wait a few minutes and try again.';
  if (m.includes('invalid login')) return 'Wrong email or password.';
  if (m.includes('same password') || m.includes('different from the old')) return 'Choose a password you have not used before.';
  if (m.includes('already registered')) return 'This email already has an account. Try signing in.';
  if (m.includes('password')) return 'Password is too short. Use at least 8 characters.';
  return message;
}

type Notice = { text: string; tone: 'error' | 'info' };

const ICON = 'size-5 shrink-0';

function MailIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={ICON}>
      <rect x="3" y="5" width="18" height="14" rx="3" />
      <path d="m4 7.5 8 5.5 8-5.5" />
    </svg>
  );
}
function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={ICON}>
      <rect x="4.5" y="10.5" width="15" height="10" rx="3" />
      <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
    </svg>
  );
}
function EyeIcon({ off }: { off: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={ICON}>
      <path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="2.8" />
      {off && <path d="m4 4 16 16" />}
    </svg>
  );
}
function Spinner() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="bb-spin size-5">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.3" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
function Perk({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  return (
    <li className="flex items-start gap-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/10 text-[#F5B73A]">{icon}</span>
      <span>
        <span className="block font-semibold">{title}</span>
        <span className="block text-sm text-[#C4E3CF]">{text}</span>
      </span>
    </li>
  );
}

const FIELD =
  'h-14 w-full rounded-2xl border border-[#CBD6C9] bg-white pl-12 text-base text-[#132019] outline-none transition placeholder:text-[#8A978E] focus:border-[#14653A] focus:ring-4 focus:ring-[#14653A]/15 dark:border-[#33453A] dark:bg-[#18221C] dark:text-[#E7EFE8] dark:placeholder:text-[#6F7F74] dark:focus:border-[#8FD6AC] dark:focus:ring-[#8FD6AC]/20';

export default function AuthScreen() {
  const [mode, setMode] = useState<'in' | 'up' | 'reset'>('in');
  const [legal, setLegal] = useState<LegalDoc | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      if (mode === 'reset') {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin });
        if (error && /rate limit|too many|network|fetch/i.test(error.message)) {
          setNotice({ text: friendly(error.message), tone: 'error' });
        } else {
          // The same answer whether or not the email has an account, so nobody can use this to find out.
          setNotice({ text: 'If this email has an account, a reset link is on its way. Check your inbox and your spam folder.', tone: 'info' });
        }
        return;
      }
      const { data, error } =
        mode === 'in'
          ? await supabase.auth.signInWithPassword({ email: email.trim(), password })
          : await supabase.auth.signUp({ email: email.trim(), password });
      if (error) {
        setNotice({ text: friendly(error.message), tone: 'error' });
      } else if (mode === 'up' && !data.session) {
        setNotice({ text: 'Account created. Check your email to confirm it, then sign in.', tone: 'info' });
      }
    } catch (err) {
      setNotice({ text: friendly(err instanceof Error ? err.message : String(err)), tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  function pick(next: 'in' | 'up' | 'reset') {
    setMode(next);
    setNotice(null);
  }

  const tab = (value: 'in' | 'up', label: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={mode === value}
      onClick={() => pick(value)}
      className={`h-11 flex-1 rounded-xl text-[0.95rem] font-semibold transition ${
        mode === value
          ? 'bg-[#FDFEFD] text-[#0F4A2C] shadow-sm dark:bg-[#33453A] dark:text-[#E7EFE8]'
          : 'text-[#55645A] hover:text-[#0F4A2C] dark:text-[#A3B3A8] dark:hover:text-[#E7EFE8]'
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="min-h-dvh bg-[#F4F7F3] lg:grid lg:grid-cols-[1.05fr_1fr] dark:bg-[#101712]">
      {/* Brand panel. On a phone it is a short header, on a big screen it fills the left side. */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#14653A] via-[#0F4A2C] to-[#0A3822] px-6 pb-16 pt-[max(2.5rem,env(safe-area-inset-top))] text-white lg:flex lg:flex-col lg:justify-between lg:p-14">
        <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-24 size-72 rounded-full bg-[#2FA866]/25 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 -left-16 size-64 rounded-full bg-[#F5B73A]/10 blur-3xl" />

        <div className="relative mx-auto flex max-w-sm items-center gap-3 lg:mx-0 lg:max-w-none">
          <BrandMark className="size-11" />
          <span className="text-2xl font-extrabold tracking-tight">BizBook</span>
        </div>

        <div className="relative mx-auto mt-8 max-w-sm lg:mx-0 lg:mt-0 lg:max-w-md">
          <h1 className="text-[1.75rem] font-extrabold leading-[1.15] tracking-tight lg:text-5xl">
            Know if you really made profit this week.
          </h1>
          <p className="mt-3 hidden text-lg text-[#C4E3CF] lg:block">
            Simple books for your shop. Record sales, track stock and see your real profit.
          </p>
          <ul className="mt-10 hidden gap-5 lg:grid">
            <Perk
              title="Sell in seconds"
              text="Tap items, take payment, share a receipt."
              icon={
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-5">
                  <path d="M13 3 5 13.5h6L10 21l8-10.5h-6L13 3Z" />
                </svg>
              }
            />
            <Perk
              title="Works without internet"
              text="Keep selling offline. It syncs when you are back."
              icon={
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-5">
                  <path d="M4 10a12 12 0 0 1 16 0M7 13.5a7.5 7.5 0 0 1 10 0M12 18h.01" />
                </svg>
              }
            />
            <Perk
              title="Stock and debts, under control"
              text="Know what is selling and who owes you."
              icon={
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-5">
                  <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
                </svg>
              }
            />
          </ul>
        </div>

        <p className="relative hidden text-sm text-[#C4E3CF]/80 lg:block">By MindStark</p>
      </section>

      {/* Form panel. On a phone it slides up over the header like a sheet. */}
      <section className="relative -mt-8 rounded-t-[2rem] bg-[#F4F7F3] px-6 pb-[max(2rem,env(safe-area-inset-bottom))] pt-8 lg:mt-0 lg:flex lg:items-center lg:justify-center lg:rounded-none lg:p-14 dark:bg-[#101712]">
        <main className="bb-rise mx-auto w-full max-w-sm">
          <h2 className="text-2xl font-extrabold tracking-tight text-[#0F4A2C] dark:text-[#E7EFE8]">
            {mode === 'in' ? 'Welcome back' : mode === 'up' ? 'Create your account' : 'Reset your password'}
          </h2>
          <p className="mt-1 text-[#55645A] dark:text-[#A3B3A8]">
            {mode === 'in' ? 'Sign in to open your books.' : mode === 'up' ? 'It takes less than a minute.' : 'Enter your email and we will send you a link to choose a new password.'}
          </p>

          {mode !== 'reset' && <div role="tablist" aria-label="Sign in or create account" className="mt-6 flex gap-1 rounded-2xl bg-[#E8EEE6] p-1 dark:bg-[#18221C]">
            {tab('in', 'Sign in')}
            {tab('up', 'Create account')}
          </div>}

          <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
            <div>
              <label htmlFor="auth-email" className="mb-1.5 block text-sm font-semibold text-[#132019] dark:text-[#E7EFE8]">
                Email
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#6B7B70] dark:text-[#8A9A8F]">
                  <MailIcon />
                </span>
                <input
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  inputMode="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={`${FIELD} pr-4`}
                />
              </div>
            </div>

            {mode !== 'reset' && <div>
              <label htmlFor="auth-password" className="mb-1.5 block text-sm font-semibold text-[#132019] dark:text-[#E7EFE8]">
                Password
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#6B7B70] dark:text-[#8A9A8F]">
                  <LockIcon />
                </span>
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
                  placeholder={mode === 'in' ? 'Your password' : 'At least 8 characters'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={`${FIELD} pr-14`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  className="absolute right-1.5 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-xl text-[#6B7B70] transition hover:text-[#0F4A2C] dark:text-[#8A9A8F] dark:hover:text-[#E7EFE8]"
                >
                  <EyeIcon off={showPassword} />
                </button>
              </div>
              {mode === 'in' && (
                <button type="button" onClick={() => pick('reset')}
                  className="mt-2 min-h-11 text-sm font-semibold text-[#14653A] underline-offset-4 hover:underline dark:text-[#8FD6AC]">
                  Forgot password?
                </button>
              )}
            </div>}

            {notice && (
              <p
                role="alert"
                className={`rounded-2xl px-4 py-3 text-[0.95rem] ${
                  notice.tone === 'error'
                    ? 'bg-[#FFE7E3] text-[#A12A1D] dark:bg-[#42201C] dark:text-[#FFB4A8]'
                    : 'bg-[#E6F2E9] text-[#0F4A2C] dark:bg-[#1F4A33] dark:text-[#E7EFE8]'
                }`}
              >
                {notice.text}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="mt-1 flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-[#1A7A47] to-[#0F4A2C] text-lg font-bold text-white shadow-[0_10px_24px_-10px_rgba(15,74,44,0.7)] outline-none transition focus-visible:ring-4 focus-visible:ring-[#14653A]/30 enabled:active:scale-[0.98] disabled:opacity-70"
            >
              {busy && <Spinner />}
              {busy ? 'Please wait…' : mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create account' : 'Send reset link'}
            </button>
          </form>

          {mode === 'reset' && (
            <button type="button" onClick={() => pick('in')} className="mt-4 min-h-11 w-full text-center text-sm font-semibold text-[#14653A] hover:underline dark:text-[#8FD6AC]">
              Back to sign in
            </button>
          )}

          <p className="mt-6 text-center text-sm text-[#55645A] dark:text-[#A3B3A8]">
            You need data or Wi-Fi once to sign in. After that, BizBook works offline.
          </p>
          <p className="mt-3 text-center text-[13px] text-[#6B7B70] dark:text-[#8A9A8F]">
            By continuing you agree to our{' '}
            <button type="button" onClick={() => setLegal(TERMS)} className="font-semibold text-[#14653A] underline underline-offset-4 dark:text-[#8FD6AC]">Terms</button>
            {' '}and{' '}
            <button type="button" onClick={() => setLegal(PRIVACY)} className="font-semibold text-[#14653A] underline underline-offset-4 dark:text-[#8FD6AC]">Privacy policy</button>.
          </p>
          {legal && <LegalSheet doc={legal} onClose={() => setLegal(null)} />}
        </main>
      </section>
    </div>
  );
}

/** Shown after someone opens the reset link from their email. */
export function ResetPasswordScreen({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password !== again) return setNotice({ text: 'The two passwords are not the same.', tone: 'error' });
    setBusy(true);
    setNotice(null);
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      setNotice({ text: friendly(error.message), tone: 'error' });
      setBusy(false);
      return;
    }
    // Anyone else signed in with the old password is signed out.
    await supabase.auth.signOut({ scope: 'others' }).catch(() => {});
    onDone();
  }

  return (
    <div className="grid min-h-dvh place-items-center bg-[#F4F7F3] px-6 py-10 dark:bg-[#101712]">
      <main className="bb-rise w-full max-w-sm">
        <div className="mb-8 flex items-center gap-3">
          <BrandMark className="size-11" />
          <span className="text-2xl font-extrabold tracking-tight text-[#0F4A2C] dark:text-[#E7EFE8]">BizBook</span>
        </div>
        <h1 className="text-2xl font-extrabold tracking-tight text-[#0F4A2C] dark:text-[#E7EFE8]">Choose a new password</h1>
        <p className="mt-1 text-[#55645A] dark:text-[#A3B3A8]">Use at least 8 characters. You will stay signed in on this phone.</p>
        <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
          {([['new-password', 'New password', password, setPassword], ['confirm-password', 'Type it again', again, setAgain]] as const).map(([id, label, value, set]) => (
            <div key={id}>
              <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-[#132019] dark:text-[#E7EFE8]">{label}</label>
              <div className="relative">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#6B7B70] dark:text-[#8A9A8F]"><LockIcon /></span>
                <input id={id} type={show ? 'text' : 'password'} required minLength={8} autoComplete="new-password"
                  value={value} onChange={(e) => set(e.target.value)} className={`${FIELD} pr-14`} />
                <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show}
                  className="absolute right-1.5 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-xl text-[#6B7B70] dark:text-[#8A9A8F]">
                  <EyeIcon off={show} />
                </button>
              </div>
            </div>
          ))}
          {notice && (
            <p role="alert" className="rounded-2xl bg-[#FFE7E3] px-4 py-3 text-[#A12A1D] dark:bg-[#42201C] dark:text-[#FFB4A8]">{notice.text}</p>
          )}
          <button type="submit" disabled={busy}
            className="mt-1 flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-[#1A7A47] to-[#0F4A2C] text-lg font-bold text-white shadow-[0_10px_24px_-10px_rgba(15,74,44,0.7)] disabled:opacity-70">
            {busy && <Spinner />}
            {busy ? 'Please wait…' : 'Save new password'}
          </button>
        </form>
      </main>
    </div>
  );
}
