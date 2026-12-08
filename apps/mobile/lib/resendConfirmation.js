import { AUTH_CALLBACK_WEB_URL } from '../constants/authUrls';
import { trackEvent } from './analytics';

/** Supabase returns this when signing in with an email that was never confirmed. */
export function isEmailNotConfirmedError(error) {
  return error?.code === 'email_not_confirmed' || /email not confirmed/i.test(error?.message || '');
}

/** Sends a fresh signup confirmation email. Throws on failure (e.g. rate limited). */
export async function resendConfirmationEmail(supabase, email, source) {
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email,
    options: { emailRedirectTo: AUTH_CALLBACK_WEB_URL },
  });
  trackEvent('confirmation_email_resent', { source, success: !error });
  if (error) throw error;
}
