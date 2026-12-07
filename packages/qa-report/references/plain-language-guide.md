# Plain-Language Finding Guide

Write every finding so a developer understands the impact in seconds. Keep every technical fact, file path, line number, and code symbol exact—only the wording becomes clear and direct.

## Title Rule

- Write one plain sentence describing what goes wrong for the user or the data.
- Lead with the **effect**, never the code construct.
  - Bad: `Unconditional assignment in sync loop`
  - Good: `Re-adding items to an emptied discount group wipes the rest of the cart`

## Writing `why`

1. **Line 1 (Plain impact):** Write 1–2 short sentences with **zero code identifiers**, explaining what the user or data experiences.
2. **2–5 bullet lines (each starting with `- `):**
   - **When:** The clicks, inputs, API call, or state that triggers it, using the app's own labels.
   - **Example (if helpful):** Concrete values, inputs, or formulas showing the broken result.
   - **Scope caveat (if applicable):** Note if behavior depends on code outside the reviewed files.
   - **In the code (last):** Explain how the code causes it, keeping real function names, variables, and line numbers in backticks.
3. **Zero invention:** Keep every condition, number, and caveat you observed in the code. Never add unverified causes or strengthen uncertain claims (`may` stays `may`).

## Writing `fix`

- Write 1–3 short sentences, each starting with an action verb, stating the concrete change to make.
- Keep real function names, variables, and file tokens in backticks.
- If two valid options exist, list both as `- ` bullets.

## Style Bans

- No filler or hype (`critical`, `robust`, `seamless`, `leverage`, `crucial`).
- Do not restate the title inside `why`.
- No empty wrap-up sentences (`This ensures...`, `This prevents...`).
- Prefer active voice with the real actor (`you`, `the user`, `the server`, `` `reconcileCart` ``).

## Before / After Example

**Raw finding:**
- Title: `applyPromoItems overwrites cartItems on empty promo`
- Why: `When a promo group is emptied, clearEmptyPromo turns () into 0 but leaves the badge in the token. If the user adds items to that promo on a later Save, reconcileCart finds no tagged items and calls applyPromoItems with open=-1. That function then replaces the whole cartItems/summary/lineItems with only the promo items (L864-870). For a cart like (P1) - (P2) you get P1a+P1b: the other promo, the operator and any hand-picked items are gone, and the order is saved with wrong totals. The comment's assumption that the whole cart is a single literal only holds when no other line item exists.`
- Fix: `Take this path only when !items.some(isLineItem) (the whole cart is a literal). Otherwise return false and leave the cart alone, or keep a findable placeholder when clearing (for example (0)) and insert at that spot.`

**Plain-language rewrite:**
- **Title:** Re-adding items to an emptied promo group wipes the rest of the cart
- **Why:**
  If you clear a promo group and later add items back to it, the whole cart is replaced by that promo's items, and the order is saved with wrong totals.
  - **Example:** `(P1) - (P2)` becomes `P1a+P1b`. The other promo, the minus sign, and any hand-picked items are gone.
  - **When:** You empty the promo group, then on a later Save you add items back to it.
  - **In the code:** `clearEmptyPromo` turns `()` into `0` but leaves the badge. `reconcileCart` then finds no tagged items and calls `applyPromoItems` with `open=-1`, which overwrites `cartItems`, `summary`, and `lineItems` (`L864-870`).
  - **Assumption check:** The code comment assumes the cart holds only that literal, which holds only when there is no other line item.
- **Fix:**
  Take this path only when `!items.some(isLineItem)`, meaning the cart holds only the literal. Otherwise either:
  - return `false` and leave the cart alone, or
  - keep a findable placeholder such as `(0)` when clearing, and insert the new items there.
