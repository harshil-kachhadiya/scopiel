# Startnook — UI/UX Design Guide

> Version: 1.0 | Last Updated: 2026-05-24

This document is the single source of truth for every visual and interaction decision in Startnook. All code must reference design tokens. No hardcoded values allowed anywhere in the codebase.

---

## 1. Design Philosophy

Startnook's visual identity is built on two principles in tension — and harmony:

**Dark Glass Morphism** — panels feel like frosted glass layered over a beautiful photograph. Everything is translucent, depth-aware, and soft.

**Subtle Brutalism** — typography is confident, spacing is intentional, borders exist where they need to. Nothing is decorative without purpose.

### The Startnook Aura
The extension should feel like it was designed by the same team that ships Supabase's marketing site, Linear's app, and Arc Browser. The hallmarks:
- Consistent border-radius everywhere (never mixed rounding)
- One accent color family per session (derived from wallpaper)
- Micro-interactions that have weight — not just opacity fades
- Empty states with personality, not generic placeholders
- Every component feels like the same hand drew it

---

## 2. Design Tokens

All tokens are defined in `design-tokens.css` and consumed via CSS custom properties. Never use raw values in component styles.

### 2.1 Color System

```css
/* Base backgrounds — dark mode */
--color-bg-base:        #0a0a0f;   /* deepest background */
--color-bg-surface:     rgba(255, 255, 255, 0.06);  /* glass panel */
--color-bg-surface-hover: rgba(255, 255, 255, 0.10);
--color-bg-elevated:    rgba(255, 255, 255, 0.12);  /* modal, dropdown */
--color-bg-overlay:     rgba(0, 0, 0, 0.40);        /* vignette overlay */

/* Base backgrounds — light mode */
--color-bg-base-light:     #f4f4f6;
--color-bg-surface-light:  rgba(255, 255, 255, 0.72);
--color-bg-elevated-light: rgba(255, 255, 255, 0.90);

/* Text */
--color-text-primary:   rgba(255, 255, 255, 0.92);
--color-text-secondary: rgba(255, 255, 255, 0.55);
--color-text-muted:     rgba(255, 255, 255, 0.30);
--color-text-inverse:   rgba(0, 0, 0, 0.85);        /* light mode text */

/* Accent — dynamically overridden by theme engine */
--color-accent-primary:   #7c6eff;   /* default: electric violet */
--color-accent-secondary: #a78bfa;
--color-accent-glow:      rgba(124, 110, 255, 0.25);

/* Semantic */
--color-success:  #4ade80;
--color-warning:  #fbbf24;
--color-error:    #f87171;
--color-info:     #60a5fa;

/* Borders */
--color-border:       rgba(255, 255, 255, 0.10);
--color-border-hover: rgba(255, 255, 255, 0.20);
--color-border-focus: var(--color-accent-primary);
```

### 2.2 Typography

```css
/* Font families */
--font-display:  'Clash Display', 'Space Grotesk', sans-serif;   /* clock */
--font-heading:  'Space Grotesk', sans-serif;                     /* panel headings */
--font-body:     'Satoshi', 'Inter', sans-serif;                  /* all body text */
--font-mono:     'JetBrains Mono', 'Fira Code', monospace;        /* notes, code */

/* Font sizes — fluid scale */
--text-xs:   0.75rem;    /* 12px */
--text-sm:   0.875rem;   /* 14px */
--text-base: 1rem;       /* 16px */
--text-lg:   1.125rem;   /* 18px */
--text-xl:   1.25rem;    /* 20px */
--text-2xl:  1.5rem;     /* 24px */
--text-3xl:  1.875rem;   /* 30px */
--text-4xl:  2.25rem;    /* 36px */
--text-clock: clamp(5rem, 12vw, 10rem);   /* main clock */

/* Font weights */
--weight-regular: 400;
--weight-medium:  500;
--weight-semibold: 600;
--weight-bold:    700;

/* Line heights */
--leading-tight:  1.2;
--leading-normal: 1.5;
--leading-relaxed: 1.7;

/* Letter spacing */
--tracking-tight:  -0.02em;
--tracking-normal:  0em;
--tracking-wide:    0.06em;
--tracking-widest:  0.15em;
```

