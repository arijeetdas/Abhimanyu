# Engineering Plan: Abhimanyu

> Status: adopted 2026-11-24. This plan turns the design docs into a runnable codebase and a team workflow.

## 1. Decision: one React Native codebase for web, Android and iOS

The team wants a website first and an app later, with the least rework. We use **Expo (React Native) with
Expo Router and TypeScript** in `frontend/`: one codebase that builds the website and the Android/iOS apps.

> **Rule:** the whole frontend is TypeScript + React Native (Expo). Flutter and Dart are **not used** in this
> project, now or later. Do not add a second web or mobile framework; extend `frontend/` instead.

Why Expo:

- **Web now, app for free.** `expo export --platform web` builds the website. The same screens run on Android/iOS.
  Turning the website into an app is a build step (`eas build`), not a project.
- **File-based routing.** Every file in `frontend/src/app/` is a page/screen (Expo Router).
- **No Android Studio needed day to day.** Teammates test on their own phone with the Expo Go app (QR code).
- **Web-only libraries still work.** Cytoscape.js (relationship graph) and PDF.js (evidence inspector) need a browser DOM.
  Expo **DOM components** (`'use dom'`) render such components on web natively and inside a web view on mobile,
  so the analyst graph and PDF viewer are written once. Platform-specific files (`graph.web.tsx` / `graph.tsx`)
  are the fallback.
- **One language for the frontend.** Everyone who touches the UI works in TypeScript/React.
- **Free, student-friendly.** EAS Build free tier for APKs; the website deploys as static files anywhere.

Trade-offs we accept: no server-side rendering/SEO (not needed for an analyst dashboard behind login), and web
layout needs some care for wide screens (we already cap content width and use responsive grids).

## 2. Frontend stack

| Concern | Technology | Notes |
|---|---|---|
| Framework | Expo SDK + React Native + React Native Web, TypeScript | one app in `frontend/` |
| Routing | Expo Router | same routes on web and mobile |
| Builds | `expo export` (website), EAS Build (Android/iOS) | APK for demos |
| Styling | design tokens in `frontend/src/constants/theme.ts` + `StyleSheet` | NativeWind can be added later if the team wants class names |
| Server data | TanStack Query | add when the first real API call lands |
| UI state | Zustand | small, explicit stores |
| Offline cache | TanStack Query persistence + MMKV / AsyncStorage | offline report reading |
| Push alerts | `expo-notifications` (FCM on Android, APNs on iOS) | |
| Relationship graph | Cytoscape.js inside a DOM component | one implementation for web + mobile |
| PDF evidence viewer | PDF.js inside a DOM component | page + bounding-box highlights |
| Secure storage | `expo-secure-store` | auth tokens on mobile |

Backend, AI, data and ML choices stay exactly as in [Tech_Stack.md](Tech_Stack.md): FastAPI, LangGraph, Gemini,
PostgreSQL (Supabase), Neo4j, ChromaDB, Celery + Redis.

## 3. Repository layout

```text
Abhimanyu/
├── RULES.md                # rules for AI coding agents (AGENTS.md, CLAUDE.md, GEMINI.md point here)
├── dev, dev.cmd          # team toolkit launchers (setup, sync, finish, rescue, help)
├── scripts/dev/           # toolkit source (Node.js, zero dependencies)
├── frontend/               # Expo app: website + Android + iOS
│   └── src/
│       ├── app/            # routes / screens (Expo Router)
│       ├── components/     # shared UI (Card, StatusPill, Screen, ...)
│       ├── constants/      # theme tokens (UI_UX_GUIDELINES.md)
│       ├── hooks/
│       └── lib/            # API client
├── backend/                # FastAPI service (Python 3.12, uv)
│   ├── app/                # main.py, config.py, api/ routers
│   └── tests/
├── docs/                   # design docs + this plan + SETUP_AND_WORKFLOW.md
├── .github/workflows/      # CI: app type-check, lint, web build; backend lint + tests
└── .githooks/              # pre-commit safety hook (secrets, huge files)
```

