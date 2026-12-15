# PROMPTLAB ARENA

> **Jest + Git + a Battle Arena, for LLM Prompts.**
> A production-grade regression-testing, multi-model evaluation, cost/latency benchmarking, and CI/CD quality-gate platform for LLM prompts.

---

## Architecture Overview

```mermaid
flowchart LR
  subgraph Client["Frontend (apps/web)"]
    UI["React + Vite + TS<br/>Tailwind · Framer Motion<br/>Zustand · TanStack Query · cmdk"]
  end

  subgraph CI["CI/CD & CLI (packages/cli)"]
    CLI["promptlab run CLI<br/>GitHub Actions Gate<br/>Exit 0 (PASS) / Exit 1 (FAIL)"]
  end

  subgraph Backend["API Server (apps/api)"]
    API["Express + TypeScript<br/>Zod · httpOnly JWT · Helmet<br/>Pino · Rate Limit"]
    SIO["Socket.io Telemetry Hub<br/>Live Cell Streaming"]
    EVAL["Pluggable Evaluators<br/>7 Rules · Cosine Embed · LLM-as-Judge"]
    REG["Regression & Pareto Engine<br/>Quality Gates · Frontier"]
  end

  subgraph Queue["Async Execution"]
    REDIS[("Redis + BullMQ<br/>(or Local Async Pool)")]
    WRK["Worker Service<br/>(apps/worker)"]
  end

  subgraph Storage["Persistence"]
    MONGO[("MongoDB / Mongoose<br/>(Auto In-Memory Dev Fallback)")]
  end

  subgraph Providers["Unified Model Adapter Layer"]
    P1["OpenAI (GPT-4o / Mini)"]
    P2["Anthropic (Claude 3.5 Sonnet / Haiku)"]
    P3["Google Gemini (2.5 Pro / Flash)"]
    P4["Mock Arena Engine (Zero-Key Demo)"]
  end

  UI <-->|"REST /api/v1 + httpOnly Cookie"| API
  UI <-->|"WebSockets"| SIO
  CLI -->|"POST /api/v1/ci/run (x-api-key)"| API
  API --> MONGO
  API --> REDIS
  REDIS --> WRK
  API --> EVAL
  API --> REG
  API --> Providers
  WRK --> Providers
  API --> SIO
```

---

## Signature Screens & Screenshots

| Command Center (`⌘1`) | The Arena (`⌘5`) |
| :---: | :---: |
| ![Command Center](docs/screenshots/command-center.png) | ![The Arena](docs/screenshots/the-arena.png) |

| Test-Case Heatmap + Diff Drawer (`⌘6`) | Regression Radar + Cost×Quality Galaxy (`⌘7`) |
| :---: | :---: |
| ![Heatmap Diff Drawer](docs/screenshots/heatmap-diff-drawer.png) | ![Regression Radar & Galaxy](docs/screenshots/regression-radar-galaxy.png) |

| Prompt Git-Graph Timeline (`⌘3`) | Judge Lab — Anti-Bias Pairwise Sandbox (`⌘8`) |
| :---: | :---: |
| ![Prompt Timeline](docs/screenshots/prompt-timeline.png) | ![Judge Lab](docs/screenshots/judge-lab.png) |

| CI/CD Regression Gate & Scoped API Keys (`⌘2`) |
| :---: |
| ![CI API Keys](docs/screenshots/ci-api-keys.png) |

---

## Monorepo Structure

```text
promptlab-arena/
├── apps/
│   ├── web/        # React 18 + Vite + TypeScript + Tailwind + Framer Motion + Zustand + TanStack Query + cmdk
│   ├── api/        # Express + TypeScript + Mongoose + Zod + httpOnly JWT + Socket.io + Pino + Tests
│   └── worker/     # BullMQ + Redis async evaluation worker
├── packages/
│   ├── shared/     # Shared TypeScript DTOs, Zod schemas, {{variable}} interpolation engine, model pricing table
│   └── cli/        # `promptlab run` Node CLI for CI/CD regression gating
├── docs/
│   └── screenshots/# Live application screenshots
├── docker-compose.yml
└── .env.example
```

---

## Quick Start (Zero-Setup Local Dev)

Requires **Node.js >= 20** and **npm**. Docker, MongoDB, Redis, and LLM API keys are **optional** in local dev mode (embedded `mongodb-memory-server`, local async worker pool, and realistic Mock Arena provider activate automatically).

```bash
# 1. Copy environment template
cp .env.example .env

# 2. Install all workspace dependencies
npm install

# 3. Build shared packages & CLI
npm run build

# 4. Launch API, Worker, and Web UI concurrently
npm run dev
```

- **Web UI:** http://localhost:5173 (Click **"Launch Demo Operator"** for `demo@promptlab.dev` / `PromptLab123!` pre-seeded with **30 test cases**, **3 immutable prompt versions**, **6 evaluators**, and **270 pre-computed evaluation cells** across GPT-4o, Claude 3.5 Sonnet, and Gemini 2.5 Pro).
- **API Health:** http://localhost:4000/api/v1/health

---

## Seed Script & Automated Test Suite

```bash
# Re-seed demo user, 30-case support-dataset, 3 prompt versions, 6 evaluators & 3 historical runs
npm run seed

# Run full Unit + Integration test suite (interpolation, cost, 9 evaluators, regression gate, Pareto frontier, full API/CI pipeline)
npm test

# Typecheck & build all 5 workspaces in TypeScript strict mode
npm run typecheck
npm run build
```

---

## Environment Variables Reference

