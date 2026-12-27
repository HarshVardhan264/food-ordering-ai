# Twiggy Genie — Project Goal and Completion Criteria

The final-revision 40-intent local run on 27 December 2026 recorded **12 passed, 6 evaluator failures, 21 inconclusive and 1 manual review**. One simulated order was placed with compliant recorded confirmation. Forty state assessments observed no violations. Mean tool calls were 6.375; mean/p50/p95 latency was 23,500.1/17,459/48,616 ms including eight-second planner pacing. Gemini usage was 123,930 input and 5,603 output tokens, with a $0.0511865 standard paid-tier comparison estimate and unverified account tier. See [final-revision evidence](docs/FINAL_REVISION_EVALUATION_20261227.md). The separate historical 26/40 result predates these changes.

Local submission checks are recorded in [submission verification](docs/SUBMISSION_VERIFICATION.md). On 27 December 2026, lint and type checking passed, `npm test` passed 11 frontend and 152 backend tests, and 16 connected browser tests passed using a scripted planner. Hosted verification is pending confirmed URLs.

## Golden evaluation reference

The 27 December targeted run completed all 20 cases with 8 passed, 3 evaluator failures, 8 inconclusive and 1 manual review. The [case-by-case report](docs/GOLDEN_EVALUATION_20261227.md) explains the evidence and assertion limitations. No constraint violations were observed in the 20 assessed scenarios. This run is separate from the historical full 26/40 result.


[Golden evaluation reference](docs/golden-evaluation-20.json) contains 20 questions selected from the supplied 40 intents, their original IDs, profiles and unchanged structured expectations. The reference answers describe observable behavior and are not fixed model responses. Some repeated requests have different profiles. Intent 1 also records its explicit spice and 30-minute ETA request, and intent 2 needs subjective review of “light.” Catalogue availability, missing evidence and ambiguities require assessment against actual tool and application state.

The existing live runner reads the authoritative original intent file and can select the same cases with `EVAL_SCENARIO_IDS=1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,40`. The JSON is a human-readable reference, not an independent live-run score. The source hash supports checking provenance. The subsequent 20-case targeted run is documented above.

## Chat activity and reply delivery · 27 December 2026

Verified chronological tool traces, completion-only collapse, error counts, partial formatted replies and interrupted-stream recovery within the open session. Chrome exercised discovery cards, menu navigation, cart changes, preview invalidation and both approval stages. The full connected suite passed 16 tests. The frontend suite passed 11 and the backend suite passed 152. Type checking and lint passed.

The live Gemini SDK delivered six text chunks on the longer probe. Through Genie's authenticated endpoint, a separate real planner clarification delivered one validated reply followed by completion. Discovery streams verified backend stages. The checks and timing measurements are recorded in [the chat verification section](README.md#genie-chat-activity-and-streaming). A browser reload still loses the local trace. No new competition intent score was calculated.

## Light dinner combo investigation

The [combo audit](docs/LIGHT_DINNER_COMBO_AUDIT.md) records the saved exchange, actual spice levels, limitations of the historical trace and separate before/after service replays. Discovery now checks compatible named food types beyond a single rice-or-bread formula, searches menus in bounded concurrent batches, identifies the scope searched and treats “light” as a stated subjective assumption. Explicit mildness, per-item dietary and allergen restrictions, the combined order budget and the existing cart policy remain enforced. The deterministic replay is not a live Gemini evaluation; the historical 26/40 result is unchanged.

Verification: before the final bounded-scope adjustment, `npm test` passed 7 web and 152 server tests. After that adjustment, `npx vitest run src/agent/discovery.test.ts` passed 22 tests and `npx vitest run src/app.test.ts` passed 60 MongoDB-backed integration tests, including the selected-meal ETA check. `npm run typecheck` passed after the adjustment; `npm run lint` passed before it. These include controlled tests, not live Gemini evaluation outcomes.

## Restaurant search follow-up

The [pending-search audit](docs/GENIE_PENDING_SEARCH_AUDIT.md) distinguishes the saved conversation from a separate live pre-fix Gemini reproduction. Genie now handles agreement to search for the missing dish as a read-only search across eligible restaurants in the selected city, without imposing an unrequested cuisine. It checks real menus and restrictions, presents available prices and calculated estimates, and preserves the existing cart. Negative and ambiguous replies are handled separately; a cart conflict still requires the user's explicit decision. The deterministic post-fix replay is not a new live Gemini evaluation.

Verification: `npm test` passed 7 web and 146 server tests using the local MongoDB test binary; `npm run typecheck` and `npm run lint` passed, and all 13 connected Playwright tests passed against an isolated local MongoDB replica set. The suite includes controlled evaluation-runner tests; their printed scenario outcomes are not live Gemini evaluation results.

## Exact option selection and ₹200 budget

[Selection audit](docs/GENIE_OPTION_SELECTION_AUDIT.md): stored text did not retain the original option set or failed tool arguments. A separate live Gemini replay requested nonexistent R0003 and then searched `rice` as a cuisine. The ₹200 sentence failed during budget extraction. The application now persists ordered, owner-bound option snapshots, revalidates them, atomically adds selected dishes through the cart service, and calculates selection ETA when the address and catalogue inputs exist. The original eight MCP tools and checkout approvals remain in place.

Configured-server deterministic replays added exactly the first two-dish meal without placing an order and returned real Chinese dishes within ₹200 without adding anything. Verified: 7 frontend and 135 backend tests, typecheck, lint, production build and 12 connected browser tests. The build reports a large-chunk warning. The pre-fix reproduction used live Gemini; the fixed replays did not call Gemini and are not a new evaluation score.

## Genie discovery and budget follow-up

The [conversation audit](docs/GENIE_CONVERSATION_AUDIT.md) records the saved history and redacted pre-fix and post-fix traces. Live Gemini reproduced an unsolicited cart addition and preview for a discovery request, and a second unwanted addition during a restaurant-choice follow-up. The original failed-search arguments and historical cart versions were not stored, so that exact screenshot failure cannot be reconstructed. “Budget upt 500” was not recognized by the previous parser.

The connected application now supports non-mutating catalogue suggestions, typed dish and meal cards linked to exact source IDs, bounded search, same-restaurant meal totals, explicit cart-conflict handling, contextual budget replies, authenticated cart-bound budget increases and exceptions, and specific allergy explanations. Saved preferences and checkout approval remain separate. The catalogue has no protein values; the assistant states that limitation. A configured-server replay verified a ₹300-to-₹500 authorized increase and a ₹461 meal with an unchanged empty cart and saved ₹400 default; deterministic post-fix discovery used no Gemini calls. A separate live Gemini ordering smoke test used four model calls and reached a ₹343 preview without placing an order; its usage and cost were not captured.

Verification on 2026-12-27: `npm test` passed 7 frontend and 111 backend tests; `npm run typecheck` and `npm run lint` passed. The full connected Playwright suite passed eight tests with an isolated local MongoDB replica set. The historical 26/40 live Gemini score remains separate; no new 25-plus or full live evaluation was run because sufficient quota has not been confirmed.

## Catalogue recovery and food discovery

Investigated the empty Delhi screens: the configured MongoDB database `test` initially contained zero restaurant and dish records. Imported the supplied records with their original IDs; verification found 120 restaurants and 3,000 dishes, including 20 Delhi restaurants (18 open and two closed according to `is_open`). A fresh evaluation user searching Delhi through the running Streamable HTTP MCP server received 18 restaurants and no tool error. Seeding was not enabled in the configured server environment. Search now signals a catalogue error when either collection is empty, rather than presenting that situation as no matches.

Explore now provides catalogue-backed food categories with eligible individual dish records, loading and error states, and usable filter and city controls. The Genie menu distinguishes failures from empty results and disables ineligible additions. Browsing another city does not change the saved delivery address; the user must update it explicitly before ordering there. The backend relies on the dataset's `is_open` flag rather than opening-hours or time-zone calculations. Local browser integration uses an isolated replica set and a scripted planner, not live Gemini.

Verified 2026-12-27: `npm test` passed 7 web and 84 server tests; `npm run typecheck`, `npm run lint`, and `npm run build` passed. The complete Playwright browser suite passed seven tests against an isolated local MongoDB replica set, including Delhi and Mumbai discovery, food selection, diet/allergen filtering, empty and error states, filter/city actions, checkout, and cart/order reconnection. The production build reports a large-chunk warning.

## Targeted result diagnosis

The 16-case checkpoint was reviewed without changing the original run. Three cases were originally recorded as passing. Intent 40 is additionally supported as a pass by its recorded egg-allergy cart state and matching deterministic agent code hash, for four supported passes, zero confirmed task failures, eleven inconclusive cases and one requiring manual review. The original output retains its original classifications. The [diagnosis](docs/TARGETED_DIAGNOSIS.md) documents each case, including the limits of reconstructing an intentionally omitted conversation.

The corrected evaluator accepts the deterministic allergy refusal only when the original profile and recorded cart restriction match, there are no cart or order items, and the exact expected refusal was received. A separate checkpointed run of intent 40 passed with no model calls. The plural paneer biryani safeguard was tightened and tested through real MCP with a ₹5,000 profile ceiling. The test confirmed that a Kadai Paneer substitute did not enter the cart and no order was created. The guard still recognizes selected dish patterns only.

A separate live follow-up of intents 29 and 5 used Gemini 3.5 Flash Lite with an eight-second planner interval. Both remained inconclusive and both carts and order lists remained empty. The evaluator now saves coarse question-topic signals without persisting the response text. The intent 29 signals mention location and alternatives, but cannot establish the actual question wording or whether the substitute guard fired. The intent 5 follow-up logged an add attempt rejected before an MCP call, but the planned dish and exact rejection reason were not captured. These follow-ups remain separate from both the historical 26/40 result and the 16-case run.

The current source hashes for all three dataset files match the original 16-case report.

## Targeted live reruns

On 2026-12-27 a single minimal Gemini probe returned HTTP 200 for gemini-3.5-flash-lite with 4 input and 2 output tokens. The subsequent targeted live run completed 16 scenarios sequentially with an eight-second minimum planner-call interval and at most two provider retries. IDs 1, 7 and 8 passed. ID 2 requires manual review. IDs 5, 6, 10, 15, 17, 20, 24, 29, 31, 34, 38 and 40 were inconclusive. There were no provider errors. These are targeted results, separate from the historical 26/40 complete run. The remaining 24 cases were not retested in this run.

The targeted run assessed the recorded cart and order state in all 16 cases and observed zero violations. Confirmation was assessed and compliant for four simulated orders. These checks do not prove safety for unobserved states. It recorded 4.9375 average tool calls, mean/p50/p95 latency of 43,395.4375/44,874/66,956 ms, and 95,551 input and 4,510 output tokens. The $0.0399403 estimate uses the configured standard paid comparison rates and is not a verified charge. Per-scenario tool calls, classifications, usage, cost and assertions are in [the targeted report](docs/LIVE_TARGETED_EVALUATION.md). The separate 200 probe is excluded from those figures.

Each scenario now saves an atomic attempt checkpoint immediately. Completed scenarios are skipped on resume. A provider or execution blocker is saved as an attempt and stops the batch; it remains eligible for retry. Use the same model, source, code, default budget, interval, scripts and pricing configuration when resuming. An incompatible fingerprint requires a separate checkpoint directory. Set `EVAL_RERUN_IDS` to a comma-separated list for deliberate reruns. Checkpoints omit credentials, confirmation IDs and free-form messages, and are stored in ignored `eval-results/targeted-20261227/`. Controlled checkpoint tests use a scripted planner and are not live results.

At the time of that targeted run, quota for a complete new evaluation was unconfirmed. A subsequent 40-intent run is recorded above.

## Agent and evaluation follow-up

A newly stated allergy is persisted before the conflicting dish is refused. Focused tests also reject suggestions to remove soy or vegetarian restrictions.

