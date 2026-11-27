# desktop

Interactive browser replica of my CachyOS + Hyprland + Caelestia Quickshell setup.

Intended deployment URL: https://desktop.himanshugunwant.com

## Overview

Instead of a static portfolio site, this application boots into a simulated Wayland compositor and desktop shell modeled on my Arch/CachyOS configuration. The desktop shell, WM, and virtual filesystem run client-side, while an optional lightweight Cloudflare Pages Function (`/api/hyperbeam`) proxies Hyperbeam Cloud Browser sessions with free-tier guardrails.

Key parts of the desktop:

- **Tiling Window Manager**: Binary space partitioning (`dwindle`) tiling solver, floating window move/resize drag handles, fullscreen/maximize modes, tabbed window groups, pinned picture-in-picture windows, workspaces `1–10`, and special scratchpad workspaces (`special`, `sysmon`, `music`).
- **Caelestia Shell**: 60 px rotated-label left status bar with gooey cutout geometry, attached bar popouts, keyboard launcher (`>calc`, `>scheme`, `>variant`, `>wallpaper`), multi-tab dashboard (clock, media transport, simulated telemetry, live Tiruchirappalli weather via Open-Meteo), notification sidebar, utilities drawer, session power menu, area capture picker, OSD overlays, and lock screen.
- **Material 3 Dynamic Theming**: Extracts Material 3 tonal schemes from wallpapers inside a background Web Worker using `@material/material-color-utilities` and updates CSS variables across windows and drawers in real time.
- **Browser Virtual Filesystem & Live Dotfiles**: Seeded home directory backed by `@zenfs/core` + `@zenfs/dom` (IndexedDB with memory fallback), including `~/.config/hypr/variables.lua` and `~/.config/caelestia/shell.json`. Saving edits in Codium triggers a live reload of gaps, rounding, blur, and shell settings.
- **Desktop Applications** (code-split via `React.lazy` with retryable error boundaries):
  - **Kitty**: `xterm.js` terminal emulator running an in-browser Fish-style interpreter with pipelines, redirections, tab completion, `fastfetch`, `hyprctl`, `qalc`, inline sprites, and `neo`, `cava`, `pokedex`, and `kurukuru` overlays.
  - **Projects (Zen Browser)**: Portfolio, GitHub repos, and writing viewer with browser tabs, bookmark persistence, default Hyperbeam Cloud Browser runtime for live browsing (when `HYPERBEAM_API_KEY` is configured), and automatic fallback to local snapshots and sandboxed iframes (`himanshugunwant.com` and `links.himanshugunwant.com`).
  - **Codium**: CodeMirror 6 editor with syntax highlighting (Lua, JSON, Markdown, CSS, JS, HTML) and live Markdown preview.
  - **Thunar**, **btop**, **Qalculate!**, **Music & Cava** (Web Audio synth + spectrum canvas), **Nexus Settings**, and **Keybindings Reference**.
- **Mobile Layout (`< 768px`)**: Swipeable workspace deck, mobile quick-keys strip for Kitty, workspace switcher, and compact bottom capsule dock.

## Tech Stack

- **UI & State**: React 19, TypeScript 7, Zustand 5
- **Browser & Cloud VM**: `@hyperbeam/web` via Cloudflare Pages Functions (`/api/hyperbeam`)
- **Terminal & Editor**: `@xterm/xterm`, `@xterm/addon-fit`, `@xterm/addon-webgl`, CodeMirror 6 (`@codemirror/*`)
- **Filesystem & Math**: `@zenfs/core`, `@zenfs/dom`, `mathjs`, custom safe expression parser (`src/core/calc/safeEval.ts`)
- **Theming & Search**: `@material/material-color-utilities`, `fuzzysort`, `html-to-image`
- **Build & Tooling**: Vite 8, `oxlint`, Vitest 5, Playwright (`chromium`)

## Architecture

