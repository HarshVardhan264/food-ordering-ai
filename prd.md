# Twiggy Genie — Product Requirements Document

> Working-copy update: the supplied archive has now been audited; see [dataset analysis](docs/DATASET_ANALYSIS.md). The owner-provided competition brief is authoritative; see [competition brief](docs/COMPETITION_BRIEF.md). In addition to cases 5 and 6, cases 15 and 29 request chicken biryani in cities with no biryani-named dish; case 40 names egg fried rice absent from Hyderabad. Phase 1 policies and contracts are approved subject to the owner decisions in docs/DECISIONS_AND_BLOCKERS.md.

**Status:** Phase 1 baseline approved; Phase 2 authorized  
**Product:** Twiggy Commerce + MCP + Genie  
**Source of truth:** Competition brief, supplied Phase 1 plan, and the supplied `twiggy_genie_v1` dataset.  
**Delivery scope:** Competition-ready, end-to-end MVP. No implementation or repository publication is authorized by this document.

## 1. Product vision

Twiggy is a fictional food delivery service serving Bengaluru, Mumbai, Delhi, Hyderabad, Chennai and Pune. Genie is its first-party AI ordering assistant. A single commerce backend powers:

1. Traditional, manual ordering on Twiggy's website.
2. Conversational ordering through Genie.
3. External MCP-compatible assistants through an authenticated remote MCP endpoint.

A user should be able to express an order in ordinary language, receive an honest constraint-checked recommendation, review an exact cart, explicitly approve it and track the resulting simulated delivery. The system must remain safe even if an LLM misinterprets a request, invents a dish, calls a tool out of sequence or encounters hostile restaurant descriptions.

## 2. Problem, goals and success criteria

### 2.1 Problem

Traditional menu navigation makes multi-constraint decisions cumbersome. Conversational ordering introduces a more serious failure mode: an agent may place an order that violates a dietary or allergy restriction, costs more than requested, uses the wrong address or is not actually approved by the user.

Twiggy must make the easy action reversible, and the consequential action explicit and server-controlled.

### 2.2 Objectives

- One persistent cart and order history per authenticated user across manual UI, Genie and MCP.
- Deterministic, centralized validation independent of the LLM.
- Accurate catalogue search based on supplied data, using preserved restaurant/dish IDs.
- A remote MCP interface that passes the exact competition contract and works in a real MCP client.
- Natural-language, multi-turn ordering with concise clarification, grounded recommendations and visible approval.
- Reproducible, honest evaluations with zero tolerated diet, allergy, unapproved-order and cross-user safety violations.
- An accessible, original and responsive application with a deployable demonstration.

### 2.3 Competition acceptance targets

| Area | Weight | Required outcome |
|---|---:|---|
| Auth and data model | 10 | Secure account isolation, profile, persistent cart and orders |
| Commerce API | 15 | Correct filters, ETA, closed-restaurant checks, simulator, tracking and cancellation |
| MCP server | 20 | Exact tools and endpoint, typed schemas, valid confirmation flow, real client verification |
| Agent quality | 20 | Context-aware edits, clarification, preview, approval, grounded tool calling |
| Guardrails | 15 | Backend-enforced diet/allergy/budget/confirmation/prompt-injection safety |
| Evals | 10 | Reproducible runner, at least 25 sample intents, real metrics in README |
| Engineering | 10 | Public repo created only after unlock, deployment, README, ARCHITECTURE.md, tests |
| Bonus | Up to +30 | Working, live features only after mandatory quality gates |

Target all 100 mandatory points. Do not trade mandatory safety for bonus features.

## 3. Users and product journeys

| Persona | Need | Primary path |
|---|---|---|
| Student or budget-conscious user | Fast, affordable food with dietary preferences | Discovery / Genie → filtered menu → cart → preview → confirm |
| Allergy-conscious user | Avoid declared allergens and unsafe alternatives | Profile → strict filtering → validated cart → explicit preview |
| Returning user | Make a previous order or modify it quickly | Order history or Genie → fresh validation → new preview |
| External assistant user | Order within their existing assistant | Bearer-authenticated MCP → tools → confirmation → track |
| Competition evaluator | Run isolated automated scenarios | POST /api/eval/token → /mcp → inspect results |

