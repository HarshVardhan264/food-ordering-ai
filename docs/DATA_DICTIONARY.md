# Data dictionary — provisional

See [database schema](DATABASE_SCHEMA.md) for proposed collection fields, optionality and indexes. The exact source catalogue fields and audited source types are listed in [dataset analysis](DATASET_ANALYSIS.md); no unverified fields should be added to the import mapping.

| Term | Type / meaning | Rule |
|---|---|---|
| `sourceId` | string | Original catalogue identifier, preserved verbatim |
| `ownerId` | ObjectId | Server-derived user reference; required for private records |
| `version` | nonnegative integer | Increment on material change; stale write fails |
| `pricePaise`, `budgetPaise` | integer | Nonnegative; server-derived; 100 paise per rupee |
| diet | veg, jain, eggetarian, nonveg or unknown | Jain also requires declared Jain flag; saved and current constraints intersect |
| allergyStatus | unknown or known | Known empty list differs from unknown; do not infer certification |
| `ConstraintSet` | structured object | Restriction provenance, current hard cap and ETA, profile rules; no silent weakening |
| `Receipt` | immutable embedded object | Exact items, quantities, paise, address, ETA and constraints at preview/order |
| `expiresAt` | UTC date | Authorization checks compare current time directly; TTL is only garbage collection |
| `confirmationId` | opaque string in API, internal reference in DB | Owner-bound, one-use, non-guessable, bound to current state |
| status | PLACED, ACCEPTED, PREPARING, OUT_FOR_DELIVERY, DELIVERED, CANCELLED | Proposed legal transitions in delivery plan |

Map restaurant `id` to `sourceId`, `lng` to longitude and preserve all other source fields without renaming away their semantics. Map dish `id` to `sourceId`, `restaurant_id` to the restaurant's source ID, and integer rupee `price` to `pricePaise = price * 100`; preserve all other source fields. Record source provenance and reject duplicate IDs, malformed types and orphans before committing an import. Preserve spice zero. Alias table and invalid-field handling need final approval; unknown allergy labels fail closed or require clarification. Retain the unmodified originals for reproducibility.
