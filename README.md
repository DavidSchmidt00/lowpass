# AI News Briefing

A minimalist, self-hosted daily briefing dashboard for **AI, LLMs, Coding Tools & SDLC**. Built with Next.js 15, React 19, and Google Gemini on top of a [Newscope](https://github.com/newscope) feed/scoring backend.

## Features

- **Daily AI & SDLC Briefing** — Synthesizes top-scored articles into a concise executive lead and categorized signals (*Models & APIs*, *AI Coding & Tools*, *SDLC & Workflows*, *Engineering*) in German or English.
- **Structured Deep Dives** — Generates and caches deep-dive analyses (core idea, SDLC impact, trade-offs, key takeaways) using full extracted article text.
- **URL Ingest & Taste Anchors** — Paste any article or blog URL to extract its essence, save it as a *like/dislike* taste anchor, and automatically refine your Newscope preference profile.
- **RSS Discovery & Virtual Blog-Watcher** — Automatically discovers native RSS/Atom feeds (`<link>` tags, common paths, GitHub releases/commits). For blogs without RSS, creates a virtual RSS 2.0 feed at `/api/web-feed/[slug]` that Newscope can poll.
- **Scheduled Auto-Briefings** — Built-in 15-minute scheduler generates the daily briefing after a configurable hour (`AUTO_BRIEFING_HOUR`), or trigger via external cron with `CRON_SECRET`.
- **Optional Password Gate** — Protect the dashboard with a single `DASHBOARD_PASSWORD` using HMAC-SHA256 `httpOnly` session cookies.

## Architecture

```mermaid
flowchart LR
  User["Browser UI"] -->|HTTPS| App["Next.js Dashboard\n(ai-news-briefing)"]
  App -->|"@google/genai"| Gemini["Google Gemini API"]
  App -->|"JSON Store\n(/app/data)"| Vol[("Persistent Volume")]
  App <-->|"Railway Private Network\nNEWSCOPE_URL"| NS["Newscope Service"]
  NS -->|"Polls Virtual RSS\nINTERNAL_SELF_URL/api/web-feed/[slug]"| App
```

## Tech Stack

- **Framework:** Next.js 15 (`output: "standalone"`), React 19, TypeScript
- **Styling:** Tailwind CSS v4, `lucide-react`
- **AI:** `@google/genai` (default model: `gemini-4-hydrogen`)
- **Scraping / Parsing:** `cheerio`
- **Persistence:** Atomic file-based JSON store (`DATA_DIR`)

## Local Development

### Prerequisites

- Node.js 22+
- A running **Newscope** instance (local or tunneled)
- A **Google Gemini API key**

### Setup

1. Clone the repository and install dependencies:
   ```bash
   git clone https://github.com/DavidSchmidt00/ai-news-briefing.git
   cd ai-news-briefing
   npm install
   ```

2. Create `.env.local` from `.env.example`:
   ```bash
   cp .env.example .env.local
   ```
   Set at least `GEMINI_API_KEY` and `NEWSCOPE_URL` (e.g., `http://localhost:8080`).

3. Start the development server:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

### Useful Scripts

```bash
npm run dev          # Start dev server on port 3000
npm run lint         # Run ESLint
npx tsc --noEmit     # Run TypeScript type check
npm run build        # Build standalone production bundle
npm run start        # Start production server
```

## Environment Variables

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | Yes* | — | Google Gemini API key (*or set `LLM_API_KEY`). |
| `BRIEFING_MODEL` | No | `gemini-4-hydrogen` | Gemini model ID used for briefings, deep dives, and ingest. |
| `NEWSCOPE_URL` | No | `http://newscope.railway.internal:8080` | Base URL of the Newscope backend. |
| `INTERNAL_SELF_URL` | No | `http://briefing-dashboard.railway.internal:3000` | Internal URL Newscope uses to poll `/api/web-feed/[slug]`. |
| `DATA_DIR` | No | `./data` (Docker: `/app/data`) | Directory for persistent JSON storage. |
| `DASHBOARD_PASSWORD` | No | — | Enables password login gate when set. |
| `CRON_SECRET` | No | — | Bearer token for `POST /api/briefing` from external cron jobs. |
| `AUTO_BRIEFING_HOUR` | No | `7` | Hour (`0`–`23` in `TZ`) to auto-generate today's briefing. Set `-1` to disable. |
| `TZ` | No | `Europe/Berlin` | Timezone for briefing dates and auto-briefing scheduler. |
| `VAPID_PUBLIC_KEY` | No | auto-generated | Optional Web Push VAPID public key (auto-generated in `DATA_DIR/vapid.json` if omitted). |
| `VAPID_PRIVATE_KEY` | No | auto-generated | Optional Web Push VAPID private key (auto-generated in `DATA_DIR/vapid.json` if omitted). |
| `VAPID_SUBJECT` | No | `mailto:briefing@localhost` | Optional `mailto:` or URL subject for Web Push VAPID headers. |
| `RSSHUB_URL` | No | — | Optional self-hosted RSSHub base URL (e.g., `http://rsshub.railway.internal:1200`) for automatic RSSHub Radar route discovery on non-RSS sites. |
| `RSSHUB_ACCESS_KEY` | No | — | Optional RSSHub `ACCESS_KEY` appended as `?key=...` if your RSSHub instance requires authentication. |
| `PORT` | No | `3000` | HTTP server port in production. |

## Railway Deployment

This repository includes a multi-stage [`Dockerfile`](Dockerfile) configured for Next.js `standalone` output and Railway Private Networking.

### 1. Services & Private Networking

Deploy **Newscope** and **ai-news-briefing** in the same Railway project so they can communicate over Railway's private network:

- **Newscope service:** Name it `newscope` (listening on port `8080`), or set `NEWSCOPE_URL` on the dashboard service to `http://<newscope-service-name>.railway.internal:<port>`.
- **Dashboard service:** Name it `briefing-dashboard` (listening on port `3000`), or set `INTERNAL_SELF_URL` to `http://<dashboard-service-name>.railway.internal:<port>` so Newscope can reach virtual Blog-Watcher feeds at `/api/web-feed/[slug]`.
- **RSSHub service (optional):** Deploy Docker image `diygod/rsshub` (service name `rsshub`, `PORT=1200`, `CACHE_TYPE=memory`, `CACHE_EXPIRE=1800`) and set `RSSHUB_URL=http://rsshub.railway.internal:1200` on the dashboard service for automatic feed discovery on sites without native RSS (e.g., Uber Engineering, Anthropic Engineering).

### 2. Persistent Volume

Mount a Railway Volume to the dashboard service at:

```text
/app/data
```

The `Dockerfile` sets `DATA_DIR=/app/data`. Persisting this directory retains generated briefings, deep dives, settings, taste anchors, feedback state, and virtual web-feed configs across deployments.

### 3. Environment Variables on Railway

Configure at minimum:

```env
GEMINI_API_KEY=your-gemini-api-key
DASHBOARD_PASSWORD=choose-a-strong-password
TZ=Europe/Berlin
```

If your Railway service names differ from the defaults, also set:

```env
NEWSCOPE_URL=http://<newscope-service>.railway.internal:8080
INTERNAL_SELF_URL=http://<dashboard-service>.railway.internal:3000
```

### 4. Healthcheck & Scheduling

- **Healthcheck path:** `/api/health` (returns HTTP `200` with `{ "status": "ok", "time": "..." }`).
- **Auto-Briefing:** By default, `src/instrumentation.ts` checks every 15 minutes and automatically generates today's briefing once the clock reaches `AUTO_BRIEFING_HOUR` (default `07:00` `Europe/Berlin`).
- **External Cron (optional):** Set `CRON_SECRET` and send `POST /api/briefing` with `Authorization: Bearer <CRON_SECRET>`.

## API Overview

| Endpoint | Methods | Auth | Purpose |
| --- | --- | --- | --- |
| `/api/health` | `GET` | Public | Healthcheck for Railway / load balancers |
| `/api/auth` | `POST`, `DELETE` | Public | Login / logout session cookie |
| `/api/briefing` | `GET`, `POST` | Session / `CRON_SECRET` | Fetch or generate daily briefing |
| `/api/deep-dive` | `POST` | Session | Generate or return cached deep dive |
| `/api/articles` | `GET` | Session | Query & filter scored articles from Newscope |
| `/api/feedback` | `POST` | Session | Forward like/dislike feedback to Newscope |
| `/api/setup` | `GET`, `PUT`, `POST`, `PATCH`, `DELETE` | Session | Manage settings, preference profile & feeds |
| `/api/ingest` | `GET`, `POST`, `PUT`, `DELETE` | Session | URL ingest, RSS discovery, taste anchors |
| `/api/web-feed/[slug]` | `GET` | Internal / Public | Virtual RSS 2.0 XML feed for non-RSS blogs |

## Project Structure

```text
.
├── Dockerfile              # Multi-stage Node 22 standalone container
├── AGENTS.md               # Context & conventions for AI coding agents
├── .env.example            # Environment variable template
└── src/
    ├── instrumentation.ts  # Built-in 15-min auto-briefing scheduler
    ├── app/
    │   ├── page.tsx        # Server entry (auth gate + dashboard)
    │   └── api/            # Route handlers
    ├── components/         # UI components (BriefingApp, IngestModal, DeepDivePanel, LoginGate)
    └── lib/                # Core logic (store, newscope, gemini, discover, webfeed, auth, types)
```
