# SignalDesk v2 — Before-upgrade audit

**Scope:** `SignalDesk_v2.zip` as uploaded on 10 December 2026. This is a source-level audit of the submitted archive, not a claim that every runtime path was executed.

## Highest-severity findings reproduced

| Area | File | Observed weakness | Judging impact | Correction in this upgrade |
|---|---|---|---|---|
| Forecast integrity | `lib/agents.ts` | An LLM-provided `delta_adjustment` could directly move the final probability, with a permitted range of ±0.18 before evidence scaling. | Forecast/reasoning (20%) | Removed model control over probabilities; use deterministic, deduplicated, direction-checked evidence adjustments. |
| Citation numeric integrity | `lib/verify.ts` | The verifier searched numbers across the full document rather than requiring the claim's value in its exact cited passage. A number from an unrelated field could pass. | Citation accuracy (20%) | Numeric, unit, currency and field checks operate on the cited quote; polarity consistency added. |
| Feed provenance | `app/api/feed/route.ts`, `lib/guard.ts` | User-supplied tier/source/type could influence trust decisions; Tier-3 content could be accepted with weak lexical corroboration. | Manipulation resistance (20%) | Strict request schema, server-created Tier-4 default, allowlisted URL fetch, date + exact passage checks, severe-claim gate. |
| Prompt injection | `lib/guard.ts` | Unicode, encoded and multilingual instruction variants were not comprehensively normalized or detected. | Manipulation resistance (20%) | NFKC/zero-width/bidi/homoglyph normalization and expanded deterministic patterns. |
| Historical shock semantics | `lib/shock.ts`, README | A genuine 2023 RBI fixture could be demonstrated as though it were a current shock. | Forecasting and manipulation resistance | Historical RBI fixture explicitly cannot trigger current macro overlay; scenario UI is labelled hypothetical unless a recent source is verified. |
| Agent architecture | `lib/agents.ts` | Bull, Bear, Skeptic and Judge could be emitted from a single combined LLM response, with LLM-controlled delta. | Forecast/reasoning (20%) | Separate Bull/Bear calls; deterministic Skeptic/Judge; only verified claims reach the probability/scoring stage. |
| Rate/cost controls | API routes | Analyze/feed APIs lacked adequate body/rate controls. | Engineering/cost (10%) | Added request body limits and best-effort per-process rate limits. |
| Quant validation | `scripts/quant.py` | Chronological train/test split did not remove the full forward-label horizon from training near the test boundary. | Forecast/reasoning (20%) | Purged chronological holdout with label maturity check and deterministic tests. |
| Source descriptions | `lib/agents.ts`, README | Some fallback text described provider snapshots as exchange filings/audited disclosures. | Citation and UX | Fallback wording now identifies provider snapshots and abstains rather than inventing a side when evidence is absent. |

## Reproduced examples

1. A TCS source passage containing `revenue Rs 100 crore` and `employee count 5000` could be used to support a fabricated claim that revenue was `Rs 5000 crore` because the old verifier searched the entire document.
2. A user-submitted headline could self-assert a high trust label or gain acceptance through weak similarity/corroboration rules.
3. A fabricated `delta_adjustment` could change the forecast without a calibrated, deterministic evidence mapping.
4. Historical February 2023 RBI data was not distinguished sufficiently from a current event in the demonstration instructions.
5. The original one-cut quant validation did not purge observations whose 20-session labels overlapped the holdout start.

## Baseline validation limits

The baseline archive did not include a reproducible production build result. Full dependency-backed checks were not assumed to have passed. No source-level audit can prove deployed multi-instance persistence, live external-provider availability or WCAG conformance without deployment/browser testing.
