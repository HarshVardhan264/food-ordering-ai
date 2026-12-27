# REST contracts — Phase 1 approved design

The [competition brief](COMPETITION_BRIEF.md) specifies the evaluation token contract. Schema compatibility with hidden clients is not proven until exercised with real clients. All requests and responses are JSON unless SSE. Authentication is bearer token except signup/login/eval; owner is derived from credential. Money fields ending `Paise` are integers; eval input `budget` is rupees. All mutations validate Zod inputs and return structured errors `{error:{code,message,requestId,details?}}`; no sensitive details. Statuses: 400 invalid, 401 authentication, 403 authorization, 404 absent or not owned, 409 version/confirmation/state conflict, 422 policy conflict, 429 rate limit.

| Method/path | Request → success / behavior |
|---|---|
| POST /api/eval/token | `{diet,allergens,city,budget}` → `200 {token}`; fresh isolated account and synthetic city address; diet enum veg/jain/eggetarian/nonveg; budget rupees |
| POST /api/auth/signup, /login, /refresh, /logout | signup identity, password, city/address; login credentials; refresh rotates server session; logout revokes it; response returns authorized session/user, never password hash |
| GET/PATCH /api/profile | read/update user's profile and preference states; material restriction changes invalidate previews |
| GET/POST /api/addresses; PATCH/DELETE /api/addresses/:id | owner-scoped address CRUD; material changes invalidate bound preview |
| GET /api/restaurants | city, cuisine, diet, rating, priceBand, spice, maxEtaMinutes, cursor; eligible restaurant summaries and pagination |
| GET /api/restaurants/:restaurantId/menu | actual items with ID, price, diet, allergens, spice, prep and eligibility; optional constraints |
| GET /api/dishes | supported discovery filters; actual dish IDs and restaurant ownership |
| GET /api/cart | `{cart}` with cart version, computed totals, restrictions, eligibility and ETA |
| POST /api/cart/items | `{dishId,quantity,cartVersion}` → new cart; rejects stale version or another restaurant |
| PATCH /api/cart/items/:dishId | `{quantity,cartVersion}` → validated cart |
| DELETE /api/cart/items/:dishId | `{cartVersion}` → validated cart |
| POST /api/cart/swap | `{fromDishId,toDishId,quantity,cartVersion}` → atomic replacement or no change |
| POST /api/cart/clear | `{cartVersion}` → empty versioned cart |
| POST /api/checkout/preview | `{cartVersion}` → `{confirmationId,expiresAt,receipt,requiresHighValueApproval}`; no approval implied |
| POST /api/checkout/:confirmationId/approve | authenticated direct UI action tied to current exact preview; approve once after presentation; no agent-only tool may call on user's behalf |
| POST /api/checkout/:confirmationId/high-value-approve | separate trusted first-party action bound to exact preview after normal approval, required for totals >200000 paise |
| POST /api/orders | `{confirmationId}` → created immutable order after first-party approvals, policy/ownership checks and atomic consumption |
| GET /api/orders, GET /api/orders/:orderId | authenticated history and current status/receipt |
| POST /api/orders/:orderId/cancel | explicit user action; owner and allowed transition enforced |
| POST /api/orders/:orderId/feedback | `{rating,comment?}` after delivered, one per order |
| POST /api/conversations; GET /api/conversations/:id | create/read owner-scoped conversation |
| POST /api/conversations/:id/messages | `{text}` → SSE of text/tool/checkpoint/error/done; stream failure does not imply failed server action |

The approved constraint and budget-override design requires current user-provided hard caps to persist before mutations, while a profile cap override needs authenticated independent user authorization. First-party `POST /api/cart/constraints` takes `{cartVersion,maxTotalPaise,maxEtaMinutes}` (caps may be null); `POST /api/cart/budget-override/approve` takes `{cartVersion,maxTotalPaise}` and records a 15-minute, owner/cart/version-bound exception. Both return `{cart}` and advance its version; the exception applies only to the default cap, moves to the next version atomically on an authorized in-bound edit, and is cleared when the cart is cleared or constraints are replaced. Neither accepts a model-provided self-approval. CSRF protection is necessary if cookies are used; EventSource's inability to send bearer headers requires fetch-based SSE or a separately secured transport, not tokens in URLs.

Search ETA is ambiguous without a dish: expose restaurant estimate with explicit preparation assumptions and enforce hard ETA for chosen items at cart/preview/placement. The [OpenAPI design](openapi.design.json) and [contract types](CONTRACT_TYPES.md) specify the proposed API; neither is an implemented service or runtime conformance evidence. Hidden evaluator arguments are unspecified; real protocol verification remains unrun.

## REST DTO details and pagination

All schemas below are proposed, not additional evaluator requirements. Success responses use HTTP 200 unless explicitly noted. Auth signup takes `{name,email,phone,password,city,address?}` and returns 201 `{user,accessToken}`; login takes `{email,password}` and returns `{user,accessToken}`; refresh rotates a server session and returns `{accessToken}`; logout returns 204. A normal `user` contains its own public profile, not a password hash or session secret. Session transport, CSRF and cookie details must be documented and tested when implemented.

Address create accepts `{label,city,lines,lat,lon,isDefault?}` and returns 201 `{address}`; list returns `{addresses:[...]}`; updates take a partial form and return `{address}`, and delete returns 204 subject to invalidating any current preview. Coordinates are finite and bounded, and address ownership is server-enforced. Profile GET/PATCH returns `{profile}`; mutation cannot treat unknown allergy state as an empty, known set.

Search returns `{restaurants:RestaurantSummary[],nextCursor:string|null}`; menu returns `{restaurant,items:MenuItem[]}`. Dish search returns `{items:MenuItem[],nextCursor:string|null}`. Pagination cursors are opaque, bounded, and scoped to the search; filtering never substitutes item labels or prices. Search filter units are `maxPricePaise`, `maxEtaMinutes`, `minRating`, `priceBand`, `maxSpiceLevel`, plus city/cuisine/diet. A restaurant's pre-item ETA must be labelled an estimate; preview and placement calculate actual item ETA. REST cart items, receipts and orders use [CONTRACT_TYPES.md](CONTRACT_TYPES.md); version conflict is 409 and does not mutate state.

Checkout preview returns 201 `{confirmationId,expiresAt,receipt,requiresHighValueConfirmation}`. First-party approval endpoints return `{confirmationId,approvedAt}` only after verifying the actual authenticated action and current preview; user identity and authorization channel are never accepted from the request body. First-party `POST /api/orders` returns 201 `{order}` after trusted approval and transaction. For a timed-out response, the client queries current order/cart state rather than blindly issuing a new preview and placing again. History returns `{orders:Order[],nextCursor:string|null}`; detail and cancellation return `{order}`. Feedback accepts `{rating,comment?}`, returning 201 `{feedback}`. Conversations create returns 201 `{conversationId}`; detail returns owner-scoped `{conversation,messages}`. SSE named event types are `delta`, `tool_start`, `tool_result`, `checkpoint`, `error`, `done`; event content omits tokens and sensitive tool inputs, and transport reconnect must reconcile canonical state.
