import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js'

/**
 * Browser Supabase client (Auth + Storage).
 *
 * Configured by VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY (the anon /
 * publishable key — safe in the browser; RLS is what protects data).
 * The secret/service-role key must NEVER be used here.
 *
 * When unconfigured, `supabase` is null: local dev may opt into dev auth
 * with VITE_DEV_AUTH=true (server AUTH_MODE=dev), and a production build
 * without Supabase env shows a configuration error instead of fake auth.
 */

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey =
  import.meta.env.VITE_SUPABASE_ANON_KEY ?? import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

export const supabaseConfigured = Boolean(url && anonKey)

export const supabase: SupabaseClient | null = supabaseConfigured
  ? createClient(url as string, anonKey as string, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        // Magic-link / email-confirmation redirects land back on the app
        // with tokens in the URL; supabase-js picks them up automatically.
        detectSessionInUrl: true,
      },
    })
  : null

/** Explicit local-dev bypass. Never honored in a production build. */
export const devAuthEnabled =
  import.meta.env.DEV && import.meta.env.VITE_DEV_AUTH === 'true'

export type { Session }
