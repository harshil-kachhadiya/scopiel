# Startnook

> Every new tab becomes a calm home page: clock, search, favourite sites, notes and a focus timer, on wallpapers you choose. A Chrome extension.

![Startnook](public/icons/icon128.png)

[Chrome Web Store](https://chromewebstore.google.com/detail/oacblkmnpkpfkpnceieoajibabgookip) · [Website](https://startnook.extention.in) · [Support](https://startnook.extention.in/support.html)

> **Startnook was called SCOPIEL until version 1.76.** Same extension, same account, new name and icon. See [The name](#the-name).

---

## Features

| Feature | Description |
|---------|-------------|
| 🕐 Clock and greeting | Large clock with date, a greeting that fits the time of day, and up to two world clocks |
| 🌤 Weather | Open-Meteo (no API key); location is used only after you allow it |
| 🔍 Search | Uses Chrome's own default search engine; other engines can be picked |
| 🔗 Shortcuts | Real site icons, drag to reorder, groups like phone folders |
| 📝 Notes | Markdown that looks finished while you type, folders, `.md` export, optional expiry |
| 📌 Sticky cards | Pin up to six notes to the home screen |
| ⏱ Pomodoro | 25/5/15 by default and adjustable, with a pop-up, a sound or both |
| ⌨️ Command palette | `Ctrl` + `K`: open anything, find a bookmark, start a timer |
| 🖼 Wallpapers | 88 hand-picked photos in dark and light, your own pictures, or a fresh one every day |
| 🌙 Dark / light | Follows the wallpaper, or set it yourself |
| 🔖 Bookmarks and history | Optional: bookmark search, top and recent sites of the last 7 days, read on your device only |
| 🎯 Focus mode | Hides everything but the clock and a quote |
| ☁️ Sync and backup | Follows your account across computers, plus backup to a file |
| 🔐 Sign-in | Google or an email code, through Supabase |
| 💎 Premium | One admin switch, off by default: everything is free |
| 👑 Admin panel | Overview, users, payments, free access and settings |

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Extension | Chrome Manifest V3 (Chrome 120 or newer) |
| Build | Vite 5 + vite-plugin-web-extension |
| Language | TypeScript 5 (strict), no UI framework |
| Backend | Supabase (PostgreSQL, Auth, Edge Functions) |
| Local storage | localStorage + IndexedDB |
| Payment | Razorpay (used only when Premium is on) |
| Search in the palette | Fuse.js |
| Icons and fonts | Lucide, Inter, Manrope |

---

## Project Structure

```
startnook/
├── src/
│   ├── admin/              # Admin panel (separate extension page)
│   ├── background/         # Service worker
│   ├── components/         # UI components
│   ├── lib/                # Supabase client, database helper
│   ├── modules/            # Features (auth, notes, sync, wallpaper...)
│   ├── newtab/             # New tab page
│   ├── offscreen/          # Hidden page that plays the timer sound
│   ├── styles/             # Design tokens and CSS
│   ├── types/              # TypeScript types
│   └── utils/              # Logger, events, storage, toasts...
├── public/                 # Icons and early boot scripts
├── supabase/functions/     # Edge Functions
├── docs/                   # Admin guide, database SQL, planning documents
├── store/                  # Chrome Web Store texts, pictures and publishing guide
├── website/                # Public website (static)
├── scripts/                # Icon generator
├── manifest.json
├── vite.config.ts
└── what_i_do.md            # Manual setup checklist
```

---

## Developer Setup

You need Node.js 20+, Chrome and a Supabase project (the free tier works).

### 1. Clone and install

```bash
git clone https://github.com/harshil-kachhadiya/startnook.git
cd startnook
npm install
```

### 2. Environment variables

```bash
cp .env.example .env
```

The extension needs these two; `.env.example` explains the others:

```
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=eyJ...
```

### 3. Supabase

For a **new** project, run these files from `docs/schema/` in the SQL editor, in this order:

```
00_fresh_start.sql          deletes existing Startnook tables first!
08_billing_admin.sql
09_rate_limits.sql
10_notes_sync_renewal.sql
11_premium_switch.sql
12_last_used.sql
```

Sign-in, secrets and Edge Functions are described step by step in [docs/ADMIN.md](docs/ADMIN.md). For an existing database, read [docs/schema/README.md](docs/schema/README.md) first.

### 4. Build

| Command | What it does |
|---------|--------------|
| `npm run build` | Builds the extension into `dist/` |
| `npm run dev` | Builds again after every change |
| `npm run type-check` | Checks the types |
| `node scripts/generate-icons.mjs` | Makes the icon PNGs from `public/icons/icon.svg` |

### 5. Load in Chrome

1. Open `chrome://extensions` and switch on **Developer mode**.
2. **Load unpacked** → choose the `dist/` folder.
3. Open a new tab.

---

## Keyboard Shortcuts

| Key | Action |
|-----|--------|
| `Ctrl` + `K` | Command palette |
| `N` | Notes |
| `R` | Pomodoro timer |
| `P` | Start or pause the timer |
| `H` | Browsing history |
| `/` | Search bookmarks |
| `F` | Focus mode |
| `Ctrl` + `,` | Settings |
| `?` or `Ctrl` + `.` | Full list of shortcuts |
| `Esc` | Close what is open |

---

## Admin Panel

Sign in to Startnook once, then run this in the Supabase SQL editor with your own email:

```sql
update public.users set is_admin = true where email = 'you@example.com';
```

Then click your avatar → **Admin panel**. The full guide, including the Premium switch, is [docs/ADMIN.md](docs/ADMIN.md).

---

## Publishing

- **Extension:** [store/README.md](store/README.md) covers the package, the store form and updates.
- **Website:** a push to `main` publishes `website/`.

---

## The name

The visible name, the package and the repository are Startnook. `scopiel` remains in a few places on purpose:

- **Storage keys** (`scopiel_…`), the local database and the marker in backup files: renaming them would empty people's notes and settings or make old backups unreadable.
- **Internal event and CSS names**, which nobody sees.
- **The old web address** `scopiel.extention.in`: it must stay online, because installed versions up to 1.93 open pages and load videos from it. The address is `startnook.extention.in` since 1.94.

More in [store/README.md](store/README.md#the-name).

---

## License

Private — All rights reserved © 2026 Harshil Kachhadiya
