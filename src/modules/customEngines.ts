import { supabase } from '@/lib/supabase'
import { logger } from '@/utils/Logger'
import type { SearchEngine } from '@/components/SearchBar/SearchBar'

export interface CustomEngineRow {
  id:         string
  user_id:    string
  name:       string
  search_url: string
  icon:       string
  position:   number
  created_at: string
}

function rowToEngine(row: CustomEngineRow): SearchEngine {
  return {
    id:         `custom_${row.id}`,
    name:       row.name,
    searchUrl:  row.search_url,
    suggestUrl: null,
    icon:       row.icon,
    isCustom:   true,
    dbId:       row.id,
  }
}

class CustomEnginesModule {
  async list(): Promise<SearchEngine[]> {
    try {
      const { data, error } = await supabase
        .from('custom_search_engines')
        .select('*')
        .order('position', { ascending: true })

      if (error) throw error
      return (data as CustomEngineRow[]).map(rowToEngine)
    } catch (err) {
      logger.warn('CustomEngines', 'Failed to list', err)
      return []
    }
  }

  async add(
    name: string,
    searchUrl: string,
    icon: string,
    position: number
  ): Promise<{ engine: SearchEngine | null; error: string | null }> {
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return { engine: null, error: 'Not signed in' }

      const { data, error } = await supabase
        .from('custom_search_engines')
        .insert({ user_id: user.id, name, search_url: searchUrl, icon, position })
        .select()
        .single()

      if (error) throw error
      return { engine: rowToEngine(data as CustomEngineRow), error: null }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to add'
      return { engine: null, error: msg }
    }
  }

  async remove(dbId: string): Promise<{ error: string | null }> {
    try {
      const { error } = await supabase
        .from('custom_search_engines')
        .delete()
        .eq('id', dbId)

      if (error) throw error
      return { error: null }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to delete'
      return { error: msg }
    }
  }
}

export const customEngines = new CustomEnginesModule()
