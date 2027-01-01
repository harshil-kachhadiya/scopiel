# Publishing Startnook on the Chrome Web Store

Everything you need is in this folder and in `../website/`.

```
store/
  listing.md             ← name, summary, description, category, URLs (copy & paste)
  privacy-practices.md   ← single purpose, every permission justification, data-usage ticks, reviewer notes
  chrome-store-form.html ← the same answers on one page with copy buttons, in the order of the form
  assets/
    icon-128.png                 store icon
    promo-small-440x280.png      small promo tile
    promo-marquee-1400x560.png   marquee promo tile
    screenshots/01…05 (1280×800)
  startnook-1.95.0.zip   ← the package to upload (built from dist/, not committed)
website/                 ← static site for startnook.extention.in
  index.html  privacy.html  terms.html  refund.html  support.html  style.css  assets/
```

## 1. Before you start (one time)

1. Register at <https://chrome.google.com/webstore/devconsole> and pay the **US$5** one-time fee. Turn on 2-step verification on that Google account (required).
2. Verify your email / contact details in **Account → Developer details**. If you sell a paid product, also complete the **trader / non-trader** declaration (EU rule): nothing is sold while Premium is switched off (the default). Check this again before you switch it on.
3. Decide the domain spelling. You wrote `startnook.extention.in` (`extention`, not `extension`). Pages and listing use that exact text; if you register a different name, search-and-replace it in `website/` and `store/`.
4. Create the mailbox `harshil23kachhadiya@gmail.com` (or change the address in `website/` and in the listing). Reviewers and users will email it.

## 2. Put the website online

The site is plain static files, so any host works (Cloudflare Pages, Netlify, GitHub Pages, Vercel…).

* Upload the **contents** of `website/` as the site root so that these URLs work:
  `https://startnook.extention.in/` · `/privacy.html` · `/terms.html` · `/refund.html` · `/support.html`
* Point your domain's DNS at the host and make sure HTTPS works.
* Open each URL once. The privacy URL **must** load without login, or the review fails.
* After the extension is live, set the `STORE` link in the landing page's "Add to Chrome" button to your listing URL.

## 3. Build the package

```bash
npm run build
```

Then zip the **contents** of `dist/` (not the `dist` folder itself). `store/startnook-1.95.0.zip` is already built from the current code; rebuild it after any change:

```powershell
Compress-Archive -Path dist/* -DestinationPath store/startnook-<version>.zip -Force
```

Each upload needs a higher `version` in `manifest.json`.

## 4. Create the item

1. Dev Console → **New item** → upload the zip.
2. **Store listing** tab → paste from `listing.md`; upload the icon, the 5 screenshots, the small and the marquee tile from `assets/`.
3. **Privacy practices** tab → paste every answer from `privacy-practices.md`, tick exactly the data types listed there, tick the three certifications, and enter the privacy URL.
4. **Distribution** tab → *Public*, all regions (or pick), and leave **in-app purchases** unticked while Premium is switched off. Before you switch it on: tick it, and put the prices back in the listing and on the website.
5. Paste the reviewer instructions from `privacy-practices.md`.
6. **Submit for review.** First reviews usually take a few days; extensions requesting `history`/`bookmarks` can take up to a couple of weeks.

## 5. Before you submit — things to know (honest checklist)

> **Update (v1.77.0):** Premium is one switch in Admin → Settings, off by default: everything is free, with no trial and no payment screen (`docs/schema/11_premium_switch.sql`). Signing in is still required. Admin settings (trial length, prices, access-code switch and key, free-access emails) live in Supabase tables created by `docs/schema/08_billing_admin.sql`. Google sign-in runs through Supabase (no client secret in the package). The access code is checked on the server and only works for emails on the free-access list. Row 5 below no longer applies. For store review give testers a free-access email or the access code in the reviewer instructions.


These are the points most likely to cause a rejection or a policy question. I already fixed the first three in `manifest.json`.

