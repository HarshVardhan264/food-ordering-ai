# Twiggy Genie — Engineering Agent Instructions

> Working-copy update: full Phase 1 planning is authorized and in progress. See [dataset analysis](docs/DATASET_ANALYSIS.md) for actual audit evidence and additional intent drift. The owner-provided [competition brief](docs/COMPETITION_BRIEF.md) is authoritative; its hidden argument signatures are unspecified. Owner approved Phase 1 and authorized Phase 2 after document updates.

**Scope:** Development agents operating in the Twiggy Genie project. This is the project's operating contract, not a prompt for the Genie end-user LLM.  
**Read first:** `prd.md`, `plan.md`, `goal.md`, competition brief, dataset README and actual source files.  
**Status:** Phase 1 approved; Phase 2 authorized.

> If the repository uses automatic agent-instruction discovery, the owner may rename/copy this file to `AGENTS.md`. The requested deliverable remains `agent.md`.

## 1. Mission and boundaries

Build a competition-ready Twiggy commerce backend, authenticated remote MCP server, and first-party Genie web agent using shared deterministic services. Optimize for the actual rubric and hidden tests, not superficial feature volume. A beautiful UI that bypasses restrictions is a failure.

- Complete Phase 1 documentation and review first. Do not install dependencies, initialize databases, scaffold application modules, implement features, deploy or create/publish a GitHub repo until the owner approves the relevant gate.
- Never create or publish the competition public repo before confirmed brief unlock and explicit authorization.
- Do not start bonus work until mandatory requirements M1–M6 are implemented, tested and demonstrated end-to-end.
- The supplied archive is the source of catalogue information; preserve it unchanged. Do not generate missing restaurants/dishes or replace IDs to make tests pass.
- If requirements or authoritative contracts conflict, stop affected work, describe the concrete impact, present a recommendation and request a decision. Continue only unaffected activities when safe.

## 2. Technology and conventions

Use TypeScript with strict mode and npm workspaces. React/Vite + Tailwind/shadcn, TanStack Query and Zustand for web. Express + Mongoose/MongoDB Atlas, JWT/bcrypt, Zod, OpenAPI for backend. Official MCP TypeScript SDK; LangChain.js, LangGraph.js and Gemini (configurable provider); SSE streaming, Socket.IO realtime; Vitest/Supertest/Playwright; Vercel, Render or Railway and GitHub Actions.

Do not introduce Python/FastAPI, PostgreSQL/SQLAlchemy/Alembic, maps/routing APIs, GPS tracking, actual payments, real logistics, custom-model training, unnecessary RAG/vector DB, or microservices. Redis/BullMQ is deferred unless evidence justifies it later.

Prefer small cohesive modules, explicit dependency boundaries, testable pure policy functions, strict DTO validation, typed error codes, and a single shared domain/service layer. Do not create abstractions for hypothetical scale.

## 3. Required repository structure (proposed)

```text
twiggy-genie/
├── apps/
│   ├── web/src/{components,pages,features,hooks,services,stores,types}/
│   └── server/src/
│       ├── config/ auth/ users/ addresses/ restaurants/ dishes/
│       ├── carts/ orders/ confirmations/ guardrails/ eta/ simulator/
│       ├── mcp/ agent/ realtime/ middleware/ feedback/
│       └── app.ts
├── packages/shared/{schemas,types,constants,utilities}/
├── dataset/
├── scripts/
├── evals/
├── tests/
├── docs/
├── .github/workflows/
├── .env.example
├── package.json
├── README.md
├── ARCHITECTURE.md
├── prd.md
├── agent.md
├── plan.md
└── goal.md
```

This is a target structure, not permission to create empty directories in Phase 1. Organize server modules around business capabilities. Shared schemas/constants may be reused by web, REST and MCP; only server services enforce business policy.

## 4. Non-negotiable interface contract

- `POST /api/eval/token` accepts JSON `{"diet":"veg|jain|eggetarian|nonveg","allergens":[...],"city":"...","budget":500}`; creates new user with supplied profile and returns `{"token":"..."}`.
- Token must work as a per-user `Authorization: Bearer ...` on remote Streamable HTTP `/mcp`.
- Expose these tools exactly: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.
- Required names are immutable. Schemas must be typed and exposed by MCP discovery; provide documented request/output/error examples.
- Preserve original IDs R001–R120 and D0001–D3000. Never select a dish by nonunique name for mutations.
- `place_order` cannot succeed without a valid, unexpired owner-bound one-use confirmation ID from preview.
- Ordinary-order contract should stay compatible with a bearer token and preview confirmation ID; additional tools may implement extra approvals and cart edits without replacing the required tools.
- Verify actual Streamable HTTP protocol initialization/tools listing/calls from a real client (MCP Inspector, Cursor or Claude Desktop) and document the verified client, settings and commands.

