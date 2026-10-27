import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Permanently deletes the signed-in user: the auth account and, through ON DELETE CASCADE, every row they own
// (notes, folders, tasks, settings, search engines, subscriptions). Nothing is kept or hidden.
//   supabase functions deploy delete-account
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const url = Deno.env.get('SUPABASE_URL')!
  const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
  if (!token) return json({ error: 'Not signed in' }, 401)

  // Who is asking? Only ever the signed-in user, and only about themselves.
  const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: `Bearer ${token}` } } })
  const { data: { user }, error } = await asUser.auth.getUser()
  if (error || !user) return json({ error: 'Not signed in' }, 401)

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  // Belt and braces: remove the rows explicitly, then the account (the cascade would do it too)
  for (const table of ['user_data', 'notes', 'note_folders', 'todos', 'custom_search_engines', 'user_settings', 'pomodoro_sessions', 'subscriptions', 'payments']) {
    await admin.from(table).delete().eq('user_id', user.id)
  }
  const { error: delErr } = await admin.auth.admin.deleteUser(user.id)
  if (delErr) return json({ error: delErr.message }, 500)
  return json({ ok: true })
})
