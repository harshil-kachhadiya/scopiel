/* Sends the answer on the feedback page. It holds the reason, the text and the version of Startnook: no name, no account, no cookie.
   The key is the public one that every copy of Startnook has too. It can only add an answer, see docs/schema/13_feedback.sql. */
(() => {
  const URL_ = 'https://ribynkgzhdiwqymtesle.supabase.co/rest/v1/rpc/leave_feedback'
  const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJpYnlua2d6aGRpd3F5bXRlc2xlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzk2MzY0MzksImV4cCI6MjA5NTIxMjQzOX0.D6Abjx4w8ZVw7g5gssIxFZWWHXH2xFg_VO4mk8MYdTw'
  const el = id => document.getElementById(id)
  const form = el('form'), wrong = el('wrong'), button = form.querySelector('button')
  form.hidden = false

  form.addEventListener('submit', async e => {
    e.preventDefault()
    if (button.disabled) return
    const reason = form.elements.reason.value, comment = el('comment').value.trim()
    const version = new URLSearchParams(location.search).get('v')
    button.disabled = true
    button.textContent = 'Sending…'
    wrong.textContent = ''
    try {
      const res = await fetch(URL_, {
        method: 'POST',
        headers: { 'content-type': 'application/json', apikey: KEY, authorization: `Bearer ${KEY}` },
        body: JSON.stringify({ p_reason: reason, p_comment: comment || null, p_version: version }),
        signal: AbortSignal.timeout(12000),
      })
      if (!res.ok) throw new Error(String(res.status))
      form.hidden = true
      document.querySelector('.when').textContent = 'Startnook is removed'
      el('thanks').hidden = false
      el('thanks').focus()
    } catch {
      const said = form.querySelector('input:checked').nextElementSibling.textContent
      const mail = document.createElement('a')
      mail.textContent = 'send it by email'
      mail.href = `mailto:harshil23kachhadiya@gmail.com?subject=${encodeURIComponent('Why I removed Startnook')}&body=${encodeURIComponent(`${said}\r\n\r\n${comment}`)}`
      wrong.append('Your answer could not be sent. Try again, or ', mail, '.')
      button.disabled = false
      button.textContent = 'Send answer'
    }
  })
})()
