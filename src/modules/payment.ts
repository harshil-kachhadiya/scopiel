import { callServer } from '@/lib/supabase'
import { accessModule } from '@/modules/access'
import { storageManager } from '@/utils/StorageManager'

export type PlanId = 'monthly' | 'annual'

/** What came of opening the payment page. `paid`: an earlier payment had arrived after all, so nothing was opened. */
export type PaymentStart = { error: string } | { paid: true } | { renewal: boolean }

/** Kept from opening the payment page until the payment is there. `before`: the plan at that moment, to notice the change. */
interface Waiting { startedAt: number; before: string }

const KEY_WAITING = 'scopiel_pending_payment'
const KEY_CHECKED = 'scopiel_payment_checked'
const HOUR = 3_600_000

class PaymentModule {
  private call<T>(name: string, body: Record<string, unknown> = {}): Promise<{ data: T } | { error: string }> {
    return callServer<T>(name, body, 'The payment service could not be reached. Check your internet connection and try again.')
  }

  /** Opens Razorpay's page in a new tab. The server knows who is asking from the login, and uses the prices set by the admin. */
  async open(plan: PlanId, renew: boolean): Promise<PaymentStart> {
    const answer = await this.call<{ payment_link_url?: string; renewal?: boolean; paid?: boolean }>('create-order', { plan, renew })
    if ('error' in answer) return answer
    const { payment_link_url: url, renewal = false, paid } = answer.data ?? {}
    if (paid) return { paid: true }
    if (!url || !/^https:\/\//.test(url)) return { error: 'No payment page came back. Please try again.' }
    storageManager.set(KEY_WAITING, { startedAt: Date.now(), before: accessModule.key() } satisfies Waiting)
    if (typeof chrome !== 'undefined' && chrome.tabs?.create) void chrome.tabs.create({ url }); else window.open(url, '_blank')
    return { renewal }
  }

  /** Asks the server to look at Razorpay for payments that arrived but are not applied yet (covers a late or missing message). */
  async check(): Promise<number> {
    storageManager.set(KEY_CHECKED, Date.now())
    const answer = await this.call<{ activated?: number }>('verify-payment')
    return 'error' in answer ? 0 : Number(answer.data?.activated ?? 0)
  }

  /** The same, at most once a minute for all tabs together, and once in 15 minutes when the page was left open long ago. */
  async checkNowAndThen(): Promise<number> {
    const every = (this.waiting()?.startedAt ?? 0) > Date.now() - HOUR ? 60_000 : 15 * 60_000
    const last = storageManager.get<number>(KEY_CHECKED) ?? 0
    return Math.abs(Date.now() - last) < every ? 0 : this.check()
  }

  /** Nothing is charged any more; the time already paid for stays. Returns what went wrong, or null. */
  async stopRenewal(): Promise<string | null> {
    const answer = await this.call('cancel-renewal')
    await accessModule.refresh(true)
    return 'error' in answer ? answer.error : null
  }

  /** The payment page was opened on this computer in the last day and no payment has come yet. */
  waiting(): Waiting | null {
    const w = storageManager.get<Waiting>(KEY_WAITING)
    return w && Date.now() - w.startedAt < 24 * HOUR ? w : null
  }

  settled(): void { storageManager.remove(KEY_WAITING) }
}

export const paymentModule = new PaymentModule()
