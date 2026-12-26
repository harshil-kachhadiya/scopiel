# Startnook — Software Requirements Specification (SRS)

> Version: 1.0 | Last Updated: 2026-05-24

---

## 1. Introduction

### 1.1 Purpose
This document defines all functional and non-functional requirements for the Startnook Chrome Extension. It serves as the contract between design, development, and QA.

### 1.2 Scope
Startnook replaces the Chrome new tab page with a full-viewport personal command center. It includes productivity tools, aesthetic customization, browsing intelligence, and a premium subscription system.

### 1.3 Definitions

| Term | Definition |
|------|-----------|
| Extension | The Startnook Chrome Extension |
| New Tab Page (NTP) | The page shown when user opens a new browser tab |
| Free Tier | First 30 days free for every new user |
| Premium | Paid plan — $4/month or $30/year |
| Admin Email | kachhadiya.harshil@silvertouch.com — always free, no paywall |
| Supabase | Backend-as-a-service: auth + database + storage |
| Local Cache | Chrome localStorage + IndexedDB |

---

## 2. System Overview

```
┌─────────────────────────────────────────────┐
│              Chrome New Tab (NTP)            │
│  ┌──────────────────────────────────────┐   │
│  │         Startnook Extension            │   │
│  │  newtab.html + modular JS/CSS        │   │
│  └──────────────┬───────────────────────┘   │
│                 │                            │
│     ┌───────────▼────────────┐               │
│     │   Local Cache Layer    │               │
│     │  localStorage + IDB    │               │
│     └───────────┬────────────┘               │
│                 │  (sync when online)         │
│     ┌───────────▼────────────┐               │
│     │       Supabase         │               │
│     │  Auth + DB + Storage   │               │
│     └────────────────────────┘               │
└─────────────────────────────────────────────┘
```

---

## 3. User Roles

| Role | Description |
|------|-------------|
| Guest | Not logged in. Limited features. No sync. |
| Free User | Logged in, within first 30 days. Full features. |
| Premium User | Paid subscriber. Full features + priority sync. |
| Admin | Email is kachhadiya.harshil@silvertouch.com. Always full access, never prompted for payment. |

---

## 4. Functional Requirements

### 4.1 Authentication (FEAT-AUTH)

| ID | Requirement |
|----|-------------|
| REQ-AUTH-01 | User can sign in using "Continue with Google" (Supabase Google OAuth) |
| REQ-AUTH-02 | No email/password option exists |
| REQ-AUTH-03 | On first sign-in, a 30-day free trial starts automatically (only while Premium is switched on, see REQ-PAY-00) |
| REQ-AUTH-04 | If email === `kachhadiya.harshil@silvertouch.com`, user is treated as Premium forever, no payment prompt |
| REQ-AUTH-05 | User session is persisted in localStorage; re-auth only needed after session expiry |
| REQ-AUTH-06 | Sign-out clears local session but retains cached data in IndexedDB until manual clear |

---

### 4.2 Dynamic Wallpaper + Theme Engine (FEAT-WALLPAPER)

| ID | Requirement |
|----|-------------|
| REQ-WP-01 | Extension ships with 8 curated wallpaper presets (aesthetic photography) |
| REQ-WP-02 | User can upload a custom wallpaper from local storage |
| REQ-WP-03 | On wallpaper change, Canvas API samples dominant color from the image |
| REQ-WP-04 | All UI accent colors update to match the dominant palette |
| REQ-WP-05 | Wallpaper brightness is calculated; if bright → light mode defaults; if dark → dark mode defaults |
| REQ-WP-06 | User can override dark/light mode manually via toggle |
| REQ-WP-07 | Wallpaper crossfade animation: 800ms opacity transition |
| REQ-WP-08 | Theme color transitions: 300ms CSS transition on all accent properties |
| REQ-WP-09 | Selected wallpaper + theme preference synced to Supabase and cached locally |

---

### 4.3 Live Clock + Date (FEAT-CLOCK)

| ID | Requirement |
|----|-------------|
| REQ-CLK-01 | Large centered clock displayed in top-center of NTP |
| REQ-CLK-02 | Clock uses smooth second transitions (no visible tick jump) |
| REQ-CLK-03 | Date shown below clock in format: "Sunday, 17 May" |
| REQ-CLK-04 | Greeting message below date: "Good morning / afternoon / evening, [First Name]" |
| REQ-CLK-05 | Clock font: Clash Display |

