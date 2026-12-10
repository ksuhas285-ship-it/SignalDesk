# Cloud Run deployment notes

## Current state

This project can be built as a Next.js Node server once dependencies are installed. No durable shared database or distributed rate limiter is configured. `lib/search.ts` runtime feed data and `lib/rate-limit.ts` counters are process-local. They are not persistent across restarts and are not consistent across Cloud Run instances.

## Required production work before multi-instance use

1. Add a durable shared store for feed items and source verification metadata (for example, Firestore or Cloud SQL, subject to billing and quota review).
2. Add a distributed rate limiter.
3. Add outbound egress controls/DNS pinning for source fetches; domain allowlisting alone is not complete SSRF protection.
4. Configure secrets via Secret Manager or environment variables, never in the image or repository.
5. Set a minimum/maximum instance policy appropriate to the demo, and make state limitations explicit if running one instance.
6. Verify health, feed insertion, process restart, and cross-instance behaviour after deployment.

## Build/run

```bash
npm ci
npm run build
PORT=8080 npm run start
```

This runbook is not evidence of an actual Cloud Run deployment. No deployment URL is claimed.
