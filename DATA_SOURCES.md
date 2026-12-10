# SignalDesk Data Sources and Provenance

## Committed historical snapshot

`data/prices.json` contains 19 NSE equity histories plus the NIFTY 50 benchmark. All series cover approximately 2024-12-09 through 2026-12-09 (individual series have 495–496 bars). The source is Yahoo Finance chart/history data collected through `yfinance` for OHLCV and Yahoo chart endpoints for live/delayed snapshots. Yahoo Finance is unofficial secondary market data, may be delayed or revised, and is not an official exchange filing feed.

`data/docs.jsonl` contains 140 records:

| Type / provider | Count | Provenance note |
|---|---:|---|
| Cached RSS headlines | 80 | Original article URLs are absent in this uploaded snapshot; headline text is context-only and cannot prove the original article. |
| Yahoo Finance fundamentals | 39 | Secondary-provider summaries; these are not official company filings. |
| Yahoo Finance price summaries | 19 | Secondary-provider price/volume summaries. |
| RBI archive fixture | 1 of 2 macro records | Official historical RBI MPC statement dated 2023-02-08. |
| Additional Yahoo Finance macro snapshot | 1 | Secondary benchmark/context data. |

## Live/best-effort sources

- Yahoo Finance chart endpoint: delayed/intraday or historical price data; source mode and retrieval time are surfaced in the application.
- NSE corporate announcements endpoint: best-effort server-side retrieval. Only a specific HTTPS NSE-hosted attachment may be considered filing evidence; generic quote pages are not filing proof.
- Google News India RSS: headline discovery/corroboration context. Headline overlap alone never commits a forecast change; the original publisher article must be inspected for true source verification.
- Upstox Market Data API: optional when the operator supplies an access token and valid instrument mapping. Provider display terms apply; do not use outside the provider's licence or personal-use permissions.
- RBI / SEBI / NSE / BSE / PIB official web domains: used for official primary-source content checks. A hostname alone is not sufficient; fetched content and supported claims must match.

## Official fixture

The offline RBI fixture is the official Monetary Policy Statement dated 2023-02-08 and states a 25 basis-point policy repo rate increase to 6.50%. It is a historical archive fixture for deterministic tests, not a representation of a current event.

## Third-party language services

- Translation: unauthenticated public Google Translate endpoint. Text submitted for translation is sent to Google. No API key is used, but endpoint availability and access are not guaranteed.
- Speech: optional `msedge-tts` client for Microsoft Edge Read Aloud neural voices. Text submitted for speech is sent to the upstream speech service. It is unofficial and can change or become unavailable. Browser `speechSynthesis` fallback is local to the user's browser/device.

Never send confidential, personally identifying, brokerage or account information to these third-party services.
