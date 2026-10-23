// ─── User ──────────────────────────────────────────────────────────────────

export interface User {
  id: string
  email: string
  display_name: string | null
  avatar_url: string | null
  is_admin: boolean
  created_at: string
  updated_at: string
}

// ─── Subscription ──────────────────────────────────────────────────────────

export type PlanType = 'free_trial' | 'monthly' | 'annual' | 'lifetime'
export type SubscriptionStatus = 'active' | 'expired' | 'cancelled' | 'paused'
export type PaymentGateway = 'razorpay' | 'stripe' | 'paypal' | 'manual'

export interface Subscription {
  id: string
  user_id: string
  plan: PlanType
  status: SubscriptionStatus
  trial_start: string | null
  trial_end: string | null
  current_period_start: string | null
  current_period_end: string | null
  gateway: PaymentGateway | null
  gateway_sub_id: string | null
  created_at: string
  updated_at: string
}

export interface Payment {
  id: string
  user_id: string
  subscription_id: string | null
  gateway: PaymentGateway
  gateway_txn_id: string | null
  amount_cents: number
  currency: string
  status: 'pending' | 'success' | 'failed' | 'refunded'
  plan: PlanType
  created_at: string
}

// ─── User Settings ──────────────────────────────────────────────────────────

export interface UserSettings {
  user_id: string
  wallpaper_id: string | null
  wallpaper_url: string | null
  theme_mode: 'dark' | 'light' | 'auto'
  accent_color: string | null
  user_name_display: string | null
  clock_format: '12h' | '24h'
  sound_preset: string | null
  sound_volume: number
  pomodoro_work: number
  pomodoro_short: number
  pomodoro_long: number
  focus_blocklist: string[]
  updated_at: string
}

export const defaultSettings: Omit<UserSettings, 'user_id' | 'updated_at'> = {
  wallpaper_id: null,
  wallpaper_url: null,
  theme_mode: 'auto',
  accent_color: null,
  user_name_display: null,
  clock_format: '12h',
  sound_preset: null,
  sound_volume: 0.5,
  pomodoro_work: 25,
  pomodoro_short: 5,
  pomodoro_long: 15,
  focus_blocklist: [],
}

// ─── Todo ──────────────────────────────────────────────────────────────────

export interface Todo {
  id: string
  user_id: string
  parent_id: string | null
  title: string
  is_done: boolean
  priority: number
  tag_name: string | null
  tag_color: string | null
  due_date: string | null
  created_at: string
  updated_at: string
  subtasks?: Todo[]
}

// ─── Notes ─────────────────────────────────────────────────────────────────

export interface Note {
  user_id: string
  content: string
  updated_at: string
}

// ─── Pomodoro ──────────────────────────────────────────────────────────────

export type PomodoroSessionType = 'work' | 'short_break' | 'long_break'

export interface PomodoroSession {
  id: string
  user_id: string
  session_type: PomodoroSessionType
  duration_min: number
  completed_at: string
}

// ─── Bookmarks ─────────────────────────────────────────────────────────────

export interface BookmarkEntry {
  id: string
  title: string
  url: string
  favicon: string
  isPinned: boolean
  visitCount?: number
  lastVisit?: number
}

// ─── Toast ─────────────────────────────────────────────────────────────────

export type ToastType = 'success' | 'error' | 'warning' | 'info'

// ─── Theme ─────────────────────────────────────────────────────────────────

export interface ColorPalette {
  primary: string
  secondary: string
  glow: string
  isDark: boolean
}

// ─── Weather ───────────────────────────────────────────────────────────────

export interface WeatherData {
  temperature: number
  condition: number
  city: string
  fetchedAt: number
}

// ─── EventBus ──────────────────────────────────────────────────────────────

export interface EventMap {
  'auth:signed-in': { user: User }
  'auth:signed-out': void
  'auth:profile-updated': { user: User }
  'theme:changed': { palette: ColorPalette }
  'wallpaper:changed': { id: string; url: string }
  'todo:added': { todo: Todo }
  'todo:updated': { todo: Todo }
  'todo:deleted': { id: string }
  'pomodoro:started': void
  'pomodoro:paused': void
  'pomodoro:resumed': void
  'pomodoro:session-complete': { type: PomodoroSessionType }
  'focus-mode:entered': void
  'focus-mode:exited': void
  'sync:started': void
  'sync:completed': void
  'sync:error': { error: Error }
  'drawer:notes-toggle': void
  'drawer:productivity-toggle': void
}

// ─── Sync Queue ─────────────────────────────────────────────────────────────

export interface SyncQueueEntry {
  id?: number
  table: string
  operation: 'upsert' | 'delete'
  payload: Record<string, unknown>
  queued_at: string
}

// ─── Supabase helpers ───────────────────────────────────────────────────────

export type Tables = {
  users: User
  subscriptions: Subscription
  payments: Payment
  user_settings: UserSettings
  todos: Todo
  notes: Note
  pomodoro_sessions: PomodoroSession
}
