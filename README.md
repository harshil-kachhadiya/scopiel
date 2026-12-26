# Startnook

> Your personal command center — a Chrome Extension that replaces the new tab page with a beautiful, focused workspace.

![Startnook](public/icons/icon128.png)

---

## Features

| Feature | Description |
|---------|-------------|
| 🕐 Live Clock | Large centered clock with smooth transitions, date and time-based greeting |
| 🌤 Weather | Real-time weather via Open-Meteo (no API key) with auto geolocation |
| 🖼 Wallpaper Engine | 57 hand-picked photos (dark and light), 12 offline gradients + your own uploads. Auto-extracts accent color |
| 🌙 Dark / Light Mode | Automatic from wallpaper brightness or manual toggle |
| 🔖 Smart Bookmarks | Favicon grid with fuzzy search (Fuse.js), pin, drag-to-reorder |
| ✅ Todo List | Tags, subtasks, drag priority, auto-sync to Supabase |
| ⏱ Pomodoro | SVG progress ring, 25/5/15 cycles, desktop notifications |
| 📝 Quick Notes | Markdown-aware, auto-save every 2s, export .txt |
| 🎵 Ambient Sound | 5 Web Audio presets: Rain, Forest, Café, Lo-Fi, White Noise |
| 📊 History Intelligence | 7-day chart, top 5 sites, revisit suggestions |
| 🎯 Focus Mode | Hides all UI, shows clock + quote. `F` key toggle |
| 🔐 Auth | Google OAuth or Email OTP via Supabase |
| 💎 Premium | One admin switch, off by default: everything is free. On: free trial, then a plan via Razorpay |
| 👑 Admin Panel | Full dashboard: users, subscriptions, payments, error logs |

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Extension | Chrome Manifest V3 |
| Build | Vite 5 + vite-plugin-web-extension |
| Language | TypeScript 5 (strict) |
| Backend | Supabase (PostgreSQL + Auth + Edge Functions) |
| Cache | Chrome localStorage + IndexedDB |
| Auth | Supabase Google OAuth + Email OTP (PKCE) |
| Payment | Razorpay + PayPal + UPI |
| Audio | Web Audio API (synthesized, no files) |
| Search | Fuse.js fuzzy search |
| Design | Dark Glass Morphism + CSS custom properties |

---

## Project Structure

```
scopiel/
├── src/
│   ├── admin/              # Admin panel (separate extension page)
│   ├── background/         # Service worker (MV3)
│   ├── components/         # Reusable UI components
│   ├── lib/                # Supabase client, db helper
│   ├── modules/            # Feature modules (auth, todo, sound, etc.)
│   ├── newtab/             # New Tab page entry point
│   ├── pages/admin/        # Admin dashboard pages
│   ├── styles/             # Design tokens, base, layout, components CSS
│   ├── types/              # TypeScript types
│   └── utils/              # Logger, ErrorHandler, Toast, EventBus, etc.
├── supabase/
│   └── functions/          # Edge Functions (custom-email, create-order, webhooks)
├── docs/
│   ├── schema/             # All Supabase SQL (tables, RLS, triggers, indexes)
│   └── ...                 # SRS, Sprint plan, UI/UX guide, RTM, etc.
├── public/icons/       # Extension icons (generated via scripts/)
├── scripts/
│   └── generate-icons.mjs  # PNG icon generator from icon.svg
├── manifest.json
├── vite.config.ts
└── what_i_do.md            # Manual setup checklist
```

---

## Developer Setup

### Prerequisites
- Node.js 20+
- Chrome browser (Developer Mode)
- Supabase account (free tier works)

### 1. Clone & Install

```bash
git clone https://github.com/harshil-kachhadiya/scopiel.git
cd scopiel
npm install
```

### 2. Environment Variables

```bash
cp .env.example .env
# Fill in your values — see .env.example for all keys and where to find them
```

**Required for basic functionality:**
```
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=eyJ...
VITE_ADMIN_EMAIL=your@email.com
```

### 3. Supabase Setup

Run SQL files from `docs/schema/` in this order:
```
1. docs/schema/01_tables.sql
2. docs/schema/02_rls_policies.sql
3. docs/schema/03_triggers_functions.sql
4. docs/schema/04_indexes.sql
```

Deploy Edge Functions from `supabase/functions/`:
- `custom-email` — branded OTP emails via Nodemailer
- `default-otp-signin` — bypass OTP for testing
- `create-order` — Razorpay payment link creation
- `razorpay-webhook` — payment confirmation

See `docs/schema/06_edge_functions.md` for full setup.

### 4. Build

```bash
# Development (watch mode)
npm run dev

# Production build
NODE_ENV=production npm run build

# TypeScript check
npm run type-check

# Regenerate icons (after changing public/icons/icon.svg)
node scripts/generate-icons.mjs && npm run build
```

### 5. Load in Chrome

```
1. chrome://extensions
2. Enable "Developer mode" (top right)
3. "Load unpacked" → select the dist/ folder
4. Open a new tab → Startnook loads
```

---

## Admin Panel

1. Sign in with the email matching `VITE_ADMIN_EMAIL`
2. Run in Supabase SQL Editor: `UPDATE public.users SET is_admin = true WHERE email = 'your@email.com';`
3. Click your avatar → **Admin Panel ↗**

---

## Keyboard Shortcuts

| Key | Action |
|-----|--------|
| `/` | Open bookmark search |
| `F` | Toggle focus mode |
| `N` | Open/close notes |
| `T` | Open/close tasks |
| `H` | Open/close history |
| `M` | Toggle sound mute |
| `P` | Start/pause Pomodoro |
| `Esc` | Close any open panel |

---

## Database Schema

See `docs/schema/` for complete SQL:

| File | Contents |
|------|---------|
| `01_tables.sql` | 9 tables with soft delete |
| `02_rls_policies.sql` | Per-operation RLS policies |
| `03_triggers_functions.sql` | Auto-triggers + admin functions |
| `04_indexes.sql` | Partial indexes on deleted_at IS NULL |
| `05_migrations.sql` | For upgrading existing projects |
| `06_edge_functions.md` | Edge function docs + deployment |

---

## Soft Delete

All user data uses soft delete (`deleted_at` timestamp). Nothing is permanently deleted until admin purges:

```sql
SELECT public.purge_soft_deleted('todos', 30);  -- purge todos deleted >30 days ago
```

---

## Pricing

Startnook is free. The admin can switch Premium on (Admin panel → Settings); then new accounts get a free trial and choose a monthly or yearly plan, at the prices set there. See `docs/ADMIN.md`.

Admin email (`VITE_ADMIN_EMAIL`) always has full access with no paywall.

---

## License

Private — All rights reserved © 2026 Harshil Kachhadiya
