import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Supabase auto-provides these in every Edge Function
const supabaseAdmin = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
)

serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405)
  }

  try {
    const { email, code } = await req.json()

    if (!email || !code) {
      return json({ error: 'Missing email or code' }, 400)
    }

    // ── Check default OTP settings ──────────────────────────────────────────
    const { data: settings, error: settingsErr } = await supabaseAdmin
      .from('auth_settings')
      .select('default_otp_enabled, default_otp_code')
      .eq('id', 1)
      .single()

    if (settingsErr || !settings) {
      return json({ error: 'Could not load settings' }, 500)
    }

    if (!settings.default_otp_enabled) {
      return json({ error: 'Default OTP is disabled' }, 403)
    }

    if (code.trim() !== settings.default_otp_code.trim()) {
      return json({ error: 'Invalid default OTP code' }, 401)
    }

    // ── Generate a valid sign-in token for this email ───────────────────────
    const { data: linkData, error: linkErr } = await supabaseAdmin.auth.admin.generateLink({
      type: 'magiclink',
      email,
      options: { shouldCreateUser: true },
    })

    if (linkErr || !linkData?.properties?.hashed_token) {
      return json({ error: 'Failed to generate sign-in token' }, 500)
    }

    console.log(`[default-otp] Bypass used for: ${email}`)
    return json({ token_hash: linkData.properties.hashed_token }, 200)

  } catch (err) {
    console.error('[default-otp] Error:', err)
    return json({ error: String(err) }, 500)
  }
})

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}
