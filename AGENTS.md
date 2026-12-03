# AGENTS.md

Guidance for AI coding agents working in the **Lowpass** repository.

## Project Overview

**Lowpass** is a **Next.js 15 (App Router) + React 19 + TypeScript + Tailwind CSS v4** dashboard that turns scored articles from a **Newscope** backend (fed by native RSS + **RSSHub**) into curated daily AI & SDLC briefings, interactive deep dives, and LLM-compressed preference profiles powered by the **Google Gemini API** (`@google/genai`).

It has no external database. All local state is persisted as JSON files under `DATA_DIR` (`./data` locally, `/app/data` in Docker).

## Commands

```bash
npm install          # Install dependencies
npm run dev          # Start Next.js dev server on http://localhost:3000
npm run lint         # Run Next.js ESLint checks
npx tsc --noEmit     # Type-check TypeScript without emitting files
npm run build        # Production standalone build (.next/standalone)
npm run start        # Run production server (uses $PORT or 3000, binds 0.0.0.0)
```

> **Note:** `next.config.ts` sets `output: "standalone"`. Production containers run `node server.js` (see `Dockerfile`).

## Architecture & Railway Deployment

In production on **Railway**, this app runs as a Dockerized service alongside a separate **Newscope** service inside the same Railway project, communicating over **Railway Private Networking**:

1. **Dashboard -> Newscope & RSSHub**:
   - Controlled by `NEWSCOPE_URL` (defaults to `http://newscope.railway.internal:8080`) and optional `RSSHUB_URL` (e.g. `http://rsshub.railway.internal:1200`).
   - `src/lib/newscope.ts` fetches Newscope's HTML pages (`/articles`, `/search`, `/feeds`, `/preferences`) and parses them with `cheerio`, as well as calling Newscope's JSON/form endpoints (`/api/v1/feedback/...`, `/api/v1/articles/.../extract`, `/feeds`, `/preferences`).
   - `src/lib/rsshub.ts` queries the internal RSSHub instance for Radar auto-discovery (`/api/radar/rules/<domain>`) and the searchable RSSHub catalog (`/api/namespace`).
2. **Persistent Storage (Railway Volume)**:
   - `Dockerfile` sets `ENV DATA_DIR=/app/data`.
   - Mount a Railway Volume at `/app/data` so briefings, deep dives, settings, feedback cache, bookmarks, read state, and push subscriptions survive redeploys.
   - Without a volume, all generated briefings and local settings are lost on every redeploy.
3. **Healthcheck & Auto-Briefing**:
   - Healthcheck endpoint: `GET /api/health` (unauthenticated, returns `{ status: "ok", time }`).
   - `src/instrumentation.ts` runs on Node.js startup (`NEXT_RUNTIME === "nodejs"`) and checks every 15 minutes whether `currentHour >= AUTO_BRIEFING_HOUR` (default `7` in `TZ`, default `Europe/Berlin`) and today's briefing is missing.
   - Alternatively, external cron can trigger `POST /api/briefing` with `Authorization: Bearer <CRON_SECRET>`.

## Codebase Map

| Path | Responsibility |
| --- | --- |
| `src/app/page.tsx` | Server entry point; checks `isAuthenticated()` and renders `LoginGate` or `BriefingApp`. |
| `src/app/layout.tsx` | Root layout (`lang="de"`), dark/light `color-scheme` bootstrap script. |
| `src/instrumentation.ts` | Background 15-minute interval scheduler for daily auto-briefing generation. |
| `src/components/BriefingApp.tsx` | Main client UI (Daily Briefing with Hero #1 Signal, Feed, Merklisten, Setup). |
| `src/components/BookmarkButton.tsx` | Popover for assigning articles to thematic bookmark lists and creating new lists inline. |
| `src/components/PushSettingsCard.tsx` | PWA Service Worker + Web Push subscription controls (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` optional; auto-generated in `DATA_DIR/vapid.json`). |
| `src/components/DeepDivePanel.tsx` | Slide-over / panel for structured article deep dives. |
| `src/components/IngestModal.tsx` | URL ingest modal: RSS & RSSHub discovery, Newscope profile & briefing style refinement. |
| `src/components/ProfileEditor.tsx` | Read-only structured Strongly Prefers / Strongly Avoids view with LLM-driven refinement & compression (`/api/profile/refine`) for Newscope's 1000-byte UTF-8 profile limit. |
| `src/components/RssHubCatalogModal.tsx` | Searchable RSSHub catalog modal with category filters and inline route parameter configuration. |
| `src/components/LoginGate.tsx` | Password gate rendered when `DASHBOARD_PASSWORD` is configured. |
| `src/lib/store.ts` | Atomic JSON file persistence (`briefings/`, `deep-dives/`, `settings.json`, `feedback.json`, `bookmarks.json`, `read.json`, `push-subscriptions.json`, `vapid.json`). |
| `src/lib/push.ts` | Web Push (VAPID) notification helper triggered after daily briefing generation. |
| `src/lib/newscope.ts` | Client + `cheerio` HTML scraper for Newscope articles, feeds, preferences, and feedback. |
| `src/lib/clustering.ts` | Semantic pre-briefing Cross-Source Story Clustering (many-to-one) and multi-topic roundup/digest splitting (one-to-many). |
| `src/lib/gemini.ts` | `@google/genai` client, daily briefing prompt/generation, and deep dive generation. |
| `src/lib/discover.ts` | Article metadata extraction, RSS/Atom & RSSHub Radar auto-discovery, and Gemini profile/style refinement. |
| `src/lib/rsshub.ts` | Self-hosted RSSHub Radar route matcher and cached catalog search (`RSSHUB_URL`, `RSSHUB_ACCESS_KEY`). |
| `src/lib/profile.ts` | Parser and serializer between Newscope's plaintext preference summary and structured Prefers/Avoids lists. |
| `src/lib/auth.ts` | Optional HMAC-SHA256 cookie auth (`briefing_session`) backed by `DASHBOARD_PASSWORD`. |
| `src/lib/types.ts` | Shared TypeScript interfaces across client, server, and store. |

## Conventions & Guardrails

- **Authentication on API routes:** Every route in `src/app/api/**` (except `/api/health` and `/api/auth`) must verify `await isAuthenticated()`. `POST /api/briefing` also accepts `Authorization: Bearer <CRON_SECRET>`.
- **Atomic writes in `store.ts`:** Always write to `<file>.tmp` and `fs.renameSync` to prevent partial/corrupted JSON files. Keep `DATA_DIR` configurable via `process.env.DATA_DIR`.
- **Newscope HTML selectors:** `src/lib/newscope.ts` depends on Newscope's DOM structure (e.g., `article.article-card`, `.article-header h3 a`, `button[hx-post*="/api/v1/feedback/"]`). Do not alter these selectors unless Newscope's markup changed.
- **Gemini responses:** Prompts request JSON; always parse via `stripJsonFences()` from `src/lib/gemini.ts`. The API key can be provided via `GEMINI_API_KEY` or `LLM_API_KEY`.
- **Environment variables:** If you add or rename an env var, update `.env.example`, `README.md`, and this `AGENTS.md`.
- **Do not commit runtime data:** `data/`, `.env`, `.env.local`, `.next/`, and `node_modules/` are gitignored.
