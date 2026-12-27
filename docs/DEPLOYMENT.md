# Deployment preparation

This document covers deployment preparation. The public repository is `HarshVardhan264/food-ordering-ai`; a hosted Twiggy service has not yet been verified.

## Runtime and configuration

Use Node.js 22 and a persistent MongoDB replica set with transaction support. The backend listens on `HOST`/`PORT`, and the frontend can be served separately behind an HTTPS reverse proxy that forwards `/api`, `/mcp` and WebSocket `/socket.io` traffic to the backend. Restrict direct access to the backend and use TLS at the trusted proxy. Set `MONGODB_URI` and a high-entropy `JWT_SECRET` (at least 32 characters) in the platform's secret store; set both `GEMINI_API_KEY` and `GEMINI_MODEL` to enable Genie. The server rejects a partial Gemini configuration. Set `NODE_ENV=production`, explicit `MCP_ALLOWED_HOSTS`, and the exact HTTPS origins in `MCP_ALLOWED_ORIGINS`. Do not use the local demo fixture in production. The README and the setup below list the configuration names.

`GET /api/health/live` checks process liveness. `GET /api/health/ready` returns 200 only when the MongoDB connection is available and responds to a ping; it returns 503 otherwise. The legacy `/api/health` remains a liveness check. Health responses do not include credentials.

In real API mode the frontend checks `/api/health/ready` at startup against `VITE_API_ORIGIN` (or the same origin when unset). It makes at most three attempts with 8-second timeouts and 1.5- and 3-second backoff, then offers a manual retry. This check does not establish Gemini availability, transaction support, or ordering readiness; normal API requests retain their own error handling. The Vercel origin must be allowed by the backend CORS configuration.

The root `Dockerfile` prepares a non-root backend image. A local image build succeeded; a container ran as UID 1000, excluded the private server `.env`, and returned HTTP 200 from the readiness endpoint against a separate test database. This is a local smoke test, not a deployed production service. The image installs development dependencies intentionally because the current backend and shared package run TypeScript through `tsx`; this should be replaced with a compiled and pruned runtime before a production release. The frontend is built separately using `npm run build`.

## Vercel frontend and Render backend

This split uses the Render backend directly for API calls, Genie SSE and Socket.IO. The Vercel site needs its own frontend origin in the backend allowlist. These steps are prepared configuration. Public deployment and cross-platform verification still need to be completed.

### Render

1. In Render, create a **Web Service** from `HarshVardhan264/food-ordering-ai`. Use the repository root and the root `Dockerfile`. Configure health check path `/api/health/ready`. Render supplies `PORT`; the Dockerfile sets `HOST=0.0.0.0`.
2. Set these variables in Render's environment settings. Keep secret values in the platform's secret store and never commit them.

   - `MONGODB_URI` — a MongoDB replica-set URI that permits transactions and allows connections from the hosting environment.
   - `JWT_SECRET` — a newly generated random secret of at least 32 characters.
   - `GEMINI_API_KEY` and `GEMINI_MODEL` — a current private key and its model name.
   - `NODE_ENV=production`.
   - `MCP_ALLOWED_HOSTS` — the Render hostname without `https://`, and any exact custom backend hostnames, comma-separated.
   - `MCP_ALLOWED_ORIGINS` — the exact Vercel frontend origin, such as `https://your-project.vercel.app`, and any approved custom frontend origins, comma-separated. API CORS and Socket.IO use this allowlist.
   - `SEED_DATASET=true` to import the original source IDs at startup. After a successful initial seed, set it to `false` if repeated seeding is not desired.

3. Deploy and check `https://YOUR-RENDER-HOST/api/health/ready`. The database must be reachable and transaction-capable.

### Vercel

1. Import the same GitHub repository. Set the project root to the **repository root**. The included `vercel.json` runs `npm ci` and `npm run build`, serves `apps/web/dist`, and routes frontend paths to the React app.
2. Set `VITE_API_MODE=real` and `VITE_API_ORIGIN=https://YOUR-RENDER-HOST` as Vercel build-time environment variables. The origin must contain the scheme and hostname, without an API path.
3. Deploy. Add the final Vercel origin to Render's `MCP_ALLOWED_ORIGINS` and redeploy or restart the backend if the origin was not known when it was created.
4. In a fresh browser, test signup, profile, discovery, Genie SSE, cart, preview, confirmation and real-time order updates. Also test the Render `/mcp` endpoint using a fresh bearer from `/api/eval/token`. Vercel deployment aliases and preview origins must be explicitly included in the backend allowlist if used.

Authentication rate limiting and production hardening remain release blockers. The evaluation-token endpoint must remain available to the evaluator while infrastructure abuse controls are configured. No hosted verification has been claimed.

Local verification on 27 December 2026: `npm run lint`, `npm run typecheck`, `npm run build` and `npm test` passed (11 frontend and 153 backend tests). Three connected Playwright tests passed with the frontend and backend on separate local origins, covering signup, profile, cart, checkout, Genie discovery and cart/order reconnection. They use a scripted planner and local MongoDB replica set. The frontend build reported a large-chunk warning. These results do not establish behavior on Vercel or Render.

## CI and release

`.github/workflows/ci.yml` prepares a GitHub Actions workflow for lint, type-check, frontend build, unit/integration tests and Playwright. It does not deploy or publish anything. It uses a temporary local MongoDB replica set and a controlled planner; it cannot establish Gemini quality. This workflow has not yet run on GitHub. Deployment automation, target platform, public endpoint and repository publication require the owner's authorization and platform configuration.

## Security and release status

Local tests cover bearer ownership, session revocation, profile and cart restrictions, preview binding, confirmation reuse and expiry, concurrent placement, high-value acknowledgement, MCP origin/host checks and simulator recovery. External MCP acknowledgement is a client assertion, not proof of human consent.

Public deployment is not ready: authentication rate limiting, full production hardening and threat review, secrets management at the chosen host, multi-instance Socket.IO delivery, actual HTTPS and external MCP interoperability remain unverified. The final-revision live run attempted all 40 sample intents but recorded only one completed order; see [evaluation evidence](FINAL_REVISION_EVALUATION_20261227.md). The `/api/eval/token` route is a mandatory competition contract and must be protected at the infrastructure level against abuse without breaking evaluator access.

