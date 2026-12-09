# SignalDesk — Autonomous Multi-Agent Indian Equity Research Desk

**SignalDesk** is an evidence-grounded, manipulation-resistant multi-agent research desk built for the **PromptWaves ("Signal in the Noise")** hackathon. It analyzes NSE Nifty companies, conducts structured Bull/Bear/Skeptic/Judge debates, verifies every cited claim and number deterministically, blocks prompt injections and coordinated hype, constructs a risk-managed paper portfolio, and explains its thesis in plain English and Hinglish for first-time retail investors.

---

## Key Capabilities & Hackathon Alignment

1. **Multi-Agent Debate Council (`lib/agents.ts`):**
   - **Bull Analyst:** Extracts verified fundamental and momentum catalysts from Tier-1 filings and corroborated news.
   - **Bear Analyst:** Identifies valuation multiples, leverage, and macro headwinds.
   - **Skeptic & Forensic Auditor:** Audits every claim, strips unverified Tier-4 noise, and logs dropped claims.
   - **Judge & Plain-Language Explainer:** Starts from a walk-forward calibrated prior (`p_prior`), applies verified evidence deltas to commit to a 4-week NIFTY-50 outperformance probability (`p_final`), and generates plain-language explanations in English and Hinglish.
2. **Deterministic Citation & Number Verifier (`lib/verify.ts`):**
   - Rejects unknown document IDs, Tier-4 social sources, non-matching quotes (`<85%` token overlap), and hallucinated numbers not present in the source passage.
3. **4-Stage Manipulation & Injection Firewall (`lib/guard.ts`):**
   - Blocks hidden HTML/XML prompt injections, role spoofing, probability hijack commands, Jaccard-clustered bot hype, and uncorroborated insider-leak rumours (`12/12` pass rate on `scripts/redteam.ts`).
4. **Walk-Forward Out-of-Sample Calibration (`scripts/quant.py`):**
   - Trains a regularized logistic regression model on chronological 70/30 splits of NSE historical returns (`^NSEI` benchmark) to produce calibrated priors and out-of-sample Brier skill metrics.
5. **Risk-Managed Paper Portfolio & 4 Stress Tests (`lib/portfolio.ts`):**
   - Enforces `≤15%` max single-stock weight, `≤35%` max sector weight, `≥20%` cash buffer, and simulates 4 macro shock scenarios (RBI +100 bps rate hike, Global IT slump, Crude +30% shock, 2020 liquidity crash).
6. **Live Market Shock Console (`/api/feed`):**
   - Allows judges to inject live real shocks or adversarial attacks during evaluation and inspect the firewall trace and probability delta in real time.

---

## Data Sources & Attribution

- **Historical Prices & Fundamental Statements:** Pulled via [`yfinance`](https://pypi.org/project/yfinance/) for 20 NSE Nifty constituents (`.NS`) and the `^NSEI` (NIFTY 50) benchmark index.
- **Financial News Headlines:** Aggregated from public Google News India RSS feeds (`news.google.com/rss`).
- **Adversarial / Noisy Feed Samples:** Synthetic Tier-4 rumour, coordinated hype, and prompt-injection test fixtures generated in `scripts/preprocess.py` for security verification.

---

## Tech Stack & Disclosures

- **Frontend & API:** Next.js 16 (App Router, TypeScript), Tailwind CSS v4, Lucide Icons.
- **Retrieval & Verification:** MiniSearch (BM25), Zod, deterministic regex/token-overlap verifier.
- **Quant Calibration:** Python 3.12, `pandas`, `numpy`, `scikit-learn`, `yfinance`.
- **LLM Support:** OpenAI-compatible structured JSON client (`lib/llm.ts`, defaults to Groq `llama-3.3-70b-versatile` when `LLM_API_KEY` is configured) with automatic deterministic evidence-grounded fallback.
- **AI Coding Assistants Disclosure:** Built with assistance from AI coding tools (Cursor / LLM pair-programming) for scaffolding, TypeScript/Python implementation, and test generation, in accordance with Section 4.1 of the PromptWaves Participant Handbook.

---

## Running Locally

```bash
# 1. Install dependencies
npm install
pip install yfinance pandas numpy scikit-learn

# 2. Pull NSE market data & run walk-forward calibration
python scripts/preprocess.py
python scripts/quant.py

# 3. Run unit tests & red-team security harness
npx vitest run
npx tsx scripts/redteam.ts

# 4. Start development server
npm run dev