# Startnook — Acceptance Criteria

> Version: 1.0 | Last Updated: 2026-05-24

Each feature must satisfy all its criteria before being marked done. An AC is binary — pass or fail. No partial credit.

---

## AC-001 — Foundation & Design System

| # | Criteria | Pass/Fail |
|---|---------|-----------|
| 1 | Extension loads as new tab page in Chrome (latest stable) | |
| 2 | No console errors or warnings on fresh load | |
| 3 | `design-tokens.css` exports all tokens: colors, typography, spacing, radius, shadows, transitions | |
| 4 | Dark mode and light mode both apply via `data-theme` attribute on `<html>` | |
| 5 | `ToastManager` renders success/error/warning/info toasts, auto-dismisses after 4s | |
| 6 | `ErrorHandler` catches unhandled errors and routes to Logger + Toast | |
| 7 | `Logger` outputs formatted logs in dev; suppressed in production build | |
| 8 | `StorageManager` reads/writes localStorage + IndexedDB without error | |
| 9 | No hardcoded color, font-size, or spacing values in any component CSS | |

---

## AC-002 — Wallpaper + Theme Engine

| # | Criteria | Pass/Fail |
|---|---------|-----------|
| 1 | 8 wallpaper presets display in picker | |
| 2 | User can upload a custom image from local disk | |
| 3 | Wallpaper change applies crossfade animation in ~800ms | |
| 4 | Theme accent color updates within 300ms after wallpaper change | |
| 5 | Dark wallpaper → `data-theme="dark"` auto-set; bright wallpaper → `data-theme="light"` | |
| 6 | Manual dark/light toggle overrides auto-detect | |
| 7 | Selected wallpaper persists after closing and reopening the tab | |
| 8 | Custom uploaded wallpaper persists (stored in IndexedDB) | |

---

## AC-003 — Live Clock + Date

| # | Criteria | Pass/Fail |
|---|---------|-----------|
| 1 | Clock displays current local time, updates every second | |
| 2 | No visible "jump" in clock digits (tabular-nums, fixed layout) | |
| 3 | Date shown in format: "Sunday, 17 May" | |
| 4 | Greeting changes based on time: Good morning / afternoon / evening | |
| 5 | User's first name shown in greeting after sign-in; "there" as fallback | |
| 6 | Clock uses Clash Display font | |

---

## AC-004 — Weather Widget

| # | Criteria | Pass/Fail |
|---|---------|-----------|
| 1 | Requests geolocation on first load | |
| 2 | Shows real temperature (°C), condition icon, city name | |
| 3 | Data refreshes from API silently in background (30-min interval) | |
| 4 | If geolocation denied: shows nudge message, not a blank widget | |
| 5 | If offline: shows last cached weather data | |
| 6 | Widget positioned top-right corner | |

---

## AC-005 — Smart Bookmarks Manager

| # | Criteria | Pass/Fail |
|---|---------|-----------|
| 1 | Bookmarks load from Chrome bookmarks API and render as card grid | |
| 2 | Each card shows favicon and site name | |
| 3 | Top 5 most-visited sites displayed in "Top Sites" group | |
| 4 | Last 5 non-similar recently visited sites shown in "Recent" group | |
| 5 | Fuzzy search opens on `/` key press (Fuse.js) | |
| 6 | Search returns results within 100ms | |
| 7 | User can pin bookmarks; pinned group shown separately | |
| 8 | Drag-and-drop reorders bookmarks (order persists in localStorage) | |
| 9 | Add bookmark modal works (title + URL) | |
| 10 | Delete bookmark shows confirmation toast then removes card | |

---

## AC-006 — Smart Todo List

| # | Criteria | Pass/Fail |
|---|---------|-----------|
| 1 | Pressing `/` opens inline task input | |
| 2 | New task saved to IndexedDB immediately | |
| 3 | Tags can be created with custom name + color; applied to tasks | |
| 4 | Subtasks can be added (max 1 level deep) | |
| 5 | Drag-to-reorder changes task priority; order persists after tab close | |
| 6 | Completing a task triggers fade-out animation, then removes from active list | |
| 7 | Empty state shows warm personality message | |
| 8 | Data syncs to Supabase when user is online and authenticated | |

---

## AC-007 — Pomodoro Timer

| # | Criteria | Pass/Fail |
|---|---------|-----------|
| 1 | Timer starts/pauses on `P` key or button click | |
| 2 | SVG circular progress ring animates smoothly (stroke-dashoffset) | |
| 3 | Work session defaults to 25 min; short break 5 min; long break 15 min | |
| 4 | Durations are user-configurable and persist | |
| 5 | Desktop notification fires at end of each session | |
| 6 | Ambient sound plays during work session; pauses on break (configurable) | |
| 7 | Completed session logged to localStorage with timestamp + duration | |
| 8 | Focus Mode auto-exits when work session ends | |

