import { eventBus } from '@/utils/EventBus'
import { accessModule } from '@/modules/access'
import type { PlanType } from '@/types'

/** What the account menu needs to know. Everything is decided by the database (see access.ts). */
export interface SubStatus {
  isAdmin:       boolean
  isPremium:     boolean          // may use the app (lifetime, paid or trial)
  isTrialActive: boolean
  plan:          PlanType | null
  daysLeft:      number | null
}

class SubscriptionModule {
  async check(forceRefresh = false): Promise<SubStatus> {
    if (forceRefresh || !accessModule.get().checkedAt) await accessModule.refresh()
    const a = accessModule.get()
    const trial = a.status === 'trial'
    return {
      isAdmin: false,
      isPremium: a.status === 'lifetime' || a.status === 'paid' || trial,
      isTrialActive: trial,
      plan: a.status === 'lifetime' ? 'lifetime' : trial ? 'free_trial' : ((a.plan as PlanType | null) ?? null),
      daysLeft: accessModule.daysLeft(),
    }
  }

  getCached(): SubStatus | null { return null }

  invalidate(): void { /* the answer is re-read from the database on the next check */ }
}

export const subscriptionModule = new SubscriptionModule()

// Re-check on sign-in
eventBus.on('auth:signed-in', () => { void accessModule.refresh() })
eventBus.on('auth:signed-out', () => accessModule.clear())
