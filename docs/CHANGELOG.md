# Changelog

All notable changes to **Abhimanyu - AI Based StockMarket Predictor and Investment Platform** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project aims to follow [Semantic Versioning](https://semver.org/) once the first release is tagged.

## How to use this file

- Add every user-visible or architecture-relevant change under **[Unreleased]** as you work.
- When releasing, rename **[Unreleased]** to the new version and date, then start a fresh **[Unreleased]** section.
- Group entries under these headings: `Added`, `Changed`, `Deprecated`, `Removed`, `Fixed`, `Security`.
- Schema changes must also reference the migration name and bump the schema version in `DATA_SCHEMA.md`.
- Changes to fraud rules or scoring must state the new `methodology_version` (see `FRAUD_DETECTION_METHODOLOGY.md`).
- Changes to agent prompts must state the new `prompt_version` (see `AI_SYSTEM_DESIGN.md`).

---

## [Unreleased]

### Added
- `RULES.md`: rules every AI coding agent follows (stack locks, structure, design system, auth/data, Git, docs to update, definition of done, lessons learned), with pointer files `AGENTS.md`, `CLAUDE.md`, `GEMINI.md` and `.github/copilot-instructions.md`.
- Website landing page (web only, never in the app) with an animated `@shadergradient/react` hero, a sample Red Flag Score report, how it works, detection domains, agents and safety rules.
- Log in, register and password reset screens; route guards with `Stack.Protected`.
- Auth with Firebase Authentication and Firestore profiles, plus a demo mode that works without Firebase keys.
- Ten-step onboarding (role, experience and explanation style, goals, markets, sectors, watchlist and holdings, red-flag domains, alert channels and timing, language, number format, DPDP consents) with progress saved after each step.
- Home feed (`/home`): companies ranked for the user's profile (watchlist, then followed sectors), filters All / Watchlist / Needs review, summaries in the user's explanation style, top flag with its evidence tag, and a list of watchlist symbols not analysed yet.
- Company report (`/company/[ticker]`): one shared dashboard for every company (Red Flag Score and band scale, change vs last quarter and last year, domain scores, flags with severity labels and evidence, verified and possible links, 8-quarter history, sources, data coverage) and a company switcher.
- Company report: **Key financials** panel with the market-data symbol (`.NS` for NSE, `.BO` for BSE), P/E ratio (trailing 12 months, market context only, not a score input), net profit, reserves and surplus, borrowings (two fiscal years with change and evidence tags) and debt to equity. Figures follow the user's number format (₹ crore or ₹ million); missing figures show as not available. Spec: `key_financials` and `market_symbols` in `API_SPECIFICATION.md`, new line and ratio codes in `DATA_SCHEMA.md`, `FRAUD_DETECTION_METHODOLOGY.md` section 3.4 (no scoring change, `methodology_version` unchanged). The Ask panel answers questions about borrowings, profit and P/E.
- Real listed companies with end-of-day data from official exchange files (no yfinance, no live prices): NSE equity list and index lists (sector, cap size), NSE and BSE bhavcopies, NSE corporate actions (bonus/split adjustment) and XBRL results filed on NSE. Ingestion jobs `python -m app.ingestion setup | daily | worker | status` in `backend/app/ingestion/`; data in `data/market.sqlite3` behind a store interface (`backend/app/market/`), with a Postgres placeholder for the database owner and an auth placeholder (`backend/app/api/deps.py`, `setAuthTokenProvider`).
- API: `GET /companies/search`, `GET /companies`, `GET /companies/{ref}`, `GET /companies/{ref}/financials`, `GET /companies/{ref}/price-volume`, `POST /feed`, `GET /data/status`, and the documented error format. Spec: `API_SPECIFICATION.md` sections 4, 9.2, 10.6 and 12.
- App: personalized feed of real companies (watchlist, followed sectors and cap sizes, peers, most traded; recent moves, 52-week highs/lows, results filed), Search (name, symbol, BSE code, ISIN; browse by sector and size), real company reports (price chart 1M to 5Y adjusted for bonuses and splits, key financials and P/E from filings, quarterly results linked to the filings, add/remove watchlist). Red Flag Score shows "Not analysed yet" for real companies. TanStack Query added.
- App shell: sidebar on desktop, bottom bar on phones, an Account panel (profile, API status, change answers, sign out) and an **Ask Abhimanyu** preview panel that answers from sample data with sources and never gives buy/sell advice.
- Team toolkit 1.1 (`dev`): Antigravity IDE and Cursor support next to VS Code (install, recommended extensions, preferred editor for merge conflicts, agent rules check); update checks and installs for Node.js, Expo SDK packages, app and backend packages, uv and tools (big upgrades only as a guided upgrade on a branch); PATH, `ANDROID_HOME`/`JAVA_HOME`, Windows long paths and disk space checks with fixes; a once-a-day update notice in `dev start`. New help topics: `dev help editors`, `dev help upgrade`, `dev help path`. Commands are unchanged.
- `.nvmrc` with the team's Node.js version (22).
- `docs/AI_MODEL_PLAN.md` (proposal): models per agent and per screen element, current Gemini IDs (2.5 Flash is deprecated from 1 Dec 2026), embeddings, privacy rules for model calls, cost estimate, build order and open team decisions.
- Sample data on seven fictional companies (`src/lib/sample/`) and shared score visuals (`src/components/score/`), also used by the landing page preview.
- Design system: ink palette, IBM Plex Sans and Mono, UI components and the evidence tag.
- `dev` team toolkit (`dev.cmd` / `dev` + `scripts/dev/`): one-command setup, start/sync/finish workflow, guided conflict resolution, safety snapshots, undo/rescue, doctor, and `dev help` manual.
- Expo universal app in `frontend/` (website + Android + iOS) with Abhimanyu design tokens, Overview and Search screens, and a live backend health check.
- FastAPI service skeleton in `backend/` (Python 3.12, uv): `GET /health`, `GET /api/v1/meta`, settings from `.env`, tests and ruff.
- CI workflow (app type-check, lint, web build; backend lint and tests; toolkit smoke test) and a pull request template.
- Pre-commit hook that blocks API keys, passwords and files over 50 MB.
- `docs/ENGINEERING_PLAN.md` and `docs/SETUP_AND_WORKFLOW.md` (every step for setup, running the scripts, and Git/GitHub on this project; also shown by `dev help`).
- Ingestion pipeline for BSE/NSE announcements, annual reports, and shareholding patterns.
- Filing parser with OCR fallback for scanned documents.
- Promoter and director relationship graph builder.
- Rule-based fraud signals (receivable divergence, CFO vs PAT mismatch, pledge increase, auditor resignation).
- Investor alerts via in-app and email channels.

### Changed
- Fictional sample reports moved to `/sample/[ticker]`; Search replaces Needs review in the navigation. The Ask preview says it answers from the sample reports.
- `yfinance` removed from the planned sources in `ARCHITECTTURE.md`, `Tech_Stack.md`, `PRD.md` and `FRAUD_DETECTION_METHODOLOGY.md`; decision recorded in `ENGINEERING_PLAN.md` section 6.3. `DATA_SCHEMA.md`: `corporate_actions.ex_date` / `price_factor`, raw prices in `price_daily`, the local development store (section 13.1).
- Frontend stack: one Expo (React Native, TypeScript) codebase for the web dashboard and the Android/iOS app (see `ENGINEERING_PLAN.md`). Flutter/Dart are not used in this project; all docs updated accordingly.
- Team toolkit command renamed from `abhi` to `dev` (`dev.cmd`, `dev`, `scripts/dev/`); local state moves from `.abhi/` to `.dev/` automatically. `docs/DEVELOPER_GUIDE.md` merged into `docs/SETUP_AND_WORKFLOW.md`.
- Placeholder home screen replaced by the feed.
- Minimum Node.js is now 22.13 (also 24.3+ or 26+): Expo SDK 58 and React Native 0.88 do not support Node.js 20. `frontend/package.json` engines updated to match.
- Landing page and onboarding no longer use entrance animations on the website, so content can never stay hidden; scrollbars are hidden on the website (scrolling still works).
- Log in, register and password reset no longer mention demo mode.

### Fixed
- Landing page returned HTTP 500 on the dev server (`dev run web`): link buttons passed a style array to `<Link asChild>`; styles are now flattened.
- Pinned `three` to ~0.186: three 0.187 removed the `cube_uv_reflection_fragment` shader chunk that `@shadergradient/react` needs, which left the gradient blank.
- Toolkit: Windows short (8.3) folder paths made a valid clone look unlinked, which could reset the branch during a sync; paths are now compared after full expansion, and an existing `.git` is never re-initialised.
- Backend: empty values in `backend/.env` no longer break settings loading.
- Toolkit: the Node.js version message said 20 while accepting 18; an Android SDK in `C:\Android\Sdk` was not detected; `dev` now finds editors and tools that are installed but not on PATH.
- Reloading a page inside the app returned HTTP 500 on the dev server (style array on the bottom bar's `<Link asChild>`); the Ask panel rendered off screen on desktop; duplicate source tags caused React key warnings.

### Security
- _Nothing yet._

---

## [0.1.0] - 2026-11-24 (Documentation baseline)

Initial planning and design documentation. No application code has been released yet.

### Added
- `README.md` with project overview: a team of AI financial detectives that reads company filings, uncovers hidden promoter relationships, and flags accounting fraud and pump-and-dump schemes in the Indian stock market.
- `docs/PRD.md` - product requirements.
- `docs/ARCHITECTTURE.md` - system architecture.
- `docs/AI_SYSTEM_DESIGN.md` - AI agent design.
- `docs/AGENT.md` - agent roles and responsibilities.
- `docs/API_SPECIFICATION.md` - API contract.
- `docs/DATA_SCHEMA.md` - relational, vector, and graph data model, covering:
  - Companies, persons, entities, auditors, and business groups
  - Filings, text chunks with embeddings, and extracted facts
  - Financial statements, line items, and derived ratios
  - Shareholding patterns, pledges, corporate actions, and related-party transactions
  - Market data, bulk/block deals, and social-promotion signals
  - Fraud signals, evidence, and company risk scores
  - Agent run audit trail, users, watchlists, portfolios, and alerts
- `docs/DATASET.md` - data sources and ingestion plan.
- `docs/FRAUD_DETECTION_METHODOLOGY.md` - detection rules and scoring.
- `docs/KNOWLEDGE_BASE.md` - domain knowledge for agents.
- `docs/FLOWCHART.md` - process flows.
- `docs/DEVELOPMENT_ROADMAP.md` - phased delivery plan.
- `docs/Tech_Stack.md` - technology choices.
- `docs/UI_UX_GUIDELINES.md` - interface guidelines.
- `docs/SECURITY.md` - security and data-protection policy.
- `docs/CHANGELOG.md` - this file.

[Unreleased]: #unreleased
[0.1.0]: #010---2026-11-24-documentation-baseline