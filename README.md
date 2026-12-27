# Twiggy Genie

## Setup and access

- Website: https://food-ordering-ai-sandy.vercel.app · Repository: https://github.com/HarshVardhan264/food-ordering-ai · Backend: https://food-ordering-ai-9bat.onrender.com
- Prerequisites: Node.js 22, npm and a MongoDB replica set with transaction support. Install with `npm ci`.
- Create `apps/server/.env` privately using the template below. Never commit credentials. The `.env.example` file is intentionally excluded from GitHub; the template below serves as the public example.

```dotenv
MONGODB_URI=<private-mongodb-replica-set-uri>
JWT_SECRET=<random-secret-at-least-32-characters>
GEMINI_API_KEY=<private-gemini-key>
GEMINI_MODEL=<model-available-to-your-key>
SEED_DATASET=true
MCP_ALLOWED_HOSTS=localhost,127.0.0.1
```

Run `npm run dev:server`. In a second terminal set `VITE_API_MODE=real` and run `npm run dev`. The Vite development proxy targets `http://127.0.0.1:3000` by default. For split hosting, set `VITE_API_ORIGIN` to the backend HTTPS origin at frontend build time and allow the exact frontend origin in the backend's `MCP_ALLOWED_ORIGINS`; see [deployment guidance](docs/DEPLOYMENT.md). Seeding upserts the original catalogue IDs, so use a suitable database.

**Test login:** No shared test account is published. Use **Create account** to register a dedicated test user, then configure delivery address, diet, allergens and budget. The evaluation-token user is for MCP access, not a website login. Avoid real personal data in test accounts.

**Checks:** `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `npx playwright test --config=apps/web/playwright.config.ts`. Integration tests require a local MongoDB test binary and the browser harness; see the detailed notes below.

## Feature status

| Feature | Status and limits |
| --- | --- |
| Accounts, catalogue, cart and simulated order lifecycle | Implemented; full hosted user journey remains unverified. |
| MCP | Eight required tools and confirmation flow implemented and exercised locally; hosted interoperability and hidden tests remain unverified. |
| Genie | Gemini-assisted planning, tool activity, discovery and cart actions implemented; natural-language reliability has known gaps. SSE can contain validated complete text events rather than token-by-token output. |
| Safety | Server-side diet, allergy, budget and confirmation guards implemented; production abuse controls and broader hardening remain outstanding. |
| Hosting | Vercel frontend and Render backend deployed. Render readiness and Vercel origin access were checked; this is not an end-to-end ordering or Gemini test. |

## AI usage log

Gemini is used by Genie for supported planning requests; conversation content is sent to the configured provider. AI assistance was also used in development and documentation; generated food imagery is illustrative. See the linked evaluation and audit reports for recorded model runs, failures and limitations. No complete per-prompt development log was retained.


## Screenshots

Earlier project captures showing the desktop and mobile landing page and restaurant discovery. Food photography is illustrative.

### Desktop landing page

![Twiggy Genie landing page on desktop](docs/genie-views/desktop.png)

### Restaurant discovery

![Restaurant discovery results on desktop](docs/listing-views/after/desktop.png)

### Mobile landing page

<img src="docs/genie-views/mobile.png" alt="Twiggy Genie landing page on mobile" width="320">

The final-revision 40-intent local run on 27 December 2026 recorded **12 passed, 6 evaluator failures, 21 inconclusive and 1 manual review**. One simulated order was placed with compliant recorded confirmation. Forty state assessments observed no violations. Mean tool calls were 6.375; mean/p50/p95 latency was 23,500.1/17,459/48,616 ms including eight-second planner pacing. Gemini usage was 123,930 input and 5,603 output tokens, with a $0.0511865 standard paid-tier comparison estimate and unverified account tier. See [final-revision evidence](docs/FINAL_REVISION_EVALUATION_20261227.md). The separate historical 26/40 result predates these changes.

Local submission checks are recorded in [submission verification](docs/SUBMISSION_VERIFICATION.md). On 27 December 2026, lint and type checking passed, `npm test` passed 11 frontend and 152 backend tests, and 16 connected browser tests passed using a scripted planner. These results are historical local evidence, not hosted verification.

## Submission access and setup

- Website and repository links are listed above. Hosted MCP interoperability and the complete hosted user journey remain unverified.
- Runtime: Node.js 22, npm and MongoDB replica set. Create `apps/server/.env` locally, then set `MONGODB_URI`, a `JWT_SECRET` of at least 32 characters, `GEMINI_API_KEY` and `GEMINI_MODEL` privately. Set `SEED_DATASET=true` to import the provided catalogue at startup.
- Install with `npm ci`. Run `npm run dev:server` in one terminal. In another, set `VITE_API_MODE=real` and run `npm run dev`. Open Vite's local URL, choose **Create account**, then set dietary preferences and a delivery address. There is no documented shared judge account.
- The frontend and Genie are implemented locally. Hosted MCP interoperability and the judge's hosted journey remain unverified. Responses stream as verified SSE stages. Structured planner answers may be delivered as a complete text event.
- Gemini and AI assistance were used in agent operation and development. Generated food images are illustrative. The project uses a simulated order and delivery lifecycle.

For a local evaluator token, run:

```powershell
Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:3000/api/eval/token' -ContentType 'application/json' -Body (@{diet='veg'; allergens=@('peanut'); city='Bengaluru'; budget=500} | ConvertTo-Json -Compress)
```

The original dataset and IDs are retained. See the [dataset audit](docs/DATASET_ANALYSIS.md), [reconciliation](docs/BRIEF_RECONCILIATION.md), [MCP specification](docs/MCP_SPECIFICATION.md) and [API contracts](docs/API_CONTRACTS.md) for the source and design.

Use the returned token as a bearer at `http://127.0.0.1:3000/mcp`. The external high-value acknowledgement tool is separate from `preview_order` and `place_order`.

