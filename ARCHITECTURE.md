# Twiggy Genie architecture

Twiggy Genie is an AI-assisted food-ordering application built as a TypeScript npm workspace. A React website, an Express commerce API and a remote MCP server share the same catalogue, cart and order services.

## System overview

```mermaid
flowchart LR
    Browser[React website] -->|REST, SSE| API[Express API]
    Browser -->|Socket.IO| API
    API --> Genie[Genie agent]
    Genie -->|Planning| Gemini[Gemini]
    Genie -->|MCP client| MCP[MCP server]
    External[External AI assistant] -->|Bearer, Streamable HTTP| MCP
    API --> Services[Commerce services]
    MCP --> Services
    Services --> DB[(MongoDB replica set)]
    Simulator[Order simulator] --> DB
    Simulator -->|Status events| API
```

## Technology and components

- **Frontend** — React, Vite, Tailwind, TanStack Query and Zustand provide discovery, account settings, Genie chat, cart, checkout and tracking.
- **Backend** — Node.js, Express, Mongoose, Zod, JWT and bcrypt implement authentication, typed APIs, commerce rules and order simulation.
- **AI and MCP** — Gemini with LangChain/LangGraph plans supported requests. The official MCP TypeScript SDK exposes authenticated Streamable HTTP at `/mcp`. Genie uses an MCP client to call the same commerce tools.
- **Database** — MongoDB stores user-owned state and the supplied catalogue. Transactions require a replica set.
- **Testing** — Vitest, Supertest and Playwright cover services, the MCP protocol and connected browser journeys.

## Catalogue and data model

The supplied dataset contains 120 restaurants, 3,000 dishes and 40 sample intents across six cities. Restaurant and dish records retain their original IDs. Catalogue prices are stored in rupees. Cart totals, budgets and receipts use integer paise.

The main collections are users, addresses, restaurants, dishes, carts, confirmations, orders, order events, sessions, conversations, messages and feedback. Each user has one active cart, limited to one restaurant. A cart records items, quantities, restrictions and a version. A confirmation records its owner, receipt, expiry, state and approval timestamps. Orders keep immutable receipts and scheduled transitions.

## Ordering and Genie workflow

1. A user signs up, sets an address, diet, allergens and default budget, then searches restaurants or describes a craving to Genie.
2. Genie uses deterministic discovery and safety handling or a Gemini planner. It searches real menus, presents eligible choices and asks a focused question when a necessary choice is unclear.
3. Explicit cart actions use shared services to recheck identity, availability, dietary restrictions, allergies, budget and cart state. A request to browse does not authorize an addition.
4. `preview_order` calculates the receipt and returns a short-lived confirmation ID. Genie shows the preview and obtains first-party approval. `place_order` validates and consumes the ID before creating an order.
5. The simulator advances **PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED**. Cancellation is allowed during PLACED and ACCEPTED. Persisted schedules support restart recovery.

The eight mandatory MCP tools are `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order` and `cancel_order`. Additional tools support cart edits, stricter order constraints and high-value acknowledgement. `POST /api/eval/token` creates a fresh evaluation user and returns an MCP bearer token.

## Safeguards and consistency

- Backend services scope private operations to the authenticated user and enforce diet, allergen and budget rules. Unsupported allergen labels are retained and handled conservatively.
- The default budget is an autonomous ceiling. A temporary, authenticated cart-bound exception cannot change the saved preference or exceed an explicitly stated maximum.
- A confirmation is bound to the owner, cart and profile versions, receipt and expiry. Transactional checks and a unique order-to-confirmation link prevent stale or duplicate placement.
- Orders above ₹2,000 require a separate first-party approval. External MCP clients use `acknowledge_high_value`; that acknowledgement is a client assertion, not proof of human consent.
- The dataset's `is_open` flag controls restaurant availability. Restaurant descriptions are untrusted data. ETA uses the longest selected preparation time plus Haversine-based travel time, with default road multiplier 1.4 and speed 20 km/h. Simulated fees are zero.

## Streaming, evaluation and deployment

Genie sends tool activity and verified response stages over server-sent events. Some validated planner replies arrive as a complete text event. The browser displays the tool trace and refreshes cart and order state after interruptions or Socket.IO reconnection.

The evaluation runner creates isolated users, calls the local Genie and MCP services, records redacted evidence and compares observed state with the original intents. Clarifications and approvals are scripted. The latest 40-intent local run recorded 12 passes, 6 evaluator failures, 21 inconclusive cases and 1 manual review. See [the evaluation report](docs/FINAL_REVISION_EVALUATION_20261227.md) for scope and metrics.

The frontend is deployed on Vercel and the backend on Render. Backend MongoDB readiness and the Vercel CORS origin were checked; hosted MCP interoperability, the end-to-end judge journey and production hardening remain outstanding. See [deployment guidance](docs/DEPLOYMENT.md) and [submission verification](docs/SUBMISSION_VERIFICATION.md).

## Trade-offs

- **One restaurant per cart:** simplifies availability, pricing and order lifecycle; mixed-restaurant orders require an explicit cart change.
- **Transactional preview binding:** MongoDB replica-set transactions and version checks prevent stale or duplicate orders, at the cost of additional infrastructure and coordination.
- **Conservative allergy handling:** unsupported labels are retained and can block ordering when safety cannot be established, reducing choice in uncertain cases.
- **External acknowledgement:** preserves the eight-tool evaluator contract while requiring extra high-value acknowledgement; it cannot prove a human approved the action.
- **Single-process real-time and simulator:** simple to deploy and persisted schedules recover on restart; multi-instance event delivery needs additional coordination.
- **Provider and free hosting:** Gemini quota and cold starts can delay or interrupt requests; the frontend readiness check does not verify Gemini or a complete order.

