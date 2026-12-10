# SignalDesk Citation Verification Methodology

## 1. Deterministic Pipeline (`lib/verify.ts` + `lib/financial-quantities.ts` + `lib/quote-context.ts`)

Every factual claim passes through 11 deterministic gates before it can be classified as a `VERIFIED FACT` or `SECONDARY-SOURCE FACT`:

1. **Malformed Check:** Rejects empty claim, empty quote, or missing `doc_id`.
2. **Document Existence:** Rejects unknown `doc_id`.
3. **Cryptographic Content Integrity:** Recomputes SHA-256 of `doc.text` and rejects `CONTENT_HASH_MISMATCH` if modified after ingestion.
4. **Source Provenance & Trust State Gate:** Rejects `UNTRUSTED`, `QUARANTINED`, `REJECTED`, Tier-4 social docs, Tier-1 docs without an approved official HTTPS URL, and Tier-3 docs without an approved publisher HTTPS URL.
5. **Entity Alias Validation:** Extracts all mentioned companies via explicit `ENTITY_ALIASES` (tickers + full legal/common names across all 20 tracked issuers) and rejects any cross-company citation (`ENTITY_MISMATCH`).
6. **Temporal & Category-Specific Freshness Gate:** Rejects future dates and enforces category-specific expiry (`intraday_price`: 1d, `price_snapshot`: 10d, `rbi_policy`: 14d, `news_report`: 14d, `transcript`: 180d, `financial_statement`: 210d, `company_announcement`: 365d). Stale documents return `STALE — HISTORICAL DOCUMENT USED FOR CURRENT EVENT`.
7. **Exact Offset-Preserving Quotation Match (`findExactQuoteOffsets`):** Normalizes permitted whitespace/Unicode while maintaining a character-by-character index map (`normToOrig[]`) back to the original document. Rejects non-contiguous matches and rejects quotes that truncate a word, decimal, comma-grouped number, or trailing unit (`Rs 500` from `Rs 5000 crore`). Records exact `[quoteStart, quoteEnd]` offsets for UI highlighting.
8. **Financial Field & Allegation Context Gate:** Verifies that metrics asserted in the claim (`revenue`, `ebitda`, `net_profit`, `employee_count`, `deposits`, `debt`, etc.) and serious allegations (`fraud`, `raid`, `probe`, `insolvency`) actually appear in the cited passage.
9. **Reporting Period & Basis Gate:** Rejects fiscal year swaps (`FY2025` vs `FY2026`), quarter swaps (`Q1` vs `Q2`), quarterly vs. annual swaps, and standalone vs. consolidated swaps.
10. **Conservative Polarity, Negation & Modality Gate:** Fails closed on local negation (`not`, `no`, `never`, `denied`, `cleared of`), reversed directional polarity (`increased` vs `declined`, `approved` vs `rejected`, `resumed` vs `suspended`, `failed` vs `succeeded`), and forecasts/hedges (`may`, `expects`) restated as established facts (`has`, `reported`).
11. **Financial Quantity, Currency & Unit Equivalence Gate (`quantitiesMatch`):**
    - Parses INR (`₹`, `Rs`, `INR`, `rupees`), USD (`$`, `USD`), `crore`, `lakh`, `thousand`, `million`, `billion`, `%`, `percentage points`/`pp`, `bps`/`basis points`, signed numbers, Indian commas (`1,25,000`), and parenthetical negatives `(500)` -> `-500`.
    - Enforces `100 bps == 1 pp`, NEVER equating `%` with `pp` or `bps`.
    - Enforces `₹1 crore != ₹1 lakh` (allows exact mathematical conversion `1 crore == 100 lakh` only when currency matches).
    - Binds each number to its local sentence metric with backward-proximity preference so multi-metric sentences (`"P/E ratio is 28.45. Return on equity is 51.2%."`) never cross-contaminate.
    - Validates the resulting `StructuredFinancialClaim` against `StructuredFinancialClaimSchema` (Zod).

## 2. Contradictory Evidence Detection (`detectContradictoryEvidence`)

When two different verified documents report conflicting values (>0.5% relative difference) for the same `(entity, metric, reportingPeriod)` and unit:
- Emits an `EvidenceConflict` record with banner `CONFLICT — TWO AUTHORITATIVE SOURCES REPORT DIFFERENT VALUES`.
- If one source has a strictly higher provenance tier (e.g., Tier 1 vs Tier 2), records `RESOLVED_BY_AUTHORITY` with `preferredDocId` while still disclosing the discrepancy to the Judge.
- If tiers are equal, marks `UNRESOLVED_CONFLICT` and forces forecast confidence downgrade to `low`.

## 3. Epistemic Claim Status & Evidence Graph (`lib/evidence-graph.ts`)

Every statement is explicitly labelled:
- `VERIFIED FACT` (Tier-1 primary verified)
- `SECONDARY-SOURCE FACT` (Tier-2 curated snapshot or corroborated Tier-3)
- `UNVERIFIED CLAIM` / `REJECTED CLAIM` (strictly `committedDelta = 0`)
- `INTERPRETATION` / `MODEL ASSUMPTION` (explicitly tagged in Judge thesis)
