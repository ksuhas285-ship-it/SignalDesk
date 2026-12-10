# Agent Workflow & System Interaction Sequence

## 1. End-to-End Request Sequence

```mermaid
sequenceDiagram
    actor User as Investor / Judge
    participant API as Next.js API (/api/analyze, /api/feed)
    participant Guard as Source Ingestion & Manipulation Guard
    participant FW as Context Firewall
    participant BB as Bull & Bear Agents (Parallel)
    participant Ver as Deterministic Verifier (lib/verify.ts)
    participant Sk as Skeptic Auditor
    participant Judge as Deterministic Judge & Shock Gate
    participant Risk as Portfolio & Risk Engine

    User->>API: Submit ticker or live feed item (+ optional URL)
    API->>Guard: Strict Zod validation + SSRF/HTTPS/Date/Quote + Injection checks
    Guard->>FW: Assign server-derived trust state (never client-supplied)
    FW-->>API: Quarantined / Rejected items logged with 0.00pp impact
    FW->>BB: Admitted docs only (JSON-isolated untrusted data envelope)
    BB-->>Ver: Candidate Bull & Bear claims with exact doc_id + quote
    Ver->>Ver: Exact passage offsets + numeric field match + polarity + freshness + conflicts
    Ver->>Sk: Verified claims summary + dropped/quarantined counts
    Sk-->>Judge: Bounded challenge codes (no new claims or probabilities)
    Judge->>Judge: 0.50 prior + bounded verified evidence delta + RBI/SEBI shock gate
    Judge-->>User: Final thesis, invalidation criteria, verified citations & evidence graph
    User->>Risk: Request paper portfolio (/api/portfolio)
    Risk->>Risk: Filter qualifying candidates (or retain 100% cash) + VaR/CVaR + stress tests + post-allocation guardrails
    Risk-->>User: Allocation plan + guardrail pass/fail + paper-trading disclaimer
```

## 2. Four-Agent Council Responsibilities

```mermaid
flowchart LR
    Admitted["Admitted Evidence<br/>(Context Firewall Output)"]

    Admitted --> Bull["Bull Analyst<br/>Identifies strongest positive<br/>company evidence (max 8 claims)<br/>No probabilities or advice"]
    Admitted --> Bear["Bear Analyst<br/>Identifies downside risks,<br/>valuation & deterioration (max 8 claims)<br/>No probabilities or advice"]

    Bull --> Verifier["Deterministic Claim Verifier<br/>Exact quote · Numeric context<br/>Polarity · Freshness · Contradictions"]
    Bear --> Verifier

    Verifier -->|"Verified Claims Only"| Skeptic["Skeptic Auditor<br/>Emits structured challenge codes only<br/>(e.g. QUANT_MODEL_NOT_ROBUST,<br/>LIMITED_PRIMARY_SOURCES,<br/>CONFLICTING_SIGNALS)"]

    Verifier --> Judge["Deterministic Judge<br/>Neutral 0.50 prior + bounded delta<br/>+ Tier-1 RBI/SEBI shock gate<br/>+ Explicit doc_id driver attribution"]
    Skeptic --> Judge
```

## 3. Why the LLM Cannot Override Verification

- **Subordinate Generation**: Bull, Bear, and Skeptic outputs are parsed with strict Zod schemas and verified against `evidenceDocsById` before reaching the Judge. Unverified claims are dropped and counted in `citation_stats`.
- **Deterministic Fallback**: If `LLM_API_KEY` is missing, invalid (HTTP 401/403), times out (14s), or returns malformed/non-object JSON, `callStructuredLLM()` falls back automatically to deterministic evidence extraction in `safe` mode.
- **No Probability Hijacking**: Agents cannot output probabilities or portfolio weights; `p_final` is computed deterministically from `p_prior`, bounded verified evidence contributions, and Tier-1 verified RBI/SEBI shock gates.
