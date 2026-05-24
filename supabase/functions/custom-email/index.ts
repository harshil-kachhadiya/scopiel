import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import nodemailer from 'npm:nodemailer@6.9.13'

// ─── Config from Supabase Secrets ────────────────────────────────────────────
const SMTP_HOST      = Deno.env.get('SMTP_HOST')!
const SMTP_PORT      = parseInt(Deno.env.get('SMTP_PORT') || '465')
const SMTP_SECURE    = Deno.env.get('SMTP_SECURE') !== 'false'
const SMTP_USER      = Deno.env.get('SMTP_USER')!
const SMTP_PASS      = Deno.env.get('SMTP_PASS')!
const SMTP_FROM_NAME = Deno.env.get('SMTP_FROM_NAME') || 'SCOPIEL'
const FROM_EMAIL     = Deno.env.get('SMTP_FROM_EMAIL') || SMTP_USER
const HOOK_SECRET    = Deno.env.get('HOOK_SECRET')        // optional token verify

const transporter = nodemailer.createTransport({
  host:   SMTP_HOST,
  port:   SMTP_PORT,
  secure: SMTP_SECURE,
  auth:   { user: SMTP_USER, pass: SMTP_PASS },
})

serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 })
  }

  // ── Verify authorization token (if HOOK_SECRET is set) ─────────────────────
  if (HOOK_SECRET) {
    const authHeader = req.headers.get('authorization') ?? ''
    const token      = authHeader.replace(/^Bearer\s+/i, '').trim()
    if (token !== HOOK_SECRET) {
      console.error('[custom-email] Unauthorized — token mismatch')
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      })
    }
  }

  try {
    const payload = await req.json()
    const { user, email_data } = payload

    const toEmail = user?.email
    const otp     = email_data?.token
    const type    = email_data?.email_action_type as string

    if (!toEmail || !otp) {
      return json({ error: 'Missing email or token' }, 400)
    }

    await transporter.sendMail({
      from:    `"${SMTP_FROM_NAME}" <${FROM_EMAIL}>`,
      to:      toEmail,
      subject: getSubject(type),
      html:    getHtml(otp),
    })

    console.log(`[custom-email] Sent ${type} OTP to ${toEmail}`)
    return json({ success: true }, 200)

  } catch (err) {
    console.error('[custom-email] Error:', err)
    return json({ error: String(err) }, 500)
  }
})

// ─── Helpers ─────────────────────────────────────────────────────────────────

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function getSubject(type: string): string {
  const map: Record<string, string> = {
    signup:       'Your SCOPIEL sign-up code',
    magic_link:   'Your SCOPIEL sign-in code',
    recovery:     'Reset your SCOPIEL password',
    email_change: 'Confirm your new email — SCOPIEL',
  }
  return map[type] ?? 'Your SCOPIEL verification code'
}

function getHtml(otp: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1.0"/>
  <title>SCOPIEL</title>
</head>
<body style="margin:0;padding:0;background:#0a0a0f;font-family:'Inter',system-ui,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#0a0a0f;padding:48px 20px;">
    <tr>
      <td align="center">
        <table width="460" cellpadding="0" cellspacing="0"
          style="background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.09);
                 border-radius:20px;overflow:hidden;max-width:460px;width:100%;">

          <tr>
            <td style="padding:28px 40px 24px;text-align:center;
                        border-bottom:1px solid rgba(255,255,255,0.07);">
              <span style="font-size:20px;font-weight:700;letter-spacing:0.18em;color:#7c6eff;">
                SCOPIEL
              </span>
            </td>
          </tr>

          <tr>
            <td style="padding:40px 40px 32px;text-align:center;">
              <p style="margin:0 0 6px;font-size:13px;color:rgba(255,255,255,0.45);letter-spacing:0.05em;">
                YOUR SIGN-IN CODE
              </p>
              <div style="margin:20px auto 24px;display:inline-block;
                           background:rgba(124,110,255,0.10);
                           border:1px solid rgba(124,110,255,0.28);
                           border-radius:14px;padding:22px 36px;">
                <span style="font-size:44px;font-weight:700;letter-spacing:0.28em;
                               color:#ffffff;font-family:'Courier New',Courier,monospace;">
                  ${otp}
                </span>
              </div>
              <p style="margin:0 0 6px;font-size:13px;color:rgba(255,255,255,0.35);line-height:1.65;">
                This code expires in <strong style="color:rgba(255,255,255,0.55);">10 minutes</strong>.
              </p>
              <p style="margin:0;font-size:12px;color:rgba(255,255,255,0.22);">
                If you didn't request this, you can safely ignore this email.
              </p>
            </td>
          </tr>

          <tr>
            <td style="padding:18px 40px 24px;text-align:center;
                        border-top:1px solid rgba(255,255,255,0.07);">
              <p style="margin:0;font-size:11px;color:rgba(255,255,255,0.20);">
                SCOPIEL &mdash; Your personal command center
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`
}
