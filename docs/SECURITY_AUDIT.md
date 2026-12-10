# SignalDesk v2 security audit

## Security boundaries implemented

- Client-submitted feed items are reconstructed server-side as Tier 4/social. `source`, `type` and `trust_tier` are not accepted from client payloads.
- Promotion is possible only after server-side retrieval from an approved HTTPS host, redirect validation, bounded response fetch, supported content type, publication date extraction, exact contiguous quote matching and issuer/event context validation.
- A source display label or client tier cannot establish official provenance.
- Severe financial allegations require a verified official primary-source URL and exact quote support; Tier-3 secondary news is not sufficient to assert an allegation as fact.
- Prompt injection screening covers direct instructions, role spoofing, delimiter breaks, hidden HTML/markup, Unicode controls/homoglyphs, Hinglish/Hindi examples and encoded payload patterns.
- The optional LLM quarantine layer is not the approval authority; deterministic guard/provenance/verification gates remain decisive.
- Claims require exact quote passage, source provenance, entity/date/numeric/unit/field/polarity checks.
- The final probability is computed outside the LLM from unique verified evidence and bounded deterministic adjustments.
- Analyze/feed requests have byte limits and best-effort per-process rate limits. User-Agent is not part of rate-limit identity.
- Rejected feed payloads do not trigger live model calls.

## Test evidence

The project `scripts/redteam.ts` contains 38 deterministic test cases. The source was executed using global TypeScript transpilation with MiniSearch stubbed only for corpus bootstrap because npm dependencies could not be installed in this environment. Result: **38/38 passed**. The separate core smoke harness returned **26/26 passed**, including quote/numeric mismatch, provenance, date, shock and rate/body-limit cases.

These fixture results are not proof of zero vulnerabilities and do not replace external penetration testing or a fully installed production build.

## Market snapshot endpoint

`GET /api/market/live` accepts only an explicit allowlist of supported NSE symbols, uses a fixed Yahoo Finance chart hostname, limits upstream response bodies to 1 MB, applies a timeout, and never presents the result as tick-level streaming. Unavailable vendors may fall back to packaged daily history only with `cached_fallback` status. The route is per-process rate limited. Parser smoke checks passed 5/5; live Yahoo calls were not performed here.

## Residual risks

1. Rate limiting and runtime document state are process-local, best-effort and not shared between serverless instances. Add a shared store before claiming global rate limiting or durable feed state.
2. DNS rebinding resistance is limited by hostname allowlisting and redirect revalidation; no DNS pinning is configured. Deploy source fetching behind an egress policy if threat model requires stronger SSRF resistance.
3. Deterministic language/polarity/field checks are not general semantic entailment. Material claims still need human review or a separately validated semantic verification layer that cannot override source provenance.
4. The 38 fixtures are finite and attacker behavior is unbounded. Add fuzzing and new attack fixtures as issues are found.
5. Publisher domain allowlists do not prove article independence/ownership. Syndicated articles may not be independent corroboration.
6. No live external provider or production Cloud Run test was performed for this report.


## Translation and speech data handling

The translation route masks citation IDs, source tickers, numeric values, currencies, dates, units and core financial terms before sending briefings to a public translation endpoint. The TTS route is server-side, applies markdown/URL/citation sanitization, body-size limits, chunk caps and request rate limiting. Do not pass private client/account information to either third-party service. Browser speech synthesis remains the fallback.