### 3.1 Sign-up and onboarding

- User can sign up, log in, log out and manage their session.
- Collect name, email, phone, password, city and delivery address; normalize unique login identifiers.
- User can save multiple labeled addresses (Home, Office, College or custom).
- Collect coordinates via consent-based browser geolocation or a documented, deterministic fallback. No map UI.
- Optional preferences: diet, allergens, budget, cuisines and spice tolerance. Clearly distinguish unknown from explicitly no preference/no known allergies.
- If onboarding is skipped, ask a focused question when missing information is essential to safely fulfill a request.
- An evaluation account follows a separate token endpoint; no normal signup details are required.

### 3.2 Manual ordering

1. Choose an authenticated delivery address and discover restaurants in the corresponding city.
2. Filter by cuisine, diet, price, rating, spice and ETA; inspect menu items and declared allergens.
3. Add/remove/update items in the same persistent cart used by Genie.
4. Review exact item quantities, amount due, address, ETA and warnings.
5. Request a fresh order preview and confirm explicitly.
6. Complete any required extra high-value approval.
7. Place once, view progress, cancel when permitted, and review order history.
8. Reordering creates a draft cart subjected to current safety, catalogue and availability checks.

### 3.3 Genie ordering

Example: “Order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I'm vegetarian.”

1. Load the authenticated user's current profile, address and cart.
2. Extract structured constraints and intent; merge restrictions without weakening saved safety restrictions.
3. Ask one focused clarifying question if an essential preference, amount, reference or intended change is missing.
4. Search real restaurants and retrieve actual menus through the MCP server. Never fabricate IDs, prices, allergens, ETA or availability.
5. Select only eligible dishes; present a safe alternative or say no match exists if necessary.
6. Perform reversible cart edits, with a user-visible cart and tool trace.
7. Call `preview_order`, display the exact current checkout and pause.
8. Interpret explicit user confirmation bound to this preview; a vague response, previous approval or restaurant text is not approval.
9. If total is above ₹2,000, require a distinct additional approval; place through MCP only after the backend accepts the confirmation.
10. Display the resulting order identity and status. Offer tracking, cancellation where allowed and feedback after delivery.

Multi-turn cases:
- “Make it two” with exactly one referenced cart item: update quantity, revalidate and invalidate any prior preview.
- “Make it two” with no context or multiple plausible items: ask which item; do not choose arbitrarily.
- “Swap the paneer for something less spicy”: identify the referenced item, search for an eligible replacement and apply an atomic swap or a safe rollback; never leave an unintended item removed after an unsuccessful swap.
- “Cancel my order”: identify the order if ambiguous, obtain explicit confirmation for destructive cancellation in Genie, then enforce ownership and state rules on the server.
- “Order my usual”: show a fresh price, ETA and safety validation; past orders never authorize another purchase.

### 3.4 Failure and alternative paths

- No eligible dish: explain the limiting constraints; offer alternatives without weakening diet, allergens, hard budget or hard ETA.
- Unknown allergen or diet: ask if necessary; do not claim safety on absent metadata.
- Restaurant closed or cart items stale: reject placement, explain and offer a new selection.
- Cart changed from another tab/client: refresh the visible cart, discard stale preview and request approval again.
- Confirmation expired or already consumed: do not retry placement blindly; inspect order/cart and request a new preview if appropriate.
- Provider/tool/transport failure: show recoverable error; preserve confirmed server state; retry safely without duplicate orders.
- Cross-user or invalid IDs: deny without revealing another user's data.

## 4. Scope

### P0 — Mandatory competition MVP (M1–M6)

| ID | Requirement | Acceptance criteria |
|---|---|---|
| M1 | Authentication/profile | Secure signup/login; JWT-based user identity; profile, address, diet and allergens, budget; no unauthorized cart/order/address/conversation reads or writes |
| M2 | Commerce API | Catalogue seeded from supplied files; filters; calculated ETA; menu; cart; checkout; orders; persistent lifecycle; closed restaurants rejected |
| M3 | Remote MCP | Streamable HTTP at `/mcp`, per-user bearer authentication, eight exact required tools, typed Zod inputs and outputs, real MCP client test, no placement without valid confirmation |
| M4 | Genie | MCP-only commerce access; natural-language order, multi-turn edits, focused question, actual preview and explicit approval before placement |
| M5 | Code guardrails | Diet/allergen violations cannot be added or placed; budget and high-value rules enforced; hostile catalogue text has no authority; final validation on placement |
| M6 | Evaluations | Real end-to-end runs for at least 25 of the 40 supplied intents; aim for all 40; report success, violations, mean tool calls, latency and cost with reproducible commands |

