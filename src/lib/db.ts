/**
 * Centralized database CRUD with soft delete.
 * All user-facing deletes are soft (deleted_at timestamp).
 * Hard delete only for admin operations.
 */

import { supabase } from './supabase'
import { logger } from '@/utils/Logger'

export type SoftDeleteTable =
  | 'todos'
  | 'pomodoro_sessions'
  | 'notes'
  | 'user_settings'
  | 'subscriptions'
  | 'payments'
  | 'error_logs'
  | 'auth_settings'
  | 'users'

type Filters = Record<string, unknown>

class Database {
  // ─── READ ──────────────────────────────────────────────────────────────────

  async getAll<T>(
    table: SoftDeleteTable,
    filters: Filters = {},
    opts: { includeDeleted?: boolean; orderBy?: string; ascending?: boolean } = {},
  ): Promise<T[]> {
    let q = (supabase as any).from(table).select('*')
    if (!opts.includeDeleted) q = q.is('deleted_at', null)
    for (const [k, v] of Object.entries(filters)) q = q.eq(k, v)
    if (opts.orderBy) q = q.order(opts.orderBy, { ascending: opts.ascending ?? true })
    const { data, error } = await q
    if (error) { logger.error('DB', `getAll(${table}) failed`, error); throw error }
    return (data ?? []) as T[]
  }

  async getById<T>(table: SoftDeleteTable, id: string, includeDeleted = false): Promise<T | null> {
    let q = (supabase as any).from(table).select('*').eq('id', id)
    if (!includeDeleted) q = q.is('deleted_at', null)
    const { data, error } = await q.single()
    if (error?.code === 'PGRST116') return null
    if (error) { logger.error('DB', `getById(${table}:${id}) failed`, error); throw error }
    return data as T
  }

  async getOne<T>(table: SoftDeleteTable, filters: Filters): Promise<T | null> {
    let q = (supabase as any).from(table).select('*').is('deleted_at', null)
    for (const [k, v] of Object.entries(filters)) q = q.eq(k, v)
    const { data, error } = await q.single()
    if (error?.code === 'PGRST116') return null
    if (error) { logger.error('DB', `getOne(${table}) failed`, error); throw error }
    return data as T
  }

  async count(table: SoftDeleteTable, filters: Filters = {}): Promise<number> {
    let q = (supabase as any).from(table).select('id', { count: 'exact', head: true }).is('deleted_at', null)
    for (const [k, v] of Object.entries(filters)) q = q.eq(k, v)
    const { count, error } = await q
    if (error) { logger.error('DB', `count(${table}) failed`, error); throw error }
    return count ?? 0
  }

  // ─── CREATE / UPDATE ────────────────────────────────────────────────────────

  async upsert<T extends Record<string, unknown>>(table: SoftDeleteTable, data: T): Promise<T> {
    const payload = { ...data, updated_at: new Date().toISOString() }
    const { data: result, error } = await (supabase as any)
      .from(table).upsert(payload).select().single()
    if (error) { logger.error('DB', `upsert(${table}) failed`, error); throw error }
    logger.debug('DB', `upsert(${table}) ok`, { id: (data as any).id })
    return result as T
  }

  async insert<T extends Record<string, unknown>>(table: SoftDeleteTable, data: T): Promise<T> {
    const payload = {
      ...data,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      deleted_at: null,
    }
    const { data: result, error } = await (supabase as any)
      .from(table).insert(payload).select().single()
    if (error) { logger.error('DB', `insert(${table}) failed`, error); throw error }
    return result as T
  }

  async update<T extends Record<string, unknown>>(
    table: SoftDeleteTable,
    id: string,
    changes: Partial<T>,
  ): Promise<void> {
    const { error } = await (supabase as any)
      .from(table)
      .update({ ...changes, updated_at: new Date().toISOString() })
      .eq('id', id)
    if (error) { logger.error('DB', `update(${table}:${id}) failed`, error); throw error }
  }

  // ─── SOFT DELETE ────────────────────────────────────────────────────────────

  async softDelete(table: SoftDeleteTable, id: string): Promise<void> {
    const { error } = await (supabase as any)
      .from(table)
      .update({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq('id', id)
    if (error) { logger.error('DB', `softDelete(${table}:${id}) failed`, error); throw error }
    logger.debug('DB', `softDelete(${table}:${id}) ok`)
  }

  async softDeleteWhere(table: SoftDeleteTable, filters: Filters): Promise<void> {
    const now = new Date().toISOString()
    let q = (supabase as any).from(table).update({ deleted_at: now, updated_at: now })
    for (const [k, v] of Object.entries(filters)) q = q.eq(k, v)
    const { error } = await q
    if (error) { logger.error('DB', `softDeleteWhere(${table}) failed`, error); throw error }
  }

  async restore(table: SoftDeleteTable, id: string): Promise<void> {
    const { error } = await (supabase as any)
      .from(table)
      .update({ deleted_at: null, updated_at: new Date().toISOString() })
      .eq('id', id)
    if (error) { logger.error('DB', `restore(${table}:${id}) failed`, error); throw error }
    logger.debug('DB', `restore(${table}:${id}) ok`)
  }

  async getDeleted<T>(table: SoftDeleteTable, filters: Filters = {}): Promise<T[]> {
    let q = (supabase as any).from(table).select('*').not('deleted_at', 'is', null)
    for (const [k, v] of Object.entries(filters)) q = q.eq(k, v)
    const { data, error } = await q
    if (error) { logger.error('DB', `getDeleted(${table}) failed`, error); throw error }
    return (data ?? []) as T[]
  }

  // ─── HARD DELETE (admin only) ────────────────────────────────────────────────

  async hardDelete(table: SoftDeleteTable, id: string): Promise<void> {
    const { error } = await (supabase as any).from(table).delete().eq('id', id)
    if (error) { logger.error('DB', `hardDelete(${table}:${id}) failed`, error); throw error }
    logger.warn('DB', `hardDelete(${table}:${id}) — permanent`)
  }

  async hardDeleteWhere(table: SoftDeleteTable, filters: Filters): Promise<void> {
    let q = (supabase as any).from(table).delete()
    for (const [k, v] of Object.entries(filters)) q = q.eq(k, v)
    const { error } = await q
    if (error) { logger.error('DB', `hardDeleteWhere(${table}) failed`, error); throw error }
  }

  async purgeOldDeleted(table: SoftDeleteTable, olderThanDays = 30): Promise<void> {
    const cutoff = new Date(Date.now() - olderThanDays * 86400000).toISOString()
    const { error } = await (supabase as any)
      .from(table).delete().not('deleted_at', 'is', null).lt('deleted_at', cutoff)
    if (error) { logger.error('DB', `purge(${table}) failed`, error); throw error }
    logger.info('DB', `Purged soft-deleted rows older than ${olderThanDays}d from ${table}`)
  }
}

export const db = new Database()
