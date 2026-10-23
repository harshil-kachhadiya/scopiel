import '@fontsource-variable/inter'
import '@fontsource-variable/manrope'
import '@/styles/design-tokens.css'
import '@/styles/base.css'
import '@/styles/components.css'
import './admin.css'

import { supabase } from '@/lib/supabase'
import { logger, registerSupabaseSink } from '@/utils/Logger'
import { toastManager } from '@/utils/ToastManager'
import { errorHandler, registerToastFn } from '@/utils/ErrorHandler'
import { AdminApp } from './AdminApp'
import { icon } from '@/utils/icons'
import { ShieldAlert, TriangleAlert } from 'lucide'

try {
  const saved = localStorage.getItem('scopiel-admin-theme')
  if (saved === 'light' || saved === 'dark') document.documentElement.dataset.theme = saved
} catch { /* storage unavailable */ }

const ADMIN_EMAIL = import.meta.env.VITE_ADMIN_EMAIL as string

// ─── Timeout helper ──────────────────────────────────────────────────────────
function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms)
    ),
  ])
}

async function bootstrap(): Promise<void> {
  toastManager.init()
  registerToastFn((msg, type) => toastManager[type](msg))
  errorHandler.init()

  const root = document.getElementById('admin-root')!

  // ── Auth guard (5s timeout so it never gets stuck) ────────────────────────
  let user: { id: string; email?: string } | null = null
  try {
    const { data } = await withTimeout(
      supabase.auth.getUser(),
      5000,
      'Auth check'
    )
    user = data.user
  } catch (err) {
    root.innerHTML = accessDenied(
      'Could not verify session. Make sure you are signed in on the extension first.',
      true
    )
    return
  }

  if (!user) {
    root.innerHTML = accessDenied('You are not signed in to SCOPIEL.', true)
    return
  }

  // ── Admin email bypass (env var check, no DB needed) ─────────────────────
  const isAdminByEmail = user.email === ADMIN_EMAIL

  let profile: { is_admin: boolean; email: string; display_name: string | null; avatar_url: string | null } | null = null

  try {
    const query = (supabase as any)
      .from('users').select('is_admin, email, display_name, avatar_url')
      .eq('id', user.id).single()
    const result = await withTimeout(query as Promise<unknown>, 5000, 'Profile fetch') as any
    profile = result.data as typeof profile
  } catch {
    // If DB fetch fails but email matches admin env var, still allow access
    if (isAdminByEmail) {
      profile = {
        is_admin: true,
        email: user.email ?? ADMIN_EMAIL,
        display_name: null,
        avatar_url: null,
      }
    } else {
      root.innerHTML = accessDenied('Could not load profile. Check Supabase connection.', true)
      return
    }
  }

  const isAdmin = profile?.is_admin || isAdminByEmail

  if (!isAdmin) {
    root.innerHTML = accessDenied(`${profile?.email ?? user.email} does not have admin access.`)
    return
  }

  // ── Register Supabase log sink ────────────────────────────────────────────
  registerSupabaseSink(async (entry) => {
    await supabase.from('error_logs').insert({
      user_id: user!.id,
      level:   entry.level,
      module:  entry.module,
      message: entry.message,
      stack:   (entry.data as any)?.stack ?? null,
      context: entry.data ? JSON.stringify(entry.data) : null,
    }).then()
  })

  // ── Mount admin app ───────────────────────────────────────────────────────
  root.innerHTML = ''
  const app = new AdminApp(root, profile!)
  await app.init()
  logger.info('Admin', `Session started: ${profile!.email}`)
}

function accessDenied(reason: string, showSignIn = false): string {
  return `
    <div class="admin-denied">
      <div class="admin-denied__icon">${icon(ShieldAlert, 28)}</div>
      <h2>Access Denied</h2>
      <p>${reason}</p>
      ${showSignIn ? `<p class="admin-denied__hint">
        Open a new tab, sign in to SCOPIEL, then try the Admin Panel again.
      </p>` : ''}
      <div class="admin-denied__actions">
        <button onclick="window.close()" class="btn btn--ghost">Close</button>
        <button onclick="location.reload()" class="btn btn--primary">Retry</button>
      </div>
    </div>
  `
}

bootstrap().catch(err => {
  console.error('[SCOPIEL Admin] Fatal:', err)
  document.getElementById('admin-root')!.innerHTML = `
    <div class="admin-denied">
      <div class="admin-denied__icon admin-denied__icon--warn">${icon(TriangleAlert, 28)}</div>
      <h2>Error</h2>
      <p>${String(err.message).replace(/</g, '&lt;')}</p>
      <button onclick="location.reload()" class="btn btn--primary">Retry</button>
    </div>
  `
})
