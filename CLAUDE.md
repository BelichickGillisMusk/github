# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Multi-property web platform deployed on **Cloudflare Workers**, plus a standalone React security app. All workers share Cloudflare account ID `bafa242dd95d3fdce72540d20accd0a2`.

## Hard rule: one URL → one worker

Never attach the same hostname to two Workers. Canonical inventory: **`sites/WORKER_URL_MAP.md`**.

Known past conflict: legacy worker `cleantruckcheckstockton` and generated `cleantruckcheck-stockton` both claimed `cleantruckcheckstockton.com`. The legacy folder is gone; only the generated site is valid. Do not recreate `workers/cleantruckcheckstockton/`.

## Architecture

```
sites/                         # Brochure / CARB / law sites (single source of truth)
├── sites.json                 # Edit phones, colors, prices, domains HERE
├── templates/                 # carb.html, law.html, …
├── build.mjs                  # → sites/dist/<id>/{worker.js, wrangler.toml, …}
└── WORKER_URL_MAP.md          # Canonical URL ↔ worker inventory

workers/
├── silverbackai/              # Marketing homepage → silverbackai.agency
├── silverbackai-toolkit/      # AI tools catalog → toolkit.silverbackai.agency
├── security-silverbackai/     # Security dashboard → security.silverbackai.agency
├── portfolio-showcase/        # 3-tile mosaic → showcase.silverbackai.agency
│                              #   also serves rent-roll.html at /rent-ruby
├── norcalcarbmobile/          # NorCal CARB Mobile (preview on workers.dev;
│                              #   custom domain routes commented until cutover)
└── silverback-ai-studio/      # Full React + Express security app (NOT a CF Worker)
```

**Generated Cloudflare Workers** (from `sites/`): one worker per `sites.json` entry — e.g. `cleantruckcheck-stockton`, `chigbulaws`, `mobilecarbsmoketest`. Deployed by `.github/workflows/deploy-sites.yml`.

**Hand-written Cloudflare Workers** (`silverbackai`, `silverbackai-toolkit`, `security-silverbackai`, `portfolio-showcase`, `norcalcarbmobile`): Single `worker.js` + `wrangler.toml`, each with its own path-scoped GitHub Actions deploy workflow.

**silverback-ai-studio**: React 19 + Express + WebSocket app deployed to Google Cloud Run via AI Studio. Uses Firebase Firestore for event storage, Google Gemini API for AI analysis, and Google Sign-In for auth. Monitors 3875 Ruby St, Oakland.

## Deployment

All Cloudflare Worker deploys use GitHub Actions with `cloudflare/wrangler-action@v3`. Workflows are in `.github/workflows/` and trigger on pushes to `main`/`master` scoped by path (e.g., `workers/silverbackai/**` or `sites/**`). Requires `CLOUDFLARE_API_TOKEN` secret.

Custom domain routing for agency workers is in each `wrangler.toml` via `routes`. Brochure-site custom domains are usually attached once in the Cloudflare dashboard (generated `[[routes]]` stay commented until DNS is ready).

To manually deploy:

```bash
# Brochure site
cd sites/dist/<site-id> && npx wrangler deploy

# Agency worker
cd workers/<worker-name> && npx wrangler deploy
```

## Silverback AI Studio Commands

```bash
cd workers/silverback-ai-studio
npm install
npm run dev      # Start dev server (Express + Vite, port 3000)
npm run build    # Production build via Vite
npm run lint     # TypeScript type check (tsc --noEmit)
```

## Key Patterns

- Brochure content: edit `sites/sites.json` only, then `node sites/build.mjs` — never hand-edit `sites/dist/` or a live worker in the dashboard
- Hand-written workers return full HTML as template literals inside `fetch()` — CSS inlined
- Dark theme with purple accents (`#8b5cf6`) is the brand standard across agency sites
- The `portfolio-showcase` worker bundles its local `rent-roll.html` via wrangler `[[rules]] type = "Text"` and serves it at `/rent-ruby`
- The security-silverbackai worker has `/api/health` and `/api/status` JSON endpoints
- Firebase admin is hardcoded to `bryan@norcalcarbmobile.com` in studio app
- Firestore rules enforce auth and role-based access (admin vs viewer)
