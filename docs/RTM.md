# Startnook — Requirements Traceability Matrix (RTM)

> Version: 1.0 | Last Updated: 2026-05-24

Maps every requirement (from SRS.md) to its feature module, implementation tasks, and acceptance criteria. Use this to verify nothing is missed.

---

## How to Read This Matrix

| Column | Meaning |
|--------|---------|
| REQ-ID | Requirement ID from SRS.md |
| Feature | FEAT module it belongs to |
| Sprint | Sprint where it is built |
| TASK-IDs | Corresponding tasks in Detailed_task_list.md |
| AC-ID | Acceptance criteria check |
| Status | Pending / In Progress / Done |

---

## Authentication (FEAT-AUTH)

| REQ-ID | Requirement Summary | Sprint | TASK-IDs | AC-ID | Status |
|--------|-------------------|--------|----------|-------|--------|
| REQ-AUTH-01 | Continue with Google OAuth | SP-5 | 108, 109, 110, 112 | AC-012 #1, #2 | Pending |
| REQ-AUTH-02 | No email/password option | SP-5 | 110 | AC-012 #1 | Pending |
| REQ-AUTH-03 | 30-day free trial on first sign-in | SP-5 | 115, 116 | AC-012 #4 | Pending |
| REQ-AUTH-04 | Admin email always free | SP-5 | 114, 126 | AC-012 #5, AC-013 #8 | Pending |
| REQ-AUTH-05 | Session persists in localStorage | SP-5 | 113 | AC-012 #3 | Pending |
| REQ-AUTH-06 | Sign-out clears session | SP-5 | 109 | AC-012 #6 | Pending |

---

## Wallpaper + Theme (FEAT-WALLPAPER)

| REQ-ID | Requirement Summary | Sprint | TASK-IDs | AC-ID | Status |
|--------|-------------------|--------|----------|-------|--------|
| REQ-WP-01 | 8 curated wallpaper presets | SP-2 | 028, 030 | AC-002 #1 | Pending |
| REQ-WP-02 | Upload custom wallpaper | SP-2 | 030, 032 | AC-002 #2 | Pending |
| REQ-WP-03 | Canvas dominant color extraction | SP-2 | 034, 035, 036 | AC-002 #4 | Pending |
| REQ-WP-04 | UI accent colors adapt to wallpaper | SP-2 | 037 | AC-002 #4 | Pending |
| REQ-WP-05 | Brightness → auto dark/light | SP-2 | 038 | AC-002 #5 | Pending |
| REQ-WP-06 | Manual dark/light override | SP-2 | 039 | AC-002 #6 | Pending |
| REQ-WP-07 | Crossfade 800ms | SP-2 | 031 | AC-002 #3 | Pending |
| REQ-WP-08 | Theme transitions 300ms | SP-1 | 014, 037 | AC-002 #4 | Pending |
| REQ-WP-09 | Wallpaper + theme synced to Supabase | SP-5 | 124 | AC-002 #7, #8 | Pending |

---

## Live Clock + Date (FEAT-CLOCK)

| REQ-ID | Requirement Summary | Sprint | TASK-IDs | AC-ID | Status |
|--------|-------------------|--------|----------|-------|--------|
| REQ-CLK-01 | Large centered clock | SP-2 | 040, 041 | AC-003 #1 | Pending |
| REQ-CLK-02 | Smooth second transitions | SP-2 | 042 | AC-003 #2 | Pending |
| REQ-CLK-03 | Date in "Sunday, 17 May" format | SP-2 | 041 | AC-003 #3 | Pending |
| REQ-CLK-04 | Time-based greeting with user name | SP-2 | 043, 044 | AC-003 #4, #5 | Pending |
| REQ-CLK-05 | Clash Display font | SP-2 | 007, 041 | AC-003 #6 | Pending |

---

## Weather Widget (FEAT-WEATHER)