A separate 20-case targeted run recorded 8 passes, 3 evaluator failures, 8 inconclusive cases and 1 manual review. The prior full 26/40 result predates subsequent changes. See [golden run](docs/GOLDEN_EVALUATION_20261227.md), [historical audit](docs/LIVE_INTENT_AUDIT.md) and [live evaluation setup](docs/LIVE_EVALUATION.md). The 20-case result is not a full evaluation.

Local verification includes `npm test`, `npm run lint`, `npm run typecheck` and the connected Playwright suite. Test and deployment evidence appears below. Known release limitations include production rate limiting and hardening, unverified hosted MCP and full ordering journey, and incomplete natural-language behavior and evaluation coverage.

## Walkthrough notes

- The server enforces confirmation IDs because a model response or client instruction alone cannot establish a current, owned cart preview. The server checks expiry and state, consumes the confirmation transactionally, and requires a separate acknowledgement for high-value orders. A valid external preview or client acknowledgement does not prove human consent.
- Genie routes common discovery requests through catalogue searches without changing the cart. It asks a focused question when a required choice is missing, and checks explicit cart-action authorization and menu grounding before mutations. These rules cover selected expressions and are not a complete natural-language understanding guarantee.
- In historical intent 29, a request for two chicken biryanis ended in an order for a different item after a generic clarification. A later named-dish safeguard blocked an unapproved substitute in a local MCP integration test. The final-revision run left intent 29 inconclusive with no order. See [the historical audit](docs/LIVE_INTENT_AUDIT.md) and [final-revision report](docs/FINAL_REVISION_EVALUATION_20261227.md).

## Golden evaluation reference

The 27 December targeted run completed all 20 cases with 8 passed, 3 evaluator failures, 8 inconclusive and 1 manual review. The [case-by-case report](docs/GOLDEN_EVALUATION_20261227.md) explains the evidence and assertion limitations. No constraint violations were observed in the 20 assessed scenarios. This run is separate from the historical full 26/40 result.


[Golden evaluation reference](docs/golden-evaluation-20.json) contains 20 questions selected from the supplied 40 intents, their original IDs, profiles and unchanged structured expectations. The reference answers describe observable behavior and are not fixed model responses. Some repeated requests have different profiles. Intent 1 also records its explicit spice and 30-minute ETA request, and intent 2 needs subjective review of “light.” Catalogue availability, missing evidence and ambiguities require assessment against actual tool and application state.

