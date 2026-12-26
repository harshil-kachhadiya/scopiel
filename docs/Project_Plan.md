# Startnook — Project Plan

> Version: 1.0 | Last Updated: 2026-05-24 | Owner: Harshil Kachhadiya

---

## 1. Product Overview

Startnook is a Chrome Extension that replaces the default new tab page with an immersive, beautifully designed personal command center. It targets Gen-Z and millennial power users as well as corporate professionals who want a focused, aesthetic, and productive browser experience.

Startnook is not a utility tool. It is a lifestyle product — every pixel is intentional.

---

## 2. Goals

### Primary Goals
- Ship a production-ready Chrome Extension (Manifest V3) with new tab override.
- Deliver a UI/UX that feels like a funded startup shipped it — not a student project.
- Build every feature using reusable, centralized components.
- Ensure all data is synced via Supabase with offline fallback via localStorage + IndexedDB.

### Business Goals
- Free tier: 1 month for all new users.
- Premium: $4/month or $30/year.
- Payment via Google Pay / UPI / QR (primary), Razorpay, Stripe, PayPal.
- Admin email `kachhadiya.harshil@silvertouch.com` is always free — no payment prompt, ever.

---

## 3. Core Features

| # | Feature | Priority |
|---|---------|----------|
| 1 | Dynamic Wallpaper + Theme Engine | P0 |
| 2 | Live Clock + Date | P0 |
| 3 | Weather Widget | P0 |
| 4 | Smart Bookmarks Manager | P1 |
| 5 | Smart Todo List | P1 |
| 6 | Pomodoro Timer | P1 |
| 7 | Quick Notes (Scratch Pad) | P1 |
| 8 | History Intelligence Engine | P2 |
| 9 | Sound Management System | P2 |
| 10 | Focus Mode | P2 |
| 11 | Authentication (Google OAuth via Supabase) | P0 |
| 12 | Premium Subscription + Payment | P1 |
| 13 | Admin Panel | P2 |

---

## 4. Technical Stack

| Layer | Technology |
|-------|-----------|
| Extension Type | Chrome Manifest V3 |
| Frontend | Vanilla HTML + CSS + JS (Vite build pipeline) |
| State | Vanilla JS + localStorage + IndexedDB |
| Backend | Supabase (PostgreSQL + Auth + Storage + Edge Functions) |
| Auth | Supabase Google OAuth |
| Payment | Razorpay (primary), Stripe, PayPal, Google Pay / UPI / QR |
| Fonts | Space Grotesk (headings), Inter (body), Clash Display (clock), Satoshi (UI) |
| Icons | Lucide Icons (consistent, lightweight) |
| Animations | CSS cubic-bezier spring transitions |
| Weather API | Open-Meteo (free, no API key) |
| Fuzzy Search | Fuse.js |

---

## 5. Architecture Principles

1. **Reusable components first** — every UI element is a self-contained, reusable component. No one-off styles.
2. **Centralized error handling** — one `ErrorHandler` module. All errors flow through it.
3. **Centralized toast notifications** — one `ToastManager`. Never call browser alert.
4. **Centralized logging** — one `Logger` module. All console logs use it.
5. **Offline-first** — every feature works without internet except weather.
6. **Performance** — new tab must load in under 300ms. Lazy-load non-critical modules.
7. **Single source of truth** — design tokens defined once in `design-tokens.css`.
8. **Accessibility** — all interactive elements have `aria-label`. Keyboard shortcuts for every action.

---

## 6. Milestones

| Milestone | Description | Target Sprint |
|-----------|-------------|---------------|
| M1 | Project scaffolding, manifest, design system, base layout | SP-1 |
| M2 | Clock, weather, wallpaper + theme engine live | SP-2 |
| M3 | Bookmarks, Todo, Pomodoro functional | SP-3 |
| M4 | Notes, Sound, History Intelligence functional | SP-4 |
| M5 | Auth (Google OAuth) + Supabase sync live | SP-5 |
| M6 | Premium plans + Payment integration live | SP-6 |
| M7 | Admin panel functional | SP-7 |
| M8 | Polish, performance audit, cross-browser QA, publish to Chrome Web Store | SP-8 |

---

## 7. Sprint Summary

| Sprint | Focus | Duration |
|--------|-------|----------|
| SP-1 | Setup: manifest, Vite, design tokens, base layout, error/toast/logger system | 1 week |
| SP-2 | Wallpaper engine, theme engine, clock, weather | 1 week |
| SP-3 | Bookmarks manager, Todo list, Pomodoro timer | 1.5 weeks |
| SP-4 | Quick Notes, Sound system, History Intelligence, Focus Mode | 1.5 weeks |
| SP-5 | Supabase setup, Google OAuth, user data sync | 1 week |
| SP-6 | Subscription model, payment gateway integration | 1 week |
| SP-7 | Admin panel | 1 week |
| SP-8 | Polish, QA, performance, Chrome Web Store submission | 1 week |

---

## 8. Risk Register

| Risk | Impact | Likelihood | Mitigation |
|------|--------|-----------|------------|
| Chrome Manifest V3 API restrictions | High | Medium | Test permissions early in SP-1 |
| Supabase free tier limits | Medium | Low | Monitor usage; plan upgrade path |
| Payment gateway approval delays | High | Medium | Start Razorpay/Stripe application in SP-5 |
| Wallpaper color extraction performance | Medium | Low | Use canvas sampling with web worker |
| Cross-browser CSS inconsistencies | Medium | Medium | Test on Chrome stable + Chrome beta each sprint |
| Open-Meteo API changes | Low | Low | Wrap in abstraction layer; easy to swap |

---

## 9. Definition of Done (Global)

A task is "done" when:
- [ ] Feature works in Chrome (latest stable)
- [ ] No console errors or warnings
- [ ] Works offline (where applicable)
- [ ] All interactive elements have `aria-label`
- [ ] Keyboard shortcut works (where applicable)
- [ ] Error states handled via central ErrorHandler
- [ ] Toast feedback provided via ToastManager
- [ ] Logged via Logger module
- [ ] Matches design tokens — no hardcoded colors or font sizes
- [ ] Reusable component pattern followed
- [ ] Acceptance criteria in Acceptance_Criteria.md checked off
