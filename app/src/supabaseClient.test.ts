import { describe, expect, it } from 'vitest'
import { getSupabaseClient } from './supabaseClient'

describe('getSupabaseClient', () => {
  it('is null when the URL or the key is missing', () => {
    expect(getSupabaseClient({})).toBeNull()
    expect(getSupabaseClient({ VITE_SUPABASE_URL: 'https://x.supabase.co' })).toBeNull()
    expect(getSupabaseClient({ VITE_SUPABASE_ANON_KEY: 'key' })).toBeNull()
  })

  it('reuses one client per project so sign-in and data share the same session', () => {
    const env = { VITE_SUPABASE_URL: 'https://x.supabase.co', VITE_SUPABASE_ANON_KEY: 'key' }
    expect(getSupabaseClient(env)).toBe(getSupabaseClient({ ...env }))
  })
})