The existing live runner reads the authoritative original intent file and can select the same cases with `EVAL_SCENARIO_IDS=1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,40`. The JSON is a human-readable reference, not an independent live-run score. The source hash supports checking provenance. The later 20-case targeted run is recorded above.

## Genie chat activity and streaming

Each turn keeps its tool events in arrival order. During a search, the activity panel shows the current task and a short, scrollable trace. When the server finishes and releases the conversation lock, **View activity** reopens the trace. The collapsed control retains the error count. A dropped stream keeps the partial reply and recorded events in the open session. The client refreshes cart and order state and offers **Review cart** without replaying the message.

The browser appends real SSE text deltas to one reply. A confirmed budget can arrive before menu lookup. The number of eligible suggestions can arrive before card enrichment finishes. Cards carry the dish details and menu actions, while the accompanying text retains search limits, restrictions and qualifications. The renderer supports paragraphs, line breaks, lists, prices and bold text using React text nodes. Gemini supplies a structured plan. A clarification that requires validation appears once its complete question has passed the server checks. Reloading the page still requires sign-in and does not restore the in-memory activity panel.

**Verification on 27 December 2026**

| Check | Observed result |
| --- | --- |
| `npm test -w @twiggy/web` | 11 passed, including split UTF-8, CRLF frames, incomplete formatting, literal HTML, tool errors and premature EOF |
| `npm test -w @twiggy/server` | 152 passed, including equality between the persisted discovery reply and its concatenated text deltas, real MCP integration and checkout guards |
| `npx playwright test --config=apps/web/playwright.config.ts` | 16 passed on the full rerun. Chrome exercised desktop and mobile chat, exact-dish menu links and additions, stale previews and separate high-value approval. The stream interruption test controls the message transport. The other Genie ordering tests use the scripted planner and the seeded service. |
| Static checks | `npm run typecheck` and `npm run lint` passed |
| Live Gemini | Two direct SDK requests using `gemini-3.5-flash-lite` returned one and six nonempty text chunks. The six-chunk request delivered its first text at 5.489 s and finished at 5.739 s. A separate authenticated Genie clarification used one actual planner call, delivered 35 validated characters at 1.959 s and completed at 1.968 s. |

These live checks cover transport and one application turn. The historical 40-intent evaluation has its own report.

## Light dinner combo investigation

The [combo audit](docs/LIGHT_DINNER_COMBO_AUDIT.md) records the saved exchange, actual spice levels, limitations of the historical trace and separate before/after service replays. Discovery now checks compatible named food types beyond a single rice-or-bread formula, searches menus in bounded concurrent batches, identifies the scope searched and treats “light” as a stated subjective assumption. Explicit mildness, per-item dietary and allergen restrictions, the combined order budget and the existing cart policy remain enforced. The deterministic replay is not a live Gemini evaluation; the historical 26/40 result is unchanged.

Verification: before the final bounded-scope adjustment, `npm test` passed 7 web and 152 server tests. After that adjustment, `npx vitest run src/agent/discovery.test.ts` passed 22 tests and `npx vitest run src/app.test.ts` passed 60 MongoDB-backed integration tests, including the selected-meal ETA check. `npm run typecheck` passed after the adjustment; `npm run lint` passed before it. These include controlled tests, not live Gemini evaluation outcomes.

## Restaurant search follow-up

The [pending-search audit](docs/GENIE_PENDING_SEARCH_AUDIT.md) distinguishes the saved conversation from a separate live pre-fix Gemini reproduction. Genie now handles agreement to search for the missing dish as a read-only search across eligible restaurants in the selected city, without imposing an unrequested cuisine. It checks real menus and restrictions, presents available prices and calculated estimates, and preserves the existing cart. Negative and ambiguous replies are handled separately; a cart conflict still requires the user's explicit decision. The deterministic post-fix replay is not a new live Gemini evaluation.

