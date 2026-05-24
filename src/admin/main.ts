import '@/styles/design-tokens.css'
import '@/styles/base.css'
import '@/styles/components.css'
import './admin.css'

import { supabase } from '@/lib/supabase'
import { logger, registerSupabaseSink } from '@/utils/Logger'
import { toastManager } from '@/utils/ToastManager'
import { errorHandler, registerToastFn } from '@/utils/ErrorHandler'
import { AdminApp } from './AdminApp'

async function bootstrap(): Promise<void> {
  toastManager.init()
  registerToastFn((msg, type) => toastManager[type](msg))
  errorHandler.init()

  const root = document.getElementById('admin-root')!

  // ── Auth guard ────────────────────────────────────────────────────────────
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    root.innerHTML = accessDenied('You are not signed in.')
    return
  }

  const { data: profile } = await supabase
    .from('users').select('is_admin, email, display_name, avatar_url')
    .eq('id', user.id).single()

  if (!profile?.is_admin) {
    root.innerHTML = accessDenied(`${profile?.email ?? user.email} does not have admin access.`)
    return
  }

  // ── Register Supabase log sink ────────────────────────────────────────────
  registerSupabaseSink(async (entry) => {
    await supabase.from('error_logs').insert({
      user_id: user.id,
      level:   entry.level,
      module:  entry.module,
      message: entry.message,
      stack:   (entry.data as any)?.stack ?? null,
      context: entry.data ? JSON.stringify(entry.data) : null,
    }).then()
  })

  // ── Mount admin app ───────────────────────────────────────────────────────
  root.innerHTML = ''
  const app = new AdminApp(root, profile as { email: string; display_name: string | null; avatar_url: string | null })
  await app.init()
  logger.info('Admin', `Session started: ${profile.email}`)
}

function accessDenied(reason: string): string {
  return `
    <div class="admin-denied">
      <div class="admin-denied__icon">🔐</div>
      <h2>Access Denied</h2>
      <p>${reason}</p>
      <button onclick="window.close()" class="btn btn--ghost">Close</button>
    </div>
  `
}

bootstrap().catch(err => {
  console.error('[SCOPIEL Admin] Fatal:', err)
  document.getElementById('admin-root')!.innerHTML = `<div class="admin-denied">
    <h2>Error</h2><p>${err.message}</p></div>`
})
