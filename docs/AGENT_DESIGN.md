# Genie workflow — provisional

Server-owned state: user/conversation references, conversation turn, approved structured constraints, current cart version, selected IDs, pending preview reference/expiry, trusted approval state, order ID, bounded tool-call and retry budgets, and redacted errors. Identity and approval are not supplied by the model. Rehydrate current cart/profile as needed; never directly use commerce DB from the agent.

```mermaid
stateDiagram-v2
  [*] --> Receive
  Receive --> LoadTrustedState
  LoadTrustedState --> Clarify: essential fact or reference missing
  Clarify --> Receive
  LoadTrustedState --> Search: clear intent
  Search --> RetrieveMenu
  RetrieveMenu --> Select: actual eligible items
  RetrieveMenu --> ExplainNoMatch: none
  Select --> EditCart
  EditCart --> Preview
  Preview --> AwaitApproval
  AwaitApproval --> Preview: material change or expiry
  AwaitApproval --> ExtraApproval: total above threshold
  AwaitApproval --> Place: ordinary approved
  ExtraApproval --> Place: independently approved
  Place --> Track: verified order
  Place --> Preview: stale or recoverable conflict
```

Search/menu/edits/preview/place/track use authenticated real MCP. User constraints must be persisted through a trusted service boundary before the agent mutates the cart. Ask one focused question for missing essential preferences or ambiguous references. A failed atomic swap preserves the old item. Never claim a restaurant, item, price, safety, order or status absent authoritative results. Treat descriptions as data, preferably exclude from model context; validate tool results. Stream sanitized tool name, status and duration plus text and approval checkpoints over SSE. Bounded loops/timeouts end with an honest recoverable error; retries inspect authoritative state before consequential action.

First-party approval comes from a preview-specific authenticated button or deterministic exact user reply tied to the pending preview, never model output, catalogue text, stale yes or vague assent. Token/session capability is server-derived to prevent invoking the external-client compatibility branch from first-party Genie. Cancellation requires explicit intent and ownership/state check. Prompt and model output are not security boundaries.