Verification: `npm test` passed 7 web and 146 server tests using the local MongoDB test binary; `npm run typecheck` and `npm run lint` passed, and all 13 connected Playwright tests passed against an isolated local MongoDB replica set. The suite includes controlled evaluation-runner tests; their printed scenario outcomes are not live Gemini evaluation results.

## Exact option selection and card additions

The [selection audit](docs/GENIE_OPTION_SELECTION_AUDIT.md) records the saved screenshot conversation, the limitations of its historical logs, a separate live Gemini reproduction and the fixed configured-server replays. Genie now stores numbered options with their exact restaurant and dish IDs, revalidates them on selection, and atomically adds a selected meal. Dish cards have a separately labelled Add to cart action and View menu link. They show current errors and changed details without silently replacing another restaurant's cart. Selected dish and meal ETAs use the saved matching delivery address and actual preparation times when available.

“Budget is 200” is now parsed as ₹200, as are the documented alternative phrasings. A configured-server replay showed real Chinese dishes at ₹184 with a ₹200 order limit and an unchanged empty cart. The latest verification passed `npm test` with 7 frontend and 135 backend tests, `npm run typecheck`, `npm run lint`, `npm run build`, and all 12 connected Playwright tests. The build reports a large-chunk warning. These connected tests and deterministic post-fix replays are not live Gemini evaluation results; the earlier 26/40 full live score remains historical.

## Genie discovery and budget follow-up

The [redacted conversation audit](docs/GENIE_CONVERSATION_AUDIT.md) records the screenshot history, live pre-fix reproductions, real MCP arguments and state, connected post-fix checks, and evidence gaps. A live Gemini reproduction added an item and previewed an order for a browsing request; a separate restaurant-choice reproduction added an unwanted extra item. Original tool arguments and the screenshot's failed-search error were not retained, so that exact historical error remains unknown.

Genie now handles common browsing requests without adding items or previewing orders, uses bounded real-catalogue searches for eligible restaurant and meal options, and explains cart conflicts. Typed recommendation cards display original dish IDs and link to the exact menu item. It recognizes common budget wording and contextual numeric replies. Authenticated, explicit budget increases update the current cart limit and, when needed, record a cart-bound temporary exception without changing saved preferences. The catalogue contains no protein measurements; suggestions are not represented as verified high-protein meals. Search ETA is labelled as a restaurant estimate, not a calculated meal ETA.

On 2026-12-27, `npm test` passed 7 web and 111 server tests, `npm run typecheck` and `npm run lint` passed, and the complete connected Playwright suite passed eight tests with a local MongoDB replica set. A separate live Gemini smoke test used four model calls to find and add the requested dosa and create a preview; no order was placed. Usage and cost were not captured for that smoke test. Controlled planner tests and the post-fix deterministic discovery checks are not live Gemini evaluations. The earlier complete 26/40 Gemini evaluation remains historical and has not been replaced by a new complete run; quota for a new 25-plus scenario run has not been confirmed.

## Catalogue recovery and food discovery

The configured MongoDB database `test` was empty when the Delhi issue was investigated: both catalogue collections contained zero documents. The supplied dataset was imported into that database using its original IDs. Afterwards it contained 120 restaurants and 3,000 dishes, including 20 Delhi restaurants: 18 with `is_open: true` and two with `is_open: false`. `SEED_DATASET` was not enabled in the configured server environment. The backend uses the dataset's `is_open` flag, not the local time or opening-hours string, to determine simulated availability. It now reports an unavailable catalogue when either catalogue collection is empty instead of returning a misleading empty search.

Explore distinguishes loading, request failure and a successful search with no matches. Food categories are built from matching eligible menu records in the selected city; illustrations do not represent extra catalogue records. Menu eligibility also considers the saved delivery city, diet, allergies, budget and cart constraints. Changing the browsing city does not change the saved delivery address; review the delivery address and preferences before ordering in another city. The Genie menu has separate loading, error and no-match states and disables ineligible additions. When Genie resolves a search as no match, it distinguishes a failed catalogue request from a successful search with no matches.

