# AI and Model Disclosure

This disclosure documents all AI tools and models used during SignalDesk development and runtime execution for PromptWaves 2026.

- **AI coding assistants used during development:** Google Gemini (used for architecture review, security hardening, test authoring, TypeScript/Next.js debugging, and documentation). All generated code, tests, builds, and red-team suites were executed and verified directly against the repository.
- **Runtime language model provider:** OpenAI-compatible Chat Completions endpoint configured via `LLM_BASE_URL` (defaults to Groq: `https://api.groq.com/openai/v1`). Optional—leaving `LLM_API_KEY` unset runs deterministically in Safe Mode.
- **Runtime model identifier:** Defaults to `openai/gpt-oss-120b` (`DEFAULT_LLM_MODEL` in `lib/llm.ts`), overridable via `LLM_MODEL`. Deprecated `llama-3.3-70b-versatile` has been removed.
- **LLM responsibilities & boundaries:** Concurrent Bull and Bear claim-candidate generation and bounded Skeptic challenge-code selection only. All LLM outputs are strictly plain-object JSON validated with Zod schemas and checked deterministically against firewall-admitted evidence (`lib/verify.ts`). The LLM cannot set `p_final`, alter trust tiers, or bypass portfolio risk guardrails.
- **Runtime health transparency:** `/api/health` distinguishes `safe` (no key), `configured_unverified` (key present, no live call succeeded yet), and `live_verified` (at least one outbound LLM call succeeded).
- **Safe mode fallback:** When credentials are missing, invalid (HTTP 401/403), time out (14s), or return malformed/non-object JSON, SignalDesk falls back automatically to deterministic evidence extraction without exposing credentials.
- **Market data:** Yahoo Finance (`yfinance` / chart API) snapshots and allowlisted Indian regulatory/exchange primary sources as documented in `DATA_SOURCES.md`.

No API keys, tokens, or credentials are stored in this file or committed to this repository. Keep `.env.local` untracked.