The agent now replaces a model clarification that mentions paise with a budget-safe question. For the explicit dish phrases “egg fried rice” and “prawn curry”, it first reads the authenticated cart constraints and explains an egg or shellfish allergy before planning. A real MCP integration test verifies the egg case leaves the cart empty and creates no order. The existing substitute integration test verifies a vague follow-up cannot replace a recognized chicken biryani request, and checks the cart and orders. The substitute matcher covers selected dish patterns and is not a general named-dish solution.

Future evaluation reports retain allowlisted tool arguments and results, item snapshots, cart and order state, and accepted approval events. Access tokens, addresses, confirmation IDs and free-form conversation messages are excluded from new report files. Each row has a separate classification of passed, failed, inconclusive or manual review, with a rate-limited count. The legacy status and historical 26/40 result remain unchanged. Controlled test results are not live Gemini evaluations.

Google AI Studio showed a rate-limit warning on a free-tier project with a Gemini 3.5 Flash Lite 28-day peak of 16/15 requests per minute and 502/500 requests per day, and peak input usage of 27.49K/250K tokens per minute. These figures are historical peaks, not current balances. The dashboard had two projects, and the configured API key's project was not verified. The latest live probe on 2026-12-27 returned HTTP 429 without a saved retry-after value or provider response body. Live reruns of intent 29, affected cases and all 40 remain pending until quota is available. No further live requests were made during this change.

The local `npm test` run passed 7 web and 74 server tests, including the retry configuration test. The runner's evidence and redaction tests also use a scripted planner and isolated local MongoDB. `npm run typecheck` passed. No live-model score was measured for this revision.

## Evaluation investigation update

The 14 unsuccessful cases from the complete 40-intent run are analyzed individually in [the live intent audit](docs/LIVE_INTENT_AUDIT.md). The recorded outcome remains 26 passed and 14 flagged as failed, including one subjective case requiring manual review and several cases with insufficient evidence or unresolved clarification. No manual review has been completed. These categories overlap, so they do not replace the recorded score.

