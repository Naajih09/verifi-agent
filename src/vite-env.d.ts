/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string
  /** Legacy anon key, or the newer publishable key (sb_publishable_…). */
  readonly VITE_SUPABASE_ANON_KEY?: string
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string
  /** Local dev only: "true" skips sign-in (server must run AUTH_MODE=dev). */
  readonly VITE_DEV_AUTH?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
