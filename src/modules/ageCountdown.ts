/**
 * Age countdown maths. Everything is calendar based: the target is the user's real birthday in the
 * target year (not "today + N years"), so leap years and month lengths take care of themselves.
 * No DOM or storage in here, so it is easy to test.
 */

export type AgeUnit = 'days' | 'hours' | 'minutes' | 'seconds'
export const AGE_UNITS: AgeUnit[] = ['days', 'hours', 'minutes', 'seconds']
export const UNIT_LABEL: Record<AgeUnit, string> = { days: 'Days', hours: 'Hours', minutes: 'Minutes', seconds: 'Seconds' }
const UNIT_SECONDS: Record<AgeUnit, number> = { days: 86400, hours: 3600, minutes: 60, seconds: 1 }

export const MIN_TARGET_AGE = 1
export const MAX_TARGET_AGE = 120

/** Parse an `YYYY-MM-DD` string into a real calendar date, or null (also rejects 31 Feb, the future and years before 1900). */
export function parseBirth(value: string, now: Date = new Date()): { y: number; m: number; d: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!m) return null
  const y = +m[1], mo = +m[2], d = +m[3]
  const t = new Date(2000, 0, 1)
  t.setFullYear(y, mo - 1, d); t.setHours(0, 0, 0, 0)
  if (t.getFullYear() !== y || t.getMonth() !== mo - 1 || t.getDate() !== d) return null
  if (y < 1900 || t.getTime() > now.getTime()) return null
  return { y, m: mo, d }
}

export const clampAge = (n: number): number => Math.min(MAX_TARGET_AGE, Math.max(MIN_TARGET_AGE, Math.round(Number.isFinite(n) ? n : 30)))

/**
 * Local midnight of the birthday in the year the user reaches `age`.
 * Born on 29 Feb and the target year is not a leap year? The birthday is counted on 1 March (the date the
 * calendar rolls over to), the same rule JavaScript uses.
 */
export function targetDate(birth: string, age: number): Date | null {
  const b = parseBirth(birth)
  if (!b) return null
  const t = new Date(2000, 0, 1)
  t.setFullYear(b.y + clampAge(age), b.m - 1, b.d)
  t.setHours(0, 0, 0, 0)
  return t
}

/** Whole years completed on `now` (today counts as the birthday). */
export function currentAge(birth: string, now: Date = new Date()): number | null {
  const b = parseBirth(birth, now)
  if (!b) return null
  let age = now.getFullYear() - b.y
  const before = now.getMonth() + 1 < b.m || (now.getMonth() + 1 === b.m && now.getDate() < b.d)
  if (before) age--
  return age
}

export interface Remaining { done: boolean; parts: Partial<Record<AgeUnit, number>>; progress: number }

/**
 * Time left, shown in the chosen units only. The largest chosen unit carries the total
 * (hide Days and Hours counts everything left in hours); smaller ones carry the remainder.
 */
export function remaining(birth: string, age: number, units: AgeUnit[], now: Date = new Date()): Remaining | null {
  const target = targetDate(birth, age)
  const b = parseBirth(birth, now)
  if (!target || !b) return null
  const start = new Date(2000, 0, 1); start.setFullYear(b.y, b.m - 1, b.d); start.setHours(0, 0, 0, 0)
  const span = target.getTime() - start.getTime()
  const progress = span > 0 ? Math.min(1, Math.max(0, (now.getTime() - start.getTime()) / span)) : 1
  const ms = target.getTime() - now.getTime()
  if (ms <= 0) return { done: true, parts: {}, progress: 1 }

  let rest = Math.floor(ms / 1000)
  const parts: Partial<Record<AgeUnit, number>> = {}
  for (const u of AGE_UNITS.filter(x => units.includes(x))) {
    parts[u] = Math.floor(rest / UNIT_SECONDS[u])
    rest -= parts[u]! * UNIT_SECONDS[u]
  }
  return { done: false, parts, progress }
}

export const formatDate = (d: Date): string => d.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