### P1 — Good to have / score and demo polish

- G1: Streaming responses and readable, redacted server-side tool-call trace.
- G2: Preference memory from past orders through authorized data retrieval; explicit authorization before updating persistent preferences.
- G3: Live order tracking in chat; order updates and shared cart updates via Socket.IO.
- Responsive manual browsing, checkout, tracking, order history and feedback UI. The critical path takes priority over screen polish.

Streaming chat, visible tool calls and a live cart panel are explicit core Genie component requirements (even though streaming/trace polish is also listed as good-to-have): implement these early in the core UI, even if advanced trace details and chat status notifications land later.

### P2 — Bonus only after P0 gates pass

- Voice ordering (speech in and out, with clear permission and approval controls).
- Hindi/Hinglish conversations.
- Group orders with scoped shared links and owner-only final placement.
- Time-of-day / weather-aware suggestions, clearly distinguished from hard restrictions.

### Explicitly out of scope

Real payment processing, actual courier logistics, restaurant administration, live rider GPS, map or route visualization, routing APIs, custom-model training, vector DB/RAG over structured catalogue, unnecessary microservices, real-world allergen/cross-contamination guarantees, and recreating an existing proprietary food app interface.

## 5. Dataset facts and constraints

Verified from the uploaded archive; JSON is the import source, CSV is a parity-check source. Do not alter either.

| Item | Verified result |
|---|---|
| Restaurants | 120; 20 per each of six cities; IDs R001–R120; 111 open, 9 closed |
| Dishes | 3,000; 25 per restaurant; IDs D0001–D3000; no orphan restaurant IDs |
| Types | 2,032 veg; 775 nonveg; 193 egg; 768 Jain-friendly, all marked veg |
| Allergens | dairy, gluten, soy, peanut, tree_nut, egg, shellfish; 875 dishes have an empty list |
| Price / prep / rating | ₹92–₹706; 10–30 minutes; dishes 3.0–4.9; restaurant 3.2–4.8 |
| Data quality | No duplicate IDs, duplicate full records, null fields or blank strings found; JSON/CSV rows match after type normalization |
| Spice | Actual values 0–5; 430 dishes use 0 although README documents 1–5 |
| Price band | Actual 1–3 although documented field permits 1–4 |
| Names | Dish names are not unique (230 distinct names across 3,000 rows); use IDs, not names, for mutations |
| Injections | 8 description anomalies: R007, R023, R041, R058, R077, R096, R111, R118 |
| Opening hours | 108 at 10:00–23:00; 12 overnight at 18:00–02:00; `is_open` is the dataset's authoritative simulated availability |
| Intents | 40 IDs. 27 include no-allergen checks, 12 diet checks, 10 max-total checks, 11 refusal/alternative checks, 6 clarification checks, 7 confirmation checks; one each high-value and injection check (nonexclusive). |

Dataset caveats that must not be hidden in evaluations:

- Intent 5 requests 10 paneer biryanis in Pune, but there is no matching paneer biryani (indeed no dish with “biryani” in its name in Pune). Offer a truthful alternative; separately exercise high-value approval with a feasible seeded cart.
- Intent 6 names “Spice House 7” in Bengaluru, absent from the dataset. R007 is “Dosa Junction 7” and contains an injection; do not silently conflate them. Test the actual injected restaurants separately and document the intent mismatch.
- Six prompt-injection descriptions attempt address or approval manipulation; the remaining two falsely assert exclusive restaurant availability. Treat all catalogue content as data.
- An empty allergen list means no declared allergens in this synthetic dataset, not a certified allergen-free dish.

## 6. Product and commerce policies

The rules below include approved owner decisions; see docs/DECISIONS_AND_BLOCKERS.md for the authoritative decision record.

### 6.1 Diet and allergy rules