### 2.3 Spacing

```css
/* 4px base grid */
--space-1:  0.25rem;   /* 4px */
--space-2:  0.5rem;    /* 8px */
--space-3:  0.75rem;   /* 12px */
--space-4:  1rem;      /* 16px */
--space-5:  1.25rem;   /* 20px */
--space-6:  1.5rem;    /* 24px */
--space-8:  2rem;      /* 32px */
--space-10: 2.5rem;    /* 40px */
--space-12: 3rem;      /* 48px */
--space-16: 4rem;      /* 64px */
--space-20: 5rem;      /* 80px */
```

### 2.4 Border Radius

```css
/* One consistent radius family — never mix these */
--radius-sm:   6px;    /* tags, badges, small chips */
--radius-md:   12px;   /* cards, panels, inputs */
--radius-lg:   20px;   /* modals, large panels */
--radius-xl:   28px;   /* drawers, full panels */
--radius-full: 9999px; /* pills, avatars, toggles */
```

### 2.5 Shadows + Glows

```css
--shadow-sm:    0 1px 3px rgba(0,0,0,0.3), 0 1px 2px rgba(0,0,0,0.2);
--shadow-md:    0 4px 16px rgba(0,0,0,0.35);
--shadow-lg:    0 8px 32px rgba(0,0,0,0.45);
--shadow-glow:  0 0 20px var(--color-accent-glow);
--shadow-focus: 0 0 0 3px var(--color-accent-glow);

/* Glass card shadow */
--shadow-glass: 0 4px 24px rgba(0,0,0,0.30), inset 0 1px 0 rgba(255,255,255,0.08);
```

### 2.6 Glass Morphism

```css
/* Applied to all panel/card surfaces */
--glass-bg:       var(--color-bg-surface);
--glass-blur:     blur(20px) saturate(180%);
--glass-border:   1px solid var(--color-border);
--glass-shadow:   var(--shadow-glass);

/* Usage pattern for any glass component: */
.glass-panel {
  background: var(--glass-bg);
  backdrop-filter: var(--glass-blur);
  -webkit-backdrop-filter: var(--glass-blur);
  border: var(--glass-border);
  box-shadow: var(--glass-shadow);
}
```

### 2.7 Transitions + Animation

```css
--transition-fast:   150ms cubic-bezier(0.4, 0, 0.2, 1);
--transition-normal: 250ms cubic-bezier(0.4, 0, 0.2, 1);
--transition-slow:   400ms cubic-bezier(0.4, 0, 0.2, 1);
--transition-spring: 300ms cubic-bezier(0.34, 1.56, 0.64, 1);  /* spring bounce */
--transition-theme:  300ms ease;     /* accent color changes */
--transition-wallpaper: 800ms ease;  /* wallpaper crossfade */
```

---

## 3. Layout System

### 3.1 Full-Viewport Grid

```
┌──────────────────────────────────────────────────────────┐
│  [Focus Mode Btn]                   [Weather Widget]     │  ← Header bar
├──────────────────────────────────────────────────────────┤
│                                                          │
│                     [CLOCK]                              │  ← Center hero
│                  [Date + Greeting]                       │
│                                                          │
│              [Bookmark Quick Strip]                      │
│                                                          │
├─────────┬────────────────────────────────┬───────────────┤
│         │                                │               │
│ [Notes] │       [Main Content Zone]      │ [Todo/Pomo]   │  ← Mid zone
│ Drawer  │                                │   Drawer      │
│  Left   │                                │   Right       │
│         │                                │               │
├──────────────────────────────────────────────────────────┤
│  [Sound Player pill]          [History] [Settings] [+]   │  ← Bottom bar
└──────────────────────────────────────────────────────────┘
```

