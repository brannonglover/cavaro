'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { EmailOtpType } from '@supabase/supabase-js';
import { getSupabaseBrowser, parseAuthParams } from '@/lib/supabase-browser';

type View = 'loading' | 'confirm' | 'recovery' | 'done' | 'error';

const EXPIRED_MESSAGE =
  'This link has already been used or has expired. If you already confirmed your email, just sign in to the Cavaro app. Otherwise, open the app and request a new email.';

function friendlyAuthError(code: string | null | undefined, message: string | null | undefined) {
  if (code === 'otp_expired' || /expired|invalid/i.test(message || '')) return EXPIRED_MESSAGE;
  return message || 'Something went wrong. Please try again from the Cavaro app.';
}

export default function AuthCallbackPage() {
  const router = useRouter();
  const [view, setView] = useState<View>('loading');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState<{ token_hash: string; type: EmailOtpType } | null>(null);

  useEffect(() => {
    const supabase = getSupabaseBrowser();
    const { access_token, refresh_token, token_hash, type, error, error_code } = parseAuthParams(
      window.location
    );

    if (error) {
      setMessage(friendlyAuthError(error_code, error));
      setView('error');
      return;
    }

    if (!supabase) {
      setMessage('Auth is not configured. Contact support if this persists.');
      setView('error');
      return;
    }

    // Link from our email template: wait for a tap before spending the one-time token,
    // so mail security scanners that pre-open links don't invalidate it.
    if (token_hash) {
      setPending({ token_hash, type: (type as EmailOtpType) || 'email' });
      setView('confirm');
      return;
    }

    if (!access_token) {
      setMessage(EXPIRED_MESSAGE);
      setView('error');
      return;
    }

    supabase.auth
      .setSession({
        access_token,
        refresh_token: refresh_token || '',
      })
      .then(({ error: sessionError }) => {
        if (sessionError) {
          setMessage(friendlyAuthError(sessionError.code, sessionError.message));
          setView('error');
          return;
        }

        if (type === 'recovery') {
          setView('recovery');
          return;
        }

        router.replace('/success');
      });
  }, [router]);

  async function handleConfirm() {
    const supabase = getSupabaseBrowser();
    if (!supabase || !pending) return;

    setSubmitting(true);
    const { error } = await supabase.auth.verifyOtp(pending);
    setSubmitting(false);

    if (error) {
      setMessage(friendlyAuthError(error.code, error.message));
      setView('error');
      return;
    }

    if (pending.type === 'recovery') {
      setMessage('');
      setView('recovery');
      return;
    }

    router.replace('/success');
  }

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    setMessage('');

    if (password.length < 6) {
      setMessage('Use at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setMessage('Passwords do not match.');
      return;
    }

    const supabase = getSupabaseBrowser();
    if (!supabase) {
      setMessage('Auth is not configured.');
      return;
    }

    setSubmitting(true);
    const { error } = await supabase.auth.updateUser({ password });
    setSubmitting(false);

    if (error) {
      setMessage(error.message);
      return;
    }

    await supabase.auth.signOut();
    setView('done');
  }

  if (view === 'loading') {
    return (
      <main className="min-h-screen px-6 py-16">
        <div className="mx-auto max-w-xl text-center">
          <p className="text-humidor-muted">Confirming your link…</p>
        </div>
      </main>
    );
  }

  if (view === 'confirm') {
    const isRecovery = pending?.type === 'recovery';
    return (
      <main className="min-h-screen px-6 py-16">
        <div className="mx-auto max-w-xl">
          <div className="rounded-xl border-2 border-humidor-border bg-humidor-card p-8 text-center">
            <h1 className="font-sans text-2xl font-semibold text-humidor-cream">
              {isRecovery ? 'Reset your password' : 'Confirm your email'}
            </h1>
            <p className="mt-3 text-humidor-muted">
              {isRecovery
                ? 'Tap below to continue and choose a new password.'
                : 'Tap below to finish setting up your Cavaro account.'}
            </p>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={submitting}
              className="mt-8 inline-block rounded-xl bg-humidor-primary px-8 py-3 font-semibold text-humidor-bg transition-colors hover:bg-humidor-primary-light disabled:opacity-70"
            >
              {submitting ? 'Confirming…' : isRecovery ? 'Continue' : 'Confirm my email'}
            </button>
          </div>
        </div>
      </main>
    );
  }

  if (view === 'error') {
    return (
      <main className="min-h-screen px-6 py-16">
        <div className="mx-auto max-w-xl">
          <div className="rounded-xl border-2 border-humidor-border bg-humidor-card p-8 text-center">
            <h1 className="font-sans text-2xl font-semibold text-humidor-cream">
              Link not valid
            </h1>
            <p className="mt-3 text-humidor-muted">{message}</p>
            <Link
              href="/#download"
              className="mt-8 inline-block rounded-xl bg-humidor-primary px-8 py-3 font-semibold text-humidor-bg transition-colors hover:bg-humidor-primary-light"
            >
              Open Cavaro app
            </Link>
          </div>
        </div>
      </main>
    );
  }

  if (view === 'done') {
    return (
      <main className="min-h-screen px-6 py-16">
        <div className="mx-auto max-w-xl">
          <div className="rounded-xl border-2 border-humidor-border bg-humidor-card p-8 text-center">
            <h1 className="font-sans text-2xl font-semibold text-humidor-cream">
              Password updated
            </h1>
            <p className="mt-3 text-humidor-muted">
              Your new password is ready. Open the Cavaro app and sign in with your email and new password.
            </p>
            <Link
              href="/#download"
              className="mt-8 inline-block rounded-xl bg-humidor-primary px-8 py-3 font-semibold text-humidor-bg transition-colors hover:bg-humidor-primary-light"
            >
              Download the app
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen px-6 py-16">
      <div className="mx-auto max-w-xl">
        <div className="rounded-xl border-2 border-humidor-border bg-humidor-card p-8">
          <h1 className="font-sans text-2xl font-semibold text-humidor-cream">
            Set a new password
          </h1>
          <p className="mt-2 text-humidor-muted">
            Choose a new password for your Cavaro account.
          </p>

          <form className="mt-8 space-y-4" onSubmit={handleReset}>
            <div>
              <label htmlFor="password" className="sr-only">
                New password
              </label>
              <input
                id="password"
                type="password"
                autoComplete="new-password"
                placeholder="New password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={submitting}
                className="w-full rounded-xl border border-humidor-border bg-humidor-bg px-4 py-3 text-humidor-cream placeholder:text-humidor-muted focus:border-humidor-primary focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="confirmPassword" className="sr-only">
                Confirm new password
              </label>
              <input
                id="confirmPassword"
                type="password"
                autoComplete="new-password"
                placeholder="Confirm new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                disabled={submitting}
                className="w-full rounded-xl border border-humidor-border bg-humidor-bg px-4 py-3 text-humidor-cream placeholder:text-humidor-muted focus:border-humidor-primary focus:outline-none"
              />
            </div>

            {message ? (
              <p className="text-sm text-red-400" role="alert">
                {message}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-humidor-primary py-3 font-semibold text-humidor-bg transition-colors hover:bg-humidor-primary-light disabled:opacity-70"
            >
              {submitting ? 'Updating…' : 'Update password'}
            </button>
          </form>

          <p className="mt-6 text-center">
            <Link href="/" className="text-humidor-primary hover:underline">
              ← Back to home
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
