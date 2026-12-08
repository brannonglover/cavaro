import { createClient, SupabaseClient } from '@supabase/supabase-js';

let browserClient: SupabaseClient | null = null;

export function getSupabaseBrowser(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  if (!browserClient) {
    browserClient = createClient(url, key, {
      auth: {
        detectSessionInUrl: false,
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return browserClient;
}

/**
 * Reads Supabase auth params from both the query string and the hash.
 * - Email templates link here with `?token_hash=…&type=…` (verified on a button tap,
 *   so mail scanners that pre-open links can't burn the one-time token).
 * - Supabase's own /verify redirect puts `#access_token=…` or `#error=…` in the hash.
 */
export function parseAuthParams(location: Pick<Location, 'hash' | 'search'>) {
  const hash = location.hash.startsWith('#') ? location.hash.slice(1) : location.hash;
  const search = location.search.startsWith('?') ? location.search.slice(1) : location.search;
  const params = new URLSearchParams(search);
  new URLSearchParams(hash).forEach((value, key) => params.set(key, value));
  return {
    access_token: params.get('access_token'),
    refresh_token: params.get('refresh_token'),
    token_hash: params.get('token_hash'),
    type: params.get('type'),
    error: params.get('error_description') || params.get('error'),
    error_code: params.get('error_code'),
  };
}