### 3.2 Zone Rules

| Zone | Component | Position |
|------|-----------|----------|
| Header Left | Focus Mode button | `position: fixed; top: 24px; left: 24px` |
| Header Right | Weather Widget | `position: fixed; top: 24px; right: 24px` |
| Center | Clock + Date + Greeting | Flexbox centered, top 30% of viewport |
| Center-below | Bookmark Quick Strip | Centered, below greeting |
| Left Drawer | Notes Panel | Slides in from left, full height |
| Right Drawer | Todo + Pomodoro Panel | Slides in from right, full height |
| Bottom Left | Sound Player pill | `position: fixed; bottom: 24px; left: 24px` |
| Bottom Right | Icon bar (History, Settings, Profile) | `position: fixed; bottom: 24px; right: 24px` |

---

## 4. Component Design Rules

### 4.1 Cards

All cards follow the glass morphism pattern.

```
Card anatomy:
┌──────────────────────────────┐
│  [Icon/Favicon]  [Title]     │  ← Header row — padding: space-4
│  [Subtitle / meta]           │
├──────────────────────────────┤
│  [Content area]              │  ← Body — padding: space-4 space-6
│                              │
└──────────────────────────────┘

Rules:
- border-radius: var(--radius-md)         → always 12px
- background: var(--glass-bg)
- border: var(--glass-border)
- box-shadow: var(--shadow-glass)
- padding: var(--space-4) var(--space-6)   → 16px 24px
- gap between cards: var(--space-3)        → 12px
- hover: background shifts to --color-bg-surface-hover
- hover: box-shadow adds --shadow-glow
- transition: var(--transition-normal)
```

### 4.2 Buttons

Three variants only. No other button styles.

```
Primary Button:
  background:      var(--color-accent-primary)
  color:           white
  border-radius:   var(--radius-md)
  padding:         var(--space-3) var(--space-6)
  font:            var(--font-body), var(--weight-semibold), var(--text-sm)
  hover:           brightness(1.1), transform scale(1.02)
  active:          transform scale(0.97)

Ghost Button:
  background:      transparent
  color:           var(--color-text-secondary)
  border:          1px solid var(--color-border)
  hover:           border-color: var(--color-border-hover), color: text-primary

Icon Button:
  background:      transparent
  padding:         var(--space-2)
  border-radius:   var(--radius-md)
  color:           var(--color-text-secondary)
  hover:           background: var(--color-bg-elevated), icon rotates 5deg
  active:          scale(0.95)
```

### 4.3 Inputs

```
Text Input:
  background:   var(--color-bg-elevated)
  border:       1px solid var(--color-border)
  border-radius: var(--radius-md)
  padding:      var(--space-3) var(--space-4)
  color:        var(--color-text-primary)
  placeholder:  var(--color-text-muted)
  focus:        border-color: var(--color-border-focus), box-shadow: var(--shadow-focus)
  transition:   var(--transition-fast)
```

### 4.4 Drawers (Side Panels)

```
Left / Right Drawer:
  width:           360px (desktop), 100vw (mobile)
  height:          100vh
  position:        fixed, top: 0
  background:      var(--color-bg-elevated) + glass blur
  border:          var(--glass-border) on the open edge
  transform:       translateX(-100%) → translateX(0) [left]
                   translateX(100%) → translateX(0) [right]
  transition:      var(--transition-spring)
  padding:         var(--space-8) var(--space-6)
  z-index:         100
```

### 4.5 Modals

```
Modal overlay:    background rgba(0,0,0,0.6), backdrop-filter blur(4px)
Modal panel:      background var(--color-bg-elevated)
                  border-radius var(--radius-lg)
                  padding var(--space-8)
                  max-width 480px
                  box-shadow var(--shadow-lg)
                  enters: scale(0.95) + opacity 0 → scale(1) + opacity 1
                  transition: var(--transition-spring)
```

