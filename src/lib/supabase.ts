import { createClient } from '@supabase/supabase-js'
import type { Tables } from '@/types'

// Strip any trailing path (/rest/v1, /auth/v1, trailing slash) — common mistake in .env
const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string)
  ?.replace(/\/(rest|auth)(\/v\d+)?\/?$/, '')
  ?.replace(/\/$/, '')

const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string

// Accounts are switched off in the store build, which ships without these values. Never throw at import —
// that would stop the whole new tab from loading. Placeholders keep the client constructible but unused.
if (!supabaseUrl || !supabaseAnonKey) {
  console.warn('[SCOPIEL] Supabase env vars not set — accounts and sync are unavailable')
}

// Chrome extension service workers don't have localStorage.
// This adapter uses chrome.storage.local for session persistence.
const chromeStorageAdapter = {
  async getItem(key: string): Promise<string | null> {
    if (typeof chrome !== 'undefined' && chrome.storage) {
      return new Promise((resolve) => {
        chrome.storage.local.get(key, (result) => resolve(result[key] ?? null))
      })
    }
    return localStorage.getItem(key)
  },

  async setItem(key: string, value: string): Promise<void> {
    if (typeof chrome !== 'undefined' && chrome.storage) {
      return new Promise((resolve) => {
        chrome.storage.local.set({ [key]: value }, resolve)
      })
    }
    localStorage.setItem(key, value)
  },

  async removeItem(key: string): Promise<void> {
    if (typeof chrome !== 'undefined' && chrome.storage) {
      return new Promise((resolve) => {
        chrome.storage.local.remove(key, resolve)
      })
    }
    localStorage.removeItem(key)
  },
}

/** Where the saved login lives (same key the Supabase client uses). */
export const AUTH_STORAGE_KEY = `sb-${(supabaseUrl || '').replace(/^https?:\/\//, '').split('.')[0]}-auth-token`
export const readSavedLogin = (): Promise<string | null> => chromeStorageAdapter.getItem(AUTH_STORAGE_KEY)

export const supabase = createClient(
  supabaseUrl || "https://placeholder.invalid",
  supabaseAnonKey || "placeholder",
  {
    auth: {
      storage: chromeStorageAdapter,
      persistSession: true,
      detectSessionInUrl: false,
      flowType: 'pkce',
    },
  }
)
