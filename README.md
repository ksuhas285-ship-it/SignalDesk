# SignalDesk

SignalDesk is an evidence-gated Indian equity research terminal for NSE large-cap stocks. It pairs a 4-agent research debate (Bull, Bear, Skeptic, Judge) with deterministic quote verification, a pre-debate provenance firewall, walk-forward calibration gating, and portfolio tail-risk analysis.

**Educational and research use only.** SignalDesk is not a SEBI-registered investment advisor. All portfolio allocations are simulated paper positions with no guaranteed returns.

---

## Core Design Principles

1. **Deterministic verification over model fluency.** Every numerical or factual claim emitted by an agent must match a substring in an admitted source document (`lib/verify.ts`), pass entity/metric/unit/polarity/temporal checks, and survive cross-source conflict detection. Unverified claims are dropped before the final thesis is rendered.
2. **Untrusted text never enters agent context.** Manual submissions, social posts, prompt injections, and unverified rumours are screened by `lib/guard.ts` and `lib/context-firewall.ts`. Tier-4 inputs are quarantined or rejected pre-debate and cannot shift committed forecast probabilities.
3. **Abstain when out-of-sample skill is absent.** The walk-forward quantitative pipeline (`scripts/quant.py`) evaluates 4 purged development folds plus a 30% chronological holdout. When no model beats the 0.50 neutral Brier baseline out-of-sample (`forecast_eligible: false`), the application refuses to emit directional edge and defaults to a 50.0% prior—keeping paper allocations in 100% cash rather than fabricating conviction.
4. **Honest runtime state.** `/api/health` distinguishes between `live_verified` (at least one live LLM completion succeeded), `configured_unverified` (credentials present, not yet tested), and `safe` (deterministic fallback mode).

---

## Architecture

```mermaid
flowchart LR
  U[User / Feed Input] --> G[Provenance & Guardrail Gate<br/>lib/guard.ts · lib/source-trust.ts]
  G -->|QUARANTINED / REJECTED| Q[Quarantine Log<br/>0.0% Forecast Delta]
  G -->|ADMITTED Tier 1–3| F[Context Firewall<br/>lib/context-firewall.ts]
  D[(Curated Corpus + Yahoo Snapshot + RSS<br/>data/docs.jsonl)] --> F
  F --> A[4-Agent Council<br/>Bull · Bear · Skeptic · Judge<br/>lib/agents.ts · lib/llm.ts]
  A --> V[Deterministic Claim Verifier<br/>lib/verify.ts]
  V --> R[Research Desk UI & Citation Drawer<br/>components/terminal/*]
  V --> P[Paper Portfolio & Tail Risk<br/>lib/portfolio.ts]
  QNT[Walk-Forward Calibration<br/>scripts/quant.py] --> P
  QNT --> R
```

---

## Repository Layout

| Path | Purpose |
| :--- | :--- |
| `app/` | Next.js 16 App Router pages, `layout.tsx`, `globals.css`, and API route handlers (`app/api/*`) |
| `components/terminal/` | Modular terminal UI (`AppShell`, `ResearchDeskView`, `MarketShockView`, `PortfolioRiskView`, `CalibrationAuditView`, `SourceInspectorDrawer`, `primitives`) |
| `components/SignalDeskApp.tsx` | Client state orchestrator connecting the 4 workspaces to backend routes |
| `lib/agents.ts` | Multi-agent debate orchestration, deterministic safe-mode synthesis, and fraud/shock integration |
| `lib/llm.ts` | Groq/OpenAI-compatible client (`openai/gpt-oss-120b` default), strict plain-object JSON validation, and timeout fallback |
| `lib/guard.ts` | Injection, astroturfing, and rumour screening with step-by-step audit traces |
| `lib/source-trust.ts`, `lib/source-provenance.ts`, `lib/source-ingestion.ts` | 4-tier source taxonomy, canonical URL checks, SHA-256 integrity, and freshness classification |
| `lib/context-firewall.ts` | Pre-debate admission gate separating verified evidence from quarantined noise |
| `lib/verify.ts` | Exact quote offset matching and entity/metric/numeric/polarity/temporal verification |
| `lib/shock.ts` | RBI monetary policy negation/contradiction guards and verified regulatory-fraud detection |
| `lib/portfolio.ts` | Inverse-volatility paper allocator, 15%/35%/20% hard caps, Historical/Parametric VaR & CVaR, stress tests |
| `scripts/quant.py` | Purged walk-forward cross-validation and holdout calibration pipeline |
| `scripts/redteam.ts` | 38-case adversarial red-team suite (injections, fake RBI shocks, fabricated sources) |
| `data/docs.jsonl` | Curated research corpus (market snapshots reclassified as `market_snapshot` Tier 2; social posts as Tier 4) |

---

## Quick Start

### Prerequisites

- Node.js 22+ and npm
- Python 3.10+ (for `scripts/quant.py` and `scripts/test_quant.py`)

### 1. Install Dependencies

**Bash (macOS / Linux):**
```bash
npm ci
```

**PowerShell (Windows):**
```powershell
npm ci
```

