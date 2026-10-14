import { createClient } from "@supabase/supabase-js";

const DEFAULT_URL = "https://iamdutugfzastvziepah.supabase.co";
const DEFAULT_PUBLISHABLE_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImlhbWR1dHVnZnphc3R2emllcGFoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE5NzczMDQsImV4cCI6MjEwNzU1MzMwNH0.N0y1YE7f70FWuOmPi3ge1bp_CVvZWUIFnP6JA3GGhmY";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL ?? DEFAULT_URL;
const supabaseAnonKey =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? DEFAULT_PUBLISHABLE_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    "Missing Supabase environment variables. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.",
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: typeof window !== "undefined" ? window.localStorage : undefined,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

export type SupabaseClient = typeof supabase;