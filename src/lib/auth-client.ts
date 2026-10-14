import { supabase } from "./supabase";

/** Re-exports the Supabase auth client for use in React components. */
export const authClient = supabase.auth;

export type AuthSession = Awaited<ReturnType<typeof supabase.auth.getSession>>["data"]["session"];
export type AuthUser = NonNullable<AuthSession["user"]>;