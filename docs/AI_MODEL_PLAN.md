# AI Model Plan: Abhimanyu

**Status:** proposal for a team decision (section 9). Nothing here is built yet.
**Date:** 2026-11-29. Model IDs and prices were checked on Google's and Anthropic's official pages on this date.
Google shows free-tier rate limits only inside AI Studio, so check those yourself before planning volume.

> This plan picks the models for the agents described in [AI_SYSTEM_DESIGN.md](AI_SYSTEM_DESIGN.md) and
> [AGENT.md](AGENT.md). It starts from what the home feed and the company report already show (see
> [ENGINEERING_PLAN.md](ENGINEERING_PLAN.md) section 6.1). It keeps Gemini as the main provider, as decided in
> [Tech_Stack.md](Tech_Stack.md). It only updates the model versions, which are out of date.

---

## 1. The short answer

Most of what the screens show is **not an LLM job**. The score, the domain scores, the history chart, the feed
order, the change since last quarter and the data-coverage list are all computed by code. Language models do
three jobs:

1. **Read filings:** pull auditor remarks, related-party notes and contingent liabilities out of annual reports,
   with exact quotes.
2. **Write explanations:** the report summary in the reader's chosen style (plain, balanced, technical).
3. **Answer questions:** the **Ask Abhimanyu** panel.

| Job | Model | Why this one |
|---|---|---|
| Filing extraction (DocSynthesizer) | `gemini-3.5-flash-lite` | Stable, cheapest Gemini with JSON output, free tier, highest call volume |
| Hard sections or failed checks | `gemini-3.8-flash` | Used only when the cheap model's quotes fail validation |
| Meta CIO (combine signals, write the report) | `gemini-3.8-flash`, thinking `medium` | One call per report; needs reasoning over conflicts |
| Summary in plain / technical style | `gemini-3.5-flash-lite` | Short rewrites of the balanced summary, cached per report |
| Ask: rewrite the question into searches | `gemini-3.5-flash-lite` | Tiny call |
| Ask: write the answer | `gemini-3.8-flash` | Has to stay inside the evidence and refuse advice |
| Network Graph summaries | `gemini-3.5-flash-lite` | Describes paths the graph queries already found |
| Embeddings (filing search) | `gemini-embedding-2`, 768 dimensions | Reads 8,192 tokens, handles 100+ languages |
| OCR for scanned pages | Tesseract (unchanged) | Keeps word positions for the evidence highlight |
| Forensic accounting, order book | No LLM: pandas, scikit-learn, XGBoost (unchanged) | Arithmetic and statistics belong in code |
| Paid fallback (optional) | `claude-haiku-5-5` | Second provider for outages; very low price |

Two things need fixing now, whatever else the team decides:

- **`gemini-2.5-flash` is deprecated.** From **1 December 2026** Google routes its requests to
  `gemini-3.5-flash-lite`, and `gemini-2.5-pro` to `gemini-3.8-flash`. Our docs still name 2.5 Flash, Claude 3.5,
  DeepSeek-R1 and Groq Llama-3. Model IDs must live in configuration, never in agent code.
- **The planned embedding model would ignore most of each chunk.** `all-MiniLM-L6-v2` reads at most 256 word
  pieces. Our chunks are planned at 500 to 800 tokens (AI_SYSTEM_DESIGN section 4.1), so most of every chunk would
  never be embedded. Replace it before any filing is indexed.

---

## 2. What each screen element needs