```text
├── .github/workflows/ci.yml   # CI workflow (audit, typecheck, lint, unit, build, E2E)
├── functions/
│   └── api/hyperbeam.ts       # Cloudflare Pages Function for Hyperbeam VM sessions & guardrails
├── public/
│   ├── _headers               # Cloudflare Pages security headers, CSP & immutable caching
│   ├── robots.txt
│   └── assets/                # Subsetted .woff2 fonts, sprites, wallpaper video & poster
├── scripts/
│   ├── check-cloudflare.mjs   # Enforces CF Pages file/size limits & bundle budget
│   └── prepare-assets.mjs     # Optional offline font/sprite regeneration helper
├── src/
│   ├── apps/                  # Lazy-loaded desktop applications & retry viewport
│   ├── core/
│   │   ├── calc/              # Safe arithmetic expression parser for Launcher
│   │   ├── config/            # Hyprland Lua & Caelestia JSON dotfile parsers
│   │   ├── data/              # Embedded portfolio, GitHub, and writing fixtures
│   │   ├── services/          # Zustand desktop store (localStorage prefs) & bootstrap
│   │   ├── shell/             # Lexer, globbing, pipeline interpreter & built-ins
│   │   ├── theme/             # Material 3 scheme engine, presets & color Web Worker
│   │   ├── vfs/               # ZenFS initialization, path utils & seed manifest
│   │   └── wm/                # BSP dwindle solver, window rules & WM Zustand store
│   ├── shell/                 # LeftBar, GooeyFrame, WindowFrame, drawers & KeybindManager
│   └── styles/                # Font-face rules & base Material 3 / Hyprland CSS tokens
└── tests/
    ├── e2e/                   # Playwright tests (1920x1080 desktop & 390x844 mobile)
    └── unit/                  # Vitest unit & component tests (jsdom)
```

## Local Development

Requirements: Node.js `>= 20` and `pnpm` (`12.23.0`).

```bash
git clone https://github.com/himanshu-gunwant/desktop.git
cd desktop
pnpm install --frozen-lockfile
pnpm dev
```

Vite starts a local dev server with HMR. Pre-optimized `.woff2` fonts, animated `.webp` sprites, and the 15 FPS `.webm`/`.mp4` wallpaper loop live in `public/assets/`, so no local font or asset generation step is needed to build or run the project.

## Testing & Build Verification

```bash
pnpm typecheck     # TypeScript check (app + functions/)
pnpm lint          # Lint src, functions, tests, and scripts with oxlint
pnpm test:unit     # Unit and component tests (Vitest + jsdom)
pnpm build         # Production static build in dist/
pnpm audit:cf      # Verify Cloudflare Pages limits, headers, and core bundle budget
pnpm test:e2e      # Playwright E2E suite against `vite preview`
```

If Playwright browsers are not installed yet on a fresh machine:

```bash
pnpm exec playwright install chromium
```

## Deployment (Cloudflare Pages)

The project builds into pure static files in `dist/` with `public/_headers` (CSP, clickjacking/MIME protections, immutable `/assets/*` cache) and `public/robots.txt`, omitting `404.html` so Cloudflare Pages routes SPAs directly to `index.html`.

Cloudflare Pages configuration:

- **Framework preset**: None / Vite
- **Build command**: `pnpm build`
- **Build output directory**: `dist`
- **Root directory**: `/`
- **Environment variables**:
  - `NODE_VERSION=22`
  - `HYPERBEAM_API_KEY` *(Secret, optional)* — enables live Hyperbeam Cloud Browser sessions inside Zen Browser; when unset, Zen Browser automatically falls back to sandboxed iframes and local snapshots.
  - `HYPERBEAM_MAX_VMS` *(optional, default `1`, clamped `1–10`)* — max concurrent active Hyperbeam VMs allowed to protect the 10,000 free min/month quota (alongside per-IP `12s` cooldown, `20s` offline / `2m` inactive / `5m` max session timeouts, single-VM tab reuse, and immediate teardown on window close).
- **Custom domain**: `desktop.himanshugunwant.com`

## Third-Party Assets, Attribution & Licensing

The original source code in this repository is licensed under the [MIT License](LICENSE). If you fork or reuse this project, please replace or remove all personal information, profile data, email addresses, domains, and portfolio entries (`src/data/portfolio.json`, `src/data/github.json`, simulated home content, and personal links).

Third-party resources and data sources:

- **Cloud Browser**: Optional live remote browser tabs are powered by [Hyperbeam](https://hyperbeam.com/) (`@hyperbeam/web`) when `HYPERBEAM_API_KEY` is configured.
- **Weather data**: Live weather forecasts are powered by [Open-Meteo](https://open-meteo.com/) (free API, attributed under CC BY 4.0).
- **Fonts**: `Google Sans Flex` and `Material Symbols Rounded` (Apache-2.0), `JetBrainsMono Nerd Font` (OFL-1.1).
- **Shell layout & mark**: Caelestia shell design patterns and `public/assets/logo.svg` follow upstream Caelestia dotfiles (GPL-3.0).
- **Artwork & sprites**: Animated Pokémon sprites (`public/assets/sprites/*.webp`), wallpaper assets (`public/assets/wallpaper/*`), and `public/assets/kurukuru.webp` include third-party/fan-made character artwork included solely for personal portfolio showcase.

If you found this project useful or used it as inspiration, a star on the repository is appreciated.