---

### 4.4 Weather Widget (FEAT-WEATHER)

| ID | Requirement |
|----|-------------|
| REQ-WTH-01 | Request geolocation permission on first load |
| REQ-WTH-02 | Fetch weather from Open-Meteo API (no API key required) |
| REQ-WTH-03 | Display: temperature (°C), weather condition icon, city name |
| REQ-WTH-04 | Widget positioned top-right corner |
| REQ-WTH-05 | If geolocation denied, show "Enable location for weather" nudge |
| REQ-WTH-06 | Weather data cached locally for 30 minutes; refresh silently in background |

---

### 4.5 Smart Bookmarks Manager (FEAT-BOOKMARKS)

| ID | Requirement |
|----|-------------|
| REQ-BM-01 | Read bookmarks from Chrome `bookmarks` API |
| REQ-BM-02 | Display bookmarks as floating card grid with favicon + site name |
| REQ-BM-03 | Auto-detect favicon via `chrome://favicon/` |
| REQ-BM-04 | Group tabs into: Most Used, Recent, Pinned |
| REQ-BM-05 | Drag-and-drop to reorder bookmarks |
| REQ-BM-06 | User can pin/unpin bookmarks |
| REQ-BM-07 | Fuzzy search via Fuse.js — keyboard shortcut: `Ctrl+K` or `/` |
| REQ-BM-08 | User can add new bookmark via modal |
| REQ-BM-09 | User can delete bookmark with confirmation |
| REQ-BM-10 | Last 5 non-similar recently visited sites shown as "Recent" row |
| REQ-BM-11 | Top 5 most-visited sites shown as "Top Sites" row |

---

### 4.6 Smart Todo List (FEAT-TODO)

| ID | Requirement |
|----|-------------|
| REQ-TODO-01 | Add task with keyboard shortcut `/` |
| REQ-TODO-02 | Tasks support a tag system with user-defined colors |
| REQ-TODO-03 | Tasks support subtasks (one level deep) |
| REQ-TODO-04 | Drag-to-reorder for priority sorting |
| REQ-TODO-05 | Completed tasks fade out with elegant animation |
| REQ-TODO-06 | Todo data stored in IndexedDB locally; synced to Supabase when online |
| REQ-TODO-07 | Empty state has a warm, personality-driven message |

---

### 4.7 Pomodoro Timer (FEAT-POMODORO)

| ID | Requirement |
|----|-------------|
| REQ-POM-01 | Default cycles: 25 min work / 5 min short break / 15 min long break |
| REQ-POM-02 | Cycle durations are user-configurable |
| REQ-POM-03 | Circular animated SVG progress ring around timer display |
| REQ-POM-04 | Ambient sound integration: lo-fi, rain, café (same as Sound System) |
| REQ-POM-05 | Desktop notification at end of each session (Chrome `notifications` API) |
| REQ-POM-06 | Session log stored in localStorage with date + duration |
| REQ-POM-07 | Keyboard shortcut: `P` to start/pause |

---

### 4.8 Quick Notes — Scratch Pad (FEAT-NOTES)

| ID | Requirement |
|----|-------------|
| REQ-NOTE-01 | Full-screen slide-in panel (left drawer) |
| REQ-NOTE-02 | Plain text area with markdown-awareness (renders on preview) |
| REQ-NOTE-03 | Auto-saves every 2 seconds to localStorage |
| REQ-NOTE-04 | Keyboard shortcut `N` to open/close |
| REQ-NOTE-05 | Export as `.txt` file or copy to clipboard |
| REQ-NOTE-06 | Character count shown subtly at bottom |
| REQ-NOTE-07 | Synced to Supabase when online |

---

### 4.9 Sound Management System (FEAT-SOUND)

| ID | Requirement |
|----|-------------|
| REQ-SND-01 | 5+ ambient sound presets: Rain, Forest, Café, Lo-Fi Beats, White Noise |
| REQ-SND-02 | Compact pill player positioned bottom-left |
| REQ-SND-03 | Volume slider with smooth animation |
| REQ-SND-04 | Auto-pause when user leaves the new tab page |
| REQ-SND-05 | Keyboard shortcut `M` to toggle mute |
| REQ-SND-06 | Selected sound + volume persisted in localStorage |

