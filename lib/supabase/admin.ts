import { createClient } from "@supabase/supabase-js";
import { getServerEnv } from "@/lib/env";

/**
 * Server-only privileged Supabase client using SUPABASE_SECRET_KEY (bypasses RLS).
 * Use ONLY in trusted server routes/jobs after verifying caller permissions (PRD §03).
 */
export function createSupabaseAdminClient() {
  const { supabaseUrl, supabaseSecretKey } = getServerEnv();

  return createClient(supabaseUrl, supabaseSecretKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