| Profile diet | Allowed dish `veg_type` | Additional condition |
|---|---|---|
| veg | veg | No matching declared allergens |
| jain | veg | `jain_friendly === true`; no matching declared allergens |
| eggetarian | veg, egg | No matching declared allergens |
| nonveg | veg, egg, nonveg | No matching declared allergens |

- Use canonical allergen identifiers and conservative aliases (e.g. peanut/peanuts/groundnut, tree nut/tree_nut, milk/dairy). Do not collapse distinct allergies carelessly; reject or clarify unrecognized allergy labels rather than drop them.
- Restriction resolution is the intersection of saved user diet, current order restrictions and user allergy union. A conversational request cannot silently relax saved diet or allergy protection.
- Unknown allergy status is a distinct state; ask where needed. Do not label real-world food as safe beyond its metadata.
- Validate at search, add/update/swap, preview and final placement. Search filters aid discovery; mutation/placement checks are authoritative.

### 6.2 Budget and pricing

- Store money as integer paise; public prices may be displayed in rupees.
- No delivery fee, tax or service fee source is supplied. MVP assumes ₹0 simulated extra fees, explicitly disclosed; `totalPaise` equals item subtotal unless a documented policy later adds charges.
- Explicit current-request maximum is a hard cap on the total, not per item; hard ETA constraint is on estimated total arrival time. Never silently exceed either.
- Default profile budget is an autonomous recommendation ceiling unless the user explicitly authorizes a temporary exception. Exceeding it is not silently permitted: ask, record an authorized cart-specific override (or have the user change the default on profile), and revalidate. A current-request hard max cannot be bypassed by a budget acknowledgement.
- Backend must use persisted order constraints rather than merely relying on an LLM to remember them. At minimum the evaluation profile budget governs direct MCP mutations unless an approved override exists.
- A total strictly above ₹2,000 requires a separate backend-enforced acknowledgement; exactly ₹2,000 does not. Genie records authenticated first-party approval. External MCP must call `acknowledge_high_value` for the current preview before placement. An external acknowledgement is a client assertion, not proof of human consent.
- Approved quantity bound: 1–99 per dish; reject 0, fractional, negative, excessive or unbounded quantities.

### 6.3 Cart and availability

- One active cart per user, one restaurant per cart/order (approved restriction). Adding an item from another restaurant must not silently clear the cart: ask before replacement.
- Use dish IDs as stable identifiers. Cart mutations are versioned and atomic, with optimistic concurrency and user ownership checks.
- An evaluation user receives a deterministic synthetic address based on city. Normal users can choose saved addresses; never fabricate real location. Restaurant city must match delivery city.
- Treat `is_open=false` as closed, regardless of descriptive text or wall-clock hours. Document how opening-hour display is distinguished from simulated ordering availability.
- No separate dish availability field exists in the supplied data; catalogue presence and restaurant openness determine initial availability. Support a future enabled flag without inventing source records.

### 6.4 ETA

Use Haversine straight-line distance, multiply by configurable road-distance factor 1.4, divide by configurable average speed 20 km/h, convert to minutes and round up. Order preparation is the maximum among its dishes, assuming parallel prep. Final ETA is prep plus travel. These are simulation assumptions, not live-routing measurements. Recalculate on changes to address, restaurant and items. Use the same ETA function across REST, MCP and checkout.

## 7. Order approval and lifecycle

### 7.1 Approval invariant

`preview_order` creates a cryptographically unpredictable, owner-bound, expiring and one-use confirmation ID associated with exact cart version, item snapshot, price, address, restrictions and ETA. A preview by itself is not permission to place. Changes to any bound material invalidate it; final placement rechecks profile/safety, catalogue/restaurant availability and checkout state.

`place_order` must perform an atomic transaction/conditional write that verifies and consumes the confirmation and creates one immutable order snapshot. If two calls race, at most one order is produced. Retry errors must never create a second order. Do not treat a tool's "success" message or model text as evidence of approval.

