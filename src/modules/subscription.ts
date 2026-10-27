import { ADMIN_ENABLED, PAID_PLANS } from '@/modules/featureFlags'
import { supabase } from '@/lib/supabase'
import { storageManager } from '@/utils/StorageManager'
import { eventBus } from '@/utils/EventBus'
import { logger } from '@/utils/Logger'
import type { Subscription, PlanType } from '@/types'

const ADMIN_EMAIL = ADMIN_ENABLED ? (import.meta.env.VITE_ADMIN_EMAIL as string) : ''      // not compiled into the public package
const KEY_SUB       = 'scopiel_subscription'
const CACHE_TTL     = 10 * 60 * 1000  // 10 minutes

export interface SubStatus {
  isAdmin:     boolean
  isPremium:   boolean
  isTrialActive: boolean
  plan:        PlanType | null
  daysLeft:    number | null
}

class SubscriptionModule {
  private status: SubStatus | null = null

  async check(forceRefresh = false): Promise<SubStatus> {
    if (!PAID_PLANS) return this.defaultFree()          // free for now: no subscriptions table is read
    // Admin bypass — always full access
    const userJson = storageManager.get<{ email: string; is_admin: boolean }>('scopiel_user')
    if (userJson?.is_admin || userJson?.email === ADMIN_EMAIL) {
      const adminStatus: SubStatus = { isAdmin: true, isPremium: true, isTrialActive: false, plan: 'lifetime', daysLeft: null }
      this.status = adminStatus
      return adminStatus
    }

    // Cache check
    const cached = storageManager.get<{ status: SubStatus; ts: number }>(KEY_SUB)
    if (!forceRefresh && cached && Date.now() - cached.ts < CACHE_TTL) {
      this.status = cached.status
      return cached.status
    }

    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return this.defaultFree()

      const { data, error } = await (supabase as any)
        .from('subscriptions')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .single()

      if (error && error.code !== 'PGRST116') throw error
      if (!data) return this.defaultFree()

      const sub      = data as Subscription
      const now      = Date.now()
      const status   = this.evaluate(sub, now)
      this.status    = status

      storageManager.set(KEY_SUB, { status, ts: now })
      return status
    } catch (err) {
      logger.warn('Subscription', 'Check failed', err)
      return this.defaultFree()
    }
  }

  getCached(): SubStatus | null { return this.status }

  invalidate(): void {
    this.status = null
    storageManager.remove(KEY_SUB)
  }

  private evaluate(sub: Subscription, now: number): SubStatus {
    const isAdmin = false

    if (sub.plan === 'lifetime') {
      return { isAdmin, isPremium: true, isTrialActive: false, plan: 'lifetime', daysLeft: null }
    }

    if (sub.plan === 'free_trial' && sub.trial_end) {
      const trialEnd  = new Date(sub.trial_end).getTime()
      const active    = now < trialEnd
      const daysLeft  = active ? Math.ceil((trialEnd - now) / 86400000) : 0
      return { isAdmin, isPremium: active, isTrialActive: active, plan: 'free_trial', daysLeft }
    }

    if ((sub.plan === 'monthly' || sub.plan === 'annual') && sub.current_period_end) {
      const periodEnd = new Date(sub.current_period_end).getTime()
      const active    = now < periodEnd && sub.status === 'active'
      return { isAdmin, isPremium: active, isTrialActive: false, plan: sub.plan, daysLeft: null }
    }

    return this.defaultFree()
  }

  private defaultFree(): SubStatus {
    return { isAdmin: false, isPremium: false, isTrialActive: false, plan: null, daysLeft: null }
  }
}

export const subscriptionModule = new SubscriptionModule()

// Re-check subscription on sign-in
eventBus.on('auth:signed-in', () => subscriptionModule.check(true).catch(() => {}))
