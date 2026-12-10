# Google Cloud Run Deployment Notes

## Local release gate

Run on a machine with network access to npm and Python package registries:

```bash
npm ci
npm run lint
npm test
npm run redteam
npm run build
npm run install:voice   # optional: enables server-side Edge Read Aloud
python -m pip install -r requirements.txt
python -m py_compile scripts/*.py
python scripts/quant.py
python scripts/test_quant.py

docker build -t signaldsk .
docker run --rm -p 8080:8080 -e PORT=8080 signaldsk
```

Open `http://localhost:8080` and test `/api/health`, research, evidence, feed, Market Shock, translation and speech.

## Environment

- `LLM_API_KEY`: optional; blank selects deterministic safe mode.
- `LLM_BASE_URL`, `LLM_MODEL`: optional OpenAI-compatible endpoint settings.
- `UPSTOX_ACCESS_TOKEN`, `UPSTOX_INSTRUMENT_KEYS`: optional market-data configuration.

Provide values through Cloud Run environment configuration or Secret Manager. Never bake API keys into Docker layers, frontend bundles or the repository.

## Cloud Run caveats

- Packaged `data/` is application data and must be included in the container image.
- User-submitted feed items, active verified shocks, caches and runtime metrics are process-local. They are not durable after restart and are not shared across instances.
- Do not enable multi-instance judge-session state assumptions without a shared persistent store. A durable database and a shared/distributed rate limiter are not implemented by this archive.
- LLM and market-provider calls can be slow or fail. Set Cloud Run timeout/concurrency only after measuring provider latency under the actual deployment.
- `msedge-tts` is an optional unofficial client integration. If it is not installed or fails, the browser speech fallback should remain available.
- Google translation uses a public no-key web endpoint; it has no guaranteed availability or SLA. Provider calls transmit the requested text to a third party.

## Verification status

No Cloud Run URL, service, project credentials or deployment permission was provided. No deployment is claimed. The production Next build and container startup also remain unverified in this environment because `npm ci` failed to resolve `registry.npmjs.org` (`EAI_AGAIN`).
