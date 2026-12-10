# Multilingual briefing and speech

## Translation

`POST /api/translate` accepts a `language` (`en`, `hi`, `kn`, `mr`) and up to 20 text segments. It uses the public Google Translate `gtx` endpoint without an API key, a bounded 500-entry in-memory LRU cache, an 8-second request timeout and one retry. The endpoint is a public, undocumented integration: it has no contractual free-tier, uptime or compatibility guarantee. The application reports provider failures and retains the original English briefing.

Before translation, a deterministic masker protects document IDs/citations, the supported NSE tickers, market terms, dates, currency values, percentages, units and standalone ASCII numbers. A response that loses or changes a protected placeholder is rejected instead of being displayed as a verified translation. Translation is language assistance, not a substitute for reading the original source passage.

## Indian neural voice

The Studio offers English (India), Hindi, Kannada and Marathi voice mapping, with female/male choices and 0.9x/1.0x/1.15x speed. The server strips markdown, citations and URLs, expands common financial shorthand, chunks text into at most 450-character pieces, and applies request/chunk/audio size limits.

The optional `msedge-tts@2.1.1` package is installed with:

```bash
npm run install:voice
```

The script pins the package version and uses `--ignore-scripts` because the upstream package's `preinstall` script enforces pnpm. The application uses the package's published server-side MsEdgeTTS interface and 24 kHz mono MP3 output. This is an unofficial client for Microsoft Edge Read Aloud, not a Microsoft-supported API or Azure SLA. Availability, voice catalog, access and rate limits can change without notice. The application falls back to browser `speechSynthesis` when the server package or provider is unavailable.

Do not send confidential account data or private client material to third-party translation or speech endpoints. SignalDesk briefings use public-market research data only. Browser audio cache is memory-only and bounded to 12 entries / 20 MB.

## Voice mapping

| Language | Female | Male |
|---|---|---|
| English (India) | `en-IN-NeerjaNeural` | `en-IN-PrabhatNeural` |
| Hindi | `hi-IN-SwaraNeural` | `hi-IN-MadhurNeural` |
| Kannada | `kn-IN-SapnaNeural` | `kn-IN-GaganNeural` |
| Marathi | `mr-IN-AarohiNeural` | `mr-IN-ManoharNeural` |

Voice synthesis was not live-tested in this offline environment. Mapping and speech preprocessing are covered by unit/smoke tests; actual voice availability must be checked in the deployment region.