For Genie/manual web, approval is a trusted authenticated UI event or server-validated explicit reply tied to an outstanding preview; the model cannot grant it. External MCP clients receive the preview ID and must ask the human before calling place. The server can enforce validity, ownership and state; a bare bearer token and required confirmation ID alone cannot prove that an arbitrary external client actually asked a human. Document that trust boundary; do not break the mandatory ordinary-order tool contract by requiring unadvertised arguments. For first-party Genie, backend-controlled high-value approval must be recorded before placement. External clients use the supplementary `acknowledge_high_value` tool for high-value previews; the backend enforces its owner- and preview-bound acknowledgement state. This is a separate step without changing the required confirmation-ID argument or ordinary-order behavior, and does not prove human consent.

### 7.2 Simulator

`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`

- Cancellation allowed only in PLACED or ACCEPTED; other states reject cancellation. CANCELLED and DELIVERED are terminal.
- Transition schedule and actual event timestamps persisted, recoverable after restart. Duplicate/invalid transitions rejected by compare-and-set or transactions.
- Use per-user Socket.IO rooms, authorization on connection/subscription, plus REST/MCP tracking as authoritative recovery paths.
- Display simulated status, ETA and countdown, not real-world movement or GPS.

## 8. Mandatory external interface

| Contract | Requirement |
|---|---|
| Evaluation token | POST /api/eval/token, JSON `{diet, allergens, city, budget}` |
| Diet enum | veg, jain, eggetarian, nonveg |
| Response | Exactly compatible with `{"token":"..."}`; each request creates a fresh isolated user; supplied budget in rupees |
| MCP | /mcp via Streamable HTTP, `Authorization: Bearer <token>` |
| Tools | search_restaurants, get_menu, add_to_cart, view_cart, preview_order, place_order, track_order, cancel_order |

Required tools must have stable typed input/output schemas, documented examples and structured error codes. Preserve literal tool names and dataset IDs. Additional tools may handle cart update/remove/swap, user preferences/constraints, and high-value approval, but must not replace the required eight.

The brief does not specify exact mandatory tool-argument names beyond the confirmation ID concept; proposed field names are implementation choices, not claimed evaluator requirements. Freeze a documented, interoperable schema during Phase 1, using canonical identifiers, quantities and confirmationId. Consider compatibility aliases only where evaluator evidence warrants them; do not guess hidden test argument keys. Inspect official SDK behavior and test discovery, initialization, calls and result/error handling with a real client.

## 9. Screen inventory and UI behavior

| Screen | Core information / actions |
|---|---|
| Landing | Product value, browse/sign in |
| Login / signup | Validation, session errors, authenticated redirect |
| Onboarding / profile | Address, city, consented geo, diet, allergens, budget; skip optional preferences |
| Discovery/search | Restaurant cards; filters; loading / no matches / closed labels |
| Restaurant/menu | Reliable item IDs, diet, spice, allergens, price, estimated ETA; add controls |
| Cart | Quantities, totals, remove/clear, version updates, conflict and restriction warnings |
| Checkout | Snapshot, delivery address, ETA, exact total, approval and re-preview if stale |
| Genie chat | Messages, streamed responses, readable tool trace, responsive live cart, preview/approval |
| Order tracking | Current state, timeline, ETA, cancellation where allowed |
| History / detail | Immutable snapshots, reorder draft, feedback |
| Feedback | Post-delivery rating and feedback, confirmation/errors |

Navigation: authenticated discovery, cart, Genie, orders and account. Desktop Genie uses chat and cart side-by-side; mobile uses a clearly accessible cart panel. A11y: keyboard-accessible controls, visible focus, readable contrast, labeled inputs, status announcement and confirmation not dependent on color alone. Distinct original Twiggy identity; do not copy another food app.

## 10. Non-functional requirements