---

## AC-008 — Quick Notes

| # | Criteria | Pass/Fail |
|---|---------|-----------|
| 1 | Notes panel opens/closes on `N` key | |
| 2 | Text area auto-saves within 2 seconds of typing (no manual save needed) | |
| 3 | Notes content survives tab close and browser restart | |
| 4 | Export as `.txt` downloads a properly named file | |
| 5 | Copy to clipboard works and shows success toast | |
| 6 | Character count displayed at bottom of panel | |
| 7 | Notes sync to Supabase when online and authenticated | |

---

## AC-009 — Sound Management

| # | Criteria | Pass/Fail |
|---|---------|-----------|
| 1 | 5 ambient presets available: Rain, Forest, Café, Lo-Fi, White Noise | |
| 2 | Sound plays in loop without audible gap | |
| 3 | Volume slider adjusts volume in real time | |
| 4 | `M` key toggles mute | |
| 5 | Sound pauses automatically when user navigates away from new tab | |
| 6 | Selected preset + volume level persists after tab close | |

---

## AC-010 — History Intelligence Engine

| # | Criteria | Pass/Fail |
|---|---------|-----------|
| 1 | Top 5 most-visited sites (7-day window) displayed with visit count + favicon | |
| 2 | Last 5 non-similar recently visited sites shown (same-domain deduplication) | |
| 3 | "Revisit suggestions" shown (visited often, not visited recently) | |
| 4 | 7-day bar chart of browsing time renders correctly | |
| 5 | History panel slides up from bottom bar icon click | |
| 6 | Works with `chrome.history` permission granted | |

---

## AC-011 — Focus Mode

| # | Criteria | Pass/Fail |
|---|---------|-----------|
| 1 | `F` key toggles Focus Mode on/off | |
| 2 | All widgets and drawers hidden when Focus Mode is active | |
| 3 | Only clock + motivational quote visible in Focus Mode | |
| 4 | Soft vignette overlay applied over wallpaper | |
| 5 | Motivational quote is randomly selected from built-in list | |
| 6 | Focus Mode auto-exits when Pomodoro work session ends | |

---

## AC-012 — Authentication

| # | Criteria | Pass/Fail |
|---|---------|-----------|
| 1 | "Continue with Google" button is the only sign-in option | |
| 2 | OAuth completes without leaving the extension's new tab page | |
| 3 | Session persists across tab close and browser restart | |
| 4 | First sign-in triggers 30-day free trial in Supabase | |
| 5 | Admin email (`kachhadiya.harshil@silvertouch.com`) never sees paywall | |
| 6 | Sign-out clears session; user name removed from greeting | |
| 7 | User data (todos, notes, settings) syncs after sign-in | |

---

## AC-013 — Premium + Payment

| # | Criteria | Pass/Fail |
|---|---------|-----------|
| 1 | Trial expiry detected correctly on day 31 | |
| 2 | After trial: soft paywall shown (not a hard block) | |
| 3 | Monthly ($4) and annual ($30) plans displayed clearly | |
| 4 | Google Pay / UPI / QR payment option present | |
| 5 | Razorpay checkout completes successfully (sandbox) | |
| 6 | Successful payment immediately unlocks premium (no page reload needed) | |
| 7 | Failed payment shows friendly error toast | |
| 8 | Admin email bypasses all payment logic silently | |

---

## AC-014 — Admin Panel

| # | Criteria | Pass/Fail |
|---|---------|-----------|
| 1 | Admin panel only accessible for admin email; others see 403 | |
| 2 | Dashboard shows: total users, active premium count, trial count | |
| 3 | Users list renders all registered users with subscription status | |
| 4 | Admin can grant premium to any user; change reflects immediately | |
| 5 | Admin can revoke premium; triggers downgrade message for user | |
| 6 | Transaction log shows all successful payments | |
| 7 | Error logs show last 100 entries from Logger | |

---

## AC-015 — Global Non-Functional

| # | Criteria | Pass/Fail |
|---|---------|-----------|
| 1 | New tab loads in under 300ms (measured via Chrome DevTools) | |
| 2 | Zero console errors in production build | |
| 3 | All features except weather work fully offline | |
| 4 | Every interactive element has an `aria-label` | |
| 5 | All keyboard shortcuts work from any state of the NTP | |
| 6 | `prefers-reduced-motion`: spring transitions replaced with simple fade | |
| 7 | All error states use gentle, helpful language — not technical error messages | |
| 8 | All empty states have personality-driven copy (see UI_UX_Guide) | |
| 9 | Extension works on Chrome 120+ stable | |
