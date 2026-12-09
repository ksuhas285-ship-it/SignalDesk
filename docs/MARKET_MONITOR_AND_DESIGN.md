# SignalDesk Market Monitor — Sources & UX Decisions

Date checked: 9 December 2026

## Exchange session schedule

The session clock in `lib/market-clock.ts` follows NSE cash-equity timings:

- Pre-open: 09:00–09:15 IST.
- Normal / continuous market: 09:15–15:30 IST.
- Closing session: 15:40–16:00 IST.
- The final 30 minutes of continuous trading are labelled “Closing soon”.
- Weekends and the listed 2026 NSE cash-market holidays are closed.

Primary sources:

- NSE Market Timings: https://betanseapi.nseindia.com/static/market-data/market-timings
- NSE Equity Pre-open Session: https://betanseapi.nseindia.com/static/products-services/equity-market-pre-open
- NSE 2026 trading holiday circular: https://archives.nseindia.com/content/circulars/CMTR71775.pdf

The holiday array is intentionally dated. Update it when NSE publishes its next annual cash-market holiday list. Do not assume a weekday is open during an unscheduled exchange closure.

## Market-data providers

### Yahoo Finance chart endpoint (fallback)

- Endpoint used: `https://query1.finance.yahoo.com/v8/finance/chart/{symbol}?range=1d&interval=1m&includePrePost=false`
- Source page: https://finance.yahoo.com/
- This chart endpoint is unofficial, not a documented public exchange API, and may be delayed or changed without notice.
- The UI labels it “YAHOO INTRADAY · MAY BE DELAYED”; it must not be marketed as tick-by-tick real-time.
- The client refreshes every 15 seconds during the NSE session, but a new chart point only appears when the provider returns a new one-minute bar.

### Upstox Full Market Quotes (preferred fresh quote adapter)

- Official API docs: https://upstox.com/developer/api-documentation/get-full-market-quote/
- Official instrument lookup: https://upstox.com/developer/api-documentation/instrument-search/
- The API returns quote snapshots directly from exchanges at request time, supports up to 500 instrument keys per request, and documents rate limits.
- This project polls the batched quote endpoint every 5 seconds when `UPSTOX_ACCESS_TOKEN` is configured. It resolves the selected NSE equity through the official Instrument Search API and caches the instrument key; optional environment overrides are supported.
- The chart's intraday history remains Yahoo 1-minute history; Upstox snapshots are appended to a client-side per-symbol series and shown alongside the provider's last-trade timestamp. This makes the chart respond to each polling snapshot while the exchange is active without relying on server-process memory. UI and README disclose this hybrid provenance.
- Upstox V3 WebSocket docs: https://upstox.com/developer/api-documentation/v3/get-market-data-feed/
- V3 WebSocket provides continuous real-time updates and Protobuf-encoded payloads. A persistent WebSocket proxy and Protobuf decoder are not implemented in this Next.js patch; do not claim this patch is a WebSocket stream.
- Follow the provider's terms, including personal-use limitations noted by the Promptwaves handbook.

## Financial UI source and design principles

- Financial UI pattern reference: https://github.com/rgourley/financial-ui-suite/tree/main/skills/financial-ui-patterns
- Principles applied: tabular numeric alignment; explicit signed deltas; source and freshness labels; stale/unavailable states; compact watchlist cards; semantic up/down cues (icon + sign, not color alone); low-motion price transitions; responsive market cards; clear exchange-session phase.
- Project-local assets reused: Space Grotesk, Manrope, JetBrains Mono (already bundled via `@fontsource`); Lucide icons; Recharts.
- No remote stock-photo or illustration dependency was added to the financial data interface. The graphic itself is data-led and rendered locally.

## Operational note

A chart cannot update while its exchange is closed. After-hours, the UI keeps the last available intraday session and shows the market as closed with a countdown to the next pre-open. If a provider is unreachable, it preserves the last successful response and visibly reports the refresh error; it never fabricates or interpolates prices.
