# Genie conversation and budget audit — 2026-12-27

The original stored messages and the supplied screenshots were examined. Stored conversation messages contain text and sequence numbers, but not tool arguments, tool results, or historical cart versions. The screenshot's failed `search_restaurants` call therefore cannot be diagnosed to a particular argument or provider error. The current cart observed after the conversation had a ₹500 hard maximum, vegetarian order diet, a gluten restriction and no items; this is current state, not proof of its state at the earlier failed call. No credentials, addresses, personal identifiers or confirmation IDs are included here.

The saved conversation leading to the budget exchange was:

1. User: “Show me vegetarian dishes for dinner.”
2. Genie: “Please review the exact preview and confirm if you want to proceed.”
3. User: “and vegetable dish with this jeera rice”
4. Genie: “Which restaurant would you like to order the jeera rice and vegetable dish from?”
5. User: “give options”
6. Genie repeated the restaurant question.
7. User: “i have craving for chinese , street food .”
8. Genie: “I could not complete that request safely. Please try again.”
9. User: “tell me about yourself”
10. Genie offered to list Chinese restaurants and named Royal Point 3, Sweet House 27, Dosa Junction 51 and Coastal Corner 75.
11. User: “can you tell me which dishes are high in protein”
12. Genie asked about vegetarian preferences and cuisine.
13. User: “tell me vegetarian high protein options”
14. Genie asked whether to search another restaurant or adjust the budget.
15. User: “yah sure budget upt 500”
16. Genie: “What is the maximum total you want to spend?”
17. User: “500”
18. Genie gave a vague price-or-restrictions answer; the screenshot showed two completed constraint-tool calls.

The historical tool payloads are not recoverable from the stored messages.

## Before the fix: isolated live Gemini reproductions

The following used fresh Delhi evaluation users and the configured `gemini-3.5-flash-lite` planner, through the real Streamable HTTP MCP server. They are separate reproductions, not the original user's session.

- With vegetarian diet, no allergens and a ₹500 default budget, “Show me vegetarian dishes for dinner.” led to `tighten_order_constraints({diet:'veg'})`, `search_restaurants({diet:'veg'})` returning 18 restaurants, `get_menu({restaurantId:'R033'})`, `add_to_cart({dishId:'D0804',quantity:1})` and `preview_order({})`. The resulting cart had one Chole Bhature (D0804), ₹231, and a preview. No order was placed. The planner prompt said an explicit order should be previewed, but the graph did not enforce a browsing-versus-ordering boundary.
- With a synthetic R009 cart containing one Jeera Rice (D0201), ₹341, a synthetic history matching the restaurant-choice question, and “give options,” the planner searched with `{}`, loaded R009, and called `add_to_cart({dishId:'D0201',quantity:1})`. The cart total became ₹682 and the graph returned its generic failure. This independently reproduced an unintended mutation; it does not establish the original screenshot's missing error code.
- The later live “Chinese, street food” reproduction reached `search_restaurants({cuisine:'Chinese'})`, returning four matches, and `get_menu({restaurantId:'R003'})`; that menu had zero eligible items with the conflicting R009 cart. The development server restarted during the run, causing a local connection refusal. The partial run cannot identify the original screenshot's cause or establish a Gemini provider failure. The original graph did allow repeated searches until its 12-step limit and had no duplicate-search guard.

The budget parser did not recognize `upt` or a number-only answer in context. The MCP constraint tool only tightened limits; it could not itself raise a previous hard maximum. It also performed a write even if the requested restrictions were already in effect. Those code facts explain the redundant parsing/update risks, but they do not reconstruct the historical calls that were not stored.

## After the fix: configured catalogue, deterministic discovery

These checks used fresh isolated Delhi evaluation users, real MongoDB records and real MCP calls. The model was configured as `gemini-3.5-flash-lite`, but the new discovery path is deterministic and made **zero provider calls**. These are connected application checks, not new live Gemini evaluation scores.