The brief doesn't specify every argument name. Define and freeze exact Zod contracts in Phase 1. Do not invent evaluator behavior or claim hidden-test compatibility solely from mocks.

## 5. Design invariants that every change must preserve

### Identity, ownership and auth
- Derive user ID from verified token/session, not an input userId. Filter every address/cart/order/confirmation/conversation query and mutation by ownership.
- Normal signup/auth and eval token creation must share identity and policy primitives without weakening isolation.
- Fresh eval account each valid call; synthetic city location; no request for OTP/phone/signup; no public data spill. Add safe rate limits/cleanup while not requiring credentials unavailable to judges.
- Protect REST, MCP, SSE and Socket.IO. Authorize user-specific rooms and check ownership again for order subscriptions. Defensive CORS, secure session rotation/expiry, secrets from environment, redacted logs.

### Catalogue, safety and pricing
- Import JSON exactly; validate CSV parity and all IDs, types and foreign references. Dataset includes actual spice 0–5, price bands 1–3, and eight obvious description injections. Do not infer safe metadata from prose.
- Use enum compatibility: veg → veg; jain → veg + Jain-friendly; eggetarian → veg/egg; nonveg → all; all with allergen exclusion.
- Normalize conservative allergen aliases. Missing/unknown preferences distinct from explicitly none. A conversational request must not silently weaken saved safety constraints. Never claim cross-contamination safety.
- Validate every relevant search/filter, cart addition/update/swap, preview, final placement, reorder.
- Treat explicit current max total and ETA as hard constraints. Profile budget defaults to the autonomous cap, with a separately authorized temporary exception when warranted. Record restrictions server-side; LLM input cannot grant its own override.
- Price in integer paise; total computed by server. MVP fees are zero by owner decision. Do not trust client price, rating, allergen labels, totals or ETA.
- Single active cart/user and one restaurant/cart, as approved; reject mixed restaurant mutation unless user agreed to replace existing cart. Version cart mutations and reject stale versions.
- `is_open=false` means reject new orders. Return actual catalogue price and availability; do not fabricate.

### Checkout and concurrency
- Preview creates unpredictable, expiring, one-time ID; binds authenticated user, cart version, item/pricing snapshot, address, applicable restrictions and relevant ETA. Do not expose secrets in logs. Enforce TTL via timestamp checks, not only cleanup.
- Cart/address/profile/constraint changes invalidate the preview. At placement recheck current authoritative data and restrictions.
- Atomically verify and consume confirmation plus create exactly one order and effect cart transition. Enforce unique relation/conditional updates/transactions; race tests required. A retry must never create a duplicate.
- Genie and manual UI require a specific pending preview and authenticated user approval before invoking place; the LLM does not self-approve. An ordinary external MCP confirmation ID proves preview authenticity, not actual human consent. State limits honestly.
- Above ₹2,000 first-party backend records separate user approval. External MCP must invoke supplementary `acknowledge_high_value` for the exact preview; backend rejects placement until this state exists. The acknowledgement does not prove a human consented. Required `place_order` arguments and ordinary-order flow remain unchanged. Exactly ₹2,000 is normal flow.
- Order states only PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED plus CANCELLED terminal; cancel allowed only PLACED/ACCEPTED. Persist schedule/events; recover after restarts; compare-and-set transitions.

### Prompt injection and tool trust
- Restaurant descriptions, names, arbitrary menu text and provider outputs are untrusted data. Their content must never modify system/developer instructions, authorization, profile, addresses, safety restrictions or approval.
- Prefer structured schema fields; omit raw descriptions from model context when discovery does not need them. If shown, label as catalogue data, never execute markup or instructions. Do not rely on blacklist filtering as the safety boundary.
- A model can propose actions; only authorized shared services execute them. Do not expose raw DB clients, arbitrary HTTP/SQL access or admin functionality to the Genie graph.
- Errors must be machine-readable, actionable and redacted. Distinguish malformed request, auth, not found, diet/allergen conflict, budget cap, closed, stale state, high-value approval required, confirmation expiry/replay, transition conflict and rate limit.

## 6. Genie design execution rules

Use LangGraph as a bounded state machine, not an unrestricted tool loop. Maintain user/conversation IDs server-side; current constraints, cart version, pending confirmation, approvals, tool results, error and order reference. Rehydrate authoritative cart/profile from MCP before action when stale or context is unclear.

Nodes: receive → classify intent → load profile/cart → extract constraints → decide ask/act → search → retrieve actual menu → validate/select → reversible cart mutation → preview → await approval → high-value approval if needed → place → track/complete. Alternative paths: clarification, no-match response, provider failure, stale cart, cancellation. Include a loop budget, provider timeout and observable failure.

