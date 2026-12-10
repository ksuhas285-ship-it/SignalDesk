# SignalDesk

> **Find the signal. Challenge the noise. Research with evidence.**

SignalDesk is an evidence-gated, manipulation-aware autonomous AI research desk built for Indian equities (NSE/NIFTY 50) for **PromptWaves 2026**. Rather than letting an LLM hallucinate stock tips or absorb unverified social-media rumours, SignalDesk enforces a strict server-side source trust state machine, deterministic passage & numerical citation verification, multi-perspective adversarial debate (Bull, Bear, Skeptic, Judge), honest walk-forward probability calibration, and non-bypassable paper-portfolio risk guardrails.

---

## Key Capabilities

- **Four-Agent Research Council**: Runs **Bull** and **Bear** analysts concurrently on firewall-admitted evidence, verifies every claim deterministically, audits evidence gaps via an independent **Skeptic**, and synthesizes a bounded, attributable conclusion via the **Judge**.
- **Deterministic Citation & Numerical Verification**: Every claim must match an exact contiguous passage with token/unit boundary enforcement, entity consistency, numeric field binding, polarity alignment, freshness windows, and cross-source contradiction detection (`lib/verify.ts`).
- **Live Primary-Source Verification**: Independently retrieves and verifies allowlisted HTTPS URLs (RBI, SEBI, NSE, BSE, MCA, official corporate IR) with redirect validation, DNS public-IP SSRF defense, UTC publication-date extraction (including RBI's `Date : Dec 10, 2026` format), and exact quote offsets (`lib/source-ingestion.ts`).
- **Manipulation & Prompt-Injection Resistance**: Defends against HTML/XML injections, zero-width/bidi obfuscation, Cyrillic homoglyphs, Base64/hex payloads, Hindi/Hinglish overrides, fake fraud rumours, client-supplied trust-tier spoofing, and negated/contradictory RBI rate shocks (`38/38` red-team attacks defended).
- **Honest Calibration & Abstention**: Uses purged expanding walk-forward validation (`scripts/quant.py`) and honestly retains a `0.50` neutral prior while `forecast_eligible: false`—never manufacturing fake predictive edge.
- **Risk-Managed Paper Portfolio**: Enforces post-allocation single-name (`<= 15%`), sector (`<= 35%`), cash-floor (`>= 20%`), stress-loss (`<= 12%`), and historical drawdown (`<= 12%`) guardrails, retaining **100% cash** when no candidates qualify (`lib/portfolio.ts`).
- **Transparent Operational Modes**: Clearly distinguishes `LIVE VERIFIED` (at least one outbound LLM call succeeded), `CONFIGURED (UNVERIFIED)` (API key present, not yet verified), and `SAFE MODE` (deterministic fallback), alongside live vs cached Yahoo Finance market pulse indicators.

---

## Architecture

```mermaid
flowchart TB
    User["Investor / Judge Browser"] --> UI["Next.js 16 Frontend<br/>SignalDeskApp · MarketPulseStrip · BriefingStudio"]

    subgraph Server["Next.js App Router Backend (Trusted Boundary)"]
        API["API Routes & Strict Zod Validation<br/>/api/analyze · /api/feed · /api/docs/[id] · /api/portfolio<br/>/api/health · /api/calibration · /api/market/live · /api/translate · /api/tts"]
        Gate["Source Ingestion + Manipulation Guard + Context Firewall<br/>HTTPS · Redirects · DNS SSRF · Date · Quote · Injection Filter"]
        Orch["Research Orchestrator (lib/agents.ts)<br/>Bull + Bear (Parallel) → Deterministic Verifier → Skeptic → Judge"]
        Shock["Tier-1 RBI Repo-Rate & SEBI Fraud Gate (lib/shock.ts)"]
        Port["Paper Portfolio & Post-Allocation Risk Engine (lib/portfolio.ts)"]
        Store["Local Corpus & Process-Local Feed Store<br/>data/docs.jsonl · data/prices.json · data/calibration.json"]
    end

    subgraph External["Untrusted External Network"]
        LLM["Groq / OpenAI-Compatible LLM<br/>Default: openai/gpt-oss-120b"]
        Primary["Allowlisted Primary Sources<br/>RBI · SEBI · NSE · BSE · MCA · Corporate IR"]
        Yahoo["Yahoo Finance Chart API (Market Snapshot Only)"]
    end

    UI --> API
    API --> Gate
    Gate <--> Primary
    Store --> Gate
    Gate -->|"Admitted Docs Only"| Orch
    Orch <-->|"Structured JSON + Safe Fallback"| LLM
    Orch --> Shock
    API --> Port
    Store --> Port
    API --> Yahoo
```

See detailed architecture, sequence, and methodology docs:
- [System Architecture](docs/architecture/system-architecture.md)
- [Agent Workflow & Sequence Diagrams](docs/architecture/agent-workflow.md)
- [Forecasting & Calibration Methodology](docs/research/forecasting-methodology.md)
- [Portfolio & Risk Methodology](docs/research/risk-methodology.md)
- [Full Test & Verification Results](docs/testing/test-results.md)
- [Post-Hardening Audit](AUDIT_AFTER.md)

---

## Research & Risk Methodology

- **Quantitative Prior**: Evaluated via 4-fold purged expanding walk-forward validation (`20`-session purge gap, `2,261` OOF observations) plus an untouched chronological holdout (`scripts/quant.py`, `reports/forecast_evaluation.json`). Because unshrunk models (`alpha > 0`) underperformed the `0.50` Brier baseline (`0.2512`–`0.2534` vs `0.2500`), SignalDesk selects `alpha = 0.0`, sets `forecast_eligible: false`, and keeps all 20 company priors at **`0.50`**.
- **Bounded Evidence Adjustments**: Only verified, admitted company-specific claims or Tier-1 verified RBI/SEBI shock events may shift `p_final`, with every driver named by `doc_id` in `adjustments` and `thesis`.
- **Portfolio Risk**: Separates historical observations (drifting-weight buy-and-hold over common dates), parametric VaR/CVaR (95%/99%), and illustrative stress tests. Retains **100% cash** when no candidates clear the hurdle, passing all post-allocation guardrails.

---

## Technology Stack

- **Frontend**: Next.js 16.5.1 (App Router, Turbopack), React 19.3.1, TypeScript 5, Tailwind CSS 4, Lucide React, Recharts.
- **Backend & Validation**: Next.js Route Handlers, Zod 4.6.7, MiniSearch 7.2.0.
- **LLM Provider**: OpenAI-compatible Chat Completions API (Groq default), default model **`openai/gpt-oss-120b`**, automatic deterministic Safe Mode fallback.
- **Market Data**: Yahoo Finance chart API with cached daily fallback (`lib/yahoo-market.ts`, `data/prices.json`).
- **Quantitative Offline Scripts**: Python 3.11, pandas, numpy, scikit-learn (lazy-imported for offline training).
- **Testing**: Vitest 5.1.2, `tsx` red-team harness (`scripts/redteam.ts`), Python `unittest` (`scripts/test_quant.py`), ESLint 10.

---

## Installation & Local Development

### Prerequisites
- Node.js `>= 20.x` (tested on `v22.14.0`) and npm
- Python `>= 3.10` with `pandas` and `numpy` (for `scripts/test_quant.py`)

### Setup & Validation (Bash / macOS / Linux)
```bash
cp .env.example .env.local
npm ci
npm test
npm run lint
npm run redteam
npm run build
PYTHONPATH=scripts python3 -m unittest scripts/test_quant.py -v
npm run dev
```

### Setup & Validation (Windows PowerShell)
```powershell
Copy-Item .env.example .env.local
npm ci
npm test
npm run lint
npm run redteam
npm run build
$env:PYTHONPATH="scripts"; python -m unittest scripts/test_quant.py -v
npm run dev
```

### Screenshots
See [docs/screenshots/README.md](docs/screenshots/README.md) for capturing genuine local screenshots at `1440x900` (headless Chromium inside the automated build container blocks localhost URLs, so no placeholder images are committed).

---

## Environment Variables

Copy `.env.example` to `.env.local` (never commit `.env.local` or real credentials):

| Variable | Required | Default | Description |
| :--- | :---: | :--- | :--- |
| `LLM_API_KEY` | Optional | *(empty → Safe Mode)* | Groq or OpenAI-compatible API key. Server-side only; never exposed to the browser or API responses. |
| `LLM_BASE_URL` | Optional | `https://api.groq.com/openai/v1` | OpenAI-compatible Chat Completions base URL. |
| `LLM_MODEL` | Optional | `openai/gpt-oss-120b` | Production LLM model ID. Do not use deprecated `llama-3.3-70b-versatile`. |

---

## API Documentation

| Method | Route | Purpose | Request / Validation | Key Response Fields |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Runtime & LLM verification health | None | `ok`, `docs`, `companies`, `llm_configured`, `llm_live_verified`, `llm_model`, `mode` (`live_verified` \| `configured_unverified` \| `safe`) |
| `POST` | `/api/analyze` | Run 4-agent evidence-gated analysis | `{ company: string }` (Zod validated) | `p_prior`, `p_final`, `direction`, `confidence`, `thesis`, `debate`, `adjustments`, `citation_stats`, `quarantined_feed`, `evidence_graph`, `mode` |
| `POST` | `/api/feed` | Submit live news/rumour/URL for verification | `{ company, text, source_url? }` (strict Zod; rejects client `trust_tier`/`trust_state` with HTTP 400) | `verdict`, `admission`, `source_verification`, `probability_before`, `probability_after`, `probability_delta`, `updated_analysis` |
| `GET` | `/api/docs/[id]` | Inspect full document, provenance & freshness | Path param `id` | `doc_id`, `type`, `trust_tier`, `trust_state`, `source`, `text`, `provenance`, `freshness`, `admission` |
| `POST` | `/api/portfolio` | Build risk-managed paper portfolio | `{ capital_inr: number }` | `positions`, `cash_pct`, `cash_inr`, `stress_tests`, `historical_risk`, `guardrails` |
| `GET` | `/api/calibration` | Retrieve walk-forward calibration summary | None | `forecast_eligible`, `brier_skill_pct`, `selected_shrinkage_alpha`, `walk_forward_folds`, `priors` |
| `GET` | `/api/market/live` | Fetch live/cached market pulse snapshots | Query `?symbols=...` | `results[]` with `status` (`recent_vendor_snapshot` \| `delayed_or_stale_vendor_snapshot` \| `cached_fallback`) |
| `POST` | `/api/translate` | Translate verified briefing preserving tickers/numbers | `{ language: 'en'\|'hi'\|'kn'\|'mr', texts: string[] }` | `translations[]` |
| `POST` | `/api/tts` | Optional voice synthesis for verified briefing | `{ text, language }` | Audio stream or graceful fallback status |

---

## Data Sources & Attribution

- **Local Research Corpus (`data/docs.jsonl`, 144 records)**: Contains Tier-2 Yahoo Finance (`yfinance`) price/volume summaries explicitly classified as `type: "market_snapshot"` (never `filing`), fundamentals snapshots (`type: "result"`), Tier-3 financial news, and Tier-4 social/rumour fixtures (including `RELIANCE-N-003` from Facebook as `social`, Tier 4).
- **Live Allowlisted Primary Sources (`lib/source-registry.ts`)**: `rbi.org.in`, `sebi.gov.in`, `nseindia.com`, `bseindia.com`, `mca.gov.in`, and allowlisted corporate investor-relations domains (issuer-bound so `tcs.com` cannot verify `HDFCBANK`).
- **Historical Prices (`data/prices.json`)**: Daily closing series used for walk-forward calibration and historical portfolio risk. See [DATA_SOURCES.md](DATA_SOURCES.md) for full attribution.

---

## Security & Known Limitations

- **Trust Tiers & Firewall**: Server-derived trust states (`UNTRUSTED` → `VERIFIED_PRIMARY` / `VERIFIED_SECONDARY` / `QUARANTINED` / `REJECTED` / `EXPIRED`) prevent untrusted documents from entering LLM context.
- **Rate Limiting & Timeouts**: Per-client rate limits on API routes; 6s timeout & 1 MB cap on external source fetches; 14s timeout on LLM requests.
- **Process-Local State**: Live feed items submitted via `/api/feed` are held in process memory and reset on server restart/redeploy. Persistent production use would require a database (e.g., Postgres/Redis).
- **Forecast Limitations**: Current quantitative features do not beat the `0.50` neutral baseline out-of-sample; `forecast_eligible` remains `false`.

---

## AI Disclosure

- **Runtime AI**: Optional Groq/OpenAI-compatible LLM (`openai/gpt-oss-120b`) assists Bull, Bear, and Skeptic claim extraction under strict deterministic verification and Safe Mode fallback.
- **Development AI**: AI coding assistants (including Gemini) were used during architecture, hardening, testing, and documentation review, with all code and test outputs verified directly against the repository. See [AI_DISCLOSURE.md](AI_DISCLOSURE.md).

---

## Risk Disclosure

> **SignalDesk is an educational research and paper-trading system. It does not provide investment advice, execute real trades or guarantee returns.**

---

## Future Improvements

- Persistent database backing for live submitted feed items and historical audit trails.
- Automated ingestion of live NSE/BSE/SEBI PDF corporate filings with table-aware extraction.
- Expanded fundamental, earnings-surprise, and macro-regime features tested under strict prospective walk-forward validation.
