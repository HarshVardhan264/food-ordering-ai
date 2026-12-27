# Pending restaurant search: investigation and regression

The saved conversation records the question “Royal Point 3 does not serve jeera rice. Would you like to search for a different restaurant that offers jeera rice?”, the reply “yeah sure”, and a repeated question proposing North Indian restaurants. The stored messages do not contain the original tool arguments or tool results, so the precise arguments in that historical exchange cannot be recovered. The saved cart contained an item from Royal Point 3 and a ₹300 current-order maximum. Personal information and credentials are omitted here.

## Separate pre-fix reproduction

An isolated reproduction with a fresh user, Delhi, vegetarian profile, gluten restriction, ₹300 order limit and the corresponding Royal Point 3 cart used the live configured Gemini model and real MCP tools. The planner called `tighten_order_constraints` with `maxTotalPaise: 30000`, then `search_restaurants` with cuisine `Indian` and the same maximum, receiving no matches. A search with unsupported argument `dishName: jeera rice` returned `TOOL_ERROR`. A subsequent search for `North Indian` returned restaurants, but did not establish that they served jeera rice. The response asked which restaurant to explore. The cart was not changed in this reproduction. These are reproduction results, not a reconstruction of the missing historical arguments.

The agent had no explicit handling for agreement to this pending search; it left the decision to the model, which could use an unsupported search argument, add an unrequested cuisine filter, or repeat a question without checking menus.

## Fix and observed result

The pending-question handler resolves affirmative, negative and ambiguous replies before model planning. An affirmative triggers a read-only, bounded search in the selected city, checks actual menus for the named dish and applies the saved diet, allergens and applicable order budget. It does not add items, preview, replace the cart or place an order. A negative declines the search; an ambiguous reply asks one focused question. Search and menu errors remain distinguishable from a successful no-match result. Existing cart conflicts are shown on choices; agreeing to review a cart is not permission to replace it. The result set retains the requested dish and excluded restaurant when refreshed.

A configured-server post-fix replay, with a fresh evaluation user and synthetic Delhi delivery location, returned Tadka Express 33 / D0805 at ₹231 (30 minutes), Sweet Kitchen 81 / D2013 at ₹272 (33 minutes), and Spice Junction 105 / D2608 at ₹228 (48 minutes). Estimates depend on the synthetic location. All were marked as conflicting with the existing Royal Point 3 cart, which remained unchanged. The deterministic handler made no Gemini calls. A separate real-MCP regression verifies the city search arguments have no cuisine filter; a controlled fixture also verifies a match from another cuisine. Catalogue IDs and records were not modified.

The handler recognizes the documented question forms, rather than claiming to resolve every possible free-form question. Menus with errors or searches exceeding the bounded restaurant set are reported as incomplete rather than asserted to be exhaustive.

## Verification

Verification: `npm test` passed 7 web and 146 server tests using the local MongoDB test binary; `npm run typecheck` and `npm run lint` passed, and all 13 connected Playwright tests passed against an isolated local MongoDB replica set. The suite includes controlled evaluation-runner tests; their printed scenario outcomes are not live Gemini evaluation results.
