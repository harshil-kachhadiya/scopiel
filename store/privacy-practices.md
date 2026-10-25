# SCOPIEL — "Privacy practices" tab (copy & paste)

Dashboard → your item → **Privacy practices**. Every answer below matches what the code does in v1.39.0.

## Single purpose (max 1000 chars)

```
SCOPIEL has one purpose: to replace the Chrome new tab page with a personal dashboard — a fast start page combining search, shortcuts, notes, tasks, a focus timer and wallpapers — so the user can organise and start their day from one place.
```

## Permission justifications

**bookmarks**
```
Used to show the user's existing Chrome bookmarks on the new tab and in search/command palette (chrome.bookmarks.getTree), and to add or remove a bookmark only when the user explicitly saves or deletes a shortcut inside SCOPIEL (chrome.bookmarks.create / remove). Bookmarks are processed locally and never sent to our servers.
```

**history**
```
Used to power the in-page History panel, the "recent sites" list of the Ctrl-hover launchpad, and shortcut suggestions (chrome.history.search, read-only). Results are rendered locally to the user and are never uploaded, stored on a server, or shared.
```

**topSites**
```
Used to show the user's most visited sites as quick-link suggestions and in the Ctrl-hover launchpad (chrome.topSites.get). Read-only, processed locally, never transmitted.
```

**storage**
```
Stores the user's settings, theme, wallpaper choice, pinned notes and installation info locally (chrome.storage.local). Required for the extension to remember preferences between sessions.
```

**alarms**
```
Schedules the end of a Pomodoro focus or break session (chrome.alarms) so the timer finishes correctly even when the new tab page is closed.
```

**notifications**
```
Shows a single desktop notification when a Pomodoro focus session or break ends (chrome.notifications.create), so the user knows when to take a break or return to work. No other notifications are sent.
```

**identity**
```
Used for the optional "Continue with Google" sign-in (chrome.identity.launchWebAuthFlow) so users can sync notes and tasks and manage a subscription. Only basic profile information (email, name, picture) is requested. The user can skip sign-in and use SCOPIEL without an account.
```

## Host permission justifications

**https://*.supabase.co/***
```
Backend for the optional account: authentication, syncing the user's own notes, tasks and settings, and subscription status. Only used after the user signs in; requests are protected by row-level security.
```

**https://oauth2.googleapis.com/***
```
Exchanges the Google OAuth authorization code for a session during the optional Google sign-in.
```

**https://api.open-meteo.com/***
```
Fetches current weather for the weather widget, using coordinates only after the user presses "Enable location".
```

**https://nominatim.openstreetmap.org/***
```
Converts the user's coordinates to a city name for the weather widget (reverse geocoding), only after the user presses "Enable location".
```

**https://accounts.spotify.com/***
```
Optional "Connect Spotify" feature: exchanges the Spotify authorization code for access tokens (OAuth PKCE) and refreshes them. Used only after the user chooses to connect Spotify.
```

**https://api.spotify.com/***
```
Optional "Connect Spotify" feature: reads the user's currently playing song to show a now-playing card, saves/removes the song in the user's Liked Songs when they press the heart, and sends play/pause/next/previous when they press those buttons. Only used after the user connects Spotify; nothing is sent to our servers.
```

**https://suggestqueries.google.com/***
```
Fetches search suggestions as the user types in the new-tab search box when Google is the selected search engine.
```

**https://duckduckgo.com/ac/***
```
Fetches search suggestions as the user types in the new-tab search box when DuckDuckGo is the selected search engine.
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
| Personally identifiable information | **Yes** | Email and name from the optional Google sign-in |
| Health information | No | |
| Financial and payment information | No | Payments are handled by Razorpay/Stripe/PayPal/UPI; SCOPIEL never sees card, bank or UPI credentials (only an order/payment reference) |
| Authentication information | **Yes** | Session tokens for the optional account and for the optional Spotify connection (kept on the device) |
| Personal communications | No | |
| Location | **Yes** | Optional coordinates for weather, only on user action |
| Web history | **Yes** | Reads history, top sites and bookmarks locally (declared conservatively; not transmitted) |
| User activity | No | No analytics, no click or keystroke tracking |
| Website content | **Yes** | Notes and tasks text the user writes (synced only when signed in) |

## Certifications — tick all three

* I do not sell or transfer user data to third parties, outside of the approved use cases.
* I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
* I do not use or transfer user data to determine creditworthiness or for lending purposes.

## Privacy policy URL

`https://scopiel.extention.in/privacy.html`

## Test instructions for reviewers (Distribution → "Test instructions")

```
No account is needed: SCOPIEL works fully after install. Open a new tab to see the dashboard.
Try: press Ctrl+K (command palette), press "?" (shortcuts), click the left screen edge for Notes, create a note and press the pin button to pin it to the home screen, open Settings with Ctrl+, .
Sign-in with Google is optional and only needed for cloud sync and subscriptions.
```
