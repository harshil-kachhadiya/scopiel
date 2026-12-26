# Startnook — Sprint Plan

> Version: 1.0 | Last Updated: 2026-05-24

---

## Sprint Overview

| Sprint | Name | Duration | Status |
|--------|------|----------|--------|
| SP-1 | Foundation & Design System | 1 week | Planned |
| SP-2 | Wallpaper, Theme, Clock, Weather | 1 week | Planned |
| SP-3 | Bookmarks, Todo, Pomodoro | 1.5 weeks | Planned |
| SP-4 | Notes, Sound, History, Focus Mode | 1.5 weeks | Planned |
| SP-5 | Auth + Supabase Sync | 1 week | Planned |
| SP-6 | Premium + Payment Integration | 1 week | Planned |
| SP-7 | Admin Panel | 1 week | Planned |
| SP-8 | Polish, QA, Chrome Web Store | 1 week | Planned |

---

## SP-1 — Foundation & Design System

**Goal:** A running extension that loads as the new tab page with the full design system in place. No feature logic yet — just the shell, layout, and infrastructure.

### Deliverables
- [ ] `manifest.json` — Manifest V3, all permissions declared
- [ ] `newtab.html` — base layout shell (full viewport)
- [ ] `design-tokens.css` — all design tokens: colors, typography, spacing, radius, shadows, transitions
- [ ] `src/styles/base.css` — CSS reset + global styles using tokens
- [ ] `src/utils/ErrorHandler.js` — centralized error handling module
- [ ] `src/utils/ToastManager.js` — centralized toast notification system
- [ ] `src/utils/Logger.js` — centralized logging module
- [ ] `src/utils/StorageManager.js` — abstraction over localStorage + IndexedDB
- [ ] `src/utils/EventBus.js` — lightweight pub/sub for module communication
- [ ] `vite.config.js` — build pipeline setup
- [ ] `.env.example` — all required environment variables documented
- [ ] Layout skeleton: header zone, center zone, left drawer, right drawer, bottom bar

### Acceptance Criteria
- Extension loads as new tab page in Chrome
- No console errors on load
- Design tokens cover: 2 color themes (dark/light), 4 spacing scales, 3 radius values, 2 shadow levels
- Toast system can render: success, error, warning, info
- Logger outputs formatted logs in dev; silent in production

---

## SP-2 — Wallpaper, Theme Engine, Clock, Weather

**Goal:** The visual core of Startnook is alive. User sees a beautiful new tab with wallpaper, live clock, and weather.

### Deliverables
- [ ] `src/modules/wallpaper.js` — wallpaper selector, upload, crossfade
- [ ] `src/modules/themeEngine.js` — Canvas color extraction, CSS variable injection
- [ ] `src/modules/clock.js` — live clock with smooth transitions
- [ ] `src/modules/weather.js` — Open-Meteo fetch, geolocation, caching
- [ ] `src/components/WallpaperPicker.js` — 8 presets + upload CTA
- [ ] `src/components/ClockWidget.js` — clock + date + greeting
- [ ] `src/components/WeatherWidget.js` — temp, icon, city
- [ ] `src/components/ThemeToggle.js` — dark/light manual override
- [ ] 8 bundled wallpaper presets (optimized WebP, max 400KB each)

### Acceptance Criteria
- Wallpaper changes with 800ms crossfade
- Theme accent updates within 300ms after wallpaper change
- Clock updates smoothly every second (no jump)
- Weather shows real data for user's location
- Light/dark toggle works in both directions
- All components use design tokens only

---

## SP-3 — Bookmarks, Todo, Pomodoro

**Goal:** The three core productivity modules are functional and beautiful.

### Deliverables
- [ ] `src/modules/bookmarks.js` — Chrome bookmarks API wrapper, grouping, fuzzy search
- [ ] `src/modules/todo.js` — CRUD, tags, subtasks, drag-reorder
- [ ] `src/modules/pomodoro.js` — timer logic, cycles, session log
- [ ] `src/components/BookmarkGrid.js` — card grid with favicon
- [ ] `src/components/BookmarkCard.js` — individual bookmark card
- [ ] `src/components/BookmarkSearch.js` — Fuse.js powered search modal
- [ ] `src/components/TodoPanel.js` — right-side drawer
- [ ] `src/components/TodoItem.js` — task row with subtask support
- [ ] `src/components/PomodoroTimer.js` — SVG ring + controls
- [ ] Keyboard shortcuts: `/` for bookmark search, `P` for pomodoro start/pause

### Acceptance Criteria
- Bookmarks load from Chrome API within 200ms
- Top 5 most-visited and last 5 non-similar recent sites shown
- Todo tasks persist in IndexedDB after tab close
- Pomodoro sends desktop notification at session end
- Drag-to-reorder works on both bookmarks and todos

---

## SP-4 — Notes, Sound, History Intelligence, Focus Mode

**Goal:** The ambient and intelligence layer of Startnook is complete.

