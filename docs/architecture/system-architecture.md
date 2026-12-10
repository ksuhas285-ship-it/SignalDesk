# SignalDesk System Architecture

## 1. Ten-Layer Architecture Map

1. **User Interface (`app/page.tsx`, `components/SignalDeskApp.tsx`, `components/MarketPulseStrip.tsx`, `components/BriefingStudio.tsx`)**: React 19 + Tailwind CSS v4 terminal with four workspaces (Research & Debate Desk, Market Shock & Quarantine, Paper Portfolio & Stress Tests, Calibration & Methodology), citation inspection drawer, live/cached market pulse, and `LIVE VERIFIED` / `CONFIGURED (UNVERIFIED)` / `SAFE MODE` status badges.
2. **API Routes & Request Validation (`app/api/**`)**: Next.js 16.5.1 App Router handlers with strict Zod schema validation, rate limiting (`lib/rate-limit.ts`), and server-side-only secret access (`LLM_API_KEY`). Client-supplied trust metadata (`trust_tier`, `trust_state`, `verified`) is rejected with HTTP 400.
3. **Application Orchestration (`lib/agents.ts`)**: Coordinates corpus retrieval, context firewall admission, concurrent Bull/Bear execution, deterministic claim verification, Skeptic audit, bounded evidence scoring, RBI/SEBI shock checks, and evidence graph assembly.
4. **Agent & LLM Services (`lib/llm.ts`, `lib/agents.ts`)**: OpenAI-compatible structured JSON client targeting `openai/gpt-oss-120b` by default (`LLM_MODEL` override). Enforces strict plain-object JSON parsing, 14s timeout, runtime live-verification tracking (`getLlmRuntimeStatus`), and automatic deterministic safe-mode fallback.
5. **Source Ingestion & Trust Verification (`lib/source-registry.ts`, `lib/source-trust.ts`, `lib/source-ingestion.ts`, `lib/context-firewall.ts`, `lib/guard.ts`, `lib/verify.ts`, `lib/freshness.ts`, `lib/financial-quantities.ts`, `lib/publisher-independence.ts`)**: Enforces the evidence trust state machine (`UNTRUSTED` → `CANDIDATE` → `VERIFIED_PRIMARY` / `VERIFIED_SECONDARY` / `CORROBORATED` / `QUARANTINED` / `REJECTED` / `EXPIRED`), HTTPS + redirect + DNS public-IP SSRF checks, UTC publication-date parsing, exact contiguous quote offset matching, numerical context verification, and cross-source contradiction detection.
6. **Quantitative Research Engine (`scripts/quant.py`, `data/calibration.json`, `reports/forecast_evaluation.json`)**: Offline Python pipeline using purged expanding walk-forward validation (`purge_sessions = 20`) plus an untouched final chronological holdout to compute calibrated priors and eligibility gates.
7. **Portfolio & Risk Engine (`lib/portfolio.ts`, `data/prices.json`)**: Builds risk-constrained paper allocations (`<= 15%` single name, `<= 35%` sector, `>= 20%` cash floor, `<= 12%` modeled stress loss & historical drawdown), computes historical and parametric 95%/99% VaR/CVaR, retains 100% cash when no qualifying candidates exist, and re-runs all guardrails post-allocation.
8. **Storage & Persistence (`data/docs.jsonl`, `data/prices.json`, `data/calibration.json`, in-memory feed store)**: Read-only local JSON/JSONL research corpus plus process-local in-memory storage for live judge feed submissions (resets on cold restart).
9. **External Integrations (`lib/llm.ts`, `lib/yahoo-market.ts`, `lib/source-ingestion.ts`, `lib/translate.ts`)**: Groq/OpenAI-compatible LLM endpoint, Yahoo Finance chart snapshots (with cached fallback), allowlisted HTTPS primary sources (RBI, SEBI, NSE, BSE, MCA, corporate IR), and multilingual translation with protected financial tokens.
10. **Observability, Error Handling & Security (`app/api/health/route.ts`, `lib/verification-metrics.ts`, `scripts/redteam.ts`)**: Health endpoint distinguishing `live_verified`, `configured_unverified`, and `safe` modes; bounded timeouts; rate limiting; 38-case automated red-team harness.

## 2. System Architecture & Trust Boundaries

```mermaid
flowchart TB
    User["User / Judge Browser"] --> UI["Next.js 16 Frontend<br/>SignalDeskApp · MarketPulseStrip · BriefingStudio"]

    subgraph Server["Next.js App Router Backend (Trusted Server Boundary)"]
        API["API Routes & Zod Validation<br/>/api/analyze · /api/feed · /api/docs/[id]<br/>/api/portfolio · /api/health · /api/calibration<br/>/api/market/live · /api/translate · /api/tts"]

        subgraph Firewall["Trust & Verification Boundary"]
            Ingest["Source Ingestion & Allowlist<br/>HTTPS · Redirects · DNS SSRF · Date · Quote Offsets"]
            Guard["Manipulation & Injection Guard<br/>HTML/XML · Homoglyphs · Bidi · Hindi/Hinglish · Hype"]
            CF["Context Firewall & Trust State Machine<br/>Blocks UNTRUSTED / QUARANTINED / REJECTED / EXPIRED"]
        end

        Orch["Research Orchestrator (lib/agents.ts)"]
        Council["Bull · Bear (Concurrent) → Verifier → Skeptic → Judge"]
        Verify["Deterministic Claim & Numerical Verifier (lib/verify.ts)"]
        Shock["RBI Macro & Tier-1 Regulatory Fraud Gate (lib/shock.ts)"]
        Port["Paper Portfolio & Post-Allocation Risk Engine (lib/portfolio.ts)"]
        Store["Local Corpus & Process-Local Feed Store<br/>docs.jsonl · prices.json · calibration.json"]
    end

    subgraph Offline["Offline Quantitative Validation"]
        Quant["Python Purged Walk-Forward Pipeline<br/>scripts/quant.py → calibration.json"]
    end

    subgraph External["Untrusted External Network"]
        LLM["LLM Provider (Groq / OpenAI-Compatible)<br/>Default: openai/gpt-oss-120b"]
        Sources["Allowlisted Primary Sources<br/>RBI · SEBI · NSE · BSE · MCA · Corporate IR"]
        Yahoo["Yahoo Finance Chart API<br/>(Snapshot Only — Never Tier-1 Filing)"]
    end

    UI --> API
    API --> Ingest
    API --> Guard
    Ingest <--> Sources
    Guard --> CF
    Ingest --> CF
    Store --> CF
    CF -->|"Admitted Docs Only"| Orch
    Orch --> Council
    Council <-->|"Structured JSON + Safe-Mode Fallback"| LLM
    Council --> Verify
    Verify --> Shock
    Shock --> Orch
    API --> Port
    Store --> Port
    API --> Yahoo
    Quant -.->|"Precomputed Priors & Eligibility"| Store
```