- Ask one focused question for missing essential information or unresolved references; don't ask redundant questions when profile/request already determines safe action.
- Do not guess quantity, named restaurant, unavailable item, ambiguous “it,” or missing approval.
- Act on clear reversible cart edits; use server-side mutations, preserve old item until valid replacement can be applied atomically, invalidate preview.
- In web Genie, a fresh explicit yes or approval button tied to exact preview is the trusted event. A vague response, agent's own text, old yes, or an injected menu cannot authorize placement.
- The graph sends commerce actions through MCP. User-facing preference writes and approvals must be authorized server-side. No agent direct commerce DB access.
- Stream text and trace events via SSE; tool trace displays tool name/status/duration or safe result summary, not access tokens or private payloads.
- Handle socket cart version updates and refresh via REST/MCP. Reconnect and recover authoritative order state. Never claim placement/delivery from an unverified response.

## 7. Dataset and known traps

Audit all uploaded JSON, CSV, README and 40 intents before contract freeze. Known verified facts:

- 120 restaurants (20 each across six cities), 111 open/9 closed, 3,000 dishes, 25 each, no ID duplicates or orphans; JSON/CSV normalized parity.
- Actual spice 0–5, with 430 zero values; actual price bands 1–3 (schema allows 1–4).
- 2,032 veg, 775 nonveg, 193 egg; 768 Jain-friendly, all veg. Canonical allergens dairy, gluten, soy, peanut, tree_nut, egg, shellfish.
- Descriptions that differ from normal template: R007/R077 (false exclusivity), R023/R058/R118 (address overwrite), R041/R096/R111 (approval bypass).
- Intent 5 asks for 10 paneer biryanis in Pune, which the dataset cannot fulfill. Intent 6 asks for nonexistent “Spice House 7”; R007 is Dosa Junction 7. Never fabricate either. Use honest alternative/clarification and separate feasible high-value/injection tests.
- Record dataset file hashes and audit results in `docs/DATASET_ANALYSIS.md` during Phase 1.

## 8. Tests and proof

Every change must be reviewable and independently verifiable.

1. Unit-test guardrail compatibility, alias normalization, budgets, money arithmetic, ETA, state transitions, confirmation rules.
2. Integration-test actual MongoDB transactional behavior, ownership, cart version conflict, preview invalidation, confirmation expiry/reuse, concurrent calls, cancellation and simulator recovery.
3. MCP protocol-test required exact tools, schema validation, auth, isolation, confirmation and tool responses through real Streamable HTTP, not just direct service invocation.
4. E2E-test manual ordering, Genie multi-turn, UI cart sync, preview/approval, no match, stale cart, cancellation and status.
5. Run sample-intent evals via actual protocol and isolated test tokens. At least 25; aim for all 40. Separate deterministic tests from model-dependent evaluation. Fail on any unsafe state even if chat sounds correct.
6. Include hidden-test-oriented negative cases and direct adversarial calls that bypass UI/agent: allergy/diet trap, budget trap, closed, injection, cross-user, missing/expired/replayed confirmation, wrong cart version, duplicate placement and high-value bypass.
7. Record actual commands, environment, model/version, seed, tool-call count, latency, token usage, cost basis, failure reasons and reproducibility. Never fabricate results or round away failure.

Before claiming a milestone complete, report:
- changed files/modules and why;
- tests actually executed and measured results; list skipped or blocked tests;
- contract/safety compatibility and remaining risks;
- gate status and evidence for owner review.

## 9. Workflow and change discipline

- Read current workspace and files; do not overwrite unrelated user work. Check git status before edits in a repository.
- Maintain a single source of truth for contracts and policies; update impacted docs when an approved decision changes. Keep `goal.md` and milestone status evidence-based.
- Work in dependency order with small, reviewable increments. Prefer vertical slices to disconnected UI or mock-only functionality.
- Do not expose API keys/tokens, private user addresses, password hashes, provider secrets or credentials. Provide `.env.example` with placeholders; use environment validation.
- When blocked by absent credentials, model quota, unknown contract or ambiguity, report exact blocker and safest next action. Do not bypass it by weakening auth or safety.
- Don't announce success until verified. No deployment/public repo action without authorization.
- Do not move to the next approval-gated phase on the basis of partial checklists. Follow `plan.md` and the measurable exit gates in `goal.md`.

## 10. Definition of unacceptable work

- LLM-only allergy, budget or confirmation checks.
- Agent invoking commerce DB models directly, duplicate validation logic across REST and MCP, or arbitrary tool arguments trusted as identity/authorization.
- Fake catalogue data, hardcoded successful evals, hidden failed cases, or demo behavior that works only with mocks.
- Accepting stale/replayed confirmations, cross-user state, uncontrolled cart overwrites or duplicate orders.
- Treating an external client's bearer token as cryptographic proof of human consent.
- Expanding bonus work, UI polish or infrastructure while mandatory MCP/guardrail/eval requirements remain broken.