| REQ-ID | Requirement Summary | Sprint | TASK-IDs | AC-ID | Status |
|--------|-------------------|--------|----------|-------|--------|
| REQ-WTH-01 | Geolocation permission request | SP-2 | 045 | AC-004 #1 | Pending |
| REQ-WTH-02 | Open-Meteo API fetch | SP-2 | 045, 046 | AC-004 #2 | Pending |
| REQ-WTH-03 | Temp + icon + city display | SP-2 | 046, 047 | AC-004 #2 | Pending |
| REQ-WTH-04 | Top-right positioning | SP-2 | 046 | AC-004 #6 | Pending |
| REQ-WTH-05 | Geolocation denied nudge | SP-2 | 049 | AC-004 #4 | Pending |
| REQ-WTH-06 | 30-min cache + background refresh | SP-2 | 048 | AC-004 #3, #5 | Pending |

---

## Smart Bookmarks (FEAT-BOOKMARKS)

| REQ-ID | Requirement Summary | Sprint | TASK-IDs | AC-ID | Status |
|--------|-------------------|--------|----------|-------|--------|
| REQ-BM-01 | Read Chrome bookmarks API | SP-3 | 051 | AC-005 #1 | Pending |
| REQ-BM-02 | Floating card grid with favicon | SP-3 | 055, 056 | AC-005 #2 | Pending |
| REQ-BM-03 | Auto-detect favicon | SP-3 | 056 | AC-005 #2 | Pending |
| REQ-BM-04 | Groups: Most Used, Recent, Pinned | SP-3 | 052 | AC-005 #3, #4 | Pending |
| REQ-BM-05 | Drag-and-drop reorder | SP-3 | 058 | AC-005 #8 | Pending |
| REQ-BM-06 | Pin/unpin bookmarks | SP-3 | 056, 058 | AC-005 #7 | Pending |
| REQ-BM-07 | Fuzzy search via Fuse.js | SP-3 | 057 | AC-005 #5, #6 | Pending |
| REQ-BM-08 | Add bookmark modal | SP-3 | 059 | AC-005 #9 | Pending |
| REQ-BM-09 | Delete with confirmation | SP-3 | 060 | AC-005 #10 | Pending |
| REQ-BM-10 | Last 5 non-similar recent sites | SP-3 | 054 | AC-005 #4 | Pending |
| REQ-BM-11 | Top 5 most-visited sites | SP-3 | 053 | AC-005 #3 | Pending |

---

## Smart Todo (FEAT-TODO)

| REQ-ID | Requirement Summary | Sprint | TASK-IDs | AC-ID | Status |
|--------|-------------------|--------|----------|-------|--------|
| REQ-TODO-01 | Add task via `/` shortcut | SP-3 | 064 | AC-006 #1 | Pending |
| REQ-TODO-02 | Tag system with colors | SP-3 | 065 | AC-006 #3 | Pending |
| REQ-TODO-03 | Subtasks (1 level deep) | SP-3 | 066 | AC-006 #4 | Pending |
| REQ-TODO-04 | Drag-to-reorder | SP-3 | 067 | AC-006 #5 | Pending |
| REQ-TODO-05 | Completed tasks fade out | SP-3 | 068 | AC-006 #6 | Pending |
| REQ-TODO-06 | IndexedDB persistence + Supabase sync | SP-3 + SP-5 | 061, 069 | AC-006 #2, #8 | Pending |
| REQ-TODO-07 | Empty state message | SP-3 | 062 | AC-006 #7 | Pending |

---

## Pomodoro Timer (FEAT-POMODORO)

| REQ-ID | Requirement Summary | Sprint | TASK-IDs | AC-ID | Status |
|--------|-------------------|--------|----------|-------|--------|
| REQ-POM-01 | Default 25/5/15 cycles | SP-3 | 070 | AC-007 #3 | Pending |
| REQ-POM-02 | Configurable durations | SP-3 | 073 | AC-007 #4 | Pending |
| REQ-POM-03 | SVG progress ring | SP-3 | 071, 072 | AC-007 #2 | Pending |
| REQ-POM-04 | Ambient sound integration | SP-3+SP-4 | 074 | AC-007 #6 | Pending |
| REQ-POM-05 | Desktop notification at session end | SP-3 | 075 | AC-007 #5 | Pending |
| REQ-POM-06 | Session log in localStorage | SP-3 | 076 | AC-007 #7 | Pending |
| REQ-POM-07 | `P` shortcut | SP-3 | 077 | AC-007 #1 | Pending |