Planned as each workstream starts (per ARCHITECTURE.md): `backend/app/agents/`, `backend/app/graph/`,
`backend/app/ingestion/`, `backend/workers/`, `ml/`, `infra/docker-compose.yml`.

## 4. How the team works

### 4.1 One command in, one command out

| Moment | Command | Under the hood |
|---|---|---|
| Start of a session | `dev start` | fetch, rebase onto the team's work (autostash), reinstall packages if lock files changed, add new `.env` keys, run web/phone/backend |
| End of a session | `dev finish` | show changes, block secrets & >50 MB files, type-check/lint changed code, guided commit message, changelog entry, sync, push with retry |
| Something is off | `dev rescue` / `dev undo` | resume or abort half-done operations, rescue branch for help, restore snapshots |

Full manual: [SETUP_AND_WORKFLOW.md](SETUP_AND_WORKFLOW.md) or `dev help`.

### 4.2 Safety model

1. **Snapshots before every risky step.** A hidden commit of the whole folder (including new, unsaved files) is
   stored under `refs/dev/snapshots/` before sync, commit, branch switch, discard and reset. Restorable via
   `dev undo`. They never appear in branches and are never pushed.
2. **History is never rewritten on GitHub.** No force pushes. Undoing a pushed commit creates a revert.
3. **Rebase-on-pull** keeps `main` linear and readable; conflicts get a guided resolver with a "cancel and go
   back" option that always works.
4. **Secrets and huge files cannot leave the PC**: `dev finish` and a Git pre-commit hook (which also guards
   commits made from VS Code) block common key formats (Gemini, Groq, Anthropic, OpenAI, GitHub, AWS, private
   keys, DB URLs with passwords) and files over 50 MB.
5. **CI on every push and pull request** runs type-check, lint, web build, backend lint and tests.
6. `docs/CHANGELOG.md` uses Git's union merge so concurrent entries never conflict.

### 4.3 Branching

Trunk-based: small changes go straight to `main` through `dev finish`. Multi-day features use
`dev branch` -> `feature/<name>-<topic>` + pull request. Optionally protect `main` on GitHub with
"require status checks" once CI is green.

## 5. Week 1 checklist (DEVELOPMENT_ROADMAP.md, adjusted)

Everyone:

- [ ] Accept the GitHub invite, run `dev setup`, install Expo Go, run `dev start` -> "Backend + website".
- [ ] The Overview screen shows **Backend API: Online**. That proves app <-> API wiring on your machine.

| Member | First tasks |
|---|---|
| Frontend | Routes for Search, Company report, Graph, Alerts as placeholders; add TanStack Query; agree API types with backend |
| Data pipelines | One BSE announcement + one annual-report PDF fetched into `data/` (ignored by Git); define raw-source metadata |
| Agentic AI | LangGraph state definition; Gemini Flash hello-world behind `GEMINI_API_KEY` in `backend/.env`; DocSynthesizer output schema |
| ML & graph | Neo4j AuraDB Free (or Docker); Company/Director node model; Beneish M-Score on a hand-verified sample |
| Backend / API | `GET /api/v1/companies/search` stub per API_SPECIFICATION.md; Postgres (Supabase) connection via `DATABASE_URL` |

Exit criteria: everyone can run app + API locally, the first `feat` commits from each member are on `main`, CI is green.

## 6. Frontend architecture

### 6.1 Built so far

