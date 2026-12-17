import { createClient, type SupabaseClient } from '@supabase/supabase-js'

let shared: { url: string; anon: string; client: SupabaseClient } | null = null

/**
 * The one Supabase client of the app, or null when the project URL or anon key is missing.
 * Data and sign-in must share it: the session lives in the client, and a second client would
 * query and subscribe as a signed-out visitor.
 */
export function getSupabaseClient(env: Record<string, string | undefined>): SupabaseClient | null {
  const url = env.VITE_SUPABASE_URL
  const anon = env.VITE_SUPABASE_ANON_KEY
  if (!url || !anon) return null
  if (!shared || shared.url !== url || shared.anon !== anon) shared = { url, anon, client: createClient(url, anon) }
  return shared.client
}