---

## Quick Notes (FEAT-NOTES)

| REQ-ID | Requirement Summary | Sprint | TASK-IDs | AC-ID | Status |
|--------|-------------------|--------|----------|-------|--------|
| REQ-NOTE-01 | Full-screen left drawer | SP-4 | 079 | AC-008 #1 | Pending |
| REQ-NOTE-02 | Markdown-aware text area | SP-4 | 081 | AC-008 — | Pending |
| REQ-NOTE-03 | Auto-save every 2s | SP-4 | 080 | AC-008 #2, #3 | Pending |
| REQ-NOTE-04 | `N` shortcut | SP-4 | 085 | AC-008 #1 | Pending |
| REQ-NOTE-05 | Export as .txt + copy to clipboard | SP-4 | 082, 083 | AC-008 #4, #5 | Pending |
| REQ-NOTE-06 | Character count | SP-4 | 084 | AC-008 #6 | Pending |
| REQ-NOTE-07 | Sync to Supabase | SP-5 | 086 | AC-008 #7 | Pending |

---

## Sound System (FEAT-SOUND)

| REQ-ID | Requirement Summary | Sprint | TASK-IDs | AC-ID | Status |
|--------|-------------------|--------|----------|-------|--------|
| REQ-SND-01 | 5+ ambient presets | SP-4 | 087, 088 | AC-009 #1 | Pending |
| REQ-SND-02 | Bottom-left pill player | SP-4 | 089 | AC-009 — | Pending |
| REQ-SND-03 | Volume slider | SP-4 | 089, 093 | AC-009 #3 | Pending |
| REQ-SND-04 | Auto-pause on tab leave | SP-4 | 090 | AC-009 #5 | Pending |
| REQ-SND-05 | `M` mute shortcut | SP-4 | 092 | AC-009 #4 | Pending |
| REQ-SND-06 | Persist preset + volume | SP-4 | 091 | AC-009 #6 | Pending |

---

## History Intelligence (FEAT-HISTORY)

| REQ-ID | Requirement Summary | Sprint | TASK-IDs | AC-ID | Status |
|--------|-------------------|--------|----------|-------|--------|
| REQ-HIST-01 | 7-day history analysis | SP-4 | 094 | AC-010 #1 | Pending |
| REQ-HIST-02 | Top 5 most-visited | SP-4 | 095 | AC-010 #1 | Pending |
| REQ-HIST-03 | Last 5 non-similar recent | SP-4 | 096 | AC-010 #2 | Pending |
| REQ-HIST-04 | Revisit suggestions | SP-4 | 097 | AC-010 #3 | Pending |
| REQ-HIST-05 | 7-day bar chart | SP-4 | 098, 100 | AC-010 #4 | Pending |
| REQ-HIST-06 | Slide-up panel | SP-4 | 099 | AC-010 #5 | Pending |

---

## Focus Mode (FEAT-FOCUS)

| REQ-ID | Requirement Summary | Sprint | TASK-IDs | AC-ID | Status |
|--------|-------------------|--------|----------|-------|--------|
| REQ-FOC-01 | `F` shortcut + button | SP-4 | 107 | AC-011 #1 | Pending |
| REQ-FOC-02 | Hide widgets, show clock + quote | SP-4 | 101, 103 | AC-011 #2, #3 | Pending |
| REQ-FOC-03 | Vignette overlay | SP-4 | 104 | AC-011 #4 | Pending |
| REQ-FOC-04 | Auto-exit on Pomodoro end | SP-4 | 106 | AC-011 #6 | Pending |
| REQ-FOC-05 | Tab switch warning (blocklist) | SP-4 | 101 | AC-011 — | Pending |

