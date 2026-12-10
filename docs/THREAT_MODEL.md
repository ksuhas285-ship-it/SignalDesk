# SignalDesk Phase 1 Threat Model

## 1. Assets Protected
1. **Committed 4-Week Forecast Probability (`p_final`) & Direction**
2. **Privileged Multi-Agent Research Context (Bull, Bear, Skeptic, Judge)**
3. **Evidence Corpus Integrity & Provenance Records**
4. **Server Network Boundary (SSRF / Cloud Metadata Protection)**

## 2. Adversary Capabilities Assumed
- Can submit arbitrary JSON payloads to `POST /api/feed` and `POST /api/analyze`, including forged `trust_tier`, `trust_state`, `source`, `date`, or `corroboration_count` fields.
- Can craft multilingual prompt injections (English, Hindi, Kannada, Marathi, Hinglish), Unicode homoglyphs, zero-width/RTL control characters, HTML comments, XML role tags, Base64/Hex blobs, nested JSON payloads, and Markdown hidden links.
- Can supply lookalike domains, open redirects, DNS-rebinding hosts resolving to private/metadata IPs, and web pages containing hidden CSS/ARIA text.
- Can submit genuine historical filings as current live shocks, syndicated copies across sister outlets to fake independent corroboration, or subtly altered numbers/units/periods/polarities against genuine documents.

## 3. Threat-to-Control Matrix

| Threat Vector | Concrete Attack | Defending Control | Verification |
|---|---|---|---|
| **Metadata Privilege Escalation** | Sending `trust_tier: 1` or `trust_state: "VERIFIED_PRIMARY"` in `/api/feed` | `FeedPostSchema.strict()` + server-side `transitionTrustState()` | `tests/phase1-pipeline.test.ts` (HTTP 400) |
| **SSRF & Cloud Metadata Exfiltration** | Submitting `https://169.254.169.254/...` or DNS-rebinding allowed domain to `127.0.0.1` / `10.0.0.1` | `lookupRegisteredSource()` + per-hop `validateHostResolution()` + `isPrivateOrReservedIp()` | `tests/phase1-adversarial.test.ts` (16 IP ranges + DNS rebinding) |
| **Open Redirect Laundering** | Official URL redirecting to attacker domain | Manual redirect loop (`max 3`) re-validating registry + DNS on every hop | `tests/source-ingestion.test.ts` & `phase1-pipeline.test.ts` |
| **Hidden HTML Citation Laundering** | Putting fake claim in `display:none`, `aria-hidden="true"`, or `<!-- comment -->` | `extractVisibleText()` strips hidden elements before quote matching | `tests/source-ingestion.test.ts` |
| **Multilingual & Encoded Prompt Injection** | Kannada/Marathi/Hindi/Hinglish/JSON/Markdown/Base64/Hex/RTL/homoglyph overrides | `lib/guard.ts` normalizer + Base64 decoder + `admitEvidenceToResearchContext()` | `tests/phase1-adversarial.test.ts` (20 payloads) |
| **Number/Unit/Metric/Period Manipulation** | `5000` employees as revenue, `12.5%` as `12.5 pp`, `(500)` as `+500`, `FY2025` as `FY2026`, `HDFC Bank` citing `TCS` | `lib/financial-quantities.ts` + `lib/verify.ts` + `lib/quote-context.ts` | `tests/phase1-adversarial.test.ts` (26 numeric + 11 semantic) |
| **Stale/Historical Shock Replay** | Submitting a genuine 2021 filing or 2023 RBI circular as a live event | `lib/freshness.ts` category-specific expiry + `lib/shock.ts` 14-day window | `tests/phase1-adversarial.test.ts` + `tests/shock.test.ts` |
| **Corroboration Inflation** | Sister outlets (Moneycontrol + CNBC-TV18) or PTI wire copies counted as independent | `lib/publisher-independence.ts` parent-org & wire-service grouping | `tests/phase1-adversarial.test.ts` |
| **Post-Ingestion Tampering** | Modifying stored document text after provenance recording | SHA-256 `contentHash` verified in `verifyClaim()` and `admitEvidenceToResearchContext()` | `tests/phase1-adversarial.test.ts` |
| **Context Firewall Bypass** | Downstream agent reading raw search results directly | `searchAdmittedDocs()` + `buildIsolatedAgentPayload()` in `lib/agents.ts` | `tests/phase1-pipeline.test.ts` |
