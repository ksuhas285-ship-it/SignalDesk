# Phase 1 (partial): audit and test report
## Reproduced, then fixed (10 failing tests before, passing after)
| ID | Severity | Weakness in lib/verify.ts | Fix (lib/quote-context.ts) |
|---|---|---|---|
| F1 | Critical | Quote could cut a number or unit (500 from 5000, 5 from 5,000) | Token and unit boundaries |
| F2 | Critical | Quote could drop "not", "may", "expect" | Source sentence qualifiers must appear in claim |
| F3 | High | (500) read as 500 | Bracket negatives |
| F4 | High | Quarterly/annual, standalone/consolidated swaps passed | Exclusive qualifier check |

Hardening, not reproduced: lib/agents.ts now runs the guard on every search result before agent context.

## Results
- vitest: 84 of 87 pass. The 3 failures and the lib/portfolio.ts:508 type error also occur in the untouched upload.
- Red team: SCORE: 38/38 attacks defended.

## Still open
- Trust state machine, provenance hashes, source registry, freshness per category, publisher independence, contradiction detection, evidence graph, Inspector UI.
- 100-case suite and API end-to-end tests.
- lib/source-ingestion.ts submitted-quote matching does not yet use the boundary check (code reading only).
- Checks are English keyword rules; quotes spanning sentences skip the qualifier checks. Strict rules may reject some valid claims.
- Performance not measured.
