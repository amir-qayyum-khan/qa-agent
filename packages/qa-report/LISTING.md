# Agensi Listing Copy — `qa-report`

> Note: This file is for pasting into `agensi.io/dashboard/submit` and is **excluded** from `dist/qa-report.zip`.

---

## Form Fields (`agensi.io/dashboard/submit`)

- **Display Name (<= 60 chars):** `QA Report — Plain-Language Code Review` *(38 chars)*
- **Price:** `Free` (`$0`)
- **Logo:** `packages/qa-report/logo.png` *(512×512 PNG)*
- **Package ZIP:** `dist/qa-report.zip`
- **Primary Category:** `Testing & Debugging`
- **Secondary Categories:** `Code Quality & Review`, `Security`
- **Tags:** `code-review`, `qa`, `security`, `performance`, `pull-request`, `plain-english`
- **Permissions (Tools Used):** `Read Files`, `Terminal / Shell` *(uncheck `Write Files`, `Browser`, `Network Access`)*

### Summary (1 sentence)
Reviews your diffs, files, or features for bugs, security holes, performance traps, and broken domain rules—and explains every finding in plain language.

### What it does (5 verb-led bullets)
- Inspects git diffs, pull requests, specific files, or whole feature folders in any language
- Checks project docs (`CLAUDE.md`, `AGENTS.md`, specs) to catch broken business and domain rules
- Audits code across six categories: bugs, security, performance, domain rules, refactoring, and quality
- Verifies every finding against an exact `file:line` reference so nothing is guessed or fabricated
- Writes a plain-language QA report that leads with real user impact before diving into code symbols

### Description (Markdown)
Most AI code reviews dump walls of jargon like *"unconditional assignment in sync loop"* without telling you what actually breaks for your users.

**QA Report** audits your changes with strict evidence rules and writes findings developers and product owners can scan in seconds.

#### What You Get
- **Zero setup, zero dependencies:** Pure prompt-based skill—no Docker, Node scripts, or OS-specific tooling required. Works in any language or framework.
- **Evidence-only findings:** Every issue cites a real `file:line` from code actually read. No hand-waving or guessing about unseen files.
- **Plain-language explanations:** Every finding starts with a clear sentence describing what breaks for the user or data, followed by trigger steps, concrete examples, the underlying code cause, and a direct fix.
- **Domain-rule aware:** Automatically reads project conventions (`CLAUDE.md`, `AGENTS.md`, `CONTRIBUTING.md`, or feature specs) to catch business-logic regressions—not just syntax lint.
- **Flexible output:** Clean Markdown report by default (sorted High → Medium → Low), or structured JSON array on request.

#### Example Finding Output
> **### [HIGH] Re-adding items to an emptied promo group wipes the rest of the cart**
> - **Location:** `src/cart/promo.ts:864` (`bug`)
> - **Why:** If you clear a promo group and later add items back to it, the whole cart is replaced by that promo's items, and the order is saved with wrong totals.
>   - **Example:** `(P1) - (P2)` becomes `P1a+P1b`. The other promo, the minus sign, and any hand-picked items are gone.
>   - **When:** You empty the promo group, then on a later Save you add items back to it.
>   - **In the code:** `clearEmptyPromo` turns `()` into `0` but leaves the badge. `reconcileCart` calls `applyPromoItems` with `open=-1`, overwriting `cartItems`, `summary`, and `lineItems` (`L864-870`).
> - **Fix:** Take this path only when `!items.some(isLineItem)`, or keep a placeholder like `(0)` when clearing and insert new items there.

#### Want Full End-to-End Automated QA?
**QA Report** is extracted from **qa-skill** (`amir-qayyum-khan/qa-skill`, MIT open source)—an automated feature QA suite for Claude Code, Cursor, and Antigravity that maps features, scaffolds E2E folders (`/qa-init`), runs lint/SAST/coverage, proves findings with failing unit tests, self-heals Playwright E2E specs, records E2E and captioned manual walkthrough videos, runs k6 load tests, and safely manages generated task files (`/qa-files`).

---

## Reply Draft to Joeri Brons (`joeri.brons@agensi.io`)

> **Subject:** Re: qa-skill on Agensi — shipping `qa-report` first

Hi Joeri,

Thanks for the clear breakdown on packaging, split, and payouts—really helpful.

I've packaged a standalone, zero-dependency free skill from `qa-skill` called **`qa-report`** (our plain-language code & domain-rule reviewer) and am submitting it through `agensi.io/dashboard/submit` now.

It's a clean way to test the marketplace flow first, and depending on how it performs, I'll look at packaging the Playwright self-healing or unit-test proof workflows next.

Best,
Amir
