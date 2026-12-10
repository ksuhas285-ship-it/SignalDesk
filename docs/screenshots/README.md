# Capturing Genuine SignalDesk Screenshots Locally

Headless Chromium in the automated build container is restricted by a container-level URL blocklist for `localhost`/`127.0.0.1`. Because SignalDesk never uses placeholder or fabricated UI images, capture genuine screenshots locally at `1440x900` after starting the app:

```bash
npm run build && npm run start
```

Open `http://localhost:3000` (with no API keys or private data visible) and save these 5 captures in this directory:

1. `01-research-dashboard.png` — Tab 1 (`Research & Debate Desk`): Header (`LLM: SAFE MODE` or `LIVE VERIFIED`), Market Pulse Strip, probability cards, and **What Would Invalidate This Thesis?**.
2. `02-research-council.png` — Tab 1 scrolled to the 4-Agent Debate Council (`Bull`, `Bear`, `Skeptic`, `Judge`).
3. `03-source-inspector.png` — Citation Inspector Drawer open after clicking a verified `Doc ID` chip (showing exact highlighted passage and provenance metadata).
4. `04-adversarial-guard-trace.png` — Tab 2 (`Market Shock & Quarantine`) after submitting an adversarial prompt injection or fake fraud rumour, showing `REJECTED` / `QUARANTINED`, `0.0%` probability delta, and `Open Updated Thesis ->`.
5. `05-portfolio-risk.png` — Tab 3 (`Paper Portfolio & Stress Tests`) showing 100%-cash retention, `All Guardrails Passed`, and the SEBI paper-trading disclaimer.
