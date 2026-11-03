import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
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

// Failed attempts live in public.bypass_attempts (docs/schema/09_rate_limits.sql) so a restart cannot reset them.
// If that table is not created yet, the in-memory map below still slows guessing down.
const failures = new Map<string, { n: number; until: number }>()
async function recent(mail: string): Promise<{ n: number; until: number } | undefined> {
  const { data, error } = await admin.from('bypass_attempts').select('n, until').eq('email', mail).maybeSingle()
  if (error || !data) return failures.get(mail)
  return { n: data.n, until: new Date(data.until).getTime() }
}
async function recordFailure(mail: string, prev?: { n: number; until: number }): Promise<void> {
  const next = { n: (prev?.n ?? 0) + 1, until: Date.now() + 15 * 60_000 }
  failures.set(mail, next)
  await admin.from('bypass_attempts').upsert({ email: mail, n: next.n, until: new Date(next.until).toISOString() })
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  try {
    const { email, code } = await req.json() as { email?: string; code?: string }
    const mail = (email ?? '').trim().toLowerCase()
    if (!mail || !code) return json({ error: 'Missing email or code' }, 400)

    const f = await recent(mail)
    if (f && f.n >= 5 && Date.now() < f.until) return json({ error: 'Too many attempts. Try again later.' }, 429)

    const { data: rows } = await admin.from('admin_settings').select('key, value').in('key', ['otp_bypass_enabled', 'otp_bypass_code'])
    const enabled = rows?.find(r => r.key === 'otp_bypass_enabled')?.value === 'true'
    const secret = rows?.find(r => r.key === 'otp_bypass_code')?.value ?? ''
    const { data: listed } = await admin.from('free_access_emails').select('email').eq('email', mail).maybeSingle()

    const ok = enabled && !!secret && !!listed && safeEqual(code.trim(), secret)
    if (!ok) {
      await recordFailure(mail, f)
      await new Promise(r => setTimeout(r, 800))
      return json({ error: 'Invalid code' }, 401)
    }
    failures.delete(mail)
    await admin.from('bypass_attempts').delete().eq('email', mail)

    const { data, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email: mail })
    if (error || !data?.properties?.hashed_token) return json({ error: 'Could not sign in' }, 500)
    return json({ token_hash: data.properties.hashed_token })
  } catch (err) {
    return json({ error: String(err) }, 500)
  }
})
