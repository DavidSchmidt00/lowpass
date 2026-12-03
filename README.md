<div align="center">

# Lowpass

**Cut the high-frequency hype. Keep the signal.**

A calm, self-hosted AI briefing filter built on **RSSHub**, **Newscope**, and **Google Gemini** — turning dozens of noisy engineering blogs, changelogs, and non-RSS sites into one crisp morning briefing.

![Next.js 15](https://img.shields.io/badge/Next.js-15-black?style=flat-square&logo=next.js)
![React 19](https://img.shields.io/badge/React-19-149eca?style=flat-square&logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?style=flat-square&logo=typescript&logoColor=white)
![Tailwind CSS v4](https://img.shields.io/badge/Tailwind_CSS-v4-06b6d4?style=flat-square&logo=tailwindcss&logoColor=white)
![Google Gemini](https://img.shields.io/badge/Google_Gemini-API-4285f4?style=flat-square&logo=google)
![Docker](https://img.shields.io/badge/Docker-Standalone-2496ed?style=flat-square&logo=docker&logoColor=white)

</div>

---

## Why Lowpass?

Most self-hosted RSS stacks stop at chronological lists (Miniflux, FreshRSS), while cloud AI readers lock your prompts, scoring logic, and reading habits behind a third-party SaaS.

**Lowpass** acts as a calm low-pass filter for your tech feeds — separating the stack into **three clean, self-hosted layers**:

1. **[RSSHub](https://github.com/DIYgod/RSSHub)** — Turns websites without native RSS feeds (e.g., Anthropic Engineering, Claude Resources, Uber AI) into clean RSS feeds over your private network.
2. **[Newscope](https://github.com/umputun/newscope)** — Polls all native & RSSHub feeds, extracts full article content, scores every item (`0–10`) against your preference profile, and learns from your `↑`/`↓` feedback.
3. **Lowpass** — Your editorial desk: synthesizes dynamic daily briefings and full-text deep dives with Gemini, lets you browse & subscribe to your RSSHub catalog in-app, and manages your Newscope profile via natural-language LLM refinement.

---

## Architecture

```mermaid
flowchart LR
  User["Browser / PWA\n(Web Push + Mobile)"] -->|HTTPS| App["Lowpass\n(Next.js 15 Standalone)"]
  App -->|"@google/genai"| Gemini["Google Gemini API"]
  App -->|"Atomic JSON Store\n(/app/data)"| Vol[("Persistent Volume")]
  App <-->|"Private Network\nNEWSCOPE_URL"| NS["Newscope\n(Scoring & Feeds)"]
  App <-->|"Private Network\nRSSHUB_URL\n(Catalog & Radar)"| Hub["RSSHub\n(diygod/rsshub)"]
  NS -->|"Polls RSSHub Routes\nhttp://rsshub.railway.internal:1200/..."| Hub
```

*No external database required.* All Lowpass state (briefings, deep dives, settings, bookmarks, read state, push subscriptions) is stored as atomic JSON files under `DATA_DIR`.

---

## Key Features

- **Dynamic Daily Briefings** — Synthesizes top-scored articles into a sober, zero-fluff executive lead, a highlighted **#1 Signal**, and categorized signals (*Models & APIs*, *AI Coding & Tools*, *SDLC & Workflows*, *Engineering*). Signal count scales dynamically with actual news density (2–4 on quiet days, up to 8 on major release days — no filler).
- **Cross-Source Story Clustering & Roundup Splitting** — Semantically clusters candidate articles *before* briefing generation: multiple feeds covering the same release/event are merged into **one condensed signal** with clickable source links and angle tags (e.g. official blog, engineering analysis, HN discussion), while multi-topic newsletters/digests (e.g. *Latent Space* roundups) are split into separate, single-topic signals.
- **Briefing Style Profile** — Dedicated style configuration (`briefingStyle`) controlling tone, technical depth, and density independently from Newscope's topic scoring.
- **Structured Deep Dives** — One-click, cached deep-dive analyses (core idea, SDLC impact, trade-offs, key takeaways) generated from full extracted article text — synthesizing complementary clustered sources and honoring focused topic scopes.
- **LLM-Driven Preference Profile** — Displays your Newscope profile as clean **Strongly Prefers** / **Strongly Avoids** cards with a live UTF-8 byte counter (`X / 1000 Bytes`). Refine it via natural-language instructions or click **Compress** to losslessly condense it within Newscope's 1,000-byte API limit — with a before/after preview before syncing.
- **Built-In RSSHub Catalog & Auto-Discovery** — Browse and search your self-hosted RSSHub instance (`/api/namespace`) directly inside **Setup → Quellen**, filter by category, configure dynamic route parameters inline, and subscribe in one click. Pasting any article URL in **Ingest (`⌘K`)** automatically checks native RSS/Atom feeds and RSSHub Radar (including `403` and locale-prefix fallbacks).
- **Source Health & Duplicate Warnings** — Per-feed status badges, manual fetch triggers, and automatic duplicate feed warnings.
- **PWA, Web Push & URL-Synced Tabs** — Installable mobile/desktop PWA with scheduled morning push notifications (auto-generated VAPID keys), thematic bookmark lists, read-state tracking, URL-synced tabs (`?tab=briefing|feed|saved|setup`), and optional HMAC-SHA256 password protection.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **App Framework** | Next.js 15 (App Router, `output: "standalone"`), React 19, TypeScript |
| **Styling & Icons** | Tailwind CSS v4, `lucide-react` |
| **AI Generation** | `@google/genai` (default: `gemini-4-hydrogen`) |
| **Feed & HTML Parsing** | `cheerio`, Newscope REST/HTML integration, RSSHub Radar & Catalog API |
| **Notifications** | Service Worker + `web-push` (VAPID) |
| **Persistence** | Atomic file-based JSON store (`DATA_DIR`) |

---

## Quick Start (Local Development)

### Prerequisites

- **Node.js 22+**
- A running **[Newscope](https://github.com/umputun/newscope)** instance (local or tunneled)
- *(Recommended)* A running **[RSSHub](https://github.com/DIYgod/RSSHub)** instance (`docker run -p 1200:1200 diygod/rsshub`)
- A **Google Gemini API key**

### Setup

1. Clone the repository and install dependencies:
   ```bash
   git clone https://github.com/DavidSchmidt00/lowpass.git
   cd lowpass
   npm install
   ```

2. Create `.env.local` from `.env.example`:
   ```bash
   cp .env.example .env.local
   ```
   Set at minimum `GEMINI_API_KEY`, `NEWSCOPE_URL` (e.g., `http://localhost:8080`), and optionally `RSSHUB_URL` (e.g., `http://localhost:1200`).

3. Start the development server:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

### Scripts

```bash
npm run dev          # Start Next.js dev server on http://localhost:3000
npm run lint         # Run ESLint
npx tsc --noEmit     # Type-check TypeScript
npm run build        # Build standalone production bundle (.next/standalone)
npm run start        # Start production server
```

---

## Railway Deployment (Recommended 3-Service Stack)

This repository ships with a multi-stage [`Dockerfile`](Dockerfile) configured for Next.js `standalone` output and **Railway Private Networking**.

Deploy all three services inside the **same Railway project** — only `lowpass` needs a public domain; `newscope` and `rsshub` stay completely private:

### 1. `rsshub` Service (Internal Only)
- **Source:** Docker Image `diygod/rsshub`
- **Public Networking:** Disabled (reachable internally at `http://rsshub.railway.internal:1200`)
- **Environment Variables:**
  ```env
  PORT=1200
  CACHE_TYPE=memory
  CACHE_EXPIRE=1800
  ```

### 2. `newscope` Service (Internal Only)
- **Source:** Docker Image `umputun/newscope:latest`
- **Public Networking:** Disabled (reachable internally at `http://newscope.railway.internal:8080`)
- Configure your `config.yml`, persistent volume, and LLM key per the [Newscope docs](https://github.com/umputun/newscope).

### 3. `lowpass` Service (Public HTTPS)
- **Source:** This GitHub repository (`Dockerfile`)
- **Persistent Volume:** Mount a Railway Volume at `/app/data` (matches `ENV DATA_DIR=/app/data` in the Dockerfile so briefings, deep dives, settings, bookmarks, and push subscriptions survive redeploys).
- **Healthcheck Path:** `/api/health`
- **Environment Variables:**
  ```env
  GEMINI_API_KEY=your-gemini-api-key
  NEWSCOPE_URL=http://newscope.railway.internal:8080
  RSSHUB_URL=http://rsshub.railway.internal:1200
  DASHBOARD_PASSWORD=choose-a-strong-password
  TZ=Europe/Berlin
  ```

### Auto-Briefing Schedule
- **Built-in Scheduler:** `src/instrumentation.ts` checks every 15 minutes and generates today's briefing automatically once the local clock reaches `AUTO_BRIEFING_HOUR` (default `07:00` in `TZ`), then sends PWA Web Push notifications to subscribed devices.
- **External Cron (optional):** Set `CRON_SECRET` and call `POST /api/briefing` with `Authorization: Bearer <CRON_SECRET>`.

---

## Environment Variables

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | Yes* | — | Google Gemini API key (*or `LLM_API_KEY`). |
| `BRIEFING_MODEL` | No | `gemini-4-hydrogen` | Gemini model ID for briefings, deep dives, ingest, and profile refinement. |
| `NEWSCOPE_URL` | No | `http://newscope.railway.internal:8080` | Base URL of the Newscope backend. |
| `RSSHUB_URL` | No | — | Self-hosted RSSHub base URL (e.g. `http://rsshub.railway.internal:1200`) for Radar auto-discovery and the in-app catalog. |
| `RSSHUB_ACCESS_KEY` | No | — | Optional RSSHub `ACCESS_KEY` appended as `?key=...` when RSSHub auth is enabled. |
| `DATA_DIR` | No | `./data` (Docker: `/app/data`) | Directory for persistent atomic JSON storage. |
| `DASHBOARD_PASSWORD` | No | — | Enables HMAC-SHA256 `httpOnly` cookie login gate when set. |
| `CRON_SECRET` | No | — | Bearer token allowing external cron jobs to trigger `POST /api/briefing`. |
| `AUTO_BRIEFING_HOUR` | No | `7` | Hour (`0`–`23` in `TZ`) for automatic daily briefing generation (`-1` disables). |
| `TZ` | No | `Europe/Berlin` | Timezone for briefing dates and scheduler. |
| `VAPID_PUBLIC_KEY` | No | auto-generated | Optional Web Push VAPID public key (auto-generated in `DATA_DIR/vapid.json`). |
| `VAPID_PRIVATE_KEY` | No | auto-generated | Optional Web Push VAPID private key. |
| `VAPID_SUBJECT` | No | `mailto:briefing@localhost` | Optional `mailto:` or URL subject for Web Push headers. |
| `PORT` | No | `3000` | HTTP server port in production. |

---

## API Overview

| Endpoint | Methods | Auth | Purpose |
| --- | --- | --- | --- |
| `/api/health` | `GET` | Public | Healthcheck (`{ status: "ok", time }`) |
| `/api/auth` | `POST`, `DELETE` | Public | Login / logout session cookie |
| `/api/briefing` | `GET`, `POST` | Session / `CRON_SECRET` | Fetch or generate daily briefing |
| `/api/deep-dive` | `POST` | Session | Generate or return cached deep dive |
| `/api/articles` | `GET` | Session | Query & filter scored articles from Newscope |
| `/api/feedback` | `POST` | Session | Forward `↑`/`↓` feedback to Newscope |
| `/api/setup` | `GET`, `PUT`, `POST`, `PATCH`, `DELETE` | Session | Manage settings, style profile, Newscope profile & feeds |
| `/api/profile/refine` | `POST` | Session | LLM-driven refinement & UTF-8-byte compression of the Newscope profile |
| `/api/ingest` | `POST`, `PUT` | Session | URL ingest, native RSS / RSSHub Radar discovery, profile & style proposals |
| `/api/rsshub/catalog` | `GET` | Session | Cached search & category filter over your RSSHub instance's `/api/namespace` |
| `/api/bookmarks` | `GET`, `POST`, `PUT`, `DELETE` | Session | Manage thematic bookmark lists and saved articles |
| `/api/read` | `POST` | Session | Persist read state across sessions |
| `/api/push` | `GET`, `POST`, `DELETE` | Session | Manage Web Push VAPID subscriptions and test notifications |

---

## Project Structure

```text
.
├── Dockerfile                          # Multi-stage Node 22 standalone container
├── AGENTS.md                           # Architecture & guardrails for AI coding agents
├── .env.example                        # Environment variable template
└── src/
    ├── instrumentation.ts              # Built-in 15-min auto-briefing scheduler
    ├── app/
    │   ├── page.tsx                    # Server entry (auth gate + URL tab routing)
    │   └── api/                        # Authenticated Next.js Route Handlers
    ├── components/
    │   ├── BriefingApp.tsx             # Main dashboard (Briefing, Feed, Merklisten, Setup)
    │   ├── ProfileEditor.tsx           # Read-only structured profile + LLM refine/compress UI
    │   ├── RssHubCatalogModal.tsx      # Searchable RSSHub catalog with parameter builder
    │   ├── IngestModal.tsx             # URL ingest: RSS/RSSHub discovery + profile/style proposals
    │   ├── DeepDivePanel.tsx           # Slide-over structured article deep dives
    │   ├── BookmarkButton.tsx          # Thematic bookmark list popover
    │   ├── PushSettingsCard.tsx        # PWA install & Web Push subscription controls
    │   └── LoginGate.tsx               # Optional password gate
    └── lib/
        ├── clustering.ts               # Cross-source story clustering & multi-topic roundup splitting
        ├── briefing.ts                 # Fresh article selection & cross-day briefing deduplication
        ├── gemini.ts                   # Gemini client, briefing, deep dive & profile refinement
        ├── newscope.ts                 # Newscope HTML/REST client (UTF-8-safe profile sync)
        ├── rsshub.ts                   # RSSHub Radar matcher & cached catalog search
        ├── discover.ts                 # Metadata extraction, RSS/RSSHub discovery & proposals
        ├── profile.ts                  # Structured Prefers/Avoids parser, serializer & byte utils
        ├── store.ts                    # Atomic JSON file persistence (DATA_DIR)
        ├── push.ts                     # Web Push (VAPID) notification helper
        ├── auth.ts                     # Optional HMAC-SHA256 session cookie auth
        └── types.ts                    # Shared TypeScript interfaces
```
