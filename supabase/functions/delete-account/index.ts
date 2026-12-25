import { Refused, UNFINISHED, closeLink, db, forUser, json, stopRenewal } from '../_shared/payments.ts'

// Permanently deletes the signed-in user: the auth account and, through ON DELETE CASCADE, every row they own
// (notes, folders, tasks, settings, search engines, payments). Nothing is kept or hidden.
// An automatic renewal is ended first: nobody may be charged for an account that no longer exists.
//   supabase functions deploy delete-account
Deno.serve(forUser(async user => {
  const { data: renewals, error } = await db.from('renewals').select('id').eq('user_id', user.id).in('status', UNFINISHED)
  if (error && !/renewals/.test(error.message)) throw new Error(error.message)                   // the table is missing until 10_notes_sync_renewal.sql was run
  try {
    for (const r of renewals ?? []) await stopRenewal(r.id)
  } catch (e) {
    console.error('[delete-account]', e)
    throw new Refused('Your automatic payment could not be turned off, so the account was not deleted. Please try again in a minute.', 502)
  }
  const { data: links } = await db.from('payments').select('gateway_ref').eq('user_id', user.id).eq('status', 'pending')
  await Promise.all((links ?? []).map(l => closeLink(l.gateway_ref).catch(() => {})))

  // Belt and braces: remove the rows explicitly, then the account (the cascade would do it too)
  for (const table of ['user_data', 'notes', 'note_folders', 'todos', 'custom_search_engines']) await db.from(table).delete().eq('user_id', user.id)
  const { error: failed } = await db.auth.admin.deleteUser(user.id)
  if (failed) throw new Error(failed.message)
  return json({ ok: true })
}))