### Deliverables
- [ ] `src/modules/notes.js` — auto-save, markdown preview, export
- [ ] `src/modules/sound.js` — ambient audio engine, presets, volume
- [ ] `src/modules/history.js` — Chrome history API analysis, chart data
- [ ] `src/modules/focusMode.js` — hide/show logic, vignette, blocker
- [ ] `src/components/NotesPanel.js` — left-side drawer
- [ ] `src/components/SoundPlayer.js` — compact bottom-left pill
- [ ] `src/components/HistoryPanel.js` — slide-up panel from bottom bar
- [ ] `src/components/HistoryChart.js` — 7-day bar chart (canvas)
- [ ] `src/components/FocusModeOverlay.js` — vignette + quote display
- [ ] 5 ambient audio files bundled (MP3, looped, max 2MB each)
- [ ] Keyboard shortcuts: `N` notes, `M` mute, `F` focus mode

### Acceptance Criteria
- Notes auto-save without user action within 2 seconds
- Sound auto-pauses when user navigates away from NTP
- History chart shows 7 days of data
- Focus mode hides all panels and shows only clock + quote
- All keyboard shortcuts work globally within the NTP

---

## SP-5 — Authentication + Supabase Sync

**Goal:** Users can sign in with Google. Their data syncs to Supabase. Offline fallback stays intact.

### Deliverables
- [ ] Supabase project setup (tables, RLS policies, storage buckets)
- [ ] `src/modules/auth.js` — Google OAuth via Supabase, session management
- [ ] `src/modules/syncManager.js` — sync queue: local → Supabase when online
- [ ] `src/components/AuthModal.js` — "Continue with Google" screen
- [ ] `src/components/UserAvatar.js` — top-bar mini profile chip
- [ ] Background service worker: `background.js` — handles auth callbacks
- [ ] Sync: todos, notes, settings, wallpaper choice
- [ ] Free trial start date recorded on first sign-in

### Acceptance Criteria
- Google OAuth completes without leaving the extension popup
- Data synced to Supabase within 5 seconds of going online
- Admin email bypasses all payment/trial checks silently
- Session survives tab close and browser restart
- User can sign out cleanly

---

## SP-6 — Premium Subscription + Payment

**Goal:** Monetization is live. Users can upgrade to premium via Google Pay / UPI / QR, Razorpay, Stripe, or PayPal.

### Deliverables
- [ ] `src/modules/subscription.js` — trial check, plan status, expiry logic
- [ ] `src/modules/payment.js` — Razorpay + Stripe + PayPal integration
- [ ] `src/components/PaywallModal.js` — gentle upgrade prompt (not a hard block)
- [ ] `src/components/PricingCard.js` — monthly vs annual plan cards
- [ ] `src/components/PaymentForm.js` — UPI / QR / card form
- [ ] Supabase `subscriptions` table + webhook handler (Edge Function)
- [ ] Subscription status sync on every auth session start

### Acceptance Criteria
- Trial expiry detected correctly at 30 days
- Admin email never sees paywall (even if subscription table has no entry)
- Payment flows complete end-to-end for at least one gateway (Razorpay)
- Successful payment immediately unlocks premium features
- Failed payment shows gentle error toast, not a crash

---

## SP-7 — Admin Panel

**Goal:** Admin has full visibility into users, subscriptions, and system health.

### Deliverables
- [ ] `src/pages/admin/AdminDashboard.js` — stats overview
- [ ] `src/pages/admin/UsersList.js` — all users table
- [ ] `src/pages/admin/SubscriptionManager.js` — grant/revoke access
- [ ] `src/pages/admin/TransactionLog.js` — payment history
- [ ] `src/pages/admin/ErrorLogs.js` — piped from Logger module
- [ ] Admin route guard — only accessible if current user is admin email
- [ ] Admin panel opens as a separate `admin.html` page within extension

### Acceptance Criteria
- Admin dashboard loads without error for admin email
- Non-admin users cannot access admin panel (404 or redirect)
- Admin can grant premium to any user and it reflects immediately
- Error logs show last 100 entries from Logger

---

## SP-8 — Polish, QA, Performance, Chrome Web Store

**Goal:** Startnook is production-ready. It looks like it was shipped by a funded startup.

### Deliverables
- [ ] Performance audit: new tab load < 300ms
- [ ] Cross-browser test: Chrome stable, Chrome beta, Chrome Canary
- [ ] Accessibility audit: all aria-labels, keyboard navigation complete
- [ ] All empty states have personality-driven copy
- [ ] All error states feel like gentle nudges
- [ ] Micro-interaction review: hover scale, spring transitions, icon rotation
- [ ] Chrome Web Store listing: screenshots, description, privacy policy
- [ ] `README.md` updated with setup instructions
- [ ] `.env.example` finalized
- [ ] Production build tested end-to-end

### Acceptance Criteria
- Lighthouse score: Performance ≥ 90
- Zero console errors in production build
- All 13 features pass their acceptance criteria
- Chrome Web Store submission approved
