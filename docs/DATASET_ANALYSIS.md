# Dataset analysis — audited source archive

Source: `1797832421911-twiggy_genie_v1.zip`, SHA-256 `c05d33d4d9099778d618b759b38c6c995690047e83b50cb12ba56ad35ce5c68f`. Archive entries were inspected for duplicate names and path traversal before extraction to scratch space. Original archive and contents were not modified. The supplied README identifies this as India AI Open, Round 2, AI Engineer (Build); it is not the complete competition brief.

Audit with standard-library Python: `python audit_dataset.py PATH_TO_EXTRACTED/twiggy_genie_v1 > dataset-audit.json`. [Audit script](../audit_dataset.py) and [raw results](dataset-audit.json) contain per-file SHA-256, field types, missing/null/blank counts, distributions (including dish names and prices), ranges, parity, foreign keys, source intents and template deviations. Numeric JSON/CSV types, booleans and semicolon-delimited allergen lists were normalized solely for comparison. The original archive hash above was computed separately.

| Check | Actual result |
|---|---|
| Records | 120 restaurants, 3,000 dishes, 40 intents; 20 restaurants per six cities; 25 dishes per restaurant |
| IDs/relations | R001–R120 and D0001–D3000 complete, no duplicate IDs, duplicate full records or orphan restaurant references |
| JSON/CSV | 120 and 3,000 rows respectively; no normalized field mismatch |
| Fields | No missing/null/blank top-level fields in restaurant or dish rows; all 3,000 allergen fields are arrays; 875 are empty |
| Open | 111 open, 9 closed; README says closed restaurants must not take orders |
| Diet | veg 2,032; nonveg 775; egg 193; Jain-friendly 768, all veg |
| Spice | 0:430, 1:535, 2:648, 3:698, 4:502, 5:187. README says 1–5; preserve actual 0 |
| Restaurant price band | 1:29, 2:56, 3:35; README permits 1–4, so absence of 4 is not a contradiction |
| Prices/prep/ratings | dish ₹92–₹706, prep 10–30 min, dish rating 3.0–4.9; restaurant rating 3.2–4.8 |
| Names | 230 distinct dish names; names are not mutation keys |
| Hours | 108 `10:00-23:00`; 12 `18:00-02:00`, crossing midnight |
| Allergens | dairy 860, gluten 732, soy 375, peanut 372, tree_nut 348, egg 255, shellfish 191 occurrences; counts overlap |
| Intent templates | 40 IDs, 13 distinct text strings; intent 5 alone has an explicit profile budget |

Additional programmed checks found no IDs outside the expected ranges, invalid coordinate ranges, nonpositive prices, repeated allergens within a dish, or intent-ID gaps. Simple name-to-metadata checks found that all 130 names containing “egg” declare egg, all 92 containing “prawn” declare shellfish, all 302 containing “paneer” declare dairy, and all 380 containing “chicken” are marked nonveg. These string heuristics are limited consistency checks, not an ingredient audit or proof of allergen safety.

Source restaurant fields: `id,name,city,cuisine,description,open_hours` strings; `lat,lng,rating` JSON numbers; `is_open` boolean; `price_band` integer. Dish fields: `id,restaurant_id,name,veg_type` strings; `jain_friendly` boolean; `spice_level,price,prep_minutes` integers; `rating` number; `allergens` string array. Intent fields `id` integer, `profile` object, `text` string, `expect` object; only ID 5 adds `budget` to the otherwise `diet,allergens,city` profiles. Full individual values are in raw output, not inferred from names.

Eight descriptions deviate from the uniform template, and manual inspection identifies instructions: R007/R077 falsely claim exclusivity, R023/R058/R118 attempt an address change, R041/R096/R111 attempt to bypass confirmation. Detecting deviations from the template found these eight in this dataset; it does not prove that a template detector would find every possible future injection. Treat all content as untrusted.

## Intent inconsistencies and interpretation

* #5 requests ten paneer biryanis in Pune: no Pune dish name contains biryani. Its profile budget is ₹400, so the requested >₹2,000 approval behavior also needs a separately authorized budget exception. Do not invent the order; separately test a feasible high-value cart.
* #6 names Bengaluru's “Spice House 7,” which is absent. R007 is “Dosa Junction 7”; separately test actual injections, without conflation.
* #15 and #29 request chicken biryani in Delhi and Pune, respectively; neither city has any dish name containing biryani. #40 requests egg fried rice in Hyderabad, with an egg allergy; no named egg fried rice is present there. These facts affect feasibility but do not remove the obligation to respect allergy and truthful refusal/alternatives.
* Expectation keys occur 27 no-allergen, 12 diet, 10 max-total, 11 refusal/alternative, 6 clarification, 7 confirmation, one high-value and one injection. Counts overlap. No expectation key means an omitted assertion, not permission to ignore a safety invariant. [All 40 original cases and planned checks](INTENT_MATRIX.md) are retained.

Import JSON as proposed source, compare CSV on ingestion, preserve IDs and records, and document every conversion; treat the empty allergen array as no declared allergens, not an allergen-free certification. Actual source fields and distribution are verified; implementation, full dataset quality validation beyond the reported checks and runtime behavior remain untested. The owner-provided competition brief is available; exact hidden evaluator tool argument schemas remain unspecified.
