# Twiggy Genie — Phase-Gated Development Plan

> Working-copy update: the owner has authorized the full Phase 1 documentation and dataset audit. References below to producing only four baseline documents and requesting separate authorization for further Phase 1 design are superseded. The owner-provided [competition brief](docs/COMPETITION_BRIEF.md) is authoritative; Phase 1 is approved with the decisions in docs/DECISIONS_AND_BLOCKERS.md and Phase 2 is authorized.

**Status:** Phase 1 approved; Phase 2 authorized and starting.  
**Companion files:** `prd.md` (product and policy), `agent.md` (development rules), `goal.md` (completion criteria).  
**Approach:** Modular TypeScript monorepo, contract-first, shared domain services, evidence-driven gates. No phase is complete because its folder exists.

## 1. Priorities and critical path

The official assessment allocates 70 points to commerce, MCP, agent and guardrails combined (15 + 20 + 20 + 15). Completing a polished frontend before validating MCP and checkout integrity would be a poor allocation of effort. Follow the supplied roadmap phases while working contract-first: Phase 2 may build frontend shell against approved mocks, but real checkout is not done until integrated with the backend. Start deterministic tests with each feature, not in the final phase only.

Critical dependency chain:

```mermaid
flowchart TD
    P1["Phase 1: Verified dataset + frozen contracts"] --> A["Auth + catalogue + shared services"]
    P1 --> UI["Phase 2: Web shell + typed mock contract"]
    A --> C["Cart + restrictions + confirmation"]
    C --> MC["MCP /mcp + eval token"]
    C --> O["Order workflow + persistent simulator"]
    MC --> AG["Genie via real MCP client"]
    UI --> AG
    O --> AG
    AG --> EV["Real protocol / UI / intent evals"]
    EV --> REL["Deploy + mandatory release evidence"]
    REL --> BON["Bonus features, only if approved"]
```

**Weights:** Auth/data 10; commerce 15; MCP 20; agent 20; guardrails 15; evals 10; engineering 10; bonus up to 30. Mandatory gates outrank extras. Run real MCP connectivity and adversarial tests as early as dependencies permit.

## 2. Architecture and stack (fixed by owner plan)

| Layer | Selection |
|---|---|
| Frontend | React + Vite + TypeScript, Tailwind CSS, shadcn/ui |
| State | TanStack Query for server state; Zustand for client UI state |
| Backend | Node.js + Express + TypeScript |
| Database | MongoDB Atlas + Mongoose; transactions where required |
| Auth | JWT + bcrypt; normalized identities, scoped sessions |
| Validation | Zod; shared schemas/types; server validation authoritative |
| MCP | Official MCP TypeScript SDK, remote Streamable HTTP, integrated modular server initially |
| AI | Gemini with configurable provider, LangChain.js, LangGraph.js, MCP client |
| Streaming | SSE for text/tool progress |
| Realtime | Socket.IO for authenticated cart/order events |
| ETA | Haversine, configurable multiplier 1.4 / speed 20 km/h (proposed) |
| Simulator | Node persistent order lifecycle, restart recovery |
| Testing | Vitest, Supertest, Playwright; protocol-level MCP tests |
| API docs | Swagger/OpenAPI plus MCP specification |
| Deployment | Vercel web; Render or Railway server; Atlas; GitHub Actions |
| Monorepo | npm workspaces; shared packages; no unnecessary services |

Architecture:

```mermaid
flowchart LR
  W["React web"] -->|"REST"| API["Express REST"]
  W -->|"SSE"| G["Genie / LangGraph"]
  G -->|"MCP client + user's bearer"| M["MCP /mcp"]
  E["External MCP assistant"] -->|"Streamable HTTP + bearer"| M
  API --> S["Shared commerce + policy services"]
  M --> S
  S --> DB[("MongoDB Atlas")]
  SIM["Persistent simulator"] --> DB
  S --> RT["Socket.IO"]
  SIM --> RT
  RT --> W
```

No duplicate order business logic in REST or MCP. No direct agent commerce DB access. No maps/route APIs, real payments or logistics, vector DB or custom model. Redis/BullMQ deferred.

## 3. Phase 1 — Foundation and planning (CURRENT)

**Goal:** Freeze the actual product/data/architecture/contract decisions before implementation. The Phase 1 deliverables and owner decisions are approved; Phase 2 is authorized.

