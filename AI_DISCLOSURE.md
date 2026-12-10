# AI and Tooling Disclosure

SignalDesk was developed by a solo participant during the PromptWaves hackathon. AI coding assistants used for implementation support, scaffolding, test generation, code review and refactoring include ChatGPT and Gemini.

The product's configurable multi-agent analysis may call an OpenAI-compatible LLM endpoint when the operator configures `LLM_API_KEY`, `LLM_BASE_URL` and `LLM_MODEL`. Without credentials, the product uses deterministic safe-mode paths where implemented. The LLM does not directly set the final numeric forecast probability; deterministic quantitative and evidence gates control committed probabilities.

The model provider, model identifier, request telemetry and estimated cost are displayed where available. A model response is not treated as a trusted source or a substitute for an exact primary-source passage.
