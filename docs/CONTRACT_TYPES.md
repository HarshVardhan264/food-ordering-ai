# Shared contract types and examples — design baseline

These TypeScript-like definitions specify proposed Zod schemas; they are documentation, not executable application code. `?` means optional, `| null` means explicitly nullable. REST and MCP reuse the domain objects but may wrap them differently. Exact evaluator tool argument names beyond the confirmation-ID concept are **not supplied** by the brief. Owner-approved bounds and policies are in [owner decisions](DECISIONS_AND_BLOCKERS.md).

```ts
type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';
type Allergen = 'dairy' | 'gluten' | 'soy' | 'peanut' | 'tree_nut' | 'egg' | 'shellfish';
type RestaurantId = string; // preserved source id; validate actual catalogue existence
type DishId = string;       // preserved source id; validate actual catalogue existence
type OpaqueId = string;      // nonempty, server generated, not a user identity
type IsoDate = string;       // ISO-8601 UTC timestamp
type Version = number;       // integer >= 0
type Quantity = number;      // integer 1..99, owner-approved
type Paise = number;         // safe integer >= 0
type Status = 'PLACED'|'ACCEPTED'|'PREPARING'|'OUT_FOR_DELIVERY'|'DELIVERED'|'CANCELLED';
type SearchInput = {city?:string; cuisine?:string; diet?:Diet; maxPricePaise?:Paise;
  maxEtaMinutes?:number; minRating?:number; priceBand?:number;
  maxSpiceLevel?:number; cursor?:string};
type RestaurantSummary = {restaurantId:RestaurantId; name:string; city:string;
  cuisine:string; rating:number; isOpen:boolean; priceBand:number;
  estimatedEtaMinutes:number|null};
type MenuItem = {dishId:DishId; restaurantId:RestaurantId; name:string;
  vegType:'veg'|'egg'|'nonveg'; jainFriendly:boolean; spiceLevel:number;
  allergens:Allergen[]; pricePaise:Paise; prepMinutes:number; rating:number;
  eligible:boolean; reasons:string[]};
type SearchResult = {restaurants:RestaurantSummary[]; nextCursor:string|null};
type AddressSnapshot = {label:string; city:string; lines:string[]; lat:number; lon:number};
type ConstraintSet = {diet:Diet|null; allergens:Allergen[]; allergyStatus:'unknown'|'known';
  maxTotalPaise:Paise|null; maxEtaMinutes:number|null; profileBudgetPaise:Paise|null};
type CartItem = {dishId:DishId; name:string; quantity:Quantity; unitPricePaise:Paise;
  lineTotalPaise:Paise; declaredAllergens:Allergen[]};
type Cart = {version:Version; restaurantId:RestaurantId|null; items:CartItem[];
  address:AddressSnapshot|null; constraints:ConstraintSet; subtotalPaise:Paise;
  feesPaise:Paise; totalPaise:Paise; etaMinutes:number|null};
type Receipt = {restaurantId:RestaurantId; restaurantName:string; items:CartItem[];
  address:AddressSnapshot; constraints:ConstraintSet; subtotalPaise:Paise;
  feesPaise:Paise; totalPaise:Paise; etaMinutes:number};
type Order = {orderId:OpaqueId; status:Status; receipt:Receipt; createdAt:IsoDate;
  updatedAt:IsoDate};
type DomainError = {code:string; message:string; requestId:string;
  details?:Record<string,unknown>};
```

Validation: rating is finite within 0..5; ETA is nonnegative whole minutes; latitude -90..90 and longitude -180..180; spice level 0..5 (source includes zero). Prices are integer paise, except the authoritative eval request's `budget`, a rupee value. Profile `allergens` accepts recognized aliases normalized to canonical values; unsupported labels cannot silently disappear. Empty and unknown allergy state remain distinct. Current-request constraints require provenance and server-owned persistence; the abbreviated `ConstraintSet` is the wire view, with persistence details in the database design.

REST eval request **specified by the brief**:

```json
{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}
```

Success shape: `{"token":"..."}`. Every valid request creates a fresh isolated user and its bearer must work on `/mcp`. No additional mandatory field or judge-only credential is introduced. No further valid-city restrictions are stated by the brief; a city without catalogue matches should not silently fail account creation. Explicit budget value is not replaced by an evaluation default.

Proposed MCP calls after normal Streamable HTTP initialization and discovery (illustrative IDs are real source ID formats, not claims that this profile may order the items):

```json
{"name":"get_menu","arguments":{"restaurantId":"R001"}}
{"name":"add_to_cart","arguments":{"dishId":"D0001","quantity":1}}
{"name":"view_cart","arguments":{}}
{"name":"preview_order","arguments":{}}
{"name":"place_order","arguments":{"confirmationId":"<returned-preview-id>"}}
```

Calls above are logical tool-call bodies, not complete JSON-RPC envelopes. A new preview is not consent. Mock/example text is not protocol or test evidence. `place_order` is atomic and one-use; a stale, wrong-owner, expired or consumed preview fails. First-party Genie has additional trusted approval state; external-client human consent is outside what its bearer, preview ID and supplementary high-value acknowledgement can prove.

For an external preview over ₹2,000, a separate supplementary tool call uses `{"name":"acknowledge_high_value","arguments":{"confirmationId":"<returned-preview-id>"}}` and returns `{confirmationId,acknowledgedAt}`. The server requires that state before `place_order`; it remains a client assertion, not proof of human consent. Ordinary orders do not invoke it.