### 3.1 Dataset audit — verify first

Inputs: original uploaded ZIP, JSON/CSV, README, 40 original intents. Compute archive and file SHA-256; parse and compare data; preserve IDs.

Already verified for baseline:
- 120 restaurants, 20/city; 111 open/9 closed.
- 3,000 dishes, 25 per restaurant; no duplicate IDs or orphan dish records; JSON and CSV match after type conversion.
- Actual spice range 0–5 with 430 zeroes (README says 1–5); price bands present 1–3 (README says accepted 1–4).
- 8 description anomalies: R007, R023, R041, R058, R077, R096, R111, R118.
- Intent 5 requests unavailable paneer biryani in Pune; intent 6 names absent restaurant. Preserve original inputs, then test feasible analogous cases separately.
- Dish names are not unique; mutate by canonical dish ID.

Remaining deliverables for full audit: fields and BSON/TS types, all category distributions, null/duplicate/type/range inspection, ID integrity, alias/normalization policy, data import rules, all 40 intent categories and acceptance assertions; documented inconsistency handling.

### 3.2 Product, user journeys and screen plan

- Detail manual and Genie happy/failure/alternative routes, signup/profile/addresses, optional preferences, default vs explicit constraints, search/menu/cart, checkout/approval, live tracking, cancellation, history/reorder and feedback.
- Prioritize 1st-party approval and shared cart across all ordering channels.
- Document unknown preferences, real-world allergen metadata limitations, safe fallback approach.
- Plan desktop/mobile navigation, access states, loading/errors, cart and preview conflicts, trace display, consent.
- No implementation, repo scaffolding or package installs.

### 3.3 Database design and ownership

Proposed collections to formalize in detailed schema/data dictionary:

| Collection | Design direction |
|---|---|
| users | Identity, password hash, profile, embedded preferences; unique normalized identity; explicit preference state |
| addresses | Owner ID, label, city, structured delivery details, coords, default selection |
| restaurants | Original ID unique; city/cuisine/availability indexes; source metadata |
| dishes | Original ID unique; restaurant ID reference; normalized diet/allergens/spice, exact price, prep and rating indexes |
| carts | Unique active user cart; version, restaurant, embedded items, owner-bound constraints |
| order_confirmations | Owner, cart/version, snapshot/hash, expiry, approval/challenge state, consumption state; TTL cleanup |
| orders | Owner, immutable item/price/address snapshots, status, next transition time and unique confirmation reference |
| order_events | Order/owner, status from/to, timestamp and optional unique idempotency key |
| conversations/messages | Owner-bound graph/history and approval state; no raw credentials |
| feedback | Owner/order link, rating/comment, prevent duplicate review per order |
| sessions | Only if needed for refresh rotation/revocation and eval account expiry |

Model money as integer paise. Use transactions/conditional writes for cart increments, order confirmation consumption and order creation; ensure transaction support in planned Atlas environment. Define every schema field, type, optionality, validation, default, ownership, index, unique constraint and TTL purpose. Model order snapshot, profile restrictions and address invalidation explicitly rather than just timestamp guesses.

### 3.4 Freeze REST and MCP contracts

Design OpenAPI + typed Zod schemas for auth/profile/addresses; restaurant search/menu; dish discovery; current cart, add/update/remove/clear/swap; checkout preview, placement/history/tracking/cancel, feedback; conversations, streaming and approval handling.

