/**
 * Sign in with Google.
 *
 * Browser OAuth through Supabase: Supabase builds the Google consent URL, we
 * open it in an in-app auth session (ASWebAuthenticationSession on iOS, Custom
 * Tabs on Android), and Google → Supabase redirects back to
 * cavaro://auth/callback with the session tokens in the URL fragment
 * (implicit flow, the client's default). Works on iOS and Android with no
 * Google SDK or per-platform client IDs — only the Google provider enabled in
 * Supabase and cavaro://auth/callback on its redirect allow list.
 */

import * as WebBrowser from 'expo-web-browser';
import { AUTH_CALLBACK_APP_URL } from '../constants/authUrls';

/** User closed the browser sheet. Not an error — callers stay silent. */
export const GOOGLE_CANCELED = 'GOOGLE_CANCELED';

function paramsFromUrl(url) {
  const hashIndex = url.indexOf('#');
  const queryIndex = url.indexOf('?');
  const raw = hashIndex >= 0
    ? url.substring(hashIndex + 1)
    : queryIndex >= 0
      ? url.substring(queryIndex + 1)
      : '';
  return new URLSearchParams(raw);
}

function firstNameFrom(user) {
  const meta = user?.user_metadata || {};
  if (meta.first_name) return '';
  const full = (meta.given_name || meta.full_name || meta.name || '').trim();
  return full.split(/\s+/)[0] || '';
}

/**
 * Run the Google flow and sign the user into Supabase.
 *
 * Returns { user }. Throws an Error whose `code` is GOOGLE_CANCELED when the
 * user dismissed the browser.
 */
export async function signInWithGoogle(supabase) {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: AUTH_CALLBACK_APP_URL,
      skipBrowserRedirect: true,
      queryParams: { prompt: 'select_account' },
    },
  });
  if (error) throw error;
  if (!data?.url) throw new Error('Could not start Google sign-in. Please try again.');

  const result = await WebBrowser.openAuthSessionAsync(data.url, AUTH_CALLBACK_APP_URL);
  if (result.type !== 'success' || !result.url) {
    const canceled = new Error('Sign in canceled.');
    canceled.code = GOOGLE_CANCELED;
    throw canceled;
  }

  const params = paramsFromUrl(result.url);
  const errorDescription = params.get('error_description') || params.get('error');
  if (errorDescription) {
    throw new Error(errorDescription.replace(/\+/g, ' '));
  }

  const access_token = params.get('access_token');
  const refresh_token = params.get('refresh_token');
  if (!access_token) {
    throw new Error('Google did not return a session. Please try again.');
  }

  const { data: sessionData, error: sessionError } = await supabase.auth.setSession({
    access_token,
    refresh_token: refresh_token || '',
  });
  if (sessionError) throw sessionError;

  // Google puts the name in user_metadata (full_name / name). Copy the first
  // name into first_name, which is what the rest of the app greets with.
  const user = sessionData?.user ?? null;
  const firstName = firstNameFrom(user);
  if (firstName) {
    try {
      await supabase.auth.updateUser({ data: { first_name: firstName } });
    } catch (err) {
      console.warn('Could not save Google display name:', err?.message || err);
    }
  }

  return { user };
}
