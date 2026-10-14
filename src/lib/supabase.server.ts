import { createClient } from "@supabase/supabase-js";

const DEFAULT_URL = "https://iamdutugfzastvziepah.supabase.co";
const DEFAULT_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

const supabaseUrl = process.env.SUPABASE_URL ?? DEFAULT_URL;

if (!supabaseUrl) {
  throw new Error("Missing SUPABASE_URL environment variable.");
}

if (!DEFAULT_SERVICE_ROLE_KEY) {
  throw new Error(
    "Missing SUPABASE_SERVICE_ROLE_KEY environment variable. " +
      "Set it to your project's service_role key (not the publishable key).",
  );
}

export const supabaseAdmin = createClient(supabaseUrl, DEFAULT_SERVICE_ROLE_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
});