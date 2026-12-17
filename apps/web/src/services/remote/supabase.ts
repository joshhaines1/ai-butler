import { createClient } from '@supabase/supabase-js';

export interface RemoteConfig {
  supabaseUrl: string;
  /** The publishable (anon) key. It's meant for browsers and only identifies the project. */
  supabaseKey: string;
  /** Where the closet lives. Without it, accounts are real but the closet stays in the browser. */
  apiUrl: string | null;
}

/** Null when the build has no backend configured, which means the local demo. */
export function readRemoteConfig(env: ImportMetaEnv = import.meta.env): RemoteConfig | null {
  const supabaseUrl = env.VITE_SUPABASE_URL;
  const supabaseKey = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl && !supabaseKey) return null;
  if (!supabaseUrl || !supabaseKey) {
    throw new Error('Set both VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY, or neither. See apps/web/.env.example.');
  }
  return { supabaseUrl, supabaseKey, apiUrl: env.VITE_API_URL || null };
}

export const createSupabase = ({ supabaseUrl, supabaseKey }: RemoteConfig) =>
  createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'butler.auth' },
  });
