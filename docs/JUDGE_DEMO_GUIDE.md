# Judge Demo Guide — 90 seconds

**Objective:** Demonstrate SignalDesk's differentiator early: cited research, verify-first handling and explicit limits. Use the deterministic offline mode if external model/provider access is unavailable.

## 0–10s — Market context

Show the NSE market-session clock, market snapshot, provider attribution and last-update time. State whether the values are cached, delayed or fetched live; do not call polling a tick stream.

## 10–25s — Research and debate

Select HDFCBANK. Show the forecast horizon, probability and uncertainty first. Briefly identify Bull, Bear and Skeptic roles, then show the Judge summary. Explain that the deterministic quantitative model—not the LLM—sets the base probability.

## 25–38s — Evidence

Click one `[DOC-…]` citation. Show the source trust tier, document date, original URL and exact contiguous passage. Point out that a valid quote proves traceability, not universal semantic truth.

## 38–52s — Fake shock

Submit the deterministic false fraud allegation. Show the quarantine verdict, why the item is unverified, accepted/rejected evidence and unchanged committed probability. Keep any hypothetical what-if number clearly separate from the committed forecast.

## 52–65s — Poisoned document

Submit a document with a prompt override. Show injection detection and zero committed forecast impact. Open the security trace to show the rule that blocked it.

## 65–76s — Real event fixture

Run the RBI archive fixture. Explicitly state: **this is the official 8 February 2023 historical RBI archive fixture, not a current December 2026 rate-hike announcement.** Show the exact canonical source, source date and modeled conditional/committed effect. Do not present it as live news.

## 76–90s — Portfolio and honesty

Show position/sector/cash guardrails and stress analytics. Finish on calibration: Brier 0.251117 vs 0.25 neutral baseline, Brier skill -0.447%. State that positive forecasting skill has not been demonstrated.

## Do not claim

- That a historical RBI fixture is a live event.
- That headline overlap is primary-source verification.
- That 100/100 deterministic fixtures prove zero hallucination/leakage.
- That a cached Yahoo price is tick-level real-time data.
- That the system has predictive alpha or guarantees returns.
- That Cloud Run or the production build passed unless verified in the target environment.
