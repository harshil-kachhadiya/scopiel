import { createClient } from '@supabase/supabase-js'
import type { Tables } from '@/types'

// Strip any trailing path (/rest/v1, /auth/v1, trailing slash) — common mistake in .env
const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string)
  ?.replace(/\/(rest|auth)(\/v\d+)?\/?$/, '')
  ?.replace(/\/$/, '')

const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('[SCOPIEL] Missing Supabase env vars — fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env')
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

export const supabase = createClient(
  supabaseUrl,
  supabaseAnonKey,
  {
    auth: {
      storage: chromeStorageAdapter,
      persistSession: true,
      detectSessionInUrl: false,
      flowType: 'pkce',
    },
  }
)
