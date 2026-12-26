# Startnook — Short Task List (Quick Reference)

> Last Updated: 2026-05-24 | For full details see Detailed_task_list.md

---

## SP-1 — Foundation

- [ ] Vite project init + `manifest.json` (Manifest V3)
- [ ] `newtab.html` + base layout zones
- [ ] `design-tokens.css` — full token set
- [ ] `base.css`, `layout.css`, `components.css`
- [ ] `ErrorHandler.js` — centralized error routing
- [ ] `ToastManager.js` — centralized toast system
- [ ] `Logger.js` — dev/prod log routing
- [ ] `StorageManager.js` — localStorage + IndexedDB abstraction
- [ ] `EventBus.js` — pub/sub module communication
- [ ] `.env.example` documented

---

## SP-2 — Visual Core

- [ ] 8 wallpaper presets (WebP, optimized)
- [ ] `wallpaper.js` + `WallpaperPicker` component
- [ ] `themeEngine.js` — Canvas color extraction → CSS vars
- [ ] `ThemeToggle` component (dark/light override)
- [ ] `clock.js` + `ClockWidget` component
- [ ] `weather.js` + `WeatherWidget` component (Open-Meteo)

---

## SP-3 — Productivity Core

- [ ] `bookmarks.js` — Chrome bookmarks + top sites + recent history
- [ ] `BookmarkGrid` + `BookmarkCard` + `BookmarkSearch` (Fuse.js)
- [ ] `todo.js` — CRUD, tags, subtasks, drag-reorder
- [ ] `TodoPanel` + `TodoItem` components
- [ ] `pomodoro.js` — timer state machine, SVG ring, notifications
- [ ] `PomodoroTimer` component

---

## SP-4 — Ambient + Intelligence

- [ ] `notes.js` — auto-save, markdown preview, export
- [ ] `NotesPanel` component (left drawer)
- [ ] `sound.js` — 5 ambient presets, volume, auto-pause
- [ ] `SoundPlayer` pill component
- [ ] `history.js` — Chrome history analysis, top 5, last 5, chart
- [ ] `HistoryPanel` + `HistoryChart` components
- [ ] `focusMode.js` + `FocusModeOverlay` component

---

## SP-5 — Auth + Sync

- [ ] Supabase: all tables + RLS + triggers + Edge Functions
- [ ] `auth.js` + `AuthModal` ("Continue with Google")
- [ ] `UserAvatar` component
- [ ] `background.js` service worker (OAuth redirect)
- [ ] `syncManager.js` — online queue flush to Supabase
- [ ] Admin email bypass wired into session context

---

## SP-6 — Premium + Payment

- [ ] `subscription.js` — trial/plan check, admin bypass
- [ ] `PaywallModal` + `PricingCard` + `PaymentForm` components
- [ ] Razorpay integration (primary)
- [ ] UPI / QR payment option
- [ ] Stripe + PayPal integration
- [ ] Payment webhooks → Supabase Edge Functions

---

## SP-7 — Admin Panel

- [ ] `admin.html` + admin route guard
- [ ] `AdminDashboard` — stats overview
- [ ] `UsersList` — paginated user table
- [ ] `SubscriptionManager` — grant/revoke premium
- [ ] `TransactionLog` — payment history
- [ ] `ErrorLogs` — last 100 logger entries

---

## SP-8 — Polish + Launch

- [ ] Load time < 300ms (audit + optimize)
- [ ] All keyboard shortcuts tested
- [ ] Dark + light mode tested for all components
- [ ] Offline mode tested for all features
- [ ] Payment flow end-to-end tested (sandbox)
- [ ] Accessibility audit (aria-labels, focus rings)
- [ ] Chrome Web Store listing + screenshots
- [ ] Clean install test from production .zip

---

## Keyboard Shortcuts Reference

| Key | Action |
|-----|--------|
| `/` | Open bookmark search |
| `P` | Start/pause Pomodoro |
| `N` | Open/close Notes panel |
| `M` | Toggle sound mute |
| `F` | Toggle Focus Mode |
| `Ctrl+K` | Open command palette (bookmark search alias) |
