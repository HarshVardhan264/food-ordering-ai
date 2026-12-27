# Product requirements and traceability — working draft

The supplied [product baseline](../prd.md) is the product source for this draft. The owner-provided [competition brief](COMPETITION_BRIEF.md) is authoritative; the baseline has been reconciled with it. Policy decisions were approved as recorded in DECISIONS_AND_BLOCKERS.md.

| Baseline requirement | Design coverage | Verification planned |
|---|---|---|
| M1 identity/profile/isolation | DATABASE_SCHEMA, API_CONTRACTS, SECURITY | Fresh accounts and cross-user access tests |
| M2 catalogue/cart/orders | DATABASE_SCHEMA, API_CONTRACTS, DELIVERY_AND_TRACKING | Source parity, service integration, lifecycle tests |
| M3 remote MCP | MCP_SPECIFICATION | Real Streamable HTTP client and token contract |
| M4 Genie | AGENT_DESIGN, USER_JOURNEY, FRONTEND_PLAN | Actual multi-turn end-to-end flows |
| M5 guardrails | SECURITY_AND_GUARDRAILS | Direct REST/MCP negative and concurrency tests |
| M6 evaluation | EVALUATION_PLAN | At least 25 actual scenarios, target all source intents |

One persistent cart is shared across manual, agent and MCP channels. A non-unique dish name never identifies a mutation. Users must see exact total, address and ETA before explicit approval; stale or changed checkout requires a new preview. Unknown allergies are not equivalent to no allergies. Empty declared allergen metadata cannot establish real-world safety. No model text or catalogue description authorizes a purchase.
