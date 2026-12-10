# Data Sources and Provenance

| Data | Provider / Source | Classification & Trust Tier | Limitations |
| :--- | :--- | :--- | :--- |
| NSE ticker price & volume summaries | Yahoo Finance (`yfinance`, `.NS` symbols) & `/api/market/live` chart snapshot route | `type: "market_snapshot"`, `trust_tier: 2` (**never** `filing`) | Third-party unofficial vendor snapshot; may be delayed or revised; not exchange-direct tick data. Live route labels `recent_vendor_snapshot`, `delayed_or_stale_vendor_snapshot`, or `cached_fallback`. |
| NIFTY 50 benchmark history | Yahoo Finance (`^NSEI`) via `/api/market/series` | `type: "macro"`, `trust_tier: 2` | Third-party chart history; may be delayed/revised and is not exchange-direct tick data. Packaged daily NIFTY history is labelled as fallback. |
| SENSEX and BANK NIFTY chart history | Yahoo Finance (`^BSESN`, `^NSEBANK`) via `/api/market/series` | `type: "macro"`, `trust_tier: 2` | Third-party historical chart snapshots; no local fallback is presented as live data when the provider is unavailable. |
| Fundamentals & quarterly statements | Yahoo Finance provider snapshots | `type: "result"`, `trust_tier: 2` | Vendor financial summaries; not audited exchange PDF filings. |
| Financial news headlines | Google News India RSS & allowlisted secondary publishers | `type: "news"`, `trust_tier: 3` | Cached RSS headlines without an original publisher URL are not admitted as standalone factual evidence. |
| Social / rumour records | Synthetic social fixtures & `RELIANCE-N-003` (`Facebook`) | `type: "social"`, `trust_tier: 4` | Permanently untrusted/quarantined; `0.00pp` probability impact; never admitted to LLM context. |
| Official primary-source verification | Allowlisted `rbi.org.in`, `sebi.gov.in`, `nseindia.com`, `bseindia.com`, `mca.gov.in`, and issuer-bound corporate IR domains (`lib/source-registry.ts`) | `trust_tier: 1` (server-derived only after live HTTPS fetch) | Verified live against `https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=64174` (`tier: 1`, `publishedDate: "2026-12-10"`). Requires HTTPS, valid redirect hops, public-IP DNS check, UTC publication date, exact passage offsets, and issuer/RBI match. |

## Packaged Corpus Inventory (`data/docs.jsonl`, 144 records)

- **19** Yahoo Finance price/volume summaries (`*-F-001`) classified as `type: "market_snapshot"`, `trust_tier: 2` (**0** Yahoo Finance records classified as `filing`).
- **39** Yahoo Finance fundamentals/quarterly summaries classified as `type: "result"`, `trust_tier: 2`.
- **1** NIFTY 50 macro snapshot (`MACRO-001`) classified as `type: "macro"`, `trust_tier: 2`.
- **79** Google News / secondary news records (`type: "news"`, `trust_tier: 3`).
- **6** social/rumour fixtures (`type: "social"`, `trust_tier: 4`), including `RELIANCE-N-003` (`Facebook`).

## Reproducibility

- `python3 scripts/preprocess.py` refreshes snapshots using `yfinance` and Google News RSS (requires network and `requirements-data.txt`).
- `PYTHONPATH=scripts python3 -m unittest scripts/test_quant.py -v` validates the purged chronological holdout and expanding walk-forward fold splits (`4/4` passing).
