# Approved Phase 1 decisions

Owner approved Phase 1 and authorized Phase 2 after the documentation update. The authoritative competition brief remains binding.

1. **Budget:** Default budget is an autonomous ordering ceiling; a current explicit maximum is hard. Allow a backend-recorded, explicitly authorized, cart- and version-bound temporary exception only for the default. It neither changes persistent preferences nor bypasses an explicit maximum.
2. **High value:** Totals strictly above ₹2,000 require a separate backend-enforced step. Genie obtains and records authenticated first-party approval. External MCP calls `acknowledge_high_value({confirmationId})` before `place_order`; the backend rejects placement without valid acknowledgement bound to that owner and preview. The supplementary tool records a client assertion, not cryptographic proof of human consent. `preview_order` and `place_order` keep their existing signatures; no extra step applies to ordinary orders.
3. **Cart and cancellation:** One active cart per user, one restaurant per cart; do not silently replace a cart. Cancellation is allowed only in PLACED and ACCEPTED.
4. **Simulation:** Zero added fees; quantity 1–99; Haversine travel with configurable 1.4 road factor and 20 km/h speed; deterministic evaluation locations. See [delivery](DELIVERY_AND_TRACKING.md).
5. **Tool schemas:** Adopt the proposed required schemas and eight names and retain the exact evaluation-token contract. Do not claim hidden-test compatibility without evidence.

Additional evidence still needed: actual backend and MCP implementation, race and protocol tests, model evaluations, deployment and real external-client interoperability. These are development gates, not outstanding Phase 1 approvals.