| # | Status | Item |
|---|---|---|
| 1 | Fixed | Removed the unused `tabs` permission (the code only calls `chrome.tabs.create`, which needs no permission). |
| 2 | Fixed | Removed the unused host permissions `accounts.google.com`, `www.googleapis.com`, `api.razorpay.com`, `google.com/s2/favicons`, and the `web_accessible_resources` entry that exposed the payment page to every website. |
| 3 | Fixed | Manifest description no longer mentions "sound" (that feature was removed). |
| 4 | Fixed | The shared default sign-in code is gone. The access code is checked on the server, only for emails on the free-access list, with 5 tries per 15 minutes. |
| 5 | **Your call** | **Admin page** (`options_ui` → `src/admin`). It is gated server-side, but a public extension shipping an "Admin" page invites questions. Safer to remove it from the public build and keep it in a private one. |
| 6 | **Your call** | **Payments.** Selling access with Razorpay / Stripe / PayPal / UPI outside the store is allowed, but the extension must say clearly what is free and what is paid, and must not show fake urgency. With Premium off (the default) the app, the listing and the website all say that Startnook is free. **Before you switch Premium on**, the listing and the website must name the trial and the prices again; the switch cannot change those texts. The Chrome Web Store no longer sells paid extensions, so you handle billing yourself (as you do). |
| 7 | Fixed | **Account deletion** is in the app: Settings → Account → Delete my account. It ends automatic renewal and erases the account and everything synced to it at once. |
| 8 | Check | **Google OAuth consent screen.** In Google Cloud Console → OAuth consent screen: set app name Startnook, add the privacy policy and terms URLs from the website, add your authorised domain, and publish the app from *Testing* to *In production* (only the basic `openid email profile` scopes, so no verification review is needed). |
| 9 | Check | **Extension ID and redirect.** The store assigns the ID on first upload. Your sign-in uses `https://<extension-id>.chromiumapp.org/` as the redirect, so add exactly that URI to Supabase → Authentication → URL Configuration → Redirect URLs. Until then Google sign-in works only for your unpacked ID. |
| 10 | Fixed | No Google client secret in the package: sign-in runs through Supabase. |
| 11 | Check | **Images.** Built-in wallpapers load from Unsplash / Wikimedia. That is allowed; the privacy policy says so. |
| 12 | Check | **Screenshots** were captured from the real build on a fresh profile with sample notes. Replace them with your own if you prefer. |

## 6. After approval

* Store item: https://chromewebstore.google.com/detail/oacblkmnpkpfkpnceieoajibabgookip (the website's "Add to Chrome" button points there).
* Updates: bump the version, `npm run build`, zip, upload as a new package, resubmit. Updates that add permissions are re-reviewed and disable the extension for users until they approve, so avoid new permissions. Version 1.75 adds `search` and `offscreen` (Chrome shows no warning for either) and drops two website permissions; fill in their texts from `privacy-practices.md`.
* **Telling people what is new:** since 1.95 a card on the home screen names the news once after an update (`src/modules/news.ts`). For a release with something people will notice, put its news first there and set `version` to that release. For small fixes change nothing, and nobody is told anything. Settings → Help → What’s new always shows the list.
* **Update now:** Chrome holds a new version back while a Startnook tab is open. Since 1.95 the home screen then offers it, and one click installs it.

## The name

The extension was called SCOPIEL until version 1.76 and is Startnook since 1.77.

* Capital `SCOPIEL` was the visible name and is gone, except in `src/modules/backup.ts`: backup files keep the old marker so that every version can read them.
* Lower-case `scopiel` stays on purpose: the storage keys (`scopiel_…`), the local database, and internal event and CSS names. Renaming the keys would empty everybody's notes and settings. The repository and the package name are `startnook`.
* The web address is `startnook.extention.in` since 1.94. Keep the old `scopiel.extention.in` online too: installed versions up to 1.93 open pages and load live wallpapers (`/live/`) from it.

## Being found in search

What people and search engines read, and where to change it:

| Where | What | File |
|---|---|---|
| Chrome Web Store | Name (max 75) and summary (max 132) | `manifest.json` → `name`, `description`; needs a new version and upload |
| Chrome Web Store | Detailed description, category | `store/listing.md`; paste into the dashboard |
| Google | Page title and description | `<title>` and `<meta name="description">` in `website/*.html` |
| Google | Guide for people who search "change new tab page" | `website/change-chrome-new-tab-page.html` |
| Google | List of pages | `website/sitemap.xml`; add every new page and its date |

Rules: name the main keyword once in the store name, use each keyword five times at most in the description, no lists of search terms, no competitor names, no "best" or "#1". Never pay for, trade or write your own reviews. Only add stars to the website's search data when real ratings are shown on the page.

The store ranks by ratings, installs against uninstalls, and how well the name and description match ([Google](https://developer.chrome.com/docs/webstore/discovery)). On 26 December 2026 the extension (then called SCOPIEL, 12 users, 2 ratings) was not in the first ten for "new tab page", "new tab", "new tab dashboard" or "new tab notes".
* The refund page is hidden since 31 December 2026: `website/refund.html` still exists, but nothing links to it and search engines are told to skip it. Before Premium is switched on, put it back: the footer link on every page, the link in section 3 of `terms.html`, the line in `sitemap.xml`, and remove its `noindex` line.
* Since 1.93.0 Chrome opens `website/welcome.html` once after an install and `website/feedback.html` after a removal. **Before you upload 1.93.0:** both pages must be online, and `docs/schema/13_feedback.sql` must have been run, otherwise people who leave are offered an email instead of the form. Both addresses are set by `SITE` in `src/background/index.ts`; the feedback page sends to the Supabase address in `website/feedback.js`, which `website/vercel.json` also has to allow (`connect-src`).