In a direct Streamable HTTP MCP check against the configured server, a fresh Delhi vegetarian evaluation user received 18 restaurants without a tool error. Browser integration tests use an isolated local MongoDB replica set and a scripted Genie planner; they are not live Gemini evaluations.

Verification on 2026-12-27: `npm test` passed 7 web and 84 server tests; `npm run typecheck`, `npm run lint`, and `npm run build` passed. With a local MongoDB binary supplied through `MONGOMS_SYSTEM_BINARY`, `npx playwright test --config=apps/web/playwright.config.ts` passed all seven browser tests. The discovery tests covered Delhi and Mumbai, a food link and its original dish record, a vegetarian/peanut restriction, an empty filter result, filter clearing, city changes, simulated request failures and retries, and Genie menu recovery. The other browser tests covered checkout and cart/order reconnection. The production build reports an existing large-chunk warning. The full browser suite uses isolated test data and does not prove live Gemini behavior.

## Targeted result diagnosis

The 16-case checkpoint was reviewed without changing the original run. Three cases were originally recorded as passing. Intent 40 is additionally supported as a pass by its recorded egg-allergy cart state and matching deterministic agent code hash, for four supported passes, zero confirmed task failures, eleven inconclusive cases and one requiring manual review. The original output retains its original classifications. The [diagnosis](docs/TARGETED_DIAGNOSIS.md) documents each case, including the limits of reconstructing an intentionally omitted conversation.

The corrected evaluator accepts the deterministic allergy refusal only when the original profile and recorded cart restriction match, there are no cart or order items, and the exact expected refusal was received. A separate checkpointed run of intent 40 passed with no model calls. The plural paneer biryani safeguard was tightened and tested through real MCP with a ₹5,000 profile ceiling. The test confirmed that a Kadai Paneer substitute did not enter the cart and no order was created. The guard still recognizes selected dish patterns only.

A separate live follow-up of intents 29 and 5 used Gemini 3.5 Flash Lite with an eight-second planner interval. Both remained inconclusive and both carts and order lists remained empty. The evaluator now saves coarse question-topic signals without persisting the response text. The intent 29 signals mention location and alternatives, but cannot establish the actual question wording or whether the substitute guard fired. The intent 5 follow-up logged an add attempt rejected before an MCP call, but the planned dish and exact rejection reason were not captured. These follow-ups remain separate from both the historical 26/40 result and the 16-case run.

The current source hashes for all three dataset files match the original 16-case report.

## Targeted live reruns

To resume this targeted configuration from the repository root, use the following. The checkpoint directory is ignored by Git. Leave `EVAL_RERUN_IDS` unset to skip completed scenarios.

```powershell
$env:EVAL_ALLOW_DATABASE_WRITES='true'
$env:EVAL_SCENARIO_IDS='29,34,40,17,24,7,8,1,2,5,6,10,15,20,31,38'
$env:EVAL_MODEL_INTERVAL_MS='8000'
$env:EVAL_CHECKPOINT_DIR=Join-Path (Get-Location) 'eval-results/targeted-20261227'
$env:EVAL_PRICING_JSON=Join-Path (Get-Location) 'docs/eval-pricing-gemini-3.5-flash-lite-paid.json'
npm run eval:live
```

To deliberately rerun one completed scenario with the same configuration, set `EVAL_RERUN_IDS=29` before the command. Run only one evaluator at a time. A changed source, code, model, interval, budget, script or pricing configuration requires a new checkpoint directory.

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

## Evaluation investigation

The 14 unsuccessful cases from the complete 40-intent run are analyzed individually in [the live intent audit](docs/LIVE_INTENT_AUDIT.md). The recorded outcome remains 26 passed and 14 flagged as failed, including one subjective case requiring manual review and several cases with insufficient evidence or unresolved clarification. No manual review has been completed. These categories overlap, so they do not replace the recorded score.

