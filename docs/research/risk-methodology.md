# Portfolio Construction & Risk Management Methodology

## 1. Separation of Risk Layers

SignalDesk explicitly separates three categories of risk figures in `lib/portfolio.ts` and the Tab 3 UI:
1. **Historical Observations**: Computed from common trading dates in `data/prices.json` (minimum 60 overlapping observations) using a drifting-weight buy-and-hold proxy (`return_methodology: 'buy_and_hold_fixed_shares_cash_zero_return'`). Missing dates are never silently zero-filled.
2. **Parametric Model Assumptions**: Normal-approximation 95% and 99% daily VaR/CVaR derived from sample mean and standard deviation.
3. **Illustrative Stress Scenarios**: Deterministic market/sector shock scenarios (e.g., NIFTY selloff, banking rate shock, IT FX/demand drawdown) capped at `12.0%` portfolio loss.

## 2. Non-Bypassable Post-Allocation Guardrails

Every paper portfolio passes through post-allocation verification (`plan.guardrails`) that cannot be overridden by LLM agent output:

- **Single-Position Cap**: `<= 15.0%` of capital per stock.
- **Sector Concentration Cap**: `<= 35.0%` of capital per sector.
- **Minimum Cash Reserve**: `>= 20.0%` held in cash at all times.
- **Modeled Stress Loss Cap**: Worst illustrative stress scenario loss `<= 12.0%`.
- **Historical Max Drawdown Cap**: `<= 12.0%` over common historical trading dates.
- **Cash Retention on Insufficient Edge**: When no candidates clear the directional/confidence hurdle (the current state while `forecast_eligible: false` and priors are `0.50`), SignalDesk allocates **`0` equity positions** and retains **`100%` cash**, reporting `0.00% (100% cash — no qualifying equity positions)` with `guardrails.all_passed: true`.

## 3. Paper-Trading-Only Boundary

SignalDesk is an educational research and paper-trading system. It is not a SEBI-registered investment advisor, does not connect to any brokerage or order-execution API, and paper-trading simulations do not establish real-world profitability.