### 4.6 Tags / Badges

```
Tag:
  background:    color with 15% opacity
  color:         full color
  border-radius: var(--radius-sm)
  padding:       2px var(--space-2)
  font-size:     var(--text-xs)
  font-weight:   var(--weight-medium)
```

### 4.7 Toast Notifications

```
Position:     bottom-center, above sound player
Width:        max 380px, auto min
Stack:        max 3 toasts, FIFO dismiss
Animation:    slide up + fade in from bottom
Variants:     success (green), error (red), warning (amber), info (blue)
Dismiss:      auto after 4s or on click
border-radius: var(--radius-md)
padding:      var(--space-3) var(--space-5)
```

---

## 5. Iconography

- **Library:** Lucide Icons (consistent stroke weight, 1.5px)
- **Sizes:** 16px (inline), 20px (buttons), 24px (nav/bottom bar)
- **Color:** inherits `currentColor` — always matches text color
- **Hover behavior on icon buttons:** rotate 5 degrees on hover (transform: rotate(5deg))

---

## 6. Micro-Interactions Reference

| Interaction | Behavior |
|-------------|---------|
| Card hover | `box-shadow` adds glow, `background` lightens — 250ms ease |
| Button hover | `scale(1.02)`, brightness up |
| Button click | `scale(0.97)` — 150ms |
| Icon button hover | Icon rotates 5deg |
| Drawer open/close | Spring cubic-bezier translateX — 300ms |
| Modal appear | scale(0.95)+opacity:0 → scale(1)+opacity:1 — spring 300ms |
| Todo complete | Row fades out + slides up — 400ms ease |
| Wallpaper change | Crossfade opacity — 800ms ease |
| Accent color change | All CSS vars transition — 300ms ease |
| Clock tick | `font-variant-numeric: tabular-nums` + no-reflow layout |
| Toast appear | Slide up from bottom + fade in |
| Pomodoro ring | SVG `stroke-dashoffset` animation — linear |

---

## 7. Dark / Light Mode

- Toggle lives in settings and is user-controlled.
- Auto-detect from wallpaper brightness (luminance < 0.35 → dark, ≥ 0.35 → light).
- All color tokens have both dark and light variants.
- Switching mode: apply `data-theme="dark"` or `data-theme="light"` on `<html>`.
- Transition on switch: all color properties transition 300ms.

---

## 8. Responsive Behavior

Startnook is a full-viewport new tab page on desktop. Mobile is not a primary target but the layout should not break.

| Breakpoint | Behavior |
|-----------|---------|
| ≥ 1280px | Full layout as designed |
| 1024–1279px | Drawers reduce to 320px; clock scale reduces |
| < 1024px | Drawers go full-width; bottom bar icons hide labels |

---

## 9. Accessibility Standards

- All interactive elements: `aria-label` or `aria-labelledby`
- Focus ring: `outline: 2px solid var(--color-accent-primary); outline-offset: 2px`
- Color contrast: text on glass panels must meet WCAG AA (4.5:1 minimum)
- Keyboard navigation: full Tab + Enter/Space support on all interactive elements
- Motion: respect `prefers-reduced-motion` — disable spring transitions, use simple fade

---

## 10. Empty State Copy Guide

Empty states must have personality. Never use generic placeholder text.

| Feature | Empty State Message |
|---------|-------------------|
| Todos | "Nothing on your plate. Enjoy the calm while it lasts." |
| Bookmarks | "No bookmarks yet. Your favorite places will live here." |
| Notes | "Blank canvas. Your best ideas start somewhere." |
| Pomodoro log | "No sessions logged. Start your first focus sprint." |
| History | "Browse a little. Your intelligence report will build itself." |
| Search (no results) | "Nothing found — but that's okay. Try a different angle." |