| Route | Website | Android / iOS app | File |
|---|---|---|---|
| `/` | Landing page (shader hero, sample Red Flag report, how it works, domains, agents, safety rules) | No landing page: redirects to log in, onboarding or home | `src/app/index.tsx` -> `src/features/entry/entry(.web).tsx` |
| `/login`, `/register`, `/forgot-password` | yes | yes | `src/app/(auth)/` |
| `/onboarding` | yes | yes | `src/features/onboarding/` |
| `/home` | Feed of real companies (`POST /feed`): watchlist first, then the most traded in followed sectors and cap sizes, peers of watched companies and the most traded overall; each card shows why it is there, last close and day change, a one-year sparkline and recent events (large move, 52-week high/low, results filed). Filters All / Watchlist (`?filter=`) | same | `src/app/(app)/home.tsx` -> `src/features/feed/` |
| `/search` | Search every NSE/BSE company by name, symbol, BSE code or ISIN; browse by sector and cap size (`?q=`, `?sector=`, `?cap=`) | same | `src/app/(app)/search.tsx` -> `src/features/search/` |
| `/company/[ticker]` | Real company report: last close and day change, market symbols (`.NS`/`.BO`), market cap, 52-week range, add/remove watchlist (saved in the local profile), price chart (1M/6M/1Y/5Y, adjusted for bonuses and splits), key financials from filings (P/E, net profit, reserves, borrowings, debt to equity), quarterly results with links to the filings, coverage. Red Flag Score shows "Not analysed yet" | same | `src/app/(app)/company/[ticker].tsx` -> `src/features/company/market-report.tsx` |
| `/sample/[ticker]` | Sample forensic report for the seven fictional companies: score and band, domain scores, key financials, flags with evidence, possible links, 8-quarter history, sources, coverage | same | `src/app/(app)/sample/[ticker].tsx` -> `src/features/company/sample-report.tsx` |
| `/company` | redirects to the last report opened, or to search | same | `src/app/(app)/company/index.tsx` |

- **Landing is web only by construction.** `index.tsx` re-exports `features/entry/entry`; Metro resolves
  `entry.web.tsx` for the website and `entry.tsx` for the app, so the landing page code is never in the app bundle
  (verified on an Android export).
- **Route guards.** `Stack.Protected` in `src/app/_layout.tsx` with `redirectTo`: signed-out users only see the
  auth screens, signed-in users without onboarding see `/onboarding`, everyone else `/home`.
- **Auth.** `src/providers/auth-provider.tsx` over two backends: Firebase Authentication (+ Firestore profile in
  `users/{uid}`) when `frontend/.env.local` has the keys, otherwise a local demo backend. See
  [SETUP_AND_WORKFLOW.md](SETUP_AND_WORKFLOW.md) section 15.
- **Onboarding.** Ten steps: welcome, about you, experience (with a live preview of explanation styles),
  goals and markets, sectors, watchlist and holdings, red-flag domains and alert threshold, channels and timing
  (incl. quiet hours, language, number format), consent (DPDP Act 2023), review. Optional steps can be skipped,
  progress is saved after every step, the profile model mirrors DATA_SCHEMA.md / API_SPECIFICATION.md.
- **Shader backdrop.** `@shadergradient/react` in a DOM component (`src/components/backdrop/shader-scene.tsx`):
  lazy-loaded after the page renders on web, inside Expo's DOM WebView on native. `three` is pinned to
  `~0.186` because 0.187 removed a shader chunk the library uses.
- **Design system.** `src/constants/theme.ts` (ink neutrals, one teal accent, IBM Plex Sans + Mono, 4px grid,
  one easing curve) and `src/components/ui/` (Text, Button, TextField, ChoiceCard, Chip, CheckRow, Segmented,
  EvidenceTag, Notice). The signature detail is the mono evidence tag (`AR FY25 · p.142`) next to every claim.
- **App shell.** `src/features/app-shell/`: a sidebar on desktop (Feed, Search, Company reports, Watchlist,
  profile card with API status) and a bottom bar on phones (Feed, Search, Reports, Ask). It also owns the **Ask
  Abhimanyu** panel (right drawer on desktop, full screen on phones) and the **Account** panel (profile, API
  status, change onboarding answers, sign out).