| On screen | Where it is now | Produced by | LLM? |
|---|---|---|---|
| Red Flag Score and band (feed card, report) | `components/score/score-parts.tsx` | Scorer: noisy-OR formula, AI_SYSTEM_DESIGN section 6 | No |
| Change vs last quarter and last year, history chart | `features/company/company-screen.tsx` | Stored scores, `GET /companies/{ref}/score-history` | No |
| Domain score tiles | company report | Scorer, per domain | No |
| Feed order, "Needs review" filter | `features/feed/feed-screen.tsx` | Code over the user's watchlist, sectors and alert level | No |
| Summary in the user's explanation style | feed card, report hero | Meta CIO writes the balanced summary; a rewrite step makes plain and technical versions | Yes, cached per report (not per user) |
| "Why it was flagged" list with severity | company report | DocSynthesizer (documents), Forensic Accounting (metrics), Network Graph (paths), then the Evidence Validator | Only for document flags |
| Evidence tag (`AR FY25 · p.142`) | everywhere a claim appears | PyMuPDF page and word boxes; the validator finds the quote | No |
| Connected entities: verified, possible link, under review | company report | Network Graph agent. DIN/CIN matching is exact and done by code. The LLM only extracts party names from the related-party note | Extraction only; never decides a link |
| Sources and data coverage | company report | Job metadata (`insufficient_data` per agent) | No |
| Ask panel and its quick prompts | `features/app-shell/ask-sheet.tsx` | Ask agent: read-only tools over the stored report plus search over filings | Yes |
| "Is it right for my horizon?" | Ask quick prompt | Fixed policy: no advice. Lists the open flags; uses only the horizon from the profile | Yes, behind a guard |
| Alert headlines | not built yet | Templates (AGENT.md 3.8) | No |
| Language preference (7 languages stored) | onboarding | Later: translate the summary only; quotes stay in the original language | Yes, later |

The preview code in `frontend/src/lib/sample/assistant.ts` already behaves the way the real Ask agent must:
evidence with every answer, buy or sell questions declined, and missing data stated as missing. Keep its reply
shape (`text`, `sources`) when the API replaces it.

---

## 3. The models available today

### 3.1 Gemini (main provider)

| Model ID | Status | Input / output per 1M tokens | Batch (50% off) | Free tier |
|---|---|---|---|---|
| `gemini-3.5-flash-lite` | Stable | $0.30 / $2.50 | $0.15 / $1.25 | Yes |
| `gemini-3.8-flash` | Stable | $0.75 / $3.75 until 31 Dec 2026, then $1.50 / $7.50 | half of those | Yes |
| `gemini-4-carbon` (Pro tier) | Stable | $2.00 / $10.00 until 30 Nov 2026, then $4.00 / $20.00 | half of those | **No** |
| `gemini-embedding-2` | Stable | $0.20 input | $0.10 | Yes |

All three text models take a 1M-token context and support structured JSON output, function calling, thinking,
context caching and the Batch API.

**Free tier.** Limits apply per Google Cloud project, not per key, and reset at midnight Pacific time. Google
publishes them only in AI Studio. Readings reported by third parties in October 2026 suggested about **20 requests a
day** for the main Flash model and about **500 a day** for Flash-Lite. These are not official, so check
`aistudio.google.com/rate-limit` for our project.

**Data use.** Google's pricing page says free-tier content is *used to improve Google products*; paid-tier content
is not. That decides where user questions may go (section 5).

### 3.2 Claude (optional, paid only)

| Model ID | Input / output per 1M tokens | Context |
|---|---|---|
| `claude-haiku-5-5` | $0.10 / $0.50 (prompts up to 100K tokens) | 1M |
| `claude-sonnet-5-5` | $2.00 / $10.00 | 1M |
| `claude-opus-5-5` | $4.00 / $20.00 | 1M |

Claude has no free tier. On paid prices, `claude-haiku-5-5` is cheaper per token than `gemini-3.5-flash-lite`.
That makes it a good paid fallback, and it lets us test a second provider on the same regression set. Claude can
also cite PDF pages directly, but not in the same request as forced JSON output.

### 3.3 Groq

Groq retired the Llama 3.x model IDs our docs name during 2026. If the team keeps Groq, pick models from its live
`/models` list at the time. This plan drops it as the named fallback: falling back across Gemini models (separate
quotas) and then to Claude Haiku covers the same need.

---

## 4. Why these choices

**Flash-Lite for extraction.** The task is narrow: read one section and fill a schema with short verbatim
quotes. It is also the highest-volume task (15 to 30 calls per company). The Evidence Validator already rejects any
quote that is not in the source text. When that happens, the same section is retried once on `gemini-3.8-flash`.
We pay more only where the cheap model failed.

**Flash for the Meta CIO and Ask.** These are one call per report or per question, and they need judgement. They
must weigh agents that disagree, lower confidence for missing data and refuse advice. Thinking at `medium` is a
sensible start; the regression suite decides whether `low` holds up.

