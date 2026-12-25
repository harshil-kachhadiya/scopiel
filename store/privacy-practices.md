# SCOPIEL — "Privacy practices" tab (copy & paste)

Dashboard → your item → **Privacy practices**. Every answer below matches what the code does in v1.74.0.

## Single purpose (max 1000 chars)

```
SCOPIEL has one purpose: to replace the Chrome new tab page with a personal dashboard — a fast start page combining search, shortcuts, notes, tasks, a focus timer and wallpapers — so the user can organise and start their day from one place.
```

## Permission justifications

Note: **bookmarks**, **history** and **topSites** are *optional* permissions (`optional_permissions`). They are not requested at install; Chrome asks only when the user clicks Allow in Settings → Data & backup (or on the Allow card in the history panel / bookmark search). Nothing is read until then. In the Store form, put these three under optional permissions and use the text below (it already says so).

**bookmarks** (optional)
```
Optional: requested only when the user clicks Allow. Used to show the user's existing Chrome bookmarks on the new tab and in search/command palette (chrome.bookmarks.getTree). SCOPIEL never adds, changes or removes a bookmark. Bookmarks are processed locally and never sent to our servers.
```

**history** (optional)
```
Optional: requested only when the user clicks Allow. Used to power the in-page History panel, the "recent sites" list of the Ctrl-hover launchpad, and to fill in the name when the user adds a shortcut to a page they have visited (chrome.history.search, read-only). Results are rendered locally to the user and are never uploaded, stored on a server, or shared.
```

**topSites** (optional)
```
Optional: requested only together with history, when the user clicks Allow. Used to put the user's most visited bookmarks first when they search their bookmarks (chrome.topSites.get). Read-only, processed locally, never transmitted.
```

**favicon**
```
Used to show each shortcut, bookmark and history entry with the same site icon Chrome shows in its tab strip (the browser's own "_favicon" lookup for a page address). It is read locally from Chrome, only on the user's device, and nothing is sent to our servers.
```

**storage**
```
Stores the user's settings, theme, wallpaper choice, pinned notes and installation info locally (chrome.storage.local). Required for the extension to remember preferences between sessions.
```

**search**
```
The search box on the new tab searches with the search engine the user has chosen in Chrome (chrome.search.query). SCOPIEL does not change or replace the user's default search engine.
```

**offscreen**
```
Plays the short sound that tells the user their Pomodoro focus session or break is over (chrome.offscreen, reason AUDIO_PLAYBACK). A service worker cannot play sound itself. The page contains nothing else and closes itself as soon as the sound ends. The user can choose the sound or switch it off.
```

**alarms**
```
Schedules the end of a Pomodoro focus or break session (chrome.alarms) so the timer finishes correctly even when the new tab page is closed.
```

**notifications**
```
Shows a single desktop notification when a Pomodoro focus session or break ends (chrome.notifications.create), so the user knows when to take a break or return to work. The user can switch it off in the timer. No other notifications are sent.
```

**identity**
```
Used for "Sign in with Google" (chrome.identity.launchWebAuthFlow) so users can sync their notes, tasks, shortcuts and settings across devices. Only basic profile information (email, name, picture) is requested. Signing in is required to use the extension, so the free trial and any paid plan are tied to the user.
```

## Host permission justifications

**https://*.supabase.co/***
```
Backend for the user's account: authentication, the free-trial and subscription status, and storing the signed-in user's own notes, tasks, shortcuts and settings so they sync across devices. Requests are protected by row-level security so a user can read and change only their own data.
```

**https://api.open-meteo.com/***
```
Fetches current weather for the weather widget, using coordinates only after the user presses "Enable location".
```

**https://nominatim.openstreetmap.org/***
```
Converts the user's coordinates to a city name for the weather widget (reverse geocoding), only after the user presses "Enable location".
```

## Remote code

**Are you using remote code?** → **No, I am not using remote code.**
```
All JavaScript is bundled inside the extension package. Content-Security-Policy is script-src 'self'; the extension does not load or evaluate any remotely hosted script, WebAssembly or eval().
```

## Data usage — what to tick

Tick **only** these categories under "What user data do you plan to collect from users now or in the future?":

| Category | Tick? | Why |
|---|---|---|
| Personally identifiable information | **Yes** | Email address, and name and picture when the user signs in with Google |
| Health information | No | |
| Financial and payment information | **Yes** | Subscription status, a Razorpay payment reference, plan and amount for each payment, and the Razorpay subscription reference if the user chooses automatic renewal. Card, bank and UPI details are entered on Razorpay's page and never reach us |
| Authentication information | **Yes** | Session tokens for the account |
| Personal communications | No | |
| Location | **Yes** | Optional coordinates for weather, only on user action |
| Web history | **Yes** | Reads history, top sites and bookmarks locally (declared conservatively; not transmitted) |
| User activity | No | No analytics, no click or keystroke tracking |
| Website content | **Yes** | Notes, tasks and shortcuts synced to the account. Text typed in the search box is not collected: it goes only to the search engine, when the user searches |

## Certifications — tick all three

* I do not sell or transfer user data to third parties, outside of the approved use cases.
* I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
* I do not use or transfer user data to determine creditworthiness or for lending purposes.

## Privacy policy URL

`https://scopiel.extention.in/privacy.html`

## Test instructions for reviewers (Distribution -> "Test instructions")

```
SCOPIEL needs a sign-in. Use this review account (free access, no payment needed):
  email: <the email you add to the free_access_emails table>
  access code: <your otp_bypass_code from admin_settings, with otp_bypass_enabled switched on>
At the sign-in screen enter the email, click "Have an access code?", and type the code.
Then open a new tab to see the dashboard. Try: Ctrl+K (command palette), "?" (shortcuts), click the left screen edge for Notes, Ctrl+, for Settings.
A new real account gets a 30-day free trial; after it a payment screen (Razorpay) appears.
```