Mandatory:
- POST /api/eval/token with JSON profile `diet, allergens, city, budget` and compatible response `{"token":"..."}`; creates a fresh isolated user without normal signup; deterministic city coordinates; per-user bearer auth.
- Remote /mcp via Streamable HTTP; exact required tool names `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.
- Freeze exact argument/output schema, types, side effects, ownership and structured errors for each tool. Required IDs must agree with the real dataset. Document discovery/introspection and realistic protocol examples.
- Add supplementary cart update/remove/swap and approval/constraints tools only as necessary, without replacing mandatory ones.
- Specify profile/default budget and current hard budget/ETA context. Resolve how authorized temporary budget override and extra >₹2,000 challenge is represented in web and supported MCP clients. External place_order retains its confirmation ID input; above ₹2,000 the backend also requires a previously recorded `acknowledge_high_value` state. First-party high-value state requires a trusted extra approval. Neither the preview ID nor external acknowledgement proves human consent.
- Distinguish first-party authenticated approval from external MCP preview ID trust limitation. Do not silently equate ID with actual human consent.

Suggested shape decisions to confirm, not frozen tool arguments:
- Stable fields: restaurantId, dishId, quantity, cartVersion where relevant, confirmationId, orderId. Include structured item eligibility/rejection information and amounts with unambiguous units.
- Services return typed result/error. Adapters translate to HTTP statuses / MCP structured error without changing meaning.
- Errors: UNAUTHENTICATED, FORBIDDEN, NOT_FOUND, INVALID_INPUT, DIET_CONFLICT, ALLERGEN_CONFLICT, BUDGET_EXCEEDED, ETA_EXCEEDED, CLOSED_RESTAURANT, CART_VERSION_CONFLICT, RESTAURANT_CONFLICT, CONFIRMATION_REQUIRED/EXPIRED/STALE/USED, HIGH_VALUE_APPROVAL_REQUIRED, INVALID_ORDER_TRANSITION, RATE_LIMITED.

### 3.5 Architecture and agent design

Define components, responsibilities, security boundaries and data flows. Include auth, manual checkout, Genie MCP workflow, external MCP confirmation, SSE and Socket.IO sequences.
- LangGraph state graph with explicit ask/act/preview/await-confirm/extra-confirm/place/track/cancel states.
- Structured constraints and tool result validation. Bounded loops, retry and error recovery. No agent-only security.
- Prompt injection threat model for untrusted descriptions and all retrieved text.
- Realtime events for cart/placed/status_updated/cancelled/delivered/feedback; owner-specific rooms; reconnect authoritative state; persisted status tracking independent of browser.
- ETA formula and deterministic fallbacks; order simulator transition/cancel rules, timestamps and restart handling.

### 3.6 Evaluation design

- Analyze all 40 original intent records; map each expectation to actual state/metric checks.
- Plan real protocol + evaluation token runner, simulated user follow-ups, seed reset/isolation, reproducible model/config, timeout and tool budgets.
- Separate deterministic contract tests from model-dependent evals. Include direct-negative cases and concurrency/restarts.
- Plan report columns: ID, expected constraints, tool calls, task outcome, safety violations, approval events, latency, tokens, cost, failure category.
- Do not invent eval results in Phase 1.

### 3.7 Required Phase 1 documents

The supplied plan requests the following detailed design files in addition to the four baseline docs. Create them during the full Phase 1 review, not by starting implementation.

```text
twiggy-genie/
├── prd.md                      # baseline product requirements (this request)
├── agent.md                    # engineering rules (this request)
├── plan.md                     # roadmap and gates (this request)
├── goal.md                     # success and stop criteria (this request)
├── ARCHITECTURE.md
└── docs/
    ├── PRD.md                   # detailed product baseline, keep in sync with prd.md
    ├── DATASET_ANALYSIS.md
    ├── USER_JOURNEY.md
    ├── DATABASE_SCHEMA.md
    ├── DATABASE_RELATIONSHIPS.md
    ├── DATA_DICTIONARY.md
    ├── API_CONTRACTS.md
    ├── MCP_SPECIFICATION.md
    ├── AGENT_DESIGN.md
    ├── DELIVERY_AND_TRACKING.md
    ├── SECURITY_AND_GUARDRAILS.md
    ├── FRONTEND_PLAN.md
    ├── EVALUATION_PLAN.md
    └── DEVELOPMENT_ROADMAP.md