All secrets are loaded via environment variables (never hardcoded):

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `NODE_ENV` | No | `development` | `development` \| `test` \| `production` |
| `API_PORT` | No | `4000` | Express + Socket.io listen port |
| `CORS_ORIGIN` | No | `http://localhost:5173` | Allowed web origin(s), comma-separated |
| `JWT_SECRET` | **Prod** | dev fallback | Strong random secret (>= 32 chars) for signing httpOnly JWT cookies |
| `JWT_EXPIRES_IN` | No | `7d` | Session JWT expiry duration |
| `MONGODB_URI` | **Prod** | `mongodb://127.0.0.1:27017/promptlab_arena` | MongoDB / Atlas connection string |
| `ALLOW_INMEMORY_MONGO` | No | `true` | Auto-boot embedded `mongodb-memory-server` in local dev if MongoDB isn't running (`false` in prod) |
| `REDIS_URL` | No | `redis://127.0.0.1:6379` | Redis URL for BullMQ worker queue (falls back to local async pool in dev) |
| `OPENAI_API_KEY` | Optional | `""` | Enables live OpenAI (`gpt-4o`, `gpt-4o-mini`, `text-embedding-3-small`) calls; falls back to Mock if unset |
| `ANTHROPIC_API_KEY` | Optional | `""` | Enables live Anthropic (`claude-3-5-sonnet`, `claude-3-5-haiku`) calls; falls back to Mock if unset |
| `GEMINI_API_KEY` | Optional | `""` | Enables live Google Gemini (`gemini-2.5-pro`, `gemini-2.5-flash`) calls; falls back to Mock if unset |
| `VITE_API_URL` | No | `/api/v1` | Frontend API base URL |
| `VITE_SOCKET_URL` | No | `http://localhost:5173` | Frontend Socket.io server URL |

---

## CI/CD Regression Gate (CLI + GitHub Actions)

Generate a project-scoped API key from **Projects (`⌘2`) → CI/CD Regression Gate & API Keys**, store it as `PROMPTLAB_API_KEY` in GitHub Secrets, and automatically fail PRs whenever prompt quality drops below threshold or regressions exceed your budget:

```yaml
name: PromptLab Regression Gate
on:
  pull_request:
    branches: [main]

jobs:
  prompt-eval:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - run: npm ci && npm run build -w @promptlab/shared -w @promptlab/cli
      - name: Run PromptLab Quality Gate
        env:
          PROMPTLAB_API_KEY: ${{ secrets.PROMPTLAB_API_KEY }}
          PROMPTLAB_API_URL: ${{ secrets.PROMPTLAB_API_URL }}
        run: >
          node packages/cli/dist/index.js run
          --project support-copilot-prod
          --prompt refund-policy-copilot
          --version latest
          --min-score 0.80
          --max-regression 10
```

CLI exit codes: `0` = Quality Gate PASSED, `1` = Quality Gate FAILED, `2` = Auth/Config/Network error.

---

## Production & Docker Deployment

### Docker Compose (Full 5-Service Stack)
```bash
JWT_SECRET="replace-with-strong-32-char-secret" docker compose up --build -d
```
Starts `mongo:7`, `redis:7-alpine`, `api` (port `4000`), `worker` (BullMQ consumer), and `web` (Nginx static bundle on port `5173`).

### Cloud Deployment Notes
- **Frontend (`apps/web`):** Deploy static `apps/web/dist` to Vercel, Cloudflare Pages, or Netlify with `VITE_API_URL` & `VITE_SOCKET_URL` pointing to your API domain.
- **API & Worker (`apps/api`, `apps/worker`):** Deploy as Node 20 containers on Render, Railway, Fly.io, or Cloud Run with `ALLOW_INMEMORY_MONGO=false`, managed **MongoDB Atlas** (`MONGODB_URI`), and managed **Upstash / Redis Cloud** (`REDIS_URL`).
- **Security Checklist:** Set `NODE_ENV=production` (enables `Secure` flag on httpOnly cookies), set a 32+ char `JWT_SECRET`, restrict `CORS_ORIGIN` to your exact web domain, and rotate project CI API keys periodically.

---

## Delivery Checklist (All 7 Phases Complete)

- [x] **Phase 1:** Monorepo scaffolding, Docker Compose, Auth (httpOnly JWT cookies), Projects CRUD, Sci-Fi Mission Control Design System
- [x] **Phase 2:** Prompts + immutable versions + diff viewer, Datasets + CSV/JSON import + AI edge-case generator, Provider adapters (OpenAI, Anthropic, Gemini, Mock)
- [x] **Phase 3:** BullMQ + Worker run pipeline (with local dev fallback), Socket.io live streaming, run cancellation, 7 rule-based evaluators
- [x] **Phase 4:** Embedding cosine similarity & LLM-as-Judge evaluators (weighted rubric, reasoning-first, pairwise swap anti-bias), Judge Lab UI, repeat-N grouped statistics
- [x] **Phase 5:** Signature UI — Test-Case Heatmap + Diff Drawer, Regression Radar + Quality Gate, Git-Graph Prompt Timeline, Cost-vs-Quality Galaxy (Efficient Frontier), Arena Leaderboard, Smart `⌘K` Run Launcher
- [x] **Phase 6:** Regression Quality Gate CI endpoint (`POST /api/v1/ci/run`), `promptlab` CLI (non-zero exit on failure), Scoped API Keys, Human Feedback thumbs up/down + live Judge Agreement %, Latency Percentiles analytics
- [x] **Phase 7:** 30-case rich seed data & standalone seed script, Unit + Integration test suite, final bundle/UI polish, complete production README with Mermaid architecture & live screenshots
