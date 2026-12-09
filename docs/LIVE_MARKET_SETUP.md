# Live Market Setup (SignalDesk)

## What the app supports

- NSE/BSE session clock in Asia/Kolkata time.
- Pre-open (09:00–09:15 IST), continuous trading (09:15–15:30), post-close transition (15:30–15:40), and closing session (15:40–16:00). The final 30 minutes of continuous trading are labelled “Closing soon”.
- NIFTY 50, NIFTY BANK, SENSEX, and the currently selected NSE equity.
- Yahoo Finance 1-minute chart context as an unofficial fallback (may be delayed).
- Upstox exchange quote snapshots polled every 5 seconds during market sessions when configured. The browser appends each received snapshot to the chart series.

## Enable fresher exchange snapshots

1. Create/authorize an Upstox Developer API app with market-data access and obtain an access token.
2. Create `.env.local` in the project root. Copy values from `.env.example`; do not commit `.env.local`.
3. Set `UPSTOX_ACCESS_TOKEN` to your own token. Do not share it in chat or put it in client-side code.
4. NIFTY 50, NIFTY BANK and SENSEX use the official Upstox instrument keys in `lib/live-market.ts`. The currently selected NSE stock is looked up using Upstox Instrument Search.
5. Optional: set `UPSTOX_INSTRUMENT_KEYS` to a JSON object to pin/override symbols. Use exact `instrument_key` values returned by Upstox Instrument Search / official instrument data; never guess these values. Example shape only:

```json
{"RELIANCE":"NSE_EQ|<copy-exact-key-from-Upstox>","HDFCBANK":"NSE_EQ|<copy-exact-key-from-Upstox>"}
```

6. Restart the server after changing `.env.local`: `npm run dev`.
7. Verify the response in a browser: `/api/market/live?chart=NIFTY50&stock=HDFCBANK`. With a valid token, `feedMode` should be `upstox-exchange-snapshot`; without it, Yahoo fallback may be returned.

## Feed timing and honesty

- Upstox mode is **REST exchange snapshot polling every 5 seconds**, not a persistent tick-by-tick WebSocket stream. The official Upstox Market Data Feed V3 WebSocket is a separate protocol and is not implemented in this patch.
- Yahoo mode requests 1-minute chart bars and refreshes the endpoint every 15 seconds during the session. A new Yahoo chart point typically appears only when the provider publishes another 1-minute bar; it may be delayed.
- The chart should not move when the exchange is closed. It displays the last available session data and the clock counts down to the next pre-open.
- Do not interpret displayed information as investment advice. Paper-trading / education only.

## Troubleshooting

- `MARKET FEED UNAVAILABLE`: check the server logs and provider network access.
- Yahoo returns no chart: configure Upstox for fresher quotes, or retry later.
- Upstox returns 401/403: refresh/authorize your access token and confirm market-data permissions.
- No stock quote in Upstox mode: inspect the instrument search result or set the exact instrument key via `UPSTOX_INSTRUMENT_KEYS`.
