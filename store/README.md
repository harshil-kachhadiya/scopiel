# Publishing SCOPIEL on the Chrome Web Store

Everything you need is in this folder and in `../website/`.

```
store/
  listing.md             ← name, summary, description, category, URLs (copy & paste)
  privacy-practices.md   ← single purpose, every permission justification, data-usage ticks, reviewer notes
  assets/
    icon-128.png                 store icon
    promo-small-440x280.png      small promo tile
    promo-marquee-1400x560.png   marquee promo tile
    screenshots/01…05 (1280×800)
  scopiel-1.39.0.zip     ← the package to upload (built from dist/, not committed)
website/                 ← static site for scopiel.extention.in
  index.html  privacy.html  terms.html  refund.html  support.html  style.css  assets/
```

## 1. Before you start (one time)

1. Register at <https://chrome.google.com/webstore/devconsole> and pay the **US$5** one-time fee. Turn on 2-step verification on that Google account (required).
2. Verify your email / contact details in **Account → Developer details**. If you sell a paid product, also complete the **trader / non-trader** declaration (EU rule): you are a *trader* because you charge for SCOPIEL.
3. Decide the domain spelling. You wrote `scopiel.extention.in` (`extention`, not `extension`). Pages and listing use that exact text; if you register a different name, search-and-replace it in `website/` and `store/`.
4. Create the mailbox `harshil23kachhadiya@gmail.com` (or change the address in `website/` and in the listing). Reviewers and users will email it.

## 2. Put the website online

The site is plain static files, so any host works (Cloudflare Pages, Netlify, GitHub Pages, Vercel…).

* Upload the **contents** of `website/` as the site root so that these URLs work:
  `https://scopiel.extention.in/` · `/privacy.html` · `/terms.html` · `/refund.html` · `/support.html`
* Point your domain's DNS at the host and make sure HTTPS works.
* Open each URL once. The privacy URL **must** load without login, or the review fails.
* After the extension is live, set the `STORE` link in the landing page's "Add to Chrome" button to your listing URL.

## 3. Build the package

```bash
npm run build
```

Then zip the **contents** of `dist/` (not the `dist` folder itself). `store/scopiel-1.39.0.zip` is already built from the current code; rebuild it after any change:

```powershell
Compress-Archive -Path dist/* -DestinationPath store/scopiel-<version>.zip -Force
```

Each upload needs a higher `version` in `manifest.json`.

## 4. Create the item

1. Dev Console → **New item** → upload the zip.
2. **Store listing** tab → paste from `listing.md`; upload the icon, the 5 screenshots, the small and the marquee tile from `assets/`.
3. **Privacy practices** tab → paste every answer from `privacy-practices.md`, tick exactly the data types listed there, tick the three certifications, and enter the privacy URL.
4. **Distribution** tab → *Public*, all regions (or pick), paid features are handled outside the store so choose **Free**.
5. Paste the reviewer instructions from `privacy-practices.md`.
6. **Submit for review.** First reviews usually take a few days; extensions requesting `history`/`bookmarks` can take up to a couple of weeks.

## 5. Before you submit — things to know (honest checklist)

> **Update (v1.64.0):** accounts, a 30-day free trial and Razorpay payments are on. Signing in is required; when the trial ends the app asks for payment. Admin settings (trial length, prices, access-code switch and key, free-access emails) live in Supabase tables created by `docs/schema/08_billing_admin.sql`. Google sign-in runs through Supabase (no client secret in the package). The access code is checked on the server and only works for emails on the free-access list. Rows 4, 5 and 10 below no longer apply. For store review give testers a free-access email or the access code in the reviewer instructions.


These are the points most likely to cause a rejection or a policy question. I already fixed the first three in `manifest.json`.

| # | Status | Item |
|---|---|---|
| 1 | Fixed | Removed the unused `tabs` permission (the code only calls `chrome.tabs.create`, which needs no permission). |
| 2 | Fixed | Removed the unused host permissions `accounts.google.com`, `www.googleapis.com`, `api.razorpay.com`, `google.com/s2/favicons`, and the `web_accessible_resources` entry that exposed the payment page to every website. |
| 3 | Fixed | Manifest description no longer mentions "sound" (that feature was removed). |
| 4 | **Your call** | **Default OTP sign-in.** `auth.ts` calls a `default-otp-signin` server function with a shared `default_otp_code`. A shared code that logs people into accounts looks like a backdoor to reviewers and is a real security risk. Remove it or restrict it to your own admin account before submitting. |
| 5 | **Your call** | **Admin page** (`options_ui` → `src/admin`). It is gated server-side, but a public extension shipping an "Admin" page invites questions. Safer to remove it from the public build and keep it in a private one. |
| 6 | **Your call** | **Payments.** Selling access with Razorpay / Stripe / PayPal / UPI outside the store is allowed, but the extension must say clearly what is free and what is paid, and must not show fake urgency. Make sure the paywall wording matches the listing (1 month free, then $4/month or $30/year). The Chrome Web Store no longer sells paid extensions, so you handle billing yourself (as you do). |
| 7 | **Your call** | **Account deletion.** There is no in-app "delete my account" button. The Privacy Policy promises deletion by email within 30 days; make sure you can do that (delete the Supabase rows for that `user_id`). Google also expects a way to delete data if you let people sign in — consider adding a button later. |
| 8 | Check | **Google OAuth consent screen.** In Google Cloud Console → OAuth consent screen: set app name SCOPIEL, add the privacy policy and terms URLs from the website, add your authorised domain, and publish the app from *Testing* to *In production* (only the basic `openid email profile` scopes, so no verification review is needed). |
| 9 | Check | **Extension ID and redirect.** The store assigns the ID on first upload. Your sign-in uses `https://<extension-id>.chromiumapp.org/` as the redirect, so add exactly that URI to the Google OAuth client and to Supabase → Auth → URL configuration. Until the ID is final, sign-in only works for your unpacked dev ID. |
| 10 | **Your call** | **OAuth client secret in the bundle.** `auth.ts` sends `GOOGLE_CLIENT_SECRET` from the extension, so it is compiled into the public package and anyone can extract it. Google tells extensions not to do this. Move the code-for-token exchange into a Supabase function (keep the secret there), or switch to a PKCE-only flow / `chrome.identity.getAuthToken` with a *Chrome extension* client. Do this before you publish, then rotate the secret. Also never put the service-role key or Razorpay secret in a `VITE_` variable. |
| 11 | Check | **Images.** Built-in wallpapers load from Unsplash / Wikimedia. That is allowed; the privacy policy says so. |
| 12 | Check | **Screenshots** were captured from the real build on a fresh profile with sample notes. Replace them with your own if you prefer. |

## 6. After approval

* Add the store link to the website's "Add to Chrome" button and re-deploy.
* Updates: bump the version, `npm run build`, zip, upload as a new package, resubmit. Updates that add permissions are re-reviewed and disable the extension for users until they approve, so avoid new permissions.