### 2. Configure Environment (Optional)

SignalDesk runs out-of-the-box in deterministic **Safe Mode** with zero API keys. To enable live multi-agent synthesis via a Groq-compatible or OpenAI-compatible endpoint, copy `.env.example` to `.env.local`:

```bash
cp .env.example .env.local
```

```env
LLM_API_KEY=your_api_key_here
LLM_BASE_URL=https://api.groq.com/openai/v1
LLM_MODEL=openai/gpt-oss-120b
```

| Variable | Default | Behavior |
| :--- | :--- | :--- |
| `LLM_API_KEY` | unset | If unset or invalid, the engine falls back to deterministic Safe Mode without throwing. |
| `LLM_BASE_URL` | `https://api.groq.com/openai/v1` | Any OpenAI-compatible `/chat/completions` base URL. |
| `LLM_MODEL` | `openai/gpt-oss-120b` | Production default; invalid JSON or timeouts trigger automatic Safe Mode fallback. |

### 3. Run Development or Production Server

```bash
# Development
npm run dev

# Production build & start
npm run build
npm run start
```

Open `http://localhost:3000`.

---

## Verification & Test Suites

Run the full verification pipeline:

```bash
# Unit & integration tests (Vitest)
npm test

# Linter
npm run lint

# Adversarial security & provenance red-team suite (38 attacks)
npm run redteam

# Production build check
npm run build

# Python quantitative calibration tests
PYTHONPATH=scripts python3 -m unittest scripts/test_quant.py -v
```

Latest verified test counts and detailed outputs are recorded in [`FINAL_TEST_REPORT.md`](FINAL_TEST_REPORT.md) and [`docs/testing/test-results.md`](docs/testing/test-results.md).

---

## API Reference

| Endpoint | Method | Responsibility |
| :--- | :--- | :--- |
| `/api/health` | `GET` | Returns runtime LLM state (`live_verified`, `configured_unverified`, or `safe`) without exposing secrets. |
| `/api/analyze` | `POST` | Runs provenance screening, context firewall, 4-agent debate, and deterministic quote verification for `{ company }`. |
| `/api/docs/[id]` | `GET` | Returns full document text, SHA-256 content hash, provenance metadata, freshness, and admission decision. |
| `/api/feed` | `POST` | Screens manual/external feed submissions (`{ company, text, source_url? }`), emits guard trace, and blocks unverified probability shifts. |
| `/api/portfolio` | `POST` | Computes risk-capped paper allocations (`{ capital_inr }`), guardrail checks, Historical/Parametric VaR/CVaR, and 4 macro stress tests. |
| `/api/calibration` | `GET` | Serves walk-forward Brier, ECE, log-loss, reliability bins, and forecast eligibility gate status from `reports/forecast_evaluation.json`. |
| `/api/market/live` | `GET` | Returns polled market snapshots (`NIFTY50`, `BANKNIFTY`, `SENSEX`, and selected NSE symbol) from Yahoo Finance with packaged historical fallback (`?symbols=...`). |
| `/api/market/series` | `GET` | Returns validated historical index chart points for `NIFTY50`, `SENSEX`, or `BANKNIFTY` with `range=1d|1w|1m|3m|1y`; NIFTY alone has a clearly labelled packaged daily fallback. |
| `/api/translate` | `POST` | Translates verified research briefings (`en`, `hi`, `kn`, `mr`) while preserving tickers, citations, and numeric tokens. |
| `/api/tts` | `POST` | Synthesizes neural speech audio for investor briefings (`npm run install:voice` installs optional `msedge-tts`; falls back to browser speech synthesis). |

---

## Calibration & Honest Abstention

The quantitative module evaluates 19 NSE equities across 4 purged walk-forward development folds (`2,261` out-of-fold observations) followed by an untouched 30% chronological holdout (`2,375` observations):

- **Development OOF Brier:** `0.250000`
- **Expected Calibration Error (ECE):** `0.005529`
- **Selected Shrinkage Alpha:** `0.00`
- **Forecast Eligibility (`forecast_eligible`):** `false`

Because out-of-sample Brier skill does not beat the 0.50 neutral baseline, SignalDesk enforces abstention (`50.0%` prior) and preserves paper capital in 100% cash rather than presenting unsupported directional trades.

---

## Limitations & Disclosures

- **Simulated Corpus & Snapshots:** `data/docs.jsonl` contains curated snapshots alongside Yahoo Finance price/volume records (`market_snapshot`, Tier 2) and intentionally adversarial Tier-4 test items. It is not a live paid exchange feed.
- **Zero Risk-Free Rate Assumption:** Historical Sharpe ratios and parametric VaR/CVaR assume a 0% risk-free rate and normal daily returns for parametric estimates; neither predicts future losses.
- **Screenshots:** Local visual capture instructions are documented in [`docs/screenshots/README.md`](docs/screenshots/README.md) because automated headless browser access to `localhost` is blocked by the container environment's URL policy.
- **AI Disclosure:** Development tooling and model usage are documented in [`AI_DISCLOSURE.md`](AI_DISCLOSURE.md).