- **Real market data.** `src/lib/market/` (types mirroring API_SPECIFICATION.md, TanStack Query hooks,
  formatters) over the API; the query client lives in `src/app/(app)/_layout.tsx`. When the API is offline or the
  store is empty, screens say so (`features/market/data-unavailable.tsx`) and never fall back to sample numbers.
- **Sample data, clearly labelled.** `src/lib/sample/companies.ts` holds seven fictional companies (`EXTEX`,
  `VIREO`, ...) shown only under `/sample/` to demonstrate the forensic report; `src/lib/sample/assistant.ts` builds
  Ask answers from it (evidence with every answer, no buy/sell advice, missing data stated as missing). Score
  visuals shared by the landing preview and sample reports are in `src/components/score/score-parts.tsx`.

### 6.2 Next steps

1. **Wire the placeholders**: Postgres store (`backend/app/market/postgres_store.py`), Firebase ID-token checks
   (`backend/app/api/deps.py` + `setAuthTokenProvider` in `src/lib/api.ts`), server-side watchlists (then
   `POST /feed` reads them). Generate the TypeScript types from FastAPI's OpenAPI schema (`openapi-typescript`).
   The Ask panel then calls the agents instead of `assistant.ts`.
2. **Navigation**: add Alerts to the sidebar and bottom bar.
3. **Graph + PDF**: `RelationshipGraph` and `EvidencePdf` as DOM components, like the shader backdrop.
4. **Offline + push**: persist the query cache; `expo-notifications` for alerts (needs `google-services.json`).
5. **Settings**: edit every onboarding answer, withdraw consents, export and delete data (DPDP Act).
6. **Legal pages**: Terms of Service and Privacy Policy, linked from register and consent, before any public launch.
7. **Shipping**: website as a static export (EAS Hosting, Netlify or Vercel); Android APK via
   `npx eas-cli build -p android --profile preview` for demos.

### 6.3 Decision: real market data from official exchange files (December 2026)

**What:** real listed companies with end-of-day data, not live prices. Sources: NSE equity list and index lists
(sector, cap size), NSE and BSE daily bhavcopies (prices), NSE corporate actions (bonuses and splits, for adjusted
charts), XBRL results filed on NSE (net profit, reserves, borrowings, share capital, EPS).
**Why:** free, official, reliable, and redistributable as end-of-day data. yfinance was dropped (undocumented
rate limits, not licensed for redistribution); live/intraday prices need a paid exchange data licence.
**How:** ingestion jobs (`backend/app/ingestion/`, run as `python -m app.ingestion`) write to a store behind one
interface (`backend/app/market/repository.py`). Locally that is SQLite in `data/` (git-ignored); the Postgres
implementation is a placeholder for the database owner. Requests never call NSE/BSE; a company opened without
results is queued for the worker. No Red Flag Score is shown for real companies until the forensic pipeline
produces one.
**Limits:** results only for NSE-listed companies (XBRL since the March 2025 quarter); BSE-only companies get
prices without bonus/split adjustment; sector and cap size only for the ~750 companies in NSE index lists.

## 7. Risks and mitigations

| Risk | Mitigation |
|---|---|
| College Wi-Fi blocks phone <-> PC | `dev run tunnel`, mobile hotspot |
| Expo SDK upgrades break APIs | stay on one SDK per semester; upgrade together with `npx expo install --fix` |
| A library has no native support | DOM component or `.web.tsx` / `.tsx` split |
| Merge conflicts in shared files | sync every session, small commits, guided resolver, branch for big features |
| Leaked API keys | hook + finish scanning, `.env` ignored, revoke immediately if it happens |
| Free-tier limits (Supabase, AuraDB, Gemini) | keep providers configurable via `.env`; local Docker fallbacks |
| NSE/BSE change a file format or block automated requests | parsers isolated in `backend/app/ingestion/`, tests on fixture files, runs recorded in `/data/status`; never work around a block |
