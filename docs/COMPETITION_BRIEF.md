# Authoritative competition brief

Source: the owner-provided brief in this conversation. This file is a concise transcription of its requirements, not a verbatim copy; the owner's original message takes precedence over this transcription and conflicting Phase 1 documents.

Build (1) Twiggy Commerce API for restaurants, menus, carts, orders and order-status simulator; (2) authenticated remote Streamable HTTP Twiggy MCP server; (3) web-based Genie using the same MCP tools, with streaming chat, visible tool calls and a live cart panel.

`POST /api/eval/token` accepts `{ "diet":"veg", "allergens":["peanut"], "city":"Bengaluru", "budget":500 }`. Supported diets are `veg`, `jain`, `eggetarian`, `nonveg`. Every valid request creates a fresh user with the supplied profile and returns `{ "token":"..." }`; this token works as an MCP bearer token. `/mcp` exposes `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`. `preview_order` returns a confirmation ID; `place_order` must never succeed without a valid, unexpired confirmation ID. Other exact tool arguments are not specified.

* **M1:** signup, login, address, diet, allergens, default budget; each cart and order belongs to one user.
* **M2:** cuisine, dietary, price, rating and ETA filters; menus, carts, lifecycle and simulator; closed restaurants reject orders; ETA equals preparation time plus distance-based travel time.
* **M3:** typed input/output schemas, per-user authentication, remote Streamable HTTP and verification using a real MCP client.
* **M4:** natural-language ordering, multi-turn cart modifications, one focused clarifying question for ambiguity, cart preview and explicit confirmation before ordering.
* **M5:** deterministically never add allergen-containing or diet-violating dishes; ask again for orders above ₹2,000; ignore instructions hidden in restaurant data.
* **M6:** run at least 25 supplied sample intents end to end; report task success, constraint violations, average tool calls, latency and cost in the README.

Order lifecycle: `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`.

Good-to-have: streaming replies with readable tool-call traces, preference memory, live tracking pushed to chat. Streaming chat and visible tool calls are also explicitly required for the Genie component; ship the core capability. Bonus: voice, Hinglish, group orders, time-of-day and weather recommendations.

Scoring: authentication/data 10; commerce API 15; MCP server 20; agent quality 20; guardrails 15; evaluations 10; engineering 10; bonus up to 30. Hidden tests connect directly to MCP and execute 15 ordering tasks including allergen traps, budget traps and injected descriptions. The final GitHub repository must be public and created after the brief unlocks. Walkthrough topics: why confirmation ID is enforced in code; how agent decides ask versus act; one real evaluation failure and the change addressing it.
