/// <reference types="vite/client" />

// Declares the environment variables the app reads so they can be accessed with
// dot notation under `noPropertyAccessFromIndexSignature`. Types only: no runtime change.
interface ImportMetaEnv {
  readonly VITE_TMDB_API_KEY?: string;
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
    readonly NODE_ENV?: string;
    readonly VITE_TMDB_API_KEY?: string;
    readonly view_key?: string;
  }
}
