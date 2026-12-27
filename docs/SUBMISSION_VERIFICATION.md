# Submission verification

## Local checks on 27 December 2026

The project directory is not a Git repository. Git status and remote commands returned “not a git repository.” A search of connected GitHub installations returned no repository named Twiggy. Connected Vercel, Railway and Render listings did not identify a matching deployment. Repository visibility, creation date, history and hosted endpoint therefore remain unverified.

A local pattern scan of source and documentation found no matches for common private-key blocks, Google- and GitHub-shaped keys, credential-bearing MongoDB URIs, or the additional key format checked. The scan excluded private environment files, dependencies, evaluation output and binary assets. It is not a Git history scan or proof that no other credential exists. An API credential was previously shared in chat and must be rotated with the provider.

| Check | Result and scope |
| --- | --- |
| `npm run lint` | Passed |
| `npm run typecheck` | Passed after granting write access for TypeScript metadata |
| `npm run build` | Passed; Rollup reported annotation and large-chunk warnings |
| `npm test` | 11 frontend and 152 backend tests passed with a local MongoDB replica set |
| `npx playwright test --config=apps/web/playwright.config.ts` | 16 passed against isolated local MongoDB and a scripted planner |
| Local evaluator endpoint | Two independent POST requests returned HTTP 200 with only a token field and different tokens. An official SDK client connected with one bearer and called view_cart successfully. The integration suite checks owner isolation. |
| Local MCP | The official TypeScript SDK Streamable HTTP client exercised the eight mandatory tool names, high-value acknowledgement, cross-user denial, reused and missing confirmations, budget and allergen rejections in `apps/server/src/app.test.ts`. Other service tests cover expiry and profile changes. This is local test evidence. |
| Local browser journey | The connected Playwright suite covered signup, preference/address entry, cart edits, preview, approvals, order tracking, cancellation, suggestion cards, budget wording, first/other options, allergy rejection and reconnection. Agent ordering uses a scripted planner. |
| Historical 40 intents | The saved original report `eval-results/run-1798313877516.json` confirms 26/40, 0 observed violations, 4.625 mean tool calls, 22,250.875 ms mean latency and a $0.0980814 paid-tier comparison estimate. It predates subsequent changes. |
| Final-revision live run | 40 attempted; 12 passed, 6 evaluator failures, 21 inconclusive and 1 manual review. One order completed. See [final-revision evidence](FINAL_REVISION_EVALUATION_20261227.md). |

The judge's deployed browser journey, hosted MCP contract, actual repository history and hidden tests are not established by local test results. The live evaluation uses isolated evaluation users, real local MCP transport, scripted clarification and simulated approvals. Deterministic agent paths may use no Gemini calls.