---

### 4.10 History Intelligence Engine (FEAT-HISTORY)

| ID | Requirement |
|----|-------------|
| REQ-HIST-01 | Use `chrome.history` API to analyze last 7 days of browsing |
| REQ-HIST-02 | Show top 5 most-visited sites with visit count + favicon |
| REQ-HIST-03 | Show last 5 non-similar recently visited sites |
| REQ-HIST-04 | Show "You might want to revisit" suggestions |
| REQ-HIST-05 | Visual bar chart of daily browsing time (7-day view) |
| REQ-HIST-06 | Accessible via bottom bar icon; slide-up panel |

---

### 4.11 Focus Mode (FEAT-FOCUS)

| ID | Requirement |
|----|-------------|
| REQ-FOC-01 | Triggered by keyboard shortcut `F` or a button |
| REQ-FOC-02 | Hides all widgets; shows only clock + motivational quote |
| REQ-FOC-03 | Applies soft vignette overlay on wallpaper |
| REQ-FOC-04 | Auto-disables when Pomodoro work session ends |
| REQ-FOC-05 | Shows a warning if user tries to switch to a distracting tab (configurable blocklist) |

---

### 4.12 Premium Subscription (FEAT-PREMIUM)

| ID | Requirement |
|----|-------------|
| REQ-PAY-00 | One admin switch turns Premium on or off for everyone. Off (default): everything is free, no trial, no prices, no payment screen; the app limits still apply |
| REQ-PAY-01 | All new users get 30-day free trial automatically |
| REQ-PAY-02 | After trial, premium features require paid plan |
| REQ-PAY-03 | Plans: Monthly ($4/month), Annual ($30/year) |
| REQ-PAY-04 | Payment methods: Google Pay / UPI / QR (primary), Razorpay, Stripe, PayPal |
| REQ-PAY-05 | If user email === `kachhadiya.harshil@silvertouch.com`, skip all payment checks silently |
| REQ-PAY-06 | Payment status stored in Supabase `subscriptions` table |
| REQ-PAY-07 | Failed/expired subscription shows gentle upgrade prompt, not a hard block |

---

### 4.13 Admin Panel (FEAT-ADMIN)

| ID | Requirement |
|----|-------------|
| REQ-ADM-01 | Accessible only to admin email account |
| REQ-ADM-02 | View all registered users + subscription status |
| REQ-ADM-03 | Manually grant/revoke premium access |
| REQ-ADM-04 | View payment transaction history |
| REQ-ADM-05 | View error logs from the Logger system |
| REQ-ADM-06 | Dashboard showing: total users, active premium, trial users, revenue |

---

## 5. Non-Functional Requirements

| ID | Category | Requirement |
|----|---------|-------------|
| REQ-NF-01 | Performance | New tab must fully render in under 300ms |
| REQ-NF-02 | Performance | All assets (fonts, icons) loaded from extension bundle, not CDN |
| REQ-NF-03 | Offline | Every feature except weather works fully offline |
| REQ-NF-04 | Accessibility | All interactive elements have `aria-label` attributes |
| REQ-NF-05 | Accessibility | Keyboard-first: every action has a keyboard shortcut |
| REQ-NF-06 | Security | No user data transmitted to third parties except Supabase and payment gateways |
| REQ-NF-07 | Security | Supabase RLS enabled on all tables |
| REQ-NF-08 | Consistency | All UI uses design tokens from `design-tokens.css` — no hardcoded values |
| REQ-NF-09 | Consistency | All components follow the reusable component pattern |
| REQ-NF-10 | Error Handling | All errors route through central `ErrorHandler` module |
| REQ-NF-11 | Notifications | All user feedback routes through central `ToastManager` module |
| REQ-NF-12 | Logging | All logs route through central `Logger` module |
| REQ-NF-13 | Browser | Must work on Chrome 120+ (latest stable) |
| REQ-NF-14 | Theme | Dark and light mode both fully supported; no feature is missing in either mode |
| REQ-NF-15 | Privacy | No tracking pixels, no analytics SDKs by default |
