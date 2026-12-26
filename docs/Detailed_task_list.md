# Startnook — Detailed Task List

> Version: 1.0 | Last Updated: 2026-05-24

Each task maps to a sprint. Status: `[ ]` = pending, `[x]` = done, `[-]` = in progress.

---

## SP-1 — Foundation & Design System

### Project Setup
- [ ] TASK-001 Initialize Vite project with vanilla JS + CSS template
- [ ] TASK-002 Configure `manifest.json` (Manifest V3) with all permissions
- [ ] TASK-003 Set up `newtab.html` as new tab override in manifest
- [ ] TASK-004 Configure `.env.example` with all required keys
- [ ] TASK-005 Set up `src/` folder structure (modules, components, utils, styles, assets)
- [ ] TASK-006 Add Google Fonts: Space Grotesk, Inter (local bundle via Vite)
- [ ] TASK-007 Add Clash Display + Satoshi fonts (self-hosted in `/assets/fonts/`)
- [ ] TASK-008 Add Lucide Icons as local SVG sprite

### Design Tokens
- [ ] TASK-009 Create `design-tokens.css` — color system (dark + light)
- [ ] TASK-010 Add typography tokens (fonts, sizes, weights, line-heights)
- [ ] TASK-011 Add spacing tokens (4px grid, space-1 through space-20)
- [ ] TASK-012 Add border-radius tokens (sm, md, lg, xl, full)
- [ ] TASK-013 Add shadow + glow tokens
- [ ] TASK-014 Add transition tokens (fast, normal, slow, spring, theme, wallpaper)
- [ ] TASK-015 Add glass morphism utility tokens

### Base Styles
- [ ] TASK-016 Create `src/styles/base.css` — CSS reset + global styles
- [ ] TASK-017 Create `src/styles/layout.css` — viewport grid, zone positioning
- [ ] TASK-018 Create `src/styles/components.css` — shared component styles (card, button, input, toast)

### Utility Modules
- [ ] TASK-019 Create `src/utils/ErrorHandler.js` — try/catch wrapper, error event emitter
- [ ] TASK-020 Create `src/utils/ToastManager.js` — toast queue, render, dismiss
- [ ] TASK-021 Create `src/utils/Logger.js` — dev/prod log routing, log levels
- [ ] TASK-022 Create `src/utils/StorageManager.js` — localStorage + IndexedDB abstraction
- [ ] TASK-023 Create `src/utils/EventBus.js` — pub/sub system for module communication
- [ ] TASK-024 Create `src/utils/colorUtils.js` — luminance + palette extraction helpers
- [ ] TASK-025 Wire ToastManager into HTML (inject container div, global styles)
- [ ] TASK-026 Wire ErrorHandler to window.onerror + unhandledrejection
- [ ] TASK-027 Write unit tests for StorageManager (read/write/delete/clear)

---

## SP-2 — Wallpaper, Theme Engine, Clock, Weather

### Wallpaper Engine
- [ ] TASK-028 Source and optimize 8 wallpaper presets (WebP, max 400KB each)
- [ ] TASK-029 Create `src/modules/wallpaper.js` — load, switch, crossfade logic
- [ ] TASK-030 Create `src/components/WallpaperPicker.js` — preset grid + upload button
- [ ] TASK-031 Implement crossfade: two stacked `<img>` layers, opacity toggle 800ms
- [ ] TASK-032 Persist selected wallpaper ID + custom blob URL to StorageManager
- [ ] TASK-033 Load saved wallpaper on init (before any other render to prevent flash)

### Theme Engine
- [ ] TASK-034 Create `src/modules/themeEngine.js`
- [ ] TASK-035 Implement Canvas color sampling — draw image, sample center cluster
- [ ] TASK-036 Calculate dominant hue + generate palette (primary, secondary, glow)
- [ ] TASK-037 Inject accent CSS variables into `:root` on wallpaper change
- [ ] TASK-038 Calculate wallpaper luminance → set `data-theme` on `<html>`
- [ ] TASK-039 Create `src/components/ThemeToggle.js` — dark/light manual override button

### Clock + Date
- [ ] TASK-040 Create `src/modules/clock.js` — setInterval tick, time formatter
- [ ] TASK-041 Create `src/components/ClockWidget.js` — render clock, date, greeting
- [ ] TASK-042 Implement smooth clock: `font-variant-numeric: tabular-nums`, fixed-width layout
- [ ] TASK-043 Implement greeting logic: morning/afternoon/evening based on hour
- [ ] TASK-044 Pull user's first name from auth session (fallback: "there")

### Weather Widget
- [ ] TASK-045 Create `src/modules/weather.js` — geolocation + Open-Meteo fetch
- [ ] TASK-046 Create `src/components/WeatherWidget.js` — temp, icon, city render
- [ ] TASK-047 Map Open-Meteo weather codes to icon set
- [ ] TASK-048 Implement 30-minute cache via StorageManager
- [ ] TASK-049 Handle geolocation denied — show nudge message
- [ ] TASK-050 Handle offline — show last cached weather data