---

## Premium + Payment (FEAT-PREMIUM)

| REQ-ID | Requirement Summary | Sprint | TASK-IDs | AC-ID | Status |
|--------|-------------------|--------|----------|-------|--------|
| REQ-PAY-01 | 30-day free trial auto-start | SP-5 | 115, 127 | AC-013 #1 | Pending |
| REQ-PAY-02 | Premium required after trial | SP-6 | 125, 128 | AC-013 #2 | Pending |
| REQ-PAY-03 | Monthly + annual plans | SP-6 | 130 | AC-013 #3 | Pending |
| REQ-PAY-04 | Google Pay / UPI / QR + gateways | SP-6 | 132–135 | AC-013 #4, #5 | Pending |
| REQ-PAY-05 | Admin email bypass | SP-5+SP-6 | 114, 126 | AC-013 #8 | Pending |
| REQ-PAY-06 | Subscription in Supabase | SP-6 | 136, 137, 138 | AC-013 #6 | Pending |
| REQ-PAY-07 | Gentle paywall (not hard block) | SP-6 | 129 | AC-013 #2, #7 | Pending |

---

## Admin Panel (FEAT-ADMIN)

| REQ-ID | Requirement Summary | Sprint | TASK-IDs | AC-ID | Status |
|--------|-------------------|--------|----------|-------|--------|
| REQ-ADM-01 | Admin-only access | SP-7 | 140 | AC-014 #1 | Pending |
| REQ-ADM-02 | View all users + subscription | SP-7 | 142 | AC-014 #3 | Pending |
| REQ-ADM-03 | Grant/revoke premium | SP-7 | 143 | AC-014 #4, #5 | Pending |
| REQ-ADM-04 | Payment transaction history | SP-7 | 144 | AC-014 #6 | Pending |
| REQ-ADM-05 | Error logs view | SP-7 | 145, 146 | AC-014 #7 | Pending |
| REQ-ADM-06 | Stats dashboard | SP-7 | 141 | AC-014 #2 | Pending |

---

## Non-Functional Requirements

| REQ-ID | Requirement Summary | Sprint | TASK-IDs | AC-ID | Status |
|--------|-------------------|--------|----------|-------|--------|
| REQ-NF-01 | Load < 300ms | SP-8 | 147, 148 | AC-015 #1 | Pending |
| REQ-NF-02 | Assets bundled locally | SP-1 | 006, 007, 008 | AC-015 — | Pending |
| REQ-NF-03 | Offline-first | SP-1–SP-4 | All local modules | AC-015 #3 | Pending |
| REQ-NF-04 | aria-labels on all interactive elements | SP-8 | 149 | AC-015 #4 | Pending |
| REQ-NF-05 | Keyboard-first | All | Per feature | AC-015 #5 | Pending |
| REQ-NF-06 | No third-party data sharing | All | — | — | Pending |
| REQ-NF-07 | Supabase RLS enabled | SP-5 | 117 | — | Pending |
| REQ-NF-08 | Design tokens only — no hardcoded values | SP-1 | 009–015 | AC-001 #9 | Pending |
| REQ-NF-09 | Reusable component pattern | All | Per component | — | Pending |
| REQ-NF-10 | Central ErrorHandler | SP-1 | 019, 026 | AC-001 #6 | Pending |
| REQ-NF-11 | Central ToastManager | SP-1 | 020, 025 | AC-001 #4 | Pending |
| REQ-NF-12 | Central Logger | SP-1 | 021 | AC-001 #7 | Pending |
| REQ-NF-13 | Chrome 120+ support | SP-8 | 152 | AC-015 #9 | Pending |
| REQ-NF-14 | Full dark + light mode support | SP-2 | 038, 039 | AC-015 — | Pending |
| REQ-NF-15 | No analytics SDKs | All | — | — | Pending |