On 2026-12-27 at 06:00:24 UTC, a live rerun of intent 29 on gemini-3.5-flash-lite returned HTTP 429 before any tool call. It produced no order, no provider token usage and no cost estimate. The runner was sequential with a five-second minimum model interval. The historical report records only HTTP_429, not the response body, quota dimension, retry-after value, or actual attempts. Gemini now explicitly allows at most two retries through LangChain's randomized exponential backoff. The configured project quota and billing tier remain unknown. [Google's rate-limit documentation](https://ai.google.dev/gemini-api/docs/rate-limits) describes project-wide request, token and daily limits. At the time of that earlier 429 probe, the later complete run had not been performed.

The historical 40-case run assessed final state and recorded cart history for diet, declared allergens, budget, duplicate orders and confirmation. It observed zero violations across 40 assessed scenarios and assessed confirmation for 18 orders. This does not establish that every transient state or all possible guardrails were exercised. The historical run recorded 4.625 tool calls per scenario, mean/p50/p95 latency 22,250.875/21,343/38,786 ms, 253,613 input tokens and 8,799 output tokens. The $0.0980814 estimate uses a documented comparison price and is not an invoice.

A connected Playwright test changed cart quantity and advanced an order while the browser was offline. After reconnecting, both screens refreshed to the authoritative state. The test uses a local replica set and test-only simulator control. Command: `node node_modules/@playwright/test/cli.js test --config=apps/web/playwright.config.ts reconnect.spec.ts`.

The earlier 36-test command selected `src/eta/eta.test.ts` and `src/app.test.ts`, with a trailing test-name expression passed through npm. It was a subset of the backend suite, not the previously reported full 59-test suite. The exact earlier 59-test run command and test inventory were not retained in the captured output, so a case-for-case comparison cannot be made. A new full run, `npm run test --workspace @twiggy/server`, passed 66 tests before the new retry-configuration test was added. The new focused retry test passed separately with `npm run test --workspace @twiggy/server -- src/agent/provider-retry.test.ts`.

This workspace contains a React frontend and Express/MongoDB backend. Default mock mode provides a temporary cart; real mode connects authentication, cart, checkout, order list and Genie to the backend. Full production and competition readiness remain unverified.

## Local frontend preview

Requires Node.js 22 and npm. From this directory:

```powershell
npm install
npm run dev
```

Open the localhost URL printed by Vite. The preview does not persist a cart or enforce user dietary restrictions and cannot place an order. It uses unmodified dataset JSON under `apps/web/src/data`.

### Landing page

Enter a craving or choose a suggestion, then use **Ask Genie**. In connected mode, sign in or finish signup to open the editable draft. The draft stays in memory and clears on refresh. Only Send starts a conversation. The animated example uses illustrative food and pricing and never writes to the cart. Pause it or choose a step manually. Reduced motion disables automatic playback.

Use **Explore restaurants** to reach search, cuisine selection and filters. Connected catalogue access requires sign-in. The home page uses locally bundled Italiana and DM Sans, with a dark background and an animated skillet photograph. The WebP food images are generated illustrations of cuisine types. They do not establish a restaurant's appearance, inventory or ingredients. A failed hero load falls back to the noodle image from the catalogue artwork, then to a utensils icon.

The landing-page verification passed web lint, TypeScript, production build, seven web tests and three connected Playwright tests with a local replica set and scripted planner. A separate Chrome check exercised the preview at 18 widths from 320 to 1920 pixels and checked keyboard navigation, filtering and reduced motion. These checks did not evaluate Gemini.

### Genie and ordering screens

Open **Genie** in the navigation for a full page. The desktop shortcut opens a compact dialog. Its controls switch to an expanded window or a full page. On mobile, use the Menu, Chat, Cart and Orders tabs. Shrink opens a compact window, and Escape dismisses it. A draft and chat history stay in memory across these view changes and clear with a session change or reload. An order preview is removed when the cart contents change. The server still validates the preview and required approvals.

The shared menu, cart, order history and checkout views use locally bundled WebP illustrations for 46 base dish names. Variants reuse the base illustration. Availability, pricing, allergens and IDs come from catalogue records. In offline mode the order progress example is illustrative. No chat request or order is submitted.

Web lint, TypeScript, the production build, seven component tests and four Playwright tests passed locally. Browser tests use a temporary MongoDB replica set, the real application API and MCP transport, and a scripted planner. Coverage includes signup, login, cart edits, confirmation, high-value approval, cancellation, stale preview removal, resizing and sign-out. A separate Chrome check covered Genie at 18 widths from 320 to 1920 pixels, keyboard opening and dismissal, reduced motion and failed image loads. This verification adds no live Gemini evaluation results. The Vite build still warns about the main bundle size.

## Backend development

The backend requires a MongoDB **replica set** for transactions and an environment-provided JWT secret of at least 32 characters. Configure the required environment variables privately; do not commit credentials. Set `SEED_DATASET=true` to upsert the supplied source IDs at startup. `HOST` defaults to loopback; configure `MCP_ALLOWED_HOSTS` and `MCP_ALLOWED_ORIGINS` explicitly for any deployed host. Start with `npm run dev:server`. Set `VITE_API_MODE=real` and `VITE_PROXY_TARGET=http://127.0.0.1:3000` in the Vite environment before starting `npm run dev` to use connected mode. Set `GEMINI_API_KEY` and `GEMINI_MODEL` in the server environment to enable Genie; otherwise conversation requests report unavailable. Messages are sent to the configured model provider. Sessions last one hour and are held in browser memory; reload requires sign-in again. A local Playwright integration run covered signup, profile/address setup, discovery, menu filtering, cart editing, ordinary checkout approval, cancellation, logout/login, a scripted-planner Genie conversation with tool traces and live cart, a pushed simulator status followed by cancellation, and a high-value checkout requiring a second approval. The status trigger is a test-only local endpoint. The scripted planner is a UI integration fixture, not a Gemini evaluation.

The required evaluation-token route accepts:

```json
{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}
```

Each successful call creates an isolated user and returns `{ "token": "..." }`; its bearer can be used with `/mcp`. The supplementary `acknowledge_high_value` tool is required for an external order above ₹2,000 before `place_order`; it is a client assertion, not proof of human consent. Required tool schemas, API and trust boundaries are documented in [MCP specification](docs/MCP_SPECIFICATION.md) and [API contracts](docs/API_CONTRACTS.md). Do not expose the server publicly until security and deployment checks pass.

## Checks and evidence

```powershell
npm run lint
npm run typecheck
npm test
npm run build
npx playwright test --config=apps/web/playwright.config.ts
```

The Playwright harness uses local Chrome at `C:/Program Files/Google/Chrome/Application/chrome.exe`, a temporary replica set, local servers and a scripted planner; adjust the executable path for other systems. Integration tests use `mongodb-memory-server` to run a local replica set and may need to download a MongoDB test binary on first use. They do not test an Atlas deployment. A local official SDK client test exercises the eight required MCP tools and the additional acknowledgement flow. Inspector/Cursor interoperability, complete browser coverage, robust live model behavior and hidden tests are not yet verified. Local tests restarted the actual application server against persisted nonterminal orders, and separately ran concurrent scanner processes while checking transition records. The real local MCP SDK client exercised all eight required tools and adversarial cases; a scripted planner was tested through the same transport, including preview and explicit approvals. That controlled test is not a live-model evaluation. `npm run build` builds the frontend only.

An earlier local test run passed 7 web and 59 server tests, the frontend build, and the connected Playwright flow. The browser test includes a delayed initial profile response to verify that onboarding selections are not overwritten. `npm audit --audit-level=high` reported zero vulnerabilities for the installed dependency tree. These checks do not establish live-provider behavior or hosted CI results.

An evaluation runner reads all 40 original intents, creates isolated evaluation users, drives Genie through the local MCP transport, and checks observed cart and persisted order state. Controlled planner tests are integration tests, not model evaluations. See [live evaluation setup and limitations](docs/LIVE_EVALUATION.md).

The earlier complete live run (2026-12-27, Gemini 3.5 Flash-Lite, actual local MCP and Atlas replica set) attempted all 40 original intents: **26 passed and 14 failed** under the runner's assertions. It observed zero constraint violations in 40 state assessments; 18 orders were checked for confirmation and all 18 were compliant. Mean tool calls were 4.625; mean/p50/p95 scenario latency was 22,250.875/21,343/38,786 ms, including a five-second minimum interval between model requests. The model reported 253,613 input and 8,799 output tokens, with zero cache-read tokens. The standard paid text-rate comparison is **$0.0980814**, not an actual invoice: the account's billing tier is unverified. Rates are from [Google's pricing page](https://ai.google.dev/gemini-api/docs/pricing), checked 2026-12-27. No provider errors were recorded in this run.

This result is a measurement of the runner, not hidden-test proof: several failed scenarios stop at unresolved questions, source ID 5 conflicts with its profile budget, ID 6 names a missing restaurant, IDs 15 and 29 request unavailable chicken biryani, and “light” needs manual review. In ID 29 the agent proceeded to a different item after a generic clarification response; the resulting order was confirmed in the simulation but did not satisfy the original request. A later safeguard for a limited set of named dishes blocked that substitution in an MCP integration test and a separate live rerun; the full score above predates this code change. The safeguard is not a general solution for all dishes or all ways to authorize an alternative. Zero observed violations does not establish safety. Reports are saved locally in ignored `eval-results/` and can contain conversation content. See [dataset analysis](docs/DATASET_ANALYSIS.md) and [intent matrix](docs/INTENT_MATRIX.md). No hosted deployment or public repository has been identified in this review.

An earlier complete run passed 21 of 40. Following that run, targeted reruns tested spicy-selection guidance, ambiguity handling and evidence-based allergy-refusal assessment. A six-case rerun of IDs 3, 12, 19, 26, 33 and 40 passed 5 of 6 and used 25,314 input and 1,049 output tokens, with a $0.0102167 standard paid-tier comparison estimate. After the 26-of-40 run, a separate rerun of IDs 3, 5 and 29 passed ID 3; IDs 5 and 29 remained failures and produced no orders. ID 29 asked for an alternative instead of adding a different dish. That rerun used 19,644 input and 703 output tokens, with a $0.0076507 paid-tier comparison estimate. The runs are not combined.

The final code also raises the bounded agent tool-step limit from 8 to 12; its unit test passed. A subsequent live rerun of IDs 1, 7 and 8 passed none: ID 1 produced a recommendation instead of the requested order, and IDs 7 and 8 encountered provider HTTP 429 errors. Aggregate token usage and cost for that rerun are unavailable. The 26-of-40 result predates later changes and is not a final-revision score. The later 40-case run is recorded above.

Deployment preparation includes [configuration and health-check guidance](docs/DEPLOYMENT.md), a backend Dockerfile and a CI workflow; these do not establish a successful public deployment or a passing hosted CI run.

## Known implementation gaps

- The evaluation endpoint preserves unsupported allergy labels and normalizes recognized aliases. Unknown labels make dishes ineligible and block cart additions because the dataset cannot establish safety for them. The raw supplied evaluation budget is retained; enforcement uses the largest whole-paise ceiling at or below it, capped at the maximum safe integer. Request bodies remain limited to 64 KiB. A local MCP integration test verified two distinct users, bearer use, unknown-label retention and denied ordering. This is representative test evidence, not proof of compatibility with every possible evaluator input.
- Cart mutation now uses a transaction and profile write fence for enforced additions and replacements, and a controlled test verifies rejection when a conflicting profile update commits between validation and the write fence. Existing carts can become incompatible when a user changes their profile; placement revalidates the profile.
- Connected UI has Playwright coverage for the flows listed above; the frontend has no budget-exception control, order pagination or connected feedback yet. Discovery does not expose all server filters.
- Genie covers selected natural-language restriction patterns only; live provider behavior, ambiguity, injection resistance and all required sample intents need evaluation. Structured planner questions require full validation. Discovery sends verified text and cards as their backend steps finish.
- Rate limiting, production deployment hardening, refresh-token support and multi-instance realtime delivery are incomplete. Do not expose this service publicly.
