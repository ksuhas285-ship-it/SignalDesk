# SignalDesk Security Audit — 10 December 2026

## Scope inspected

- `lib/guard.ts`
- `lib/verify.ts`
- `lib/redteam.ts`
- `lib/shock.ts`
- `lib/agents.ts`
- `lib/llm.ts`
- Feed, analysis, portfolio and evidence API routes
- Deterministic test fixtures and shock verification paths

## Changes in this upgrade

### Provenance and source trust

- Provider trust is computed server-side from HTTPS, an exact allow-listed host, absence of embedded URL credentials and absence of a non-standard port.
- Official regulatory host exceptions require an exact canonical host (optionally `www.`), not arbitrary subdomains such as `evil.sebi.gov.in`.
- A client-supplied `trust_tier` does not establish trust. User-submitted feed records begin as unverified and cannot self-promote into Tier 1.
- The offline RBI fixture requires the exact canonical RBI archive URL and the complete normalized source passage. Keyword overlap alone cannot promote it.
- Live primary-source retrieval validates each bounded redirect hop against approved HTTPS hosts, restricts content type and caps response size.

### Claim/evidence verification

- Claim quotes must be exact contiguous passages after conservative Unicode/text normalization.
- Numerical values must occur in the quote; explicit INR/USD, percent, bps, crore/lakh/million/billion markers must match.
- Source dates must parse and cannot be materially in the future.
- Current-state assertions are subject to document-type freshness limits.
- Ticker/name mismatch and conservative topical/polarity mismatches are rejected.
- The Judge receives verified claim structures rather than the raw untrusted source text as evidence.

### Injection and Market Shock controls

- Injection scanning covers HTML/Markdown hiding, role spoofing, prompt override, probability hijacking, Unicode controls, mixed-script confusables, leetspeak/spaced-letter obfuscation, Base64-like payloads and Hinglish/Devanagari phrases.
- LLM quarantine input is JSON-encoded. The LLM quarantine judge can only escalate a deterministic verdict; it cannot overrule or relax a deterministic block.
- Sensational certainty/hype is blocked before an official provider label can promote the content.
- Secondary RSS headline overlap is context-only; it cannot promote a shock or move the committed forecast.
- Fraud allegations remain conditional/quarantined unless a verified Tier-1 primary source supports them.
- Injection scenarios have no committed forecast impact.
- Feed request payloads are size-limited, including streamed bodies without a reliable Content-Length. Feed verification occurs before an expensive company re-analysis.

### Quant pipeline leakage controls

- Training rows are purged so the full 20-session forward label ends before the test fold.
- A separate calibration maturity gate now prevents prior OOS labels being used before their full 20-session outcome horizon is known.
- The final 30% temporal evaluation window is not used for model selection; selection uses only the first 70% of distinct OOS dates.

## Deterministic regression results

- `lib/redteam.ts`: 100 deterministic cases, **100/100 passed** through the locally executed project-function harness.
- `tests/verify.test.ts`: 15/15 verifier tests passed through a local assertion adapter.
- These harnesses bypass unavailable third-party packages where irrelevant to deterministic code paths. They are not equivalent to running the full npm/Vitest suite, a fuzz campaign, external penetration test or live provider integration tests.

## Residual risks / incomplete controls

1. Deterministic lexical and polarity checks do not prove full semantic entailment.
2. Explanatory prose from agents is not fully converted into atomic claims and exhaustively verified.
3. The isolated LLM quarantine judge is advisory and not a security boundary.
4. Publisher-name counts do not prove independent ownership, article authenticity or source-level corroboration.
5. PDF filing extraction is not implemented in live primary-source matching.
6. Runtime feed state, verified shocks, caches and metrics remain process-local; they are not durable/shared across Cloud Run instances.
7. Distributed rate limiting, persistent multi-instance state, external security review and live deployment checks remain absent.
8. Google Translate and unofficial Edge Read Aloud requests send text to third-party services; do not submit confidential account information.
9. The 100-case suite is a regression corpus, not evidence of zero leakage against arbitrary or novel attacks.
10. Full npm tests/build were not executable because registry DNS failed (`EAI_AGAIN`).

## Security conclusion

The deterministic trust boundary is materially stricter than the baseline, but this is not a production security certification. The project should be presented as a research/education paper-trading prototype with explicit data and verification limitations.