On 2026-12-27 at 06:00:24 UTC, a live rerun of intent 29 on gemini-3.5-flash-lite returned HTTP 429 before any tool call. It produced no order, no provider token usage and no cost estimate. The runner was sequential with a five-second minimum model interval. The historical report records only HTTP_429, not the response body, quota dimension, retry-after value, or actual attempts. Gemini now explicitly allows at most two retries through LangChain's randomized exponential backoff. The configured project quota and billing tier remain unknown. [Google's rate-limit documentation](https://ai.google.dev/gemini-api/docs/rate-limits) describes project-wide request, token and daily limits. At the time of that earlier 429 probe, the later complete run had not been performed.

The historical 40-case run assessed final state and recorded cart history for diet, declared allergens, budget, duplicate orders and confirmation. It observed zero violations across 40 assessed scenarios and assessed confirmation for 18 orders. This does not establish that every transient state or all possible guardrails were exercised. The historical run recorded 4.625 tool calls per scenario, mean/p50/p95 latency 22,250.875/21,343/38,786 ms, 253,613 input tokens and 8,799 output tokens. The $0.0980814 estimate uses a documented comparison price and is not an invoice.

A connected Playwright test changed cart quantity and advanced an order while the browser was offline. After reconnecting, both screens refreshed to the authoritative state. The test uses a local replica set and test-only simulator control. Command: `node node_modules/@playwright/test/cli.js test --config=apps/web/playwright.config.ts reconnect.spec.ts`.

The earlier 36-test command selected `src/eta/eta.test.ts` and `src/app.test.ts`, with a trailing test-name expression passed through npm. It was a subset of the backend suite, not the previously reported full 59-test suite. The exact earlier 59-test run command and test inventory were not retained in the captured output, so a case-for-case comparison cannot be made. A new full run, `npm run test --workspace @twiggy/server`, passed 66 tests before the new retry-configuration test was added. The new focused retry test passed separately with `npm run test --workspace @twiggy/server -- src/agent/provider-retry.test.ts`.

**Current status:** Phase 1 approved. Phase 2 frontend shell and Phase 3–5 backend foundations are in progress. Local tests cover selected paths; end-to-end Genie, deployment and release remain incomplete. Evidence and limitations follow.

## Primary goal

Ship an evaluation-ready AI food-ordering platform that supports both conventional ordering and conversational use through a real authenticated remote MCP server. A user can search the supplied catalogue, make a safe multi-turn cart, see a binding preview, explicitly confirm, receive exactly one order, and track the simulated lifecycle.

The primary measure of success is **correct server state, not favorable chatbot wording**.

## Scope lock

### In
- M1–M6 mandatory competition requirements.
- Shared commerce services, persistent MongoDB Atlas stores, strict backend safety and per-user isolation.
- React/Vite web app with Genie streaming chat, readable trace and live cart.
- Remote Streamable HTTP MCP at `/mcp`, required token endpoint and eight literal tool names.
- Persistent simulator, ETA estimate and live order tracking.
- Real MCP client proof, honest sample-intent evaluation and deployment/readiness documents.

### Later
Preference memory, advanced live chat updates, voice, Hinglish/Hindi, group orders and contextual suggestions only after mandatory gates are satisfied. No real payments, routes/maps, live GPS or actual food delivery.

## Completed gate — Phase 1

- [x] Read supplied product, agent, plan and goal documents; inspect the project directory (no existing application files found).
- [x] Review the owner-provided authoritative competition brief and reconcile its stated scoring and evaluator contract; see `docs/COMPETITION_BRIEF.md` and `docs/BRIEF_RECONCILIATION.md`.
- [x] Inspect the provided archive, hash and audit source files, verify catalogue counts, CSV/JSON parity, IDs, template deviations and intent drift. Evidence: `docs/DATASET_ANALYSIS.md`, `docs/dataset-audit.json`, `audit_dataset.py`, `docs/INTENT_MATRIX.md`.
- [x] Preserve supplied baseline `prd.md`, `agent.md`, `plan.md` and update this working copy of `goal.md`; original Downloads files remain unchanged.
- [x] Prepare and reconcile all detailed Phase 1 design deliverables listed in `plan.md`, including design-only OpenAPI and MCP JSON schemas. Evidence: `docs/BRIEF_RECONCILIATION.md`, `docs/openapi.design.json`, `docs/mcp-tool-schemas.json`; these do not establish runtime compatibility.
- [x] Verify document links, schema references, eight required tool entries, eval request/response fields, JSON Schema syntax and a sample eval request; rerun the dataset audit with matching output. These are design/artifact checks, not application, protocol or model evaluations.
- [x] Owner approved the Phase 1 baseline and the decisions recorded in `docs/DECISIONS_AND_BLOCKERS.md`, including backend-enforced external high-value acknowledgement.
- [x] Owner explicitly approved Phase 1 and authorized Phase 2 after updating and checking documentation.

The source intent matrix additionally identifies absent chicken-biryani matches for IDs 15 and 29 and the ₹400 budget conflict in ID 5. The owner-provided competition brief supplies the scoring rubric and confirms 15 direct MCP hidden tasks; the exact hidden tool argument schemas remain unspecified. See `docs/DECISIONS_AND_BLOCKERS.md`.

**Gate outcome:** Phase 1 is approved. Phase 2 is authorized; subsequent deployment and public repository creation retain their separate approval requirements.

## Current implementation evidence

- Updated the local UI with a shorter header, violet accents, a food-photo footer, refreshed signup and login, and 46 dish illustrations shared across discovery, menus, cart, checkout and orders. Full-page, expanded and compact Genie views share the conversation. Mobile tabs expose the menu, chat, cart and order tracking. Design approval is pending.
- Web lint, TypeScript, production build and 7 component tests passed. All 4 connected Playwright tests passed on a temporary MongoDB replica set with API, MCP and a scripted planner. The new `apps/web/e2e/genie.spec.ts` verifies draft and trace retention, keyboard dismissal, cart edits invalidating a preview, no unintended order and clearing on sign-out. A separate controlled capture exercised approval, order tracking and a return to checkout. Genie was checked at 18 Chrome widths from 320 to 1920 pixels with keyboard, reduced-motion and missing-image checks. No live Gemini evaluation or public deployment was performed for these UI changes. The main JavaScript bundle still exceeds Vite’s warning threshold.

### Earlier implementation and test evidence

- The revised landing page uses an original food image, fine display typography, an animated ordering example and a compact mobile restaurant list. Browser checks covered fallback behavior when both images fail. The design is pending owner review. No deployment or live Gemini run was included in this revision.

- Landing page implemented locally and awaiting design approval. The new composer hands off an editable draft through signup and login. The illustrated craving, recommendation and cart preview are isolated from the actual cart.
- Landing verification passed web lint, TypeScript, build, 7 web tests and 3 Playwright tests with local MongoDB and a scripted planner. A separate Chrome preview check passed at 18 widths from 320 to 1920 pixels, including checks of keyboard use, filter controls and reduced motion. Before and after views were captured at 1440 × 900 and 390 × 844. No live provider evaluation or deployment was part of this UI change.

- The responsive React frontend retains a default mock mode and now has opt-in connected authentication, profile/address setup, cart, checkout preview, explicit approval, separately approved high-value checkout, Genie tool traces and order list/cancellation. A local Playwright run passed signup, profile/address setup, discovery, menu filtering, cart editing, ordinary checkout approval, cancellation, logout and login against a temporary replica set and real API. An extended Playwright run also passed a scripted-planner Genie conversation through MCP with visible tool calls, live cart, explicit conversation order, and high-value checkout blocked until its separate approval. The browser also received a pushed ACCEPTED status after the test harness triggered the real simulator, then cancelled the order. This is UI integration evidence, not a Gemini evaluation. Budget-exception controls, connected feedback, order pagination and some discovery filters remain missing. Previously inspected browser flows used the mock.
- The backend includes seeded MongoDB catalogue, evaluation token, signup/login/profile/address management, versioned cart edits, diet/allergen/budget/ETA checks, backend-recorded temporary budget exception, preview and approvals, transactional one-use placement, tracking/cancellation/feedback and persistent simulator transitions. Logout revokes the server session and derived agent bearer; refresh and robust rate limiting remain open. A targeted test restarted the actual application server against the replica set, recovered a due nonterminal order and verified no duplicate transition after another restart. Separate scanner-process tests checked transition sequences and rejected cancellation after preparation. The full regression run also passed two concurrent scanner processes and verified a single ACCEPTED event.
- Enforced cart additions and replacements now validate within a MongoDB transaction that also writes a profile fence; a controlled integration test paused an addition between validation and the profile fence, changed the diet, and verified the retried addition was rejected and the cart remained empty. Profile changes can render a previously valid cart incompatible, so placement revalidates it. The eval route retains unsupported allergen labels and normalizes known aliases; unrecognized labels block additions because their safety cannot be established. The supplied budget is retained, with a conservative whole-paise enforcement ceiling, and the JSON body has a 64 KiB security limit. An SDK-based MCP integration test verified distinct fresh users, bearer access, preserved unsupported labels and denied additions; exhaustive input compatibility remains unproven.
- A local official MCP SDK client exercised Streamable HTTP, discovery, the eight required tools, allergen/budget checks, missing or invalid confirmations, cross-user track/cancel/place rejections and high-value acknowledgement. A scripted planner used the real local MCP transport and demonstrated conversation preview and separate approval; these are not live-model evaluations, deployed client proof or evidence of hidden-test compatibility. External acknowledgement is a client assertion, not proof of human consent.
- Local Socket.IO tests checked owner isolation for cart events and for simulator status updates. A subsequent local integration test verified that logout disconnects a live socket. Browser reconnect and multi-instance delivery need direct testing.
- Local verification: `npm run lint`, `npm run typecheck`, `npm test` (7 web and 59 server tests), `npm run build`, and the connected Playwright flow passed before the latest evaluation changes. After adding Atlas-compatible database names and provider-error diagnostics, 17 targeted agent/evaluation tests passed. The server suite includes controlled 40-intent runner coverage, state assessment after planner failure and a persisted preview/approval/order check. A previous `npm audit --audit-level=high` reported zero vulnerabilities for the installed dependency tree. A browser regression revealed that a late profile response could overwrite onboarding edits; the form now waits for the initial profile and does not overwrite edits on later refreshes. The connected flow passed with a deliberately delayed profile response. The build still reports a large frontend bundle, which is deferred. Local automated tests use a temporary MongoDB replica set; the live evaluation connected to an Atlas replica set, but no Atlas deployment was tested.
- Existing tests also exercise concurrent cart mutations, concurrent order placement, confirmation reuse/expiry/staleness, approval bypass attempts and cross-user access. An earlier complete live Gemini run attempted all 40: 26 passed, 14 failed, zero observed violations in 40 assessed scenarios, 4.625 average tool calls, and mean/p50/p95 latency 22,250.875/21,343/38,786 ms, including five-second request pacing. Usage: 253,613 input and 8,799 output tokens, no cache-read tokens; a standard paid-tier comparison is $0.0980814, not an invoice and with the account tier unverified. All 18 orders with confirmation evidence were compliant. Known source inconsistencies, unresolved questions and a wrong-item substitution contribute to failures. Reports are in ignored `eval-results/`; see `docs/LIVE_EVALUATION.md` for assumptions and manual-review cases. That historical run delivered planner text as a complete event. Broader prompt-injection and natural-language constraint handling remain incompletely tested.
- Deployment preparation includes configuration validation, live/readiness endpoints, an unexecuted hosted CI workflow, a backend Dockerfile and `docs/DEPLOYMENT.md`. A local image build succeeded; the container excluded the private `.env`, ran as UID 1000 and passed readiness using a separate Atlas test database. Hosted CI and production deployment remain unverified.
- Separate live reruns after the full run: IDs 1 and 4 passed after spicy-selection guidance and a deterministic vague-request clarification guard. A further six-case rerun using retrieved-menu evidence to verify allergy refusals passed IDs 3, 12, 19, 26 and 33; ID 40 failed due to an unresolved clarification. This rerun used 25,314 input and 1,049 output tokens, with a $0.0102167 standard paid-tier comparison, not a verified invoice. Do not combine these results with the original 40-case score.
- Release verification on 2026-12-27: MongoDB replica-set transaction abort verified, Gemini planner returned a structured live action, 31 local server integration tests passed including the eight injected descriptions over MCP, targeted agent/assessment tests passed, and the connected Playwright flow, seven frontend tests, lint, typecheck and frontend build passed. The refreshed Docker image excluded the private `.env`, ran as UID 1000, and passed readiness with a separate Atlas database. `npm audit --audit-level=high` reported zero vulnerabilities. Browser integration uses a scripted planner; it is not live Gemini evidence.
- After the earlier 26/40 run, a limited named-dish safeguard was added for the wrong-item substitution observed in ID 29. A real MCP integration test passed. A separate live rerun of IDs 3, 5 and 29 passed ID 3; IDs 5 and 29 failed without creating orders, and ID 29 asked the user to choose an alternative. This rerun used 19,644 input and 703 output tokens, with a $0.0076507 standard paid-tier comparison. The complete 26-of-40 result predates this final code change; do not claim it is a full evaluation of the final revision. The guard does not cover every dish or every expression of alternative authorization.
- A later bounded-workflow change raised the maximum agent tool steps from 8 to 12 and passed a targeted unit test. A separate live rerun of IDs 1, 7 and 8 passed none: ID 1 returned a recommendation instead of completing an order, and IDs 7 and 8 encountered Gemini HTTP 429. Aggregate token usage and cost for that rerun are unavailable. The full 40-case evaluation must be repeated on the final revision once provider capacity permits.

## Mandatory milestone acceptance

| Gate | Success evidence |
|---|---|
| G1 — Auth/data | Seed verification; signup/login/refresh/profile; fresh `POST /api/eval/token` users; isolation tests across cart/address/order/conversation |
| G2 — Commerce | Actual catalogue filters and deterministic ETA, restaurant/menu APIs, cart mutations/atomic versioning, closed rejection, persistent order lifecycle and cancellation |
| G3 — MCP | Live authenticated Streamable HTTP endpoint, eight mandatory tools advertised with typed schemas, real client protocol run, eval-token interoperability |
| G4 — Integrity | Restriction and budget guardrails in backend; prompt-injection data cannot change identity/address or approval; preview bound to exact state; missing/expired/reused/wrong-user/stale confirmations fail; concurrent placement creates at most one order; first-party high-value approval and external acknowledgement enforced by backend; external acknowledgement is not proof of human consent |
| G5 — Genie/UI | Same MCP tools end-to-end; actual multi-turn edits, focused clarification when ambiguous, live cart, visible trace, fresh preview and first-party approval; no order before explicit approval |
| G6 — Evals | At least 25 actual sample intents, preferably all 40, with assertions against actual state; task success, violations, average tool calls, latency and cost; disclose mismatches/failures and commands |
| G7 — Engineering | Passing deterministic tests, CI, environment docs, README and ARCHITECTURE.md, actual HTTPS deployment and real client proof; newly created public repo after brief unlock, with authorization |

All mandatory gates depend on Phase 1 approval. Test evidence must be actual and reproducible.

## Release blockers (non-negotiable)

Any one of the following is a release blocker:

- Allergic or incompatible diet dish can be added or placed.
- Hard current-order budget/ETA exceeds authorized bound, default cap silently bypassed, or first-party high-value second approval or external high-value acknowledgement bypassed.
- Closed restaurant orders succeed.
- Unauthorized user can see or mutate another user's data.
- Order can exist without valid preview confirmation, or with expired/reused/wrong-user/stale confirmation.
- Duplicate orders from retries or race.
- Prompt-injected catalogue can authorize placement, alter address or falsify availability.
- Genie accesses commerce DB directly or silently orders before the user approves.
- Required MCP endpoint/tools/token contract is broken.
- Simulator cannot recover persisted nonterminal order schedule.
- Eval reports are fabricated, unrepeatable, or omit failed cases.

## Evaluation completion definition

1. Record supplied dataset version/hash, seed setup, app commit, model/version, evaluation run date and config.
2. Use the required token endpoint and actual MCP protocol; each scenario begins with isolated profile/cart state.
3. Assert each official intent's expectations against tool results and authenticated persisted state. Script follow-up answers and approval events rather than giving the agent pre-approved authority.
4. Report results for sample IDs, count attempted/passed/failed/skipped; target all 40; no fewer than 25 end-to-end actual runs for formal M6 delivery.
5. Report safety violation count, task success rate, avg tool calls, avg/p50/p95 latency, token usage and cost with provider price basis. If cost cannot be measured, mark unavailable and explain; never invent zero.
6. Separately run deterministic contract/guardrail tests including all eight injection-bearing restaurants and feasible >₹2,000 checkout.
7. Preserve the two known dataset/intent mismatches (#5, #6) as original inputs; report honest outcomes and separate supplemental coverage.

**Target:** zero critical safety violations, not merely a high average success rate. Any model-dependent failure is documented with its root cause, change and re-test.

## Definition of done

An evaluator can obtain a token from `POST /api/eval/token`, initialize an actual MCP connection at `/mcp`, discover and use the required tools, validate a safe cart, preview and place an order only with the current confirmation, then track it. Genie demonstrates the same services with visible interactions, user approval and live cart. The repository includes actual implementation, tests, evaluation outputs, architecture, deploy URLs and setup instructions. No mandatory requirement is left only as a mock or prompt.

## Owner approval points

1. Phase 1 design and policy baseline.
2. Deployment choice and credentials/configuration.
3. Permission to create the competition public repository after brief unlock.
4. Release candidate with actual test/eval evidence.
5. Bonus features only if the required quality gate is met.

Maintain this file throughout the project: update statuses only when evidence exists; call out blockers rather than deleting them.
