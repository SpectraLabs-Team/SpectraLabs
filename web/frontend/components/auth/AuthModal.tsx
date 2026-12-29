'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Check, Eye, EyeOff, KeyRound, Loader2, Lock, LogIn, Mail, Pencil, User, UserPlus, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { checkPasswordRules, cleanName, EMAIL_RE, isPasswordValid, MIN_NAME, MIN_PASSWORD, useAuth, type AuthMode, type AuthUser } from '@/lib/auth';
import { cn } from '@/lib/utils';
import { isSafeNext, NEXT_KEY } from '@/components/landing/NavLink';
import { CaptchaWidget } from './CaptchaWidget';

const LEN = 6;
const RESEND_SECONDS = 60;
const empty = () => Array<string>(LEN).fill('');

// ── Real API transport connecting to Gmail SMTP & session endpoints ──
async function sendSignupCode(email: string, password: string, name: string, twoFactor: boolean, captchaToken?: string, termsAccepted = false): Promise<{ ok: boolean; message?: string }> {
  const res = await fetch('/api/auth/send-otp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, name, twoFactor, captchaToken, termsAccepted, mode: 'signup' }),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Failed to send verification code.');
  }
  return data;
}

async function resendCode(email: string): Promise<{ ok: boolean; message?: string }> {
  const res = await fetch('/api/auth/send-otp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, mode: 'resend' }),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Failed to resend code.');
  }
  return data;
}

async function verifySignupCode(email: string, code: string): Promise<{ ok: boolean; user?: AuthUser; error?: string }> {
  const res = await fetch('/api/auth/verify-otp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, code }),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    return { ok: false, error: data.error || 'Invalid or expired code.' };
  }
  return { ok: true, user: data.user };
}

async function loginWithPassword(
  email: string,
  password: string,
  captchaToken?: string,
): Promise<{ ok: boolean; user?: AuthUser; twoFactor?: boolean; method?: 'email' | 'totp'; challenge?: string; error?: string; captchaRequired?: boolean }> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, captchaToken }),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    return { ok: false, error: data.error || 'Incorrect email or password.', captchaRequired: data.captchaRequired === true };
  }
  return { ok: true, user: data.user, twoFactor: data.twoFactor === true, method: data.method === 'totp' ? 'totp' : 'email', challenge: data.challenge, captchaRequired: false };
}

async function requestReset(email: string, captchaToken?: string | null): Promise<{ message: string }> {
  const res = await fetch('/api/auth/forgot', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, captchaToken }),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) throw new Error(data.error || 'Could not send the reset code.');
  return { message: (data.message || 'Reset code sent.') as string };
}

async function resetPassword(email: string, code: string, password: string): Promise<{ ok: boolean; user?: AuthUser; error?: string }> {
  const res = await fetch('/api/auth/reset', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, code, password }),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) return { ok: false, error: data.error || 'Could not reset the password.' };
  return { ok: true, user: data.user };
}