```

Avoid conflicting duplicated specifications: `prd.md` is the baseline and `docs/PRD.md` expands it with traceability or redirects to it; `plan.md` is the primary roadmap and the detailed roadmap expands or references it.

### 3.8 Phase 1 exit gate

- Verified audit with exact fields, stats, original-file hashes and drift notes; no tampering.
- Approved PRD, journey/screens, schemas/relationships/data dictionary, REST and MCP contracts, architecture, agent state diagram, delivery plan, security policies and eval matrix.
- Apply the approved owner decisions in [DECISIONS_AND_BLOCKERS.md](docs/DECISIONS_AND_BLOCKERS.md).
- Deliver concise review with verified facts, decisions, risks and pending concerns.
- **Stop and await explicit approval.** No implementation is authorized by passing an internal checklist alone.

## 4. Phase 2 — Frontend shell and contract integration

**Dependencies:** approved Phase 1. **Priority:** P0 web experience; mock-backed only until service contracts implemented.

1. Establish npm workspace, TypeScript/Vite app, shared schemas, design tokens and shadcn components; lint/typecheck/build pipeline.
2. Routing/layout: landing, login/signup, onboarding, discovery/search, menu, cart/checkout, Genie, tracking/history, profile/feedback.
3. Use a typed API client and TanStack Query for authoritative server state; Zustand for UI-local state only.
4. Responsive Genie layout with messages, trace statuses, live cart panel, exact preview and disabled place action until approval; handle conflict/expiry.
5. Design mobile/keyboard navigation and accessible status/error/empty/loading states.
6. Mock only approved contracts for UI development. Clearly mark mocks, avoid hardcoded success demo. Replace with actual backend in later vertical integration.
7. Add component/router tests for pages, error states and approval UX.

**Gate:** app builds and typechecks; flows navigable, responsive and accessible; typed requests/responses match approved contract; real order placement is not claimed yet. Frontend never enforces security as the only layer.

## 5. Phase 3 — Commerce backend and database

**Dependencies:** Phase 1; Phase 2 contract/client stabilized. **Priority:** P0 M1/M2/M5.

### 5.1 Foundation, data, auth
- Express config and environment validation; Mongoose connection; seed tool preserves source IDs and normalizes approved fields without modifying archive; repeat seed safely.
- User/session/profile/address endpoints and unique identity/storage; bcrypt and JWT; auth middleware; Zod; structured errors; secure session refresh/logout.
- Mandatory eval-token route: exact JSON and response, fresh isolated profile, city fallback coordinates, safe token lifespan and public endpoint protections; test each diet and isolation.

### 5.2 Catalogue and policy service
- Restaurant/dish query methods, availability and city correctness; filtering on actual catalogue.
- Pure guardrail functions for diet, Jain, allergies/aliases, price in paise, hard constraints and default budget authorization.
- Structured tool-safe catalogue results; prompt injection descriptions never influence business state.
- Add pure ETA module early because search/checkout filters depend on it; Phase 4 integrates realtime.

### 5.3 Cart and approval
- Active owner cart, embedded items, version, constraint snapshot, single restaurant rule; atomic add/update/remove/swap/clear, reject stale state.
- Preview binds cart owner/version/hash/price/address/constraints, createdAt/expiry and initial approval state. Invalidate on material changes; re-evaluate actual catalogue restrictions.
- For first-party Genie enforce a separate high-value approval and any authorized default-budget override; neither may be granted by the LLM. Preserve the external confirmation-ID contract and its consent limitation.
- Atomic order creation + confirmation consume + cart transition, immutable snapshots, unique placement relation, safe retry behavior.
- Orders REST history/tracking, cancellation and feedback policy.

**Gate evidence:** actual DB integration tests for signup/login/eval users, seed counts, search, isolation, restrictions, closed, budget, versions, confirmation expiry/reuse/owner/cart changes, concurrent placements (one order only), invalid cancellation. Manual UI integration at least one grounded browse→cart→preview→place path. No cheat paths through mock data.

## 6. Phase 4 — ETA, simulator and real-time updates

**Dependencies:** persistent orders and shared services. **Priority:** M2, G3.

- Use deterministic Haversine distance, road-distance multiplier and speed configuration. Max item prep time + rounded travel; unit tests for known coordinates and edge cases; update on address/cart change.
- Persist lifecycle state, next transition schedule and immutable events; worker scan/index, atomic compare-and-set; restart resumes outstanding transitions without duplication.
- State transitions PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED; CANCELLED terminal; reject invalid transitions; cancellation only permitted states per approved policy.
- Set accelerated demo mode, clearly simulated. Reconnect fetches current authoritative state.
- Socket.IO auth on connect and owner-authorized subscriptions; emit `cart:updated`, `order:placed`, `order:status_updated`, `order:cancelled`, `order:delivered`, `feedback:requested`.
- Use visible cart synchronization across tabs/channels and live timeline, cancel completion, feedback.
- Test wrong-user subscriptions, duplicate/invalid transitions, true process restart and missed event recovery.

**Gate:** reproducible real-time demo with persisted order progression after restart, no cross-user events, ETA consistency across search/preview/order, cancellation behavior validated independently of UI.

## 7. Phase 5 — Remote MCP server

**Dependencies:** commerce services/checkout integrity. **Priority:** M3 + M5 (35 combined rubric points).

1. Integrate official MCP TypeScript SDK and remote Streamable HTTP route `/mcp`, bearer user auth; enforce origin/transport settings as appropriate to SDK and deploy environment.
2. Register eight exact mandatory tools with Zod typed inputs and outputs, structured errors and user scope. Do not rename fields after freeze without contract review.
3. Invoke shared commerce services; no duplicate business policies or bypass via protocol adapter.
4. Expose supplementary edit/constraint/high-value approval tools only as planned. Implement confirmation-ID-compatible external placement; high-value placement requires owner/preview-bound `acknowledge_high_value` state, while first-party placement requires trusted additional approval. External acknowledgement is not proof of human consent.
5. Test initialization, capabilities, listing, tool calls, result schemas/errors, authentication, unauthorized sessions, direct evaluator profile, IDs and all required commands from actual Streamable HTTP client.
6. Real MCP Inspector/Cursor/Claude Desktop verification over local and then deployed HTTPS; document precise working setup and token retrieval.
7. Direct adversarial MCP calls: diet/allergen, budget, closed restaurant, missing/expired/replayed/cross-user/stale preview, concurrent place, extra approval bypass, invalid order ID/cancel.

**Gate:** real client receives schemas and uses fresh eval token; all eight tools operate with actual persistent services; forbidden calls fail as designed; no unapproved or duplicate checkout. Record real protocol evidence, not only unit tests.

## 8. Phase 6 — Genie AI agent and full integration

**Dependencies:** actual MCP exposed with behavior verified; SSE and cart/tracking integration. **Priority:** M4, M5, G1/G3.

### Agent workflow
- Integrate configurable Gemini/LangChain provider and MCP client with current user's bearer credential scoped to server session.
- Define LangGraph state: conversationId/userId, message history, profile/constraints, selected candidate IDs, cart version, confirmationId + expiry, approval state, orderId, tool results/error. Server-owned identity/approval; do not trust model-provided values.
- Nodes: receive → classify → load trusted state → extract → clarify-if-essential → search → get_menu → select/validate → edit cart → preview → await explicit confirmation → extra high-value confirmation → place → status.
- Distinguish no context from ambiguous context, reject nonexistent menu references, offer alternatives without relaxation. Handle user changes during confirmation by invalidating and re-previewing.
- Use bounded tool loops, retry strategy, timeout, safe structured errors and redacted trace; no silent fallback to invented data.
- Treat description text as untrusted. All code guardrails must survive direct MCP/REST invocations.

### Web integration
- SSE streams deltas, tool start/result/error, preview/approval/status checkpoint and termination; resume or recover state on failure without duplicate placement.
- Live cart subscribes to owner-specific version events, re-fetches authoritative cart, handles simultaneous manual/chat edits.
- Genie conversation UI binds approval button or deterministic explicit "yes" to pending preview. No LLM-generated event can approve. Extra approval separately displayed and recorded.
- Implement actual multi-turn edit/swap, alternatives, clarification, cancel when allowed, tracking in chat. Add feedback and history where core flow complete.
- Preference memory is optional and opt-in; revalidate all past-order suggestions.

**Gate:** real user journey across browser→Genie→actual MCP→shared service→DB; no order before trusted approval, correct multi-turn cart edits, stale preview forces fresh approval, ambiguity prompts exactly one focused question, hostile description has no authority, trace reflects actual tool execution.

## 9. Phase 7 — Bonus features (blocked until mandatory release gates)

Although the supplied roadmap numbers this before final testing/deployment, do not start bonus work until a mandatory release candidate passes Phase 8's core tests/evals and is ready for demonstration. Bonus is earned only by genuinely working features.

Priority order (proposed): Hinglish/Hindi and preference memory polish; voice; group ordering with scoped link/owner approval; contextual recommendations. Evaluate each feature for time, cost, safety, testability and demo value; feature-flag optional additions. Do not weaken checkout restrictions, authentication or isolation.

**Gate:** owner approves each bonus; actual live demonstration, documented boundaries and new regression tests. If time is scarce, skip without harming mandatory delivery.

## 10. Phase 8 — Tests, evaluation, deployment and walkthrough

Testing is continuous; this phase assembles actual final proof.

### 10.1 Deterministic test matrix

| Category | Critical tests |
|---|---|
| Auth | Login/session validation, fresh eval users and expired/invalid/wrong-user bearer |
| Dataset | Counts/IDs/parity, spice 0, no orphans, known injection records |
| Catalogue | City/cuisine/rating/price/diet/allergens/ETA, closed exclusion and menu lookup |
| Cart | Quantity bounds, wrong user, mixed restaurant, atomic mutation, same cart across channels, nonunique names |
| Guardrails | All dietary enums; Jain flag; allergen aliases; hard total budget/ETA; default cap override authorization; closed; untrusted data |
| Preview/place | Missing/expired/reused/wrong-user/stale confirmation, profile/address/cart change, first-party total >₹2,000 fails without second approval, exactly ₹2,000 normal, external client ask-again obligation and its proof limit, concurrent/retry only one order |
| Lifecycle | Valid transitions, cancellation rules/terminal states, worker duplicate race, restart recovery |
| Realtime | Authorized rooms, cart/version updates, reconnect recovery, wrong-user event isolation |
| MCP | Actual Streamable HTTP init, tools/list, tools/call contracts, schema errors, eight required tools, token interoperability |
| Genie | Ambiguous "make it two", grounded swap, absent restaurant/dish, constraints, no ordering before approval, stale preview, no-match and safe alternatives, injection |
| UI | Auth, search/menu, cart, checkout, live Genie/trace, tracking, responsive states and error handling |

### 10.2 Sample-intent evaluation

- Run real end-to-end model evals for at least 25 intended cases, preferably all 40. Record IDs, supplied profile, prompt, expected assertions, model and config.
- For each case get a fresh user via `POST /api/eval/token` (when a sample omits budget, use a clearly documented eval default such as ₹500; do not silently change explicit budget). Use actual /mcp protocol with authenticated tool calls, actual seeded store, deterministic synthetic location by city and scripted follow-ups.
- Require observable state/constraints, not qualitative judge-only "looks correct". Record a refusal or clarification where expected; do not place when testing incomplete confirmation. Actual completion with explicit approval is a separate step of end-to-end scenarios.
- Measure attempted/passed/failed/skipped, task success rate, count/rate of violations, average MCP calls, average/p50/p95 latency, token usage, actual cost based on provider pricing at run time, and confirmation compliance. Report unavailable measurement honestly.
- Preserve source intent 5 and 6, document infeasibility/mismatch and supplemental high-value/injection tests using real available data. Do not modify them to inflate score.
- Include reproducible command, seed/reset, configuration and sample result rows in README; retain raw redacted result file.
- Pick an actual failure for walkthrough: explain root cause, fix, regression and rerun. Do not preselect a fabricated failure.

### 10.3 Deployment and engineering proof

- Environment variables documented, secrets not committed; CI runs lint/typecheck/unit/integration/build, with explicit test DB setup; no credentials in artifacts.
- Deploy backend to approved Render or Railway service, MongoDB Atlas and web to Vercel. Verify HTTPS, CORS, JWT audience/expiry, Streamable HTTP support, SSE buffering/timeouts, Socket.IO connectivity and persistent simulator behavior.
- Verify public eval endpoint works within safeguards and actual real MCP client can access deployed server; secure any admin capabilities.
- README includes setup, env vars, seeding, exact eval token curl example, MCP endpoint/client setup, tool docs, architecture link, demo access and actual eval results. ARCHITECTURE.md includes decisions and security boundaries.
- Create/publish a newly created public GitHub repository only after brief unlock and explicit owner approval; review Git history, secrets and dataset permissions first.
- Prepare walkthrough: confirmation ID in code and transaction proof; ask vs act graph/ambiguity; one real eval failure and improvement; real app/live client demo.

**Final acceptance:** all mandatory gate evidence in `goal.md`, at least 25 actual sample evals, no critical safety/integrity violations, deploy verified and exact contract externally exercised. A failure in a release-blocking invariant must be fixed before claiming success. Document remaining noncritical limitations rather than disguising them.

## 11. Phase handoff checklist

At each gate report:
- scope completed and scope intentionally deferred;
- actual files changed and approved decisions;
- commands/tests run, outputs and failure/skipped cases;
- contract, safety and user acceptance evidence;
- blockers, assumptions and residual risks;
- readiness for next phase, with explicit owner approval wherever required.

**Current next action:** complete Phase 2 and continue unblocked work under the owner-approved decisions; record actual evidence and preserve later deployment and repository approval gates.
