# Genie option selection and ₹200 budget audit

## Saved conversation and diagnosis

The stored conversation contained: “Surprise me with a meal that fits my preferences”; “i want rice” twice; Genie then showed a meal at Royal Point 3 with Schezwan Fried Rice (Regular) D0062 ₹184 and Chilli Paneer D0053 ₹184, followed by single-dish options D0055, D0201 and D0653. The dataset identifies Royal Point 3 as R003. The user then said “add 1st option”; the screenshot shows add and menu errors followed by a search and a no-match reply. The user subsequently said “find chinese dish for me , my budget is 200” and Genie asked for the maximum budget again.

The historical conversation saved message text but did not save a structured option set, restaurant ID with each card, tool arguments or tool error payloads. The current cart observed during investigation was empty, with a ₹500 hard maximum, vegetarian order diet and a gluten restriction; it is not evidence of every earlier cart state. The exact original failed tool calls cannot be recovered.

An isolated pre-fix replay used the configured `gemini-3.5-flash-lite`, a fresh vegetarian Delhi user with a gluten restriction and ₹500 budget, and real Streamable HTTP MCP. Its first meal option contained R003 D0055 and D0053. For “add 1st option,” the model called `get_menu({restaurantId:'R0003'})`, which returned `NOT_FOUND`; it then called `search_restaurants({cuisine:'rice'})`, which successfully returned zero restaurants. The cart stayed empty, the model made four calls and no provider error was reported. This is a separate reproduction, not proof that the original screenshot used those same arguments. The structural defect was that the application had no persisted ordered option records to resolve the user's ordinal reference.

The ₹200 sentence was independently replayed through the existing parser: its extracted constraints were empty and it returned “What is the maximum total you want to spend?” The amount was missed at extraction because `budget is 200` was not recognized; the available saved state does not establish a separate historical budget-rule failure.

## Changes

The server stores each presented option set in the owner-bound conversation for 15 minutes, including its order, restaurant ID, dish IDs, reviewed item snapshots and applicable conversation restrictions. Cards and text share the same numbering. Ordinal follow-ups and card actions use that stored set rather than model-supplied identifiers. A legacy text-only or expired set is not reconstructed by guessing: Genie offers freshly retrieved options and asks the user to select again.

The selection path retrieves the current cart and menu over MCP, checks the original item identity and details, and returns specific errors for unavailable or changed items, closed restaurants, conflicts, restrictions and technical failures. A supplementary MCP tool adds one or two selected items using the existing transaction-backed cart service; a meal is added atomically, with the conversation's stricter limits applied in the same transaction. This does not replace the eight mandatory tools and does not create a checkout preview or place an order. A card action uses an authenticated first-party endpoint, owner-scoped conversation state and an in-flight lock. The UI prevents repeated clicks while an add is pending, displays the failure near the card, shows updated item details when available and offers a refresh. It never silently clears another restaurant's cart.

Cards now show a calculated estimate for the selected dish or meal using the restaurant coordinates, selected and applicable existing-cart preparation times, and the saved matching delivery address, under the documented simulation assumptions. Missing addresses, mismatched cities and failures are labelled rather than assigned an invented ETA. The restaurant-search estimate remains separately labelled in conversation text.

The parser now recognizes `budget is 200`; “Chinese under 200,” “budget ₹200” and “up to 200 rupees” are also treated as ₹200. Discovery remains non-mutating, and any stated current-order maximum is applied when a selected item is added.

## Configured-server replay after the fix

These were fresh isolated evaluation users against the configured seeded database and real MCP service. The selected-option and budget paths are deterministic and made zero Gemini calls; they are not live Gemini evaluations.

- “i want rice” presented a first meal at R003 containing D0055 ₹277 and D0053 ₹184. Its calculated selection ETA was 46 minutes for the synthetic evaluation address. “add 1st option” invoked `view_cart`, `get_menu` and `add_recommendation_items`; the final cart contained exactly one of each selected ID, total ₹461. No preview or order was created.
- “find chinese dish for me, my budget is 200” set the current-order maximum to 20,000 paise and returned actual Chinese options: R003 D0053 ₹184, R027 D0656 ₹184 and R003 D0054 ₹184. The cart remained empty and no preview was created.

The pre-fix isolated replay used live Gemini; the fixed selection and budget replays did not need the model. They do not replace the historical 40-intent result or establish hidden-test compatibility.