---

## SP-3 — Bookmarks, Todo, Pomodoro

### Bookmarks
- [ ] TASK-051 Create `src/modules/bookmarks.js` — Chrome bookmarks API wrapper
- [ ] TASK-052 Implement grouping logic: Most Used, Recent, Pinned
- [ ] TASK-053 Pull top 5 most-visited from Chrome `chrome.topSites` API
- [ ] TASK-054 Pull last 5 non-similar recently visited from Chrome `chrome.history` API
- [ ] TASK-055 Create `src/components/BookmarkGrid.js` — card grid layout
- [ ] TASK-056 Create `src/components/BookmarkCard.js` — favicon + name + hover menu
- [ ] TASK-057 Create `src/components/BookmarkSearch.js` — Fuse.js modal, keyboard shortcut `/`
- [ ] TASK-058 Implement drag-and-drop reorder (native HTML5 DnD API)
- [ ] TASK-059 Add bookmark modal (title + URL input form)
- [ ] TASK-060 Delete bookmark with confirmation toast

### Todo List
- [ ] TASK-061 Create `src/modules/todo.js` — CRUD operations + IndexedDB persistence
- [ ] TASK-062 Create `src/components/TodoPanel.js` — right drawer shell
- [ ] TASK-063 Create `src/components/TodoItem.js` — task row with checkbox, tag, subtask toggle
- [ ] TASK-064 Implement add task via `/` keyboard shortcut (inline input)
- [ ] TASK-065 Implement tag system — create tag (name + color picker)
- [ ] TASK-066 Implement subtask — nested items, max 1 level deep
- [ ] TASK-067 Implement drag-to-reorder (updates `priority` field)
- [ ] TASK-068 Completed task fade-out animation (opacity + translateY)
- [ ] TASK-069 Implement sync queue: local changes → Supabase when online

### Pomodoro Timer
- [ ] TASK-070 Create `src/modules/pomodoro.js` — timer state machine, cycle logic
- [ ] TASK-071 Create `src/components/PomodoroTimer.js` — SVG ring + time display
- [ ] TASK-072 Implement SVG circular progress ring (stroke-dashoffset animation)
- [ ] TASK-073 Implement configurable durations (stored in user_settings)
- [ ] TASK-074 Integrate ambient sound play/pause with timer start/stop
- [ ] TASK-075 Desktop notification at session end (Chrome notifications API)
- [ ] TASK-076 Session log: append completed session to localStorage
- [ ] TASK-077 Keyboard shortcut `P` → start/pause timer

---

## SP-4 — Notes, Sound, History Intelligence, Focus Mode

### Quick Notes
- [ ] TASK-078 Create `src/modules/notes.js` — auto-save, export functions
- [ ] TASK-079 Create `src/components/NotesPanel.js` — left drawer, full-height textarea
- [ ] TASK-080 Implement auto-save every 2 seconds (debounced write to StorageManager)
- [ ] TASK-081 Implement markdown preview toggle (split view)
- [ ] TASK-082 Implement export as .txt (Blob download)
- [ ] TASK-083 Implement copy-to-clipboard button
- [ ] TASK-084 Character count display (bottom of panel, subtle)
- [ ] TASK-085 Keyboard shortcut `N` → open/close notes panel
- [ ] TASK-086 Sync notes content to Supabase on every save flush

### Sound System
- [ ] TASK-087 Source 5 ambient audio files (Rain, Forest, Café, Lo-Fi, White Noise) — looped MP3, max 2MB
- [ ] TASK-088 Create `src/modules/sound.js` — audio context, play/pause/volume
- [ ] TASK-089 Create `src/components/SoundPlayer.js` — bottom-left pill: icon + preset name + volume slider
- [ ] TASK-090 Implement page visibility API — auto-pause when NTP hidden
- [ ] TASK-091 Persist selected preset + volume to StorageManager
- [ ] TASK-092 Keyboard shortcut `M` → toggle mute
- [ ] TASK-093 Volume slider with smooth CSS-animated thumb

### History Intelligence
- [ ] TASK-094 Create `src/modules/history.js` — Chrome history API analysis
- [ ] TASK-095 Compute top 5 most-visited (7-day window, visit count sort)
- [ ] TASK-096 Compute last 5 non-similar recently visited (deduplicate same domain)
- [ ] TASK-097 Compute "revisit suggestions" (visited > 3 times, last visit > 48h ago)
- [ ] TASK-098 Compute daily browsing time chart data (7 buckets)
- [ ] TASK-099 Create `src/components/HistoryPanel.js` — slide-up panel from bottom bar
- [ ] TASK-100 Create `src/components/HistoryChart.js` — canvas bar chart, 7-day view