**No Pro model by default.** `gemini-4-carbon` has no free tier and costs 2.5 to 5 times as much. The Meta CIO
only sees structured signals that code has already checked, so most of the hard work is done before it runs. Try
`gemini-4-carbon` or `claude-sonnet-5-5` on the evaluation set (AI_SYSTEM_DESIGN section 9) and switch only if the
scores improve.

**Gemini Embedding 2 instead of MiniLM.** It reads 8,192 tokens, which covers our chunks with room to spare. It
handles Hindi and the other stored languages for later questions. It uses the same key as the other calls.
Indexing a 300-page annual report costs about two cents in batch mode. Store `embedding_model` and the dimension
with every chunk, because changing models means re-indexing.
Local alternative if the team wants no network calls for search: `BAAI/bge-m3`. It is multilingual with
8,192-token input, but it is heavy on a laptop CPU.

**Text, not whole PDFs, goes to the model.** Gemini can read PDFs directly. However, the evidence tag and the
future PDF inspector need a page number **and** a bounding box. PyMuPDF gives every word with its position; the
model gets text with page markers; the validator finds the quote and looks up its box. Gemini's image input is
only for scanned tables that Tesseract cannot read, and those findings get lower confidence.

**Numbers come from XBRL, not from the LLM.** Financial statements for the Forensic Accounting agent come from
NSE/BSE XBRL filings where they exist. The LLM never reads a number that code then calculates with.

---

## 5. Privacy and safety rules for every model call

| Data | Where it may go |
|---|---|
| Public filing text, derived metrics, graph paths | Any configured model, free tier included (it is public) |
| User questions in Ask, profile fields | **Paid tier only** once real users exist; until then, Ask on the free tier is for team test accounts only |
| Name, email, phone, holdings quantities | Never sent to any model |

- Ask receives only the explanation style and the investment horizon from the profile. That is enough to word the
  answer, and it is all the DPDP Act purpose allows (SECURITY.md section 8.4).
- Filing text stays inside delimiters and is never treated as an instruction (prompt-injection rule, AGENT.md
  rule 8).
- Ask tools are read-only and whitelisted: `get_report`, `get_flags`, `get_entities`, `search_filings`. Google
  Search grounding stays **off**: answers come from our evidence only.
- **Advice guard.** A cheap first step spots buy, sell, price-target and "is it safe" questions and answers with the
  fixed policy reply plus the open flags (as the preview does).
- **Output check.** Before anything is shown, code scans for banned wording ("fraud", "scam", "buy", "sell",
  price targets, AGENT.md section 6). If it finds any, the answer is regenerated once; if it fails again, the
  user sees the templated reply.
- Every call logs model, `prompt_version`, tokens and latency (AI_SYSTEM_DESIGN section 10).

---

## 6. What it will cost (estimate)

The token counts per analysis below are estimates for one full company analysis after a new annual report.
Measure the real numbers from the gateway logs once it runs.

| Step | Tokens (estimate) | Model | Cost at December 2026 prices |
|---|---|---|---|
| Extraction, about 20 calls over the targeted sections | 40k in, 10k out | `gemini-3.5-flash-lite` | $0.037 |
| Meta CIO | 8k in, 6k out (thinking included) | `gemini-3.8-flash` | $0.029 (from Jan 2027: $0.057) |
| Plain and technical rewrites | 2 × (3k in, 1k out) | `gemini-3.5-flash-lite` | $0.007 |
| Embedding the whole report, batch | 200k | `gemini-embedding-2` | $0.020 |
| **Total per company** | | | **about $0.09** (about $0.12 from Jan 2027) |

- A 50-company demo set costs about **$5 to $6** on the paid tier, less with the Batch API for backfills. On the
  free tier the same work fits only if it is spread over several days.
- **Ask:** about 6k tokens in (report plus five passages) and 600 out on `gemini-3.8-flash` is about **$0.007 per
  question** (about $0.013 from January 2027).
- The free-tier daily limit is the real constraint, not cost. At about 20 Flash calls a day, we can produce about
  20 Meta CIO reports a day per project. So analyse watchlist companies first and cache everything (AI_SYSTEM_DESIGN
  section 11).

---

## 7. What to build

**Model gateway** (`backend/app/llm/`), as AI_SYSTEM_DESIGN section 3 already describes:

