/// <reference types="vite/client" />

// Declares the environment variables the app reads so they can be accessed with
// dot notation under `noPropertyAccessFromIndexSignature`. Types only: no runtime change.
interface ImportMetaEnv {
  readonly VITE_TMDB_API_KEY?: string;
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  readonly VITE_SECURITY_API_ORIGIN?: string;
}

declare namespace NodeJS {
  interface ProcessEnv {
    readonly V0_RUNTIME_URL?: string;
    readonly V0_DEV_APP_URL?: string;
    readonly V0_BUILD_URL?: string;
    readonly V0_SANDBOX_URL?: string;
    readonly VERCEL_URL?: string;
    readonly VERCEL_PROJECT_PRODUCTION_URL?: string;
    readonly BETTER_AUTH_URL?: string;
    readonly DATABASE_URL?: string;
    readonly SUPABASE_URL?: string;
    readonly SUPABASE_SERVICE_ROLE_KEY?: string;
    readonly RESEND_API_KEY?: string;
    readonly YOUTUBE_API_KEY?: string;
    readonly RESEND_FROM_EMAIL?: string;
    readonly SECURITY_ALERT_ALLOWED_ORIGINS?: string;
    readonly NODE_ENV?: string;
    readonly VITE_TMDB_API_KEY?: string;
    readonly VITE_SUPABASE_URL?: string;
    readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
    readonly VITE_SECURITY_API_ORIGIN?: string;
    readonly view_key?: string;
  }
}
