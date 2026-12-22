import { createClient } from '@supabase/supabase-js'

// Same Supabase project, anon key and staff session storage key used by the
// Coach Portal iframe pages. Do not change: this keeps the React page in sync
// with the existing coach login session (gambit_coach_auth).
const SUPABASE_URL = 'https://jchcpqbekeimcdpjlmvi.supabase.co'
const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpjaGNwcWJla2VpbWNkcGpsbXZpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzU4NDYyNTQsImV4cCI6MjA5MTQyMjI1NH0.PF1bX5BVjNZrGScO5VsutwO4tZFewX5JO3GjyKUcG5I'

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
    storage: typeof window !== 'undefined' ? window.localStorage : undefined,
    storageKey: 'gambit_coach_auth',
  },
})

export const PIECE_THEME = 'https://chessboardjs.com/img/chesspieces/wikipedia/{piece}.png'