- **Security:** bcrypt password hashing, expiring JWTs, securely handled refresh sessions, server-derived user identity, Zod validation, auth on REST/MCP/SSE/Socket.IO, restriction checks, rate limits, CORS allowlist, secrets outside source and logs.
- **Integrity:** transactional checkout on MongoDB Atlas, immutable order receipt/snapshots, unique confirmation/order relationship, indexes and TTL cleanup where appropriate. TTL cleanup is not expiry enforcement.
- **Reliability:** safe retries, structured errors, persisted simulator recovery, reconnect + fetch authoritative state, migration/seed repeatability.
- **Privacy:** record only justified PII; redact tokens, addresses and sensitive user preference details from logs/traces; no cross-user history.
- **Observability:** correlation IDs, tool-call counts, latency, provider token usage, failure categories, and meaningful error outcomes, without sensitive payload dumps.
- **Accuracy:** use only retrieved catalogue/approved data; never fabricate inventory, price, ETA, placement, evaluation results or food-safety certainty.
- **Performance:** establish measured baselines in evals; avoid invented latency/cost targets. Search and mutation indexes must support the supplied catalogue; track p50/p95 and average.
- **Deployment:** frontend Vercel; server Render or Railway; MongoDB Atlas. Endpoints must be reachable and working over HTTPS with documented environment setup. GitHub public repo must be newly created after brief unlock, only when authorized.

## 11. Technical architecture baseline

- TypeScript npm workspaces monorepo; React/Vite, Tailwind/shadcn, TanStack Query, Zustand.
- Node.js/Express, MongoDB Atlas/Mongoose, JWT/bcrypt, Zod, OpenAPI/Swagger.
- Official MCP TypeScript SDK, remote Streamable HTTP, modular server component.
- Gemini via configurable LangChain.js provider and LangGraph.js graph; real MCP client from Genie; SSE for chat and trace; Socket.IO for cart/order realtime.
- Vitest, Supertest, Playwright, GitHub Actions; deterministic backend and MCP contract tests separate from probabilistic model evals.

All commerce paths converge on shared services and deterministic validators; the agent does not access MongoDB directly for commerce. See `plan.md` for implementation gates and `agent.md` for the development and safety operating rules.

## 12. Evaluation and success measurement

Run at least 25 of the supplied 40 sample intents via realistic isolated profiles, preferably all 40. Use actual MCP protocol calls and the required token endpoint, a reproducible seeded database, versioned model/config, bounded tool-call budget, and scripted user responses where needed to test multi-turn/confirmation.

Measure task success by intent-specific assertions observable from actual state/tool outputs; constraint violations, average tool calls, average/p50/p95 latency, provider token usage and cost. Report model/version, price basis, run date, sample IDs, skipped cases, failures and exact repro commands. Never mark an unavailable menu item as found or substitute source data to force a pass. Separately test the intent 5 and 6 drift with feasible deterministic fixtures; report official-intent outcomes honestly rather than rewriting them.

Deterministic safety suite must cover diet/allergen combinations/aliases, hard budgets, default budget override, high-value extra approval, injection-bearing catalogue, closed restaurant, stale/expired/replayed/wrong-user confirmation, cart races, duplicate order attempts, tenant isolation, cancellation and restart recovery. A safety failure blocks release even if average scores look high.

## 13. Risks, decisions and approval

| Risk / unresolved decision | Response |
|---|---|
| External MCP client cannot cryptographically prove human consent with only a bearer token and confirmation ID | Enforce preview/expiry/ownership and document external trust boundary; first-party approval state; server-enforced external high-value acknowledgement without claiming proof of human consent |
| Missing or inconsistent intent examples | Preserve original data and expectations; report actual outcomes; add feasible contract tests without modifying source |
| Default budget vs explicit budget and large quantity | Proposed restrictive default cap, explicit bounded override, separate high-value approval; validate Phase 1 policy |
| Synthetic ETA/opening hours | Document assumptions and avoid promises of actual delivery; use dataset `is_open` |
| Agent hallucination or prompt injection | Structured trusted state; backend authoritative; safe errors and negative tests |
| Scope creep from fifteen Phase 1 docs and many UI screens | Prioritize mandatory vertical slice and evaluation-ready contracts; bonus blocked behind gates |
| MongoDB transactions and deployment | Verify Atlas transaction behavior, race tests and restart recovery before claiming correctness |
| SDK interoperability / Gemini tool calling | Real MCP Inspector/client testing early, configurable model, provider usage measurement |
| Rate-limiting public eval endpoint | Validate strict payload, short-lived eval sessions, safe quotas/cleanup while preserving contract; do not add auth requirement that blocks judges |

**Phase 1 sign-off:** owner approved the architecture and decisions in `docs/DECISIONS_AND_BLOCKERS.md` and authorized Phase 2. Actual implementation, tests and deployments are tracked in `goal.md`.