- one entry point, roughly `generate(task, schema, payload)`; agents name a *task*, never a model
- the model for each task comes from settings: `LLM_MODEL_EXTRACT`, `LLM_MODEL_EXTRACT_RETRY`, `LLM_MODEL_REASON`,
  `LLM_MODEL_ASK`, `LLM_MODEL_LIGHT`, `EMBEDDING_MODEL`, `EMBEDDING_DIM`. Add these to `backend/.env.example`
  with empty values and comments
- a fallback chain per task: same-tier Gemini model, then `claude-haiku-5-5` if the team enables it
- a rate limiter per model (the quota is per model and project), retries with backoff, and a response cache keyed
  by model, `prompt_version` and input hash
- Google's Python SDK `google-genai`, added with `uv add google-genai`. LangGraph orchestrates the agents; the
  gateway makes the model calls. A model change is then a settings change.

**Prompts** live in `backend/app/agents/prompts/` with a `prompt_version`. Each change runs the regression set
(AI_SYSTEM_DESIGN section 9.3).

**Report shape.** Store `summary_plain`, `summary_balanced` and `summary_technical` on each report. The feed and
report screens then pick the style the user chose, with no model call per page view.

**Ask API.** Two changes to [API_SPECIFICATION.md](API_SPECIFICATION.md) section 8.4, made first:

1. `POST /companies/{company_ref}/ask` is limited to analysts today, but the app shows Ask to every investor.
   Proposal: open it to investors with a daily per-user limit.
2. The panel also answers questions about the whole feed ("About your feed"). Add `POST /ask` with an optional
   `company_ref`.

The reply keeps the preview's shape, `{ text, sources[] }`, plus `confidence`. Streaming over SSE can come later.

**Frontend.** Replace `src/lib/sample/assistant.ts` and `companies.ts` with API calls through TanStack Query
(ENGINEERING_PLAN section 6.2, step 1). The screens do not change.

---

## 8. Build order

| Step | Work | Shows up in the app as |
|---|---|---|
| A | Gateway, settings and keys in `backend/.env`; a regression set of 10 to 20 hand-labelled filing sections | nothing yet |
| B | DocSynthesizer on Flash-Lite with the validator; PyMuPDF boxes; Gemini Embedding 2 into ChromaDB | real document flags with evidence tags |
| C | Scorer and Meta CIO; the three summary styles | real scores, summaries and "Why it was flagged" |
| D | Ask agent (tools, search over filings, advice guard, output check) | the Ask panel stops being a preview |
| E | Run the evaluation; try `gemini-4-carbon` / `claude-sonnet-5-5` for the Meta CIO; translations | upgrades only where the numbers improve |

This follows weeks 3 to 5 of [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md).

---

## 9. Decisions for the team

1. **Approve the model line-up in section 1.** It keeps Gemini and only updates model versions.
2. **Billing.** Create one paid Gemini project with a spend cap before real users can use Ask (free-tier content
   is used by Google to improve its products).
3. **Claude Haiku 5.5 as the paid fallback:** yes or no. `ANTHROPIC_API_KEY` is already in `.env.example`.
4. **Groq:** remove it from the docs, or keep it and pick current models.
5. **Ask for investors.** Open the endpoint to investors (an API spec change), and set the daily question limit.
6. **Embeddings:** `gemini-embedding-2` (recommended) or local `bge-m3`.
7. **Evaluation on real companies.** AI_SYSTEM_DESIGN section 9.1 uses real cases. RULES.md forbids attaching
   flags or scores to real companies in the product or in sample data. Agree where evaluation results are stored,
   for example outside the repository and never shown in the app.

## 10. Docs to update once decided

AI_SYSTEM_DESIGN section 3 · AGENT.md (DocSynthesizer and Meta CIO technology rows) · Tech_Stack sections 2, 5 and
11 · PRD MVP item 4 · ENGINEERING_PLAN (decision record) · RULES.md section 2, "Product AI / data" row ·
`backend/.env.example` · CHANGELOG.

---

**Sources (checked 2026-11-29):** Google AI Studio docs: models, pricing, rate limits
(`aistudio.google.com/docs/models`, `/docs/pricing`, `/docs/rate-limits`). Anthropic model and pricing table.
Groq deprecations page (`console.groq.com/docs/deprecations`).
