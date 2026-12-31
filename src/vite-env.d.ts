/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string
  readonly VITE_SUPABASE_ANON_KEY: string
  readonly VITE_GOOGLE_CLIENT_ID: string
  readonly VITE_SPOTIFY_CLIENT_ID: string | undefined
  readonly VITE_SUPPORT_EMAIL: string | undefined
  readonly VITE_DEFAULT_OTP: string | undefined
  readonly VITE_RAZORPAY_KEY_ID: string
  readonly VITE_STRIPE_PUBLISHABLE_KEY: string
  readonly VITE_APP_VERSION: string
  /** Only for test builds: where live wallpaper videos come from instead of our website. */
  readonly VITE_LIVE_BASE: string | undefined
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
