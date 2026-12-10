# Multilingual translation and voice

## Languages

| Code | Language | Script / voice locale |
|---|---|---|
| `en` | Indian English | `en-IN` |
| `hi` | Hindi | Devanagari / `hi-IN` |
| `kn` | Kannada | Kannada / `kn-IN` |
| `mr` | Marathi | Devanagari / `mr-IN` |

## Translation

`POST /api/translate` accepts either `{ language, text }` or `{ language, segments }`.
The implementation calls Google's public unauthenticated `translate.googleapis.com` endpoint. No API key is required and there is no direct API charge at the time this application was built; this is not a contractual free-tier promise or service-level agreement. Provider throttling or endpoint changes are possible.

The translation layer masks `[DOC-*]` citations, supported NSE tickers, numerical/currency/percentage/basis-point tokens and selected market vocabulary. Before restoring the original strings, it rejects a translation if protected placeholders are missing, duplicated, or reordered. Requests have bounded size, bounded segment count, timeouts, one retry and a 500-entry process-local LRU cache.

Text submitted for translation is sent to Google's service. Do not submit confidential personal, account, or non-public research information.

## Neural voice

`POST /api/tts` accepts `{ text, language, gender, speed }` and returns `audio/mpeg`.
The server dynamically loads `msedge-tts` and requests these Microsoft Edge Read Aloud voices:

| Language | Female | Male |
|---|---|---|
| Indian English | `en-IN-NeerjaNeural` | `en-IN-PrabhatNeural` |
| Hindi | `hi-IN-SwaraNeural` | `hi-IN-MadhurNeural` |
| Kannada | `kn-IN-SapnaNeural` | `kn-IN-GaganNeural` |
| Marathi | `mr-IN-AarohiNeural` | `mr-IN-ManoharNeural` |

The integration is keyless and currently incurs no direct API usage charge, but it is an unofficial Edge Read Aloud integration rather than a self-hosted model or guaranteed Microsoft service. Provider changes, throttling, or outages can interrupt synthesis. The application also supports browser `speechSynthesis` as a fallback; the actual voice available in the browser/device can differ from the requested Microsoft voice and may not include all locales or genders.

The optional package is installed explicitly in CI and the Docker image, keeping it server-side and external to the Next.js browser bundle:

```bash
npm run install:voice
```

Speech preprocessing strips Markdown, HTML-like tags, raw URLs and citation labels, expands common market abbreviations without splitting decimal values, and splits the text into chunks of at most 450 characters. Each request is bounded by input size, per-process rate limiting, output size and a total synthesis deadline.

Speech text is transmitted to the external voice provider. Do not submit confidential personal, account, or non-public research information.