- Vegetarian dinner, peanut allergy, ₹1,000 profile: `view_cart({})`, `search_restaurants({})` returned 18 restaurants, followed by menus for the first 12. A real meal suggestion was Schezwan Fried Rice D0055 ₹277 plus Veg Manchurian D0051 ₹231 at R003, total ₹508. The empty cart remained empty and no preview was created. Search ETA is labelled as a restaurant-level estimate; a meal-specific ETA is not claimed.
- Synthetic restaurant-choice history with one R009 Jeera Rice D0201 in the cart: “give options” returned an R009 meal, including Jeera Rice D0201 ₹341 and Chole Bhature D0202 ₹272, total ₹613. It stated that adding both to the existing cart would total ₹954, labelled other-restaurant alternatives and asked about reviewing the cart. The original cart stayed at one D0201 and ₹341; no preview was created.
- “I have craving for Chinese, street food.” with both empty and R009 carts: exactly two searches used `{cuisine:'Chinese'}` and `{cuisine:'Street Food'}`, each returning four restaurants. The response included R003 Veg Manchurian D0051 ₹231 and R021 Pav Bhaji D0504 ₹115. The populated cart remained one D0201 at ₹341, and the empty cart remained empty. No preview was created. Other-restaurant choices were labelled and the existing cart was not replaced.
- Synthetic replay of the saved high-protein/budget question, vegetarian diet, gluten restriction and ₹1,000 default: “yah sure budget upt 500” set the current-order maximum to 50,000 paise, returned catalogue options, and left the cart empty without a preview. The catalogue contains no protein values, so the reply explicitly said it could not verify high-protein claims.
- Synthetic explicit increase: a ₹300 existing hard maximum, ₹400 saved default and peanut allergy were followed by an authenticated affirmative “yah sure budget upt 500” after a budget-adjustment question. The cart's hard maximum became ₹500 and a version-bound temporary override was recorded; the saved default remained ₹400, the peanut restriction remained, and the cart remained empty. One real suggestion was R003 D0055 ₹277 plus D0053 ₹184, total ₹461. R009 D0205 at ₹409 was eligible while the valid override applied. No preview or order was created.

## Implementation and limits

Discovery uses real typed MCP search and menu responses, applies the saved and conversation restrictions, and does not add items or create a preview. At the time of this investigation it checked at most 12 restaurants and disclosed partial coverage; the later light-dinner update checks up to 50 for combos (see LIGHT_DINNER_COMBO_AUDIT.md). Restaurant alternatives from outside the current cart are labelled and require the user to review the cart before switching. The backend blocks cart mutations without an ordering instruction or an explicit affirmative response to a relevant question. Duplicate identical planner searches and restriction updates are bounded; failed updates and search errors get technical retry messages.

The conversation can now render validated dish and meal cards with original IDs, prices, dietary labels, declared allergens and spice levels. Each dish links to and focuses its exact record on the restaurant menu. Base-food searches retain distinct matching dish records, pair only items from one restaurant within the active total, and disclose when an accompaniment cannot be verified. A broad “yes” after multiple suggestions asks which choice the user means. A less-spicy follow-up compares recorded spice levels when one reference dish is identifiable; otherwise it asks which dish to compare. Images are labelled illustrations.

A separate live Gemini smoke test after these changes used `gemini-3.5-flash-lite` and a fresh vegetarian Bengaluru evaluation user. “Please order one Mysore Masala Dosa” produced four model calls and real MCP calls to search, retrieve R001's menu, add D0001 once, and create a ₹343 preview. No order was placed or approved. No provider error was reported; token usage and cost for this smoke test were not captured. This is one live test, not a replacement for the historical 40-intent evaluation or the required broader live evaluation.

Budget replies support `upt`, `up to`, `max`, rupee amounts and a bare number after a budget question. The authenticated conversation handles explicitly approved hard-limit increases and cart-bound exceptions; saved preferences remain unchanged. The MCP `tighten_order_constraints` tool remains unable to relax a hard maximum and returns an unchanged cart for an identical update. An actual approved override is checked for owner, cart version, expiry and revocation in catalogue eligibility and checkout. Fees in the current simulator are zero. Discovery cannot verify item-specific ETA for a newly stated ETA limit and therefore asks the user to review their address or retry instead of claiming compliance. Protein content and cross-contact are not in the dataset.