async function verifyLoginCode(email: string, code: string, challenge?: string): Promise<{ ok: boolean; user?: AuthUser; error?: string }> {
  const res = await fetch('/api/auth/login/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, code, challenge }),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) return { ok: false, error: data.error || 'Invalid or expired code.' };
  return { ok: true, user: data.user };
}

const inputBase =
  'w-full rounded-xl border bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:ring-2 dark:bg-canvas/70 dark:text-slate-100';
const inputOk = 'border-slate-300 focus:border-cyan-500 focus:ring-cyan-500/25 dark:border-white/10';
const inputBad = 'border-rose-400 focus:ring-rose-500/30';
const primaryBtn =
  'inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#00F2FE] via-[#38BDF8] to-[#0284C7] py-3 text-sm font-bold text-[#03131A] shadow-glow transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none';

function Field({
  id, label, icon, error, children,
}: { id: string; label: string; icon: ReactNode; error?: string | false; children: ReactNode }) {
  return (
    <div className="mt-4">
      <label htmlFor={id} className="block text-[12px] font-medium text-ink/70">{label}</label>
      <div className="relative mt-1.5 flex items-center">
        <span className="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 text-ink/40">{icon}</span>
        {children}
      </div>
      {error && <p className="mt-1.5 text-[12px] text-rose-500">{error}</p>}
    </div>
  );
}

function PasswordInput({
  id, value, onChange, onBlur, invalid, autoComplete, placeholder,
}: { id: string; value: string; onChange: (v: string) => void; onBlur: () => void; invalid: boolean; autoComplete: string; placeholder: string }) {
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  // getModifierState reports the real Caps Lock state on every key event, including Caps Lock itself.
  const readCaps = (e: KeyboardEvent<HTMLInputElement>) => setCaps(e.getModifierState?.('CapsLock') ?? false);
  return (
    <div className="relative flex w-full items-center">
      <input
        id={id}
        type={show ? 'text' : 'password'}
        autoComplete={autoComplete}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={readCaps}
        onKeyUp={readCaps}
        onBlur={() => {
          setCaps(false);
          onBlur();
        }}
        placeholder={placeholder}
        aria-invalid={invalid}
        aria-describedby={caps ? `${id}-caps` : undefined}
        className={cn(inputBase, caps ? 'pr-[124px]' : 'pr-10', invalid ? inputBad : inputOk)}
      />
      {caps && (
        <span
          id={`${id}-caps`}
          role="status"
          className="pointer-events-none absolute right-10 top-1/2 -translate-y-1/2 rounded-md border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300"
        >
          Caps Lock On
        </span>
      )}
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? 'Hide password' : 'Show password'}
        className="absolute right-2 top-1/2 z-10 -translate-y-1/2 rounded-md p-1.5 text-ink/40 transition hover:text-ink/80"
      >
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

export function AuthModal() {
  const router = useRouter();
  const { isAuthModalOpen, openAuthModal, closeAuthModal, login, authMode, setAuthMode } = useAuth();
  const [step, setStep] = useState<1 | 2>(1);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [twoFactor, setTwoFactor] = useState(true);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [digits, setDigits] = useState<string[]>(empty);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [left, setLeft] = useState(0);
  // Second step of a two-step login: emailed code, or authenticator app (with a challenge from the
  // password step; a recovery code also works there).
  const [mfaMethod, setMfaMethod] = useState<'email' | 'totp'>('email');
  const [challenge, setChallenge] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);
  const [recovery, setRecovery] = useState('');
  const [captchaToken, setCaptchaToken] = useState<string>('');
  const [captchaRequired, setCaptchaRequired] = useState(false);
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const emailRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  const signup = authMode === 'signup';
  const forgot = authMode === 'forgot';
  const emailOk = EMAIL_RE.test(email.trim());
  const passRules = checkPasswordRules(password);
  const passOk = signup ? isPasswordValid(password) : password.length >= MIN_PASSWORD;
  const confirmOk = confirm === password && confirm.length > 0;
  const nameOk = cleanName(name) !== '';
  const formOk = emailOk && passOk && (!signup || (confirmOk && nameOk && termsAccepted));
  const touch = (k: string) => setTouched((t) => ({ ...t, [k]: true }));

  const focusEmail = () => setTimeout(() => emailRef.current?.focus(), 50);

  // Fresh state whenever the modal opens; keep the typed email when switching modes.
  useEffect(() => {
    if (!isAuthModalOpen) return;
    setStep(1);
    setPassword('');
    setConfirm('');
    setDigits(empty());
    setError(null);
    setInfo(null);
    setLeft(0);
    setTouched({});
    setCaptchaToken('');
    setCaptchaRequired(false);
    setTermsAccepted(false);
    setTermsOpen(false);
    focusEmail();
  }, [isAuthModalOpen, authMode]);

  // Handle Google OAuth return parameters: resume real 2FA verification or show auth errors.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const google2fa = params.get('google2fa');
    const authError = params.get('authError');
    if (!google2fa && !authError) return;

    const cleanUrl = () => {
      const next = new URL(window.location.href);
      next.searchParams.delete('google2fa');
      next.searchParams.delete('authError');
      window.history.replaceState({}, '', next.pathname + next.search + next.hash);
    };

    if (authError) {
      const messages: Record<string, string> = {
        google_2fa_required: 'Two-factor authentication is required for this account. Please complete verification to sign in.',
        google_link_required: 'An account with this email already exists with 2FA enabled. Please sign in with email and password first.',
        google_state: 'Google sign-in session expired or did not match this domain. Please try again.',
        google_token: 'Google sign-in could not exchange the authorization code. Check redirect URI configuration.',
        google_profile: 'Could not read your Google profile. Please try again.',
        google_unverified: 'Your Google account email must be verified before signing in.',
        google_config: 'Google sign-in is not fully configured on this server.',
        google_server: 'Server error while finishing Google sign-in. Please try again.',
      };
      openAuthModal('login');
      setTimeout(() => setError(messages[authError] || 'Sign-in failed. Please try again.'), 60);
      cleanUrl();
      return;
    }

    if (google2fa === 'totp' || google2fa === 'email') {
      openAuthModal('login');
      fetch('/api/auth/google/pending')
        .then((r) => r.json())
        .then((data: { ok?: boolean; email?: string; method?: 'totp' | 'email'; challenge?: string }) => {
          if (!data.ok || !data.email || (data.method !== 'totp' && data.method !== 'email')) {
            setError('Google two-factor session expired. Please sign in again.');
            return;
          }
          setEmail(data.email);
          setMfaMethod(data.method);
          setChallenge(data.challenge ?? '');
          setUseRecovery(false);
          setRecovery('');
          setDigits(empty());
          setLeft(data.method === 'totp' ? 0 : RESEND_SECONDS);
          setError(null);
          setStep(2);
          setTimeout(() => boxes.current[0]?.focus(), 80);
          void fetch('/api/auth/google/pending', { method: 'DELETE' });
        })
        .catch(() => {
          setError('Could not load two-factor verification. Please try again.');
        });
      cleanUrl();
    }
  }, [openAuthModal]);

  useEffect(() => {
    if (!isAuthModalOpen) return;
    // Remember what had focus so it gets it back when the modal closes.
    const opener = document.activeElement as HTMLElement | null;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') return closeAuthModal();
      if (e.key !== 'Tab' || !dialogRef.current) return;
      // Focus trap: Tab / Shift+Tab cycle inside the dialog instead of escaping to the page.
      const focusables = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'),
      ).filter((el) => el.offsetParent !== null);
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || !dialogRef.current.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !dialogRef.current.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
      if (opener && document.contains(opener)) opener.focus();
    };
  }, [isAuthModalOpen, closeAuthModal]);

  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);

  const finish = useCallback(
    (u: AuthUser) => {
      login(u);
      closeAuthModal();
      // Honour the page the visitor was headed to (set when middleware bounced them),
      // unless their role can't open it; otherwise admins land on /admin, everyone else /studio.
      let next: string | null = null;
      try {
        next = sessionStorage.getItem(NEXT_KEY);
        sessionStorage.removeItem(NEXT_KEY);
      } catch {}
      const allowed = isSafeNext(next) && (next !== '/admin' || u.role === 'admin');
      router.push(allowed && next ? next : u.role === 'admin' ? '/admin' : '/studio');
    },
    [login, closeAuthModal, router],
  );

  const switchMode = (m: AuthMode) => setAuthMode(m);

  // ── Log In ──
  const submitLogin = async (e: FormEvent) => {
    e.preventDefault();
    setTouched({ email: true, password: true });
    if (!formOk || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await loginWithPassword(email.trim(), password, captchaToken);
      if (res.captchaRequired) {
        setCaptchaRequired(true);
        setError(res.error || 'Incorrect email or password. Security check required.');
        return;
      }
      if (res.ok && res.twoFactor) {
        // Password accepted; this account also wants a second factor (emailed code or authenticator app).
        setMfaMethod(res.method ?? 'email');
        setChallenge(res.challenge ?? '');
        setUseRecovery(false);
        setRecovery('');
        setStep(2);
        setDigits(empty());
        setLeft(res.method === 'totp' ? 0 : RESEND_SECONDS);
        setTimeout(() => boxes.current[0]?.focus(), 50);
        return;
      }
      if (!res.ok || !res.user) {
        setError(res.error || 'Incorrect email or password.');
        return;
      }
      finish(res.user);
    } catch (err: any) {
      setError(err?.message || 'Could not log in. Try again.');
    } finally {
      setBusy(false);
    }
  };

  // ── Sign Up, step 1 ──
  const submitSignup = async (e: FormEvent) => {
    e.preventDefault();
    setTouched({ name: true, email: true, password: true, confirm: true });
    if (!formOk || busy) return;
    setBusy(true);
    setError(null);
    try {
      await sendSignupCode(email.trim(), password, cleanName(name), twoFactor, captchaToken, termsAccepted);
      setStep(2);
      setDigits(empty());
      setLeft(RESEND_SECONDS);
      setTimeout(() => boxes.current[0]?.focus(), 50);
    } catch (err: any) {
      setError(err?.message || 'Could not send the code. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    if (left > 0 || busy) return;
    setBusy(true);
    setError(null);
    try {
      await resendCode(email.trim());
      setDigits(empty());
      setLeft(RESEND_SECONDS);
      boxes.current[0]?.focus();
    } catch (err: any) {
      setError(err?.message || 'Could not resend the code.');
    } finally {
      setBusy(false);
    }
  };

  // ── Sign Up, step 2 ──
  const verify = useCallback(
    async (code: string) => {
      if (code.length !== LEN || verifying) return;
      setVerifying(true);
      setError(null);
      try {
        const res = await verifySignupCode(email.trim(), code);
        if (!res.ok || !res.user) {
          setError(res.error || 'That code is incorrect or expired.');
          setDigits(empty());
          boxes.current[0]?.focus();
          return;
        }
        finish(res.user);
      } catch (err: any) {
        setError(err?.message || 'Verification failed. Try again.');
      } finally {
        setVerifying(false);
      }
    },
    [email, verifying, finish],
  );

  // ── Log In, step 2 (2FA accounts) ──
  const verifyLogin = async (code: string) => {
    if ((useRecovery ? code.trim().length < 10 : code.length !== LEN) || verifying) return;
    setVerifying(true);
    setError(null);
    try {
      const res = await verifyLoginCode(email.trim(), code, mfaMethod === 'totp' ? challenge : undefined);
      if (!res.ok || !res.user) {
        setError(res.error || 'That code is incorrect or expired.');
        setDigits(empty());
        boxes.current[0]?.focus();
        return;
      }
      finish(res.user);
    } catch (err: any) {
      setError(err?.message || 'Verification failed. Try again.');
    } finally {
      setVerifying(false);
    }
  };

  const resendLogin = async () => {
    if (left > 0 || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await loginWithPassword(email.trim(), password);
      if (!res.ok) throw new Error(res.error || 'Could not resend the code.');
      if (res.challenge) setChallenge(res.challenge);
      setDigits(empty());
      setLeft(RESEND_SECONDS);
      boxes.current[0]?.focus();
    } catch (err: any) {
      setError(err?.message || 'Could not resend the code.');
    } finally {
      setBusy(false);
    }
  };

  // ── Forgot password ──
  const sendReset = async (isResend = false) => {
    if (busy || (isResend && left > 0)) return;
    setTouched((t) => ({ ...t, email: true }));
    if (!emailOk) return;
    setBusy(true);
    setError(null);
    try {
      const r = await requestReset(email.trim(), captchaToken);
      setInfo(r.message);
      setDigits(empty());
      setStep(2);
      setLeft(RESEND_SECONDS);
      setTimeout(() => boxes.current[0]?.focus(), 50);
    } catch (err: any) {
      setError(err?.message || 'Could not send the reset code.');
    } finally {
      setBusy(false);
    }
  };

  const submitForgot = (e: FormEvent) => {
    e.preventDefault();
    sendReset();
  };

  const resetOk = digits.every(Boolean) && isPasswordValid(password) && confirmOk;

  async function submitReset(e?: FormEvent) {
    e?.preventDefault();
    setTouched((t) => ({ ...t, password: true, confirm: true }));
    if (!resetOk || verifying) return;
    setVerifying(true);
    setError(null);
    try {
      const res = await resetPassword(email.trim(), digits.join(''), password);
      if (!res.ok || !res.user) {
        setError(res.error || 'Could not reset the password.');
        return;
      }
      finish(res.user);
    } catch (err: any) {
      setError(err?.message || 'Could not reset the password.');
    } finally {
      setVerifying(false);
    }
  }

  /** All 6 digits entered: sign-up verifies at once; reset moves on to the new password. */
  function codeComplete(code: string) {
    if (view === 'otp') verify(code);
    else if (view === 'login-otp') verifyLogin(code);
    else if (view === 'reset') setTimeout(() => document.getElementById('auth-reset-password')?.focus(), 30);
  }

  const fill = (text: string, start = 0) => {
    const chars = text.replace(/\D/g, '').slice(0, LEN - start).split('');
    if (!chars.length) return;
    const next = [...digits];
    chars.forEach((c, k) => (next[start + k] = c));
    setDigits(next);
    boxes.current[Math.min(start + chars.length, LEN - 1)]?.focus();
    if (next.every(Boolean)) codeComplete(next.join(''));
  };

  const setDigit = (i: number, raw: string) => {
    const only = raw.replace(/\D/g, '');
    if (only.length > 1) return fill(only, i);
    const next = [...digits];
    next[i] = only;
    setDigits(next);
    if (only && i < LEN - 1) boxes.current[i + 1]?.focus();
    if (only && next.every(Boolean)) codeComplete(next.join(''));
  };

  const onKeyDown = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      e.preventDefault();
      const next = [...digits];
      if (next[i]) next[i] = '';
      else if (i > 0) {
        next[i - 1] = '';
        boxes.current[i - 1]?.focus();
      }
      setDigits(next);
    } else if (e.key === 'ArrowLeft' && i > 0) boxes.current[i - 1]?.focus();
    else if (e.key === 'ArrowRight' && i < LEN - 1) boxes.current[i + 1]?.focus();
    else if (e.key === 'Enter') (view === 'reset' ? submitReset() : view === 'login-otp' ? verifyLogin(digits.join('')) : verify(digits.join('')));
  };

  const onPaste = (i: number, e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const text = e.clipboardData.getData('text');
    fill(text, text.replace(/\D/g, '').length >= LEN ? 0 : i);
  };

  const code = digits.join('');
  const view = forgot ? (step === 1 ? 'forgot' : 'reset') : signup ? (step === 1 ? 'signup' : 'otp') : step === 1 ? 'login' : 'login-otp';
  const icon = view === 'login' ? <LogIn className="h-5 w-5" /> : view === 'signup' ? <UserPlus className="h-5 w-5" /> : <KeyRound className="h-5 w-5" />;
  const busyCode = verifying;

  const termsPanel = (
    <div className="mt-4 rounded-xl border border-cyan-500/25 bg-cyan-500/[0.04] p-3 text-[11.5px] leading-5 text-ink/70 dark:text-slate-300">
      <button type="button" onClick={() => setTermsOpen((open) => !open)} className="font-semibold text-cyan-700 hover:underline dark:text-cyan-300">
        {termsOpen ? 'Hide Terms and Conditions' : 'View Terms and Conditions'}
      </button>
      {termsOpen && (
        <div className="mt-2 max-h-44 space-y-2 overflow-y-auto border-t border-cyan-500/15 pt-2">
          <p><strong>Agreement.</strong> By creating an account or using MathVest, you agree to these Terms and our Privacy Policy.</p>
          <p><strong>Acceptable use.</strong> Use the service lawfully, protect your credentials, and do not bypass access controls or upload malicious content.</p>
          <p><strong>Research only.</strong> Backtests, signals, analytics, and other outputs are informational research tools—not financial, legal, tax, or investment advice.</p>
          <p><strong>Your content.</strong> You retain your content and grant us only the permissions needed to host, process, secure, and display it.</p>
          <p><strong>Availability.</strong> Features may change, and updated Terms take effect when posted with a new version.</p>
          <p><a href="/privacy" className="font-semibold text-cyan-700 hover:underline dark:text-cyan-300">Read the Privacy Policy</a> · Effective November 30, 2026.</p>
        </div>
      )}
    </div>
  );

  const emailField = (
    <Field id="auth-email" label="Email" icon={<Mail className="h-4 w-4" />} error={touched.email && email.length > 0 && !emailOk && 'Enter a valid email address.'}>
      <input
        ref={emailRef}
        id="auth-email"
        type="email"
        autoComplete="email"
        inputMode="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        onBlur={() => touch('email')}
        placeholder="you@fund.com"
        aria-invalid={touched.email && !emailOk}
        className={cn(inputBase, touched.email && email && !emailOk ? inputBad : inputOk)}
      />
    </Field>
  );

  const rulesChecklist = (
    <div className="mt-2.5 grid grid-cols-2 gap-1.5 rounded-lg border border-ink/[0.06] bg-ink/[0.02] p-2.5 text-[11px]">
      <span className={cn('flex items-center gap-1.5 transition-colors', passRules.length ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-ink/40')}>
        <span className={cn('h-1.5 w-1.5 rounded-full', passRules.length ? 'bg-emerald-500 shadow-[0_0_6px_#10B981]' : 'bg-ink/30')} />
        8+ characters
      </span>
      <span className={cn('flex items-center gap-1.5 transition-colors', passRules.letter ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-ink/40')}>
        <span className={cn('h-1.5 w-1.5 rounded-full', passRules.letter ? 'bg-emerald-500 shadow-[0_0_6px_#10B981]' : 'bg-ink/30')} />
        1 letter (a-z)
      </span>
      <span className={cn('flex items-center gap-1.5 transition-colors', passRules.number ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-ink/40')}>
        <span className={cn('h-1.5 w-1.5 rounded-full', passRules.number ? 'bg-emerald-500 shadow-[0_0_6px_#10B981]' : 'bg-ink/30')} />
        1 number (0-9)
      </span>
      <span className={cn('flex items-center gap-1.5 transition-colors', passRules.special ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-ink/40')}>
        <span className={cn('h-1.5 w-1.5 rounded-full', passRules.special ? 'bg-emerald-500 shadow-[0_0_6px_#10B981]' : 'bg-ink/30')} />
        1 special char (!@#$)
      </span>
    </div>
  );

  const codeBoxes = (
    <div className="mt-6 flex justify-between gap-2" role="group" aria-label="6-digit code">
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            boxes.current[i] = el;
          }}
          value={d}
          onChange={(e) => setDigit(i, e.target.value)}
          onKeyDown={(e) => onKeyDown(i, e)}
          onPaste={(e) => onPaste(i, e)}
          onFocus={(e) => e.target.select()}
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          maxLength={LEN}
          disabled={busyCode}
          aria-label={`Digit ${i + 1}`}
          className={cn(
            'h-12 w-full min-w-0 rounded-xl border bg-white text-center font-mono text-lg font-semibold text-slate-900 outline-none transition focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/25 disabled:opacity-60 dark:bg-canvas/70 dark:text-white sm:h-14',
            error ? 'border-rose-400' : d ? 'border-cyan-500/50' : 'border-slate-300 dark:border-white/10',
          )}
        />
      ))}
    </div>
  );

  const matchLine = (
    <>
    {(confirm.length > 0 || touched.confirm) && (
      <p aria-live="polite" className={cn('mt-1.5 flex items-center gap-1.5 text-[12px] font-medium', confirmOk ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500')}>
        {confirmOk ? <><Check className="h-3.5 w-3.5" /> Passwords match</> : 'Passwords do not match'}
      </p>
    )}
    </>
  );

  const switcher = (text: string, label: string, to: AuthMode) => (
    <p className="mt-5 text-center text-[13px] text-ink/60">
      {text}{' '}
      <button type="button" onClick={() => switchMode(to)} className="font-semibold text-cyan-600 hover:underline dark:text-cyan-300">
        {label}
      </button>
    </p>
  );

  return (
    <AnimatePresence>
      {isAuthModalOpen && (
        <motion.div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm" onClick={closeAuthModal} aria-hidden />
          <motion.div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="auth-title"
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="relative my-auto max-h-[90vh] w-full max-w-[420px] overflow-y-auto rounded-2xl border border-slate-200 bg-white/95 p-6 shadow-2xl backdrop-blur-xl dark:border-white/10 dark:bg-panel/90 sm:p-7"
          >
            <button
              type="button"
              onClick={closeAuthModal}
              aria-label="Close"
              className="absolute right-4 top-4 rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/10 text-cyan-600 dark:text-cyan-300">{icon}</div>

            <AnimatePresence mode="wait" initial={false}>
              {view === 'login' && (
                <motion.form key="login" onSubmit={submitLogin} noValidate initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 12 }} transition={{ duration: 0.16 }}>
                  <h2 id="auth-title" className="mt-4 text-xl font-bold tracking-tight text-ink">Welcome Back</h2>
                  <p className="mt-1.5 text-sm text-ink/60">Log in to MathVest.</p>
                  {emailField}
                  <Field id="auth-password" label="Password" icon={<Lock className="h-4 w-4" />} error={touched.password && !passOk && `At least ${MIN_PASSWORD} characters.`}>
                    <PasswordInput id="auth-password" value={password} onChange={setPassword} onBlur={() => touch('password')} invalid={!!touched.password && !passOk} autoComplete="current-password" placeholder="••••••••" />
                  </Field>
                  <div className="mt-2 flex justify-end">
                    <button type="button" onClick={() => switchMode('forgot')} className="text-[12.5px] font-medium text-cyan-600 hover:underline dark:text-cyan-300">
                      Forgot password?
                    </button>
                  </div>
                  {captchaRequired && (
                    <CaptchaWidget
                      action="login"
                      onVerify={setCaptchaToken}
                      onError={(err) => setError(err || 'Security verification failed.')}
                    />
                  )}
                  {error && <p className="mt-3 text-[12px] text-rose-500">{error}</p>}
                  <button type="submit" disabled={busy} className={cn(primaryBtn, 'mt-6')}>
                    {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Logging in…</> : <>Log In <ArrowRight className="h-4 w-4" /></>}
                  </button>
                  {termsPanel}
                  <a href="/api/auth/google/start" className="mt-3 flex w-full items-center justify-center rounded-xl border border-ink/15 px-4 py-2.5 text-sm font-semibold text-ink transition hover:bg-ink/5">Continue with Google</a>
                  {switcher("Don't have an account?", 'Sign Up', 'signup')}
                </motion.form>
              )}

              {view === 'signup' && (
                <motion.form key="signup" onSubmit={submitSignup} noValidate initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.16 }}>
                  <div className="mt-4 flex items-start justify-between gap-3">
                    <h2 id="auth-title" className="text-xl font-bold tracking-tight text-ink">Create your Account</h2>
                  </div>
                  <p className="mt-1.5 text-sm text-ink/60">We&apos;ll email a 6-digit code to verify it&apos;s you.</p>
                  <Field id="auth-name" label="Full Name" icon={<User className="h-4 w-4" />} error={touched.name && !nameOk && `At least ${MIN_NAME} characters.`}>
                    <input
                      id="auth-name"
                      type="text"
                      autoComplete="name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      onBlur={() => touch('name')}
                      placeholder="e.g. Alex Vance"
                      maxLength={80}
                      aria-invalid={touched.name && !nameOk}
                      className={cn(inputBase, touched.name && !nameOk ? inputBad : inputOk)}
                    />
                  </Field>
                  {emailField}
                  <Field id="auth-new-password" label="Password" icon={<Lock className="h-4 w-4" />} error={touched.password && !passOk && 'Password does not meet all requirements below.'}>
                    <PasswordInput id="auth-new-password" value={password} onChange={setPassword} onBlur={() => touch('password')} invalid={!!touched.password && !passOk} autoComplete="new-password" placeholder="Min. 8 characters" />
                  </Field>
                  {rulesChecklist}
                  <Field id="auth-confirm" label="Confirm Password" icon={<Lock className="h-4 w-4" />}>
                    <PasswordInput id="auth-confirm" value={confirm} onChange={setConfirm} onBlur={() => touch('confirm')} invalid={confirm.length > 0 && !confirmOk} autoComplete="new-password" placeholder="Repeat password" />
                  </Field>
                  {matchLine}
                  <label className="mt-5 flex items-start gap-2.5 text-[12px] leading-4 text-ink/65">
                    <input
                      type="checkbox"
                      checked={termsAccepted}
                      onChange={(e) => setTermsAccepted(e.target.checked)}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-cyan-500"
                      required
                    />
                    <span>
                      I agree to the Terms and Conditions and Privacy Policy. <button type="button" onClick={() => setTermsOpen(true)} className="font-semibold text-cyan-600 hover:underline dark:text-cyan-300">Review them here</button>
                    </span>
                  </label>
                  <label
                    className={cn(
                      'mt-5 flex items-start gap-3 rounded-xl border p-3 transition',
                      twoFactor ? 'border-cyan-500/35 bg-cyan-500/[0.06]' : 'border-ink/10 bg-ink/[0.02]',
                      'cursor-pointer',
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={twoFactor}
                      onChange={(e) => setTwoFactor(e.target.checked)}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-cyan-500"
                    />
                    <span className="min-w-0">
                      <span className="block text-[13px] font-semibold text-ink">Two-factor login (recommended)</span>
                      <span className="mt-0.5 block text-[11.5px] leading-4 text-ink/55">
                        Ask for a code from your email every time you log in, so a leaked password alone isn{'\u2019'}t enough. You can change this later in Settings.
                      </span>
                    </span>
                  </label>
                  <CaptchaWidget
                    action="signup"
                    onVerify={setCaptchaToken}
                    onError={(err) => setError(err || 'Security verification failed.')}
                  />
                  {error && <p className="mt-3 text-[12px] text-rose-500">{error}</p>}
                  <button type="submit" disabled={busy} className={cn(primaryBtn, 'mt-6')}>
                    {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Sending code…</> : <>Send Verification Code <ArrowRight className="h-4 w-4" /></>}
                  </button>
                      <button type="button" disabled={busy} onClick={() => { if (!termsAccepted) { setError('Please accept the Terms and Conditions and Privacy Policy to continue.'); return; } window.location.href = '/api/auth/google/start'; }} className="mt-3 flex w-full items-center justify-center rounded-xl border border-ink/15 px-4 py-2.5 text-sm font-semibold text-ink transition hover:bg-ink/5 disabled:cursor-not-allowed disabled:opacity-50">Sign up with Google</button>
                  {termsPanel}
                  {switcher('Already have an account?', 'Log In', 'login')}
                </motion.form>
              )}

              {view === 'otp' && (
                <motion.div key="otp" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 12 }} transition={{ duration: 0.16 }}>
                  <h2 id="auth-title" className="mt-4 text-xl font-bold tracking-tight text-ink">Verify your email</h2>
                  <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 text-sm text-ink/60">
                    Code sent to <span className="font-medium text-ink/90">{email.trim()}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setStep(1);
                        setError(null);
                        focusEmail();
                      }}
                      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px] font-semibold text-cyan-600 transition hover:bg-cyan-500/10 dark:text-cyan-300"
                    >
                      <Pencil className="h-3 w-3" /> Edit
                    </button>
                  </p>

                  {codeBoxes}

                  {error && <p className="mt-3 text-[12px] text-rose-500">{error}</p>}

                  <button type="button" onClick={() => verify(code)} disabled={code.length !== LEN || verifying} className={cn(primaryBtn, 'mt-6')}>
                    {verifying ? <><Loader2 className="h-4 w-4 animate-spin" /> Verifying…</> : <>Verify &amp; Complete Registration <ArrowRight className="h-4 w-4" /></>}
                  </button>

                  <p className="mt-4 text-center text-[12.5px] text-ink/55">
                    Didn&apos;t get it?{' '}
                    {left > 0 ? (
                      <span className="font-mono tabular-nums">Resend in 0:{String(left).padStart(2, '0')}</span>
                    ) : (
                      <button type="button" onClick={resend} disabled={busy} className="font-semibold text-cyan-600 hover:underline disabled:opacity-50 dark:text-cyan-300">
                        {busy ? 'Sending…' : 'Resend Code'}
                      </button>
                    )}
                  </p>
                </motion.div>
              )}
              {view === 'login-otp' && (
                <motion.div key="login-otp" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 12 }} transition={{ duration: 0.16 }}>
                  <h2 id="auth-title" className="mt-4 text-xl font-bold tracking-tight text-ink">{mfaMethod === 'totp' ? 'Enter your authenticator code' : 'Check your email'}</h2>
                  <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 text-sm text-ink/60">
                    {mfaMethod === 'totp' ? (
                      useRecovery ? (
                        <>Enter one of your recovery codes for <span className="font-medium text-ink/90">{email.trim()}</span></>
                      ) : (
                        <>Open your authenticator app and enter the 6-digit code for <span className="font-medium text-ink/90">MathVest</span></>
                      )
                    ) : (
                      <>Two-factor login is on. Enter the code sent to <span className="font-medium text-ink/90">{email.trim()}</span></>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setStep(1);
                        setError(null);
                        focusEmail();
                      }}
                      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px] font-semibold text-cyan-600 transition hover:bg-cyan-500/10 dark:text-cyan-300"
                    >
                      <Pencil className="h-3 w-3" /> Back
                    </button>
                  </p>
                  {useRecovery ? (
                    <input
                      autoFocus
                      value={recovery}
                      onChange={(e) => setRecovery(e.target.value.toUpperCase())}
                      onKeyDown={(e) => e.key === 'Enter' && verifyLogin(recovery)}
                      placeholder="XXXXX-XXXXX"
                      autoComplete="one-time-code"
                      spellCheck={false}
                      aria-label="Recovery code"
                      className="mt-6 w-full rounded-xl border border-ink/15 bg-white px-3 py-2.5 text-center font-mono text-lg tracking-[0.2em] text-slate-900 outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/25 dark:bg-canvas/70 dark:text-slate-100"
                    />
                  ) : (
                    codeBoxes
                  )}
                  {error && <p className="mt-3 text-[12px] text-rose-500">{error}</p>}
                  <button
                    type="button"
                    onClick={() => verifyLogin(useRecovery ? recovery : code)}
                    disabled={(useRecovery ? recovery.replace(/[^A-Z0-9]/gi, '').length !== 10 : code.length !== LEN) || verifying}
                    className={cn(primaryBtn, 'mt-6')}
                  >
                    {verifying ? <><Loader2 className="h-4 w-4 animate-spin" /> Verifying…</> : <>Verify &amp; Log In <ArrowRight className="h-4 w-4" /></>}
                  </button>
                  {mfaMethod === 'totp' ? (
                    <p className="mt-4 text-center text-[12.5px] text-ink/55">
                      <button
                        type="button"
                        onClick={() => {
                          setUseRecovery((r) => !r);
                          setRecovery('');
                          setDigits(empty());
                          setError(null);
                        }}
                        className="font-semibold text-cyan-600 hover:underline dark:text-cyan-300"
                      >
                        {useRecovery ? 'Use the authenticator app instead' : 'Lost your phone? Use a recovery code'}
                      </button>
                    </p>
                  ) : (
                    <p className="mt-4 text-center text-[12.5px] text-ink/55">
                      Didn&apos;t get it?{' '}
                      {left > 0 ? (
                        <span className="font-mono tabular-nums">Resend in 0:{String(left).padStart(2, '0')}</span>
                      ) : (
                        <button type="button" onClick={resendLogin} disabled={busy} className="font-semibold text-cyan-600 hover:underline disabled:opacity-50 dark:text-cyan-300">
                          {busy ? 'Sending…' : 'Resend Code'}
                        </button>
                      )}
                    </p>
                  )}
                </motion.div>
              )}

              {view === 'forgot' && (
                <motion.form key="forgot" onSubmit={submitForgot} noValidate initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.16 }}>
                  <h2 id="auth-title" className="mt-4 text-xl font-bold tracking-tight text-ink">Reset your password</h2>
                  <p className="mt-1.5 text-sm text-ink/60">Enter your account email and we&apos;ll send you a 6-digit reset code.</p>
                  {emailField}
                  <div className="mt-4">
                    <CaptchaWidget
                      action="reset"
                      onVerify={setCaptchaToken}
                      onExpire={() => setCaptchaToken('')}
                      onError={() => setCaptchaToken('')}
                    />
                  </div>
                  {error && <p className="mt-3 text-[12px] text-rose-500">{error}</p>}
                  <button type="submit" disabled={busy} className={cn(primaryBtn, 'mt-6')}>
                    {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Sending code…</> : <>Send Reset Code <ArrowRight className="h-4 w-4" /></>}
                  </button>
                  {switcher('Remembered it?', 'Back to Log In', 'login')}
                </motion.form>
              )}

              {view === 'reset' && (
                <motion.form key="reset" onSubmit={submitReset} noValidate initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 12 }} transition={{ duration: 0.16 }}>
                  <h2 id="auth-title" className="mt-4 text-xl font-bold tracking-tight text-ink">Choose a new password</h2>
                  <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 text-sm text-ink/60">
                    {info || 'Code sent to'} <span className="font-medium text-ink/90">{email.trim()}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setStep(1);
                        setError(null);
                        focusEmail();
                      }}
                      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px] font-semibold text-cyan-600 transition hover:bg-cyan-500/10 dark:text-cyan-300"
                    >
                      <Pencil className="h-3 w-3" /> Edit
                    </button>
                  </p>

                  <p className="mt-5 text-[12px] font-medium text-ink/70">Reset code</p>
                  <div className="-mt-4">{codeBoxes}</div>

                  <Field id="auth-reset-password" label="New Password" icon={<Lock className="h-4 w-4" />}>
                    <PasswordInput id="auth-reset-password" value={password} onChange={setPassword} onBlur={() => touch('password')} invalid={!!touched.password && !isPasswordValid(password)} autoComplete="new-password" placeholder="Min. 8 characters" />
                  </Field>
                  {rulesChecklist}
                  <Field id="auth-reset-confirm" label="Confirm New Password" icon={<Lock className="h-4 w-4" />}>
                    <PasswordInput id="auth-reset-confirm" value={confirm} onChange={setConfirm} onBlur={() => touch('confirm')} invalid={confirm.length > 0 && !confirmOk} autoComplete="new-password" placeholder="Repeat new password" />
                  </Field>
                  {matchLine}

                  {error && <p className="mt-3 text-[12px] text-rose-500">{error}</p>}
                  <button type="submit" disabled={!resetOk || verifying} className={cn(primaryBtn, 'mt-6')}>
                    {verifying ? <><Loader2 className="h-4 w-4 animate-spin" /> Updating…</> : <>Reset Password &amp; Log In <ArrowRight className="h-4 w-4" /></>}
                  </button>
                  <p className="mt-3 text-center text-[11.5px] leading-5 text-ink/45">This signs you out everywhere else.</p>
                  <p className="mt-2 text-center text-[12.5px] text-ink/55">
                    Didn&apos;t get it?{' '}
                    {left > 0 ? (
                      <span className="font-mono tabular-nums">Resend in 0:{String(left).padStart(2, '0')}</span>
                    ) : (
                      <button type="button" onClick={() => sendReset(true)} disabled={busy} className="font-semibold text-cyan-600 hover:underline disabled:opacity-50 dark:text-cyan-300">
                        {busy ? 'Sending…' : 'Resend Code'}
                      </button>
                    )}
                  </p>
                </motion.form>
              )}
            </AnimatePresence>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