### Focus Mode
- [ ] TASK-101 Create `src/modules/focusMode.js` — enter/exit, state management
- [ ] TASK-102 Create `src/components/FocusModeOverlay.js` — vignette + quote
- [ ] TASK-103 On enter: hide all drawers/widgets, show only clock + quote
- [ ] TASK-104 Vignette: dark radial-gradient overlay, smooth fade in
- [ ] TASK-105 Motivational quotes: 30 built-in quotes, random on each entry
- [ ] TASK-106 Auto-exit when Pomodoro work session ends (EventBus signal)
- [ ] TASK-107 Keyboard shortcut `F` → toggle focus mode

---

## SP-5 — Auth + Supabase Sync

### Auth
- [ ] TASK-108 Create Supabase project, configure Google OAuth provider
- [ ] TASK-109 Create `src/modules/auth.js` — sign in, sign out, session read
- [ ] TASK-110 Create `src/components/AuthModal.js` — "Continue with Google" single button
- [ ] TASK-111 Create `src/components/UserAvatar.js` — profile chip in bottom bar
- [ ] TASK-112 Configure `background.js` service worker for OAuth redirect handling
- [ ] TASK-113 Persist session token in localStorage via StorageManager
- [ ] TASK-114 Admin email check: set `isAdmin = true` in session context
- [ ] TASK-115 Trigger free trial insert via Supabase Edge Function on first sign-in

### Database Setup
- [ ] TASK-116 Run migration: create all tables per DB_Design.md
- [ ] TASK-117 Configure RLS policies for all tables
- [ ] TASK-118 Create Auth trigger function: auto-insert into `public.users`
- [ ] TASK-119 Create `on-auth-user-created` Edge Function
- [ ] TASK-120 Create `src/modules/syncManager.js` — sync queue + flush logic

### Sync
- [ ] TASK-121 Implement online/offline detection (navigator.onLine + events)
- [ ] TASK-122 On online: flush sync queue to Supabase (todos, notes, settings)
- [ ] TASK-123 On auth: pull remote data, merge with local (updated_at wins)
- [ ] TASK-124 Sync wallpaper choice (ID or URL) to `user_settings`

---

## SP-6 — Premium + Payment

### Subscription Logic
- [ ] TASK-125 Create `src/modules/subscription.js` — plan status check, expiry logic
- [ ] TASK-126 Admin email bypass: skip all subscription checks if `isAdmin === true`
- [ ] TASK-127 Trial check: compare `trial_end` from Supabase with current date
- [ ] TASK-128 Premium feature gate: wrapper function `requiresPremium(fn)`

### Payment UI
- [ ] TASK-129 Create `src/components/PaywallModal.js` — soft upgrade prompt
- [ ] TASK-130 Create `src/components/PricingCard.js` — monthly vs annual comparison
- [ ] TASK-131 Create `src/components/PaymentForm.js` — UPI QR + card input

### Gateways
- [ ] TASK-132 Integrate Razorpay checkout (primary)
- [ ] TASK-133 Generate UPI QR code for direct payment option
- [ ] TASK-134 Integrate Stripe payment (secondary)
- [ ] TASK-135 Integrate PayPal (tertiary)
- [ ] TASK-136 Set up Razorpay webhook → Supabase Edge Function (`razorpay-webhook`)
- [ ] TASK-137 Set up Stripe webhook → Supabase Edge Function (`stripe-webhook`)
- [ ] TASK-138 Update `subscriptions` table on successful payment

---

## SP-7 — Admin Panel

- [ ] TASK-139 Create `admin.html` — admin panel entry point
- [ ] TASK-140 Admin route guard — redirect non-admin users
- [ ] TASK-141 Create `src/pages/admin/AdminDashboard.js` — stats cards
- [ ] TASK-142 Create `src/pages/admin/UsersList.js` — paginated users table
- [ ] TASK-143 Create `src/pages/admin/SubscriptionManager.js` — grant/revoke UI
- [ ] TASK-144 Create `src/pages/admin/TransactionLog.js` — payment history table
- [ ] TASK-145 Create `src/pages/admin/ErrorLogs.js` — last 100 error logs
- [ ] TASK-146 Pipe Logger errors to Supabase `error_logs` table

---

## SP-8 — Polish, QA, Chrome Web Store

- [ ] TASK-147 Performance audit: measure new tab load time, optimize to < 300ms
- [ ] TASK-148 Lazy-load non-critical modules (History, Admin)
- [ ] TASK-149 Accessibility audit: aria-labels, tab order, focus rings
- [ ] TASK-150 Test all keyboard shortcuts across all panels
- [ ] TASK-151 Test dark mode + light mode for every component
- [ ] TASK-152 Test offline mode: all features work without internet
- [ ] TASK-153 Test payment flow end-to-end (Razorpay sandbox)
- [ ] TASK-154 Test admin panel for admin email + verify block for others
- [ ] TASK-155 Review all empty state messages for personality + warmth
- [ ] TASK-156 Review all error messages for gentle tone
- [ ] TASK-157 Run `prefers-reduced-motion` test — disable spring transitions
- [ ] TASK-158 Chrome Web Store: prepare screenshots (1280×800)
- [ ] TASK-159 Chrome Web Store: write store listing description + privacy policy
- [ ] TASK-160 Final production build test — clean install from .zip
