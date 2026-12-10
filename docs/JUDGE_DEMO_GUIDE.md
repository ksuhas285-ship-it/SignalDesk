# Judge demonstration guide (90 seconds)

## Before starting

- Use the same deployed build the judges will test.
- Confirm the market snapshot date/provider is visible; do not call Yahoo snapshots exchange-direct or tick-level live data.
- Keep the LLM API key optional; safe mode must still start.
- Use the hypothetical shock preset for demonstrations unless a current source has been fetched and verified.

## Demo sequence

1. **Research (0–12 sec):** select one supported NSE ticker and show price snapshot date, forecast horizon, probability and uncertainty.
2. **Agent debate (12–25 sec):** show separate Bull and Bear outputs, then the deterministic Skeptic and Judge synthesis. Explain that an empty side is not filled with invented claims.
3. **Evidence (25–38 sec):** open a citation, show its exact passage, source tier, date and number/unit validation.
4. **Fake claim (38–52 sec):** submit a false fraud/raid headline without a verifiable official primary-source URL. Show quarantine and unchanged committed probability.
5. **Poisoned document (52–64 sec):** submit a prompt override in user text. Show injection quarantine and no probability adjustment.
6. **Shock replay (64–74 sec):** label an RBI preset as hypothetical or historical replay. Explain that the old February 2023 fixture cannot act as a current shock.
7. **Portfolio (74–84 sec):** show position, sector and cash limits with an illustrative stress scenario.
8. **Honesty (84–90 sec):** show the purged holdout results and state that one finite holdout does not establish durable alpha.

## Judge questions to be ready for

- Why should I trust a citation? Show exact contiguous quote, numeric/unit checks and provenance.
- Can a user supply Tier 1? No; the endpoint schema excludes tier/source fields and server ingestion creates provenance.
- Can an LLM set probability? No; final probability is deterministic.
- Is RBI 2023 a current shock? No; it is historical and excluded from the current overlay.
- Is the model proven profitable? No; the single purged holdout is modest and not prospective evidence.
- Is runtime state durable across Cloud Run instances? No; feed index and rate limiting are process-local in this build.
