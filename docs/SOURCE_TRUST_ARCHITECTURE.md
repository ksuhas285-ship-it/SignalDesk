# SignalDesk Source Trust Architecture

## 1. Architectural Principle: Default-Untrusted, Server-Controlled Provenance

Every external or user-submitted document enters SignalDesk as **`UNTRUSTED`**. No client request field, display label, or LLM output can assert or upgrade source authenticity. Trust state transitions are computed exclusively by deterministic server-side code.

## 2. Eight-State Evidence Trust State Machine (`lib/source-trust.ts`)

```text
UNTRUSTED ──┬──> CANDIDATE ──┬──> VERIFIED_PRIMARY ──┬──> CORROBORATED ──> EXPIRED ──> REJECTED
            │                ├──> VERIFIED_SECONDARY ─┤
            │                ├──> QUARANTINED         └──> QUARANTINED / REJECTED
            │                ├──> REJECTED
            │                └──> EXPIRED
            ├──> QUARANTINED ──> REJECTED / EXPIRED
            └──> REJECTED (terminal)
```

### Enforced Invariants
- `UNTRUSTED -> VERIFIED_PRIMARY` is **strictly forbidden** (`InvalidTrustTransitionError`).
- `QUARANTINED -> VERIFIED_PRIMARY` and `REJECTED -> *` are **strictly forbidden**.
- Promotion to `VERIFIED_PRIMARY`, `VERIFIED_SECONDARY`, or `CORROBORATED` requires `serverVerified: true`.
- Client-supplied metadata (`trust_tier`, `trust_state`, `source`, `date`, `verified`, `corroboration_count`) is rejected at the API boundary with HTTP `400` via strict Zod schemas (`FeedPostSchema.strict()`).

## 3. Centralized Official-Source & Publisher Registry (`lib/source-registry.ts`)

- **Primary Regulators & Exchanges (Tier 1):** RBI (`rbi.org.in`), SEBI (`sebi.gov.in`), NSE (`nseindia.com`, `nsearchives.nseindia.com`), BSE (`bseindia.com`), MCA (`mca.gov.in`), PIB (`pib.gov.in`), NCLT (`nclt.gov.in`), CDSL (`cdslindia.com`), NSDL (`nsdl.co.in`).
- **Official Corporate Investor Relations (Tier 1, Issuer-Bound):** `tcs.com`, `ril.com`, `hdfcbank.com`, `infosys.com`, `icicibank.com` — restricted to `/investor-relations/` or `/investors/` paths and bound to their exact `issuerTicker` so one company's IR site cannot verify claims for another issuer.
- **Secondary Publishers (Tier 3):** 10 approved financial news outlets with explicit parent-organization metadata.
- **Zero Wildcard Subdomains:** Arbitrary subdomains (e.g., `blog.rbi.org.in`) are rejected.

## 4. Hardened External Fetching & SSRF Defense (`lib/source-ingestion.ts`)

1. **HTTPS-only**; rejects embedded credentials, custom ports, IP literals, and `localhost`.
2. **Per-hop DNS validation (`validateHostResolution`)**: Resolves every host (initial + each redirect hop) and blocks IPv4 private/loopback/link-local/CGNAT/metadata (`10/8`, `127/8`, `172.16/12`, `192.168/16`, `169.254/16`, `100.64/10`, `0/8`, `224/4`) and IPv6 (`::1`, `::`, `fc00::/7`, `fe80::/10`, `::ffff:` mapped private IPv4).
3. **Bounded Resources:** Max 3 redirects, 6s timeout, 1 MB response cap, max 4 concurrent fetches, `text/html | text/plain | application/xml | text/xml` only.
4. **Visible Text Extraction & Token-Boundary Matching:** Strips HTML comments, scripts, `display:none`, `visibility:hidden`, `hidden`, and `aria-hidden="true"` nodes; enforces exact contiguous passage + token/unit boundaries.
5. **Verified-Only Caching:** Only documents that pass full verification are cached; failed/malicious fetches are never cached.

## 5. Content Integrity vs. Publisher Authenticity

- Every stored document receives a **SHA-256 `contentHash`** (`computeContentHash`).
- `contentIntegrityStatus` (`INTACT` | `MODIFIED` | `UNVERIFIED`) proves whether text changed after ingestion.
- `publisherAuthenticityVerified` (`boolean`) separately tracks whether the original publisher was verified via server-side HTTPS/registry ingestion or curated provider snapshot.

## 6. Centralized Context Admission Firewall (`lib/context-firewall.ts`)

`admitEvidenceToResearchContext(document, policy)` is the single deterministic gate between document storage/search and all AI agents:
1. Checks cryptographic content hash (`MODIFIED` -> `REJECTED`).
2. Runs prompt injection, hype, rumour, and provenance guard (`evaluateFeedItem`).
3. Enforces allowed trust states (`VERIFIED_PRIMARY`, `VERIFIED_SECONDARY`, `CORROBORATED`).
4. Enforces category-specific freshness (`lib/freshness.ts`).
5. Produces a traceable `auditEventId`, `permittedUse`, and `restrictions`.
6. `buildIsolatedAgentPayload()` serializes ONLY admitted records inside a structured JSON envelope (`signaldesk.untrusted_evidence_envelope.v1`) separating instructions from data.
