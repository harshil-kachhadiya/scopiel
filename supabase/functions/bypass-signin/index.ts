import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Admin access code ("OTP bypass"). It is checked HERE, on the server, against admin_settings:
//   - the switch  otp_bypass_enabled  must be on,
//   - the code    otp_bypass_code     must match,
//   - and the email must be listed in  free_access_emails  (so a leaked code can never open someone else's account).
// On success it returns a one-time sign-in token; the app signs in with it.
// Deploy:  supabase functions deploy bypass-signin --no-verify-jwt
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

// Compare without leaking how many characters matched
function safeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b)
  let diff = x.length ^ y.length
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0)
  return diff === 0
}

const MAX_TRIES = 5                    // per e-mail address, in 15 minutes

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  try {
    const { email, code } = await req.json() as { email?: string; code?: string }
    const mail = (email ?? '').trim().toLowerCase()
    if (!mail || !code) return json({ error: 'Missing email or code' }, 400)

    const { data: rows } = await admin.from('admin_settings').select('key, value').in('key', ['otp_bypass_enabled', 'otp_bypass_code'])
    const enabled = rows?.find(r => r.key === 'otp_bypass_enabled')?.value === 'true'
    const secret = rows?.find(r => r.key === 'otp_bypass_code')?.value ?? ''
    const { data: listed } = await admin.from('free_access_emails').select('email').eq('email', mail).maybeSingle()

    // Counted in the database BEFORE the code is compared, so guesses sent at the same moment count too
    // (docs/schema/10_notes_sync_renewal.sql). Unknown addresses can never sign in, so nothing is written for them.
    // Too many tries get the same answer as a wrong code: anything else would tell strangers who is on the list.
    let ok = enabled && !!secret && !!listed
    if (ok) {
      const { data: tries, error: uncounted } = await admin.rpc('bypass_try', { p_email: mail })
      if (uncounted) console.error('[bypass-signin] Could not count the try. Was docs/schema/10_notes_sync_renewal.sql run?', uncounted.message)
      ok = !uncounted && tries <= MAX_TRIES && safeEqual(code.trim(), secret)
    }
    if (!ok) {
      await new Promise(r => setTimeout(r, 800))
      return json({ error: 'Invalid code' }, 401)
    }
    await admin.from('bypass_attempts').delete().eq('email', mail)

    const { data, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email: mail })
    if (error || !data?.properties?.hashed_token) return json({ error: 'Could not sign in' }, 500)
    return json({ token_hash: data.properties.hashed_token })
  } catch (err) {
    console.error('[bypass-signin]', err)
    return json({ error: 'Could not sign in' }, 500)
  }
})
