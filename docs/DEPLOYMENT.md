# Deployment preparation

This document covers deployment preparation. No hosted Twiggy service or public repository has been identified in the current review.

## Runtime and configuration

Use Node.js 22 and a persistent MongoDB replica set with transaction support. The backend listens on `HOST`/`PORT`, and the frontend can be served separately behind an HTTPS reverse proxy that forwards `/api`, `/mcp` and WebSocket `/socket.io` traffic to the backend. Restrict direct access to the backend and use TLS at the trusted proxy. Set `MONGODB_URI` and a high-entropy `JWT_SECRET` (at least 32 characters) in the platform's secret store; set both `GEMINI_API_KEY` and `GEMINI_MODEL` to enable Genie. The server rejects a partial Gemini configuration. Set `NODE_ENV=production`, explicit `MCP_ALLOWED_HOSTS`, and the exact HTTPS origins in `MCP_ALLOWED_ORIGINS`. Do not use the local demo fixture in production. Review `.env.example` for names; it contains no real credentials.

`GET /api/health/live` checks process liveness. `GET /api/health/ready` returns 200 only when the MongoDB connection is available and responds to a ping; it returns 503 otherwise. The legacy `/api/health` remains a liveness check. Health responses do not include credentials.

The root `Dockerfile` prepares a non-root backend image. A local image build succeeded; a container ran as UID 1000, excluded the private server `.env`, and returned HTTP 200 from the readiness endpoint against a separate test database. This is a local smoke test, not a deployed production service. The image installs development dependencies intentionally because the current backend and shared package run TypeScript through `tsx`; this should be replaced with a compiled and pruned runtime before a production release. The frontend is built separately using `npm run build`.

## CI and release

`.github/workflows/ci.yml` prepares a GitHub Actions workflow for lint, type-check, frontend build, unit/integration tests and Playwright. It does not deploy or publish anything. It uses a temporary local MongoDB replica set and a controlled planner; it cannot establish Gemini quality. This workflow has not yet run on GitHub. Deployment automation, target platform, public endpoint and repository publication require the owner's authorization and platform configuration.

## Security and release status

Local tests cover bearer ownership, session revocation, profile and cart restrictions, preview binding, confirmation reuse and expiry, concurrent placement, high-value acknowledgement, MCP origin/host checks and simulator recovery. External MCP acknowledgement is a client assertion, not proof of human consent.

Public deployment is not ready: authentication rate limiting, full production hardening and threat review, secrets management at the chosen host, multi-instance Socket.IO delivery, actual HTTPS and external MCP interoperability remain unverified. The final-revision live run attempted all 40 sample intents but recorded only one completed order; see [evaluation evidence](FINAL_REVISION_EVALUATION_20261227.md). The `/api/eval/token` route is a mandatory competition contract and must be protected at the infrastructure level against abuse without breaking evaluator access.
