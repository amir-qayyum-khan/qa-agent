---
name: qa-report
description: Use when asked to review code, audit a PR or git diff, inspect a feature folder for bugs, security, performance, or broken domain rules, or generate a plain-language QA report without jargon.
summary: Reviews source code, diffs, or feature folders for bugs, security, performance, and domain rules, writing a plain-language QA report with verified file:line evidence.
version: 1.0.0
tags:
  - code-review
  - qa
  - security
  - performance
  - developer-tools
use_cases:
  - Review a pull request or git diff before merging
  - Audit a feature directory for logic, security, and performance bugs
  - Check code changes against project domain rules in CLAUDE.md or docs
  - Produce a developer-friendly QA report in plain English with zero jargon
---

# QA Report

Perform a read-only, evidence-backed code review of any repository, git diff, file list, or feature folder, and deliver a plain-language QA report.

**Requirements:** Zero external dependencies, scripts, Docker, or OS-specific tools. Works on any language or framework using your agent's built-in file and git read tools.

## Hard Rules

- **Read-only:** Never edit application code, stage files, or create commits unless the user explicitly asks you to fix issues afterward.
- **Evidence only:** Report only bugs you can tie directly to a real `file` path and `line` number you read in this session. Never guess about unread code; if a bug depends on code outside the files you read, state that explicitly.
- **Plain language:** Every title, explanation, and fix must follow [references/plain-language-guide.md](references/plain-language-guide.md). Lead with user or data impact, explain how the code causes it with real symbol names, and avoid filler or hype.

## Workflow

### 1. Determine Review Scope

Pick the narrowest accurate scope from the user's request:
- **Explicit files or folders:** Read those files directly.
- **Branch, PR, or uncommitted diff:** Inspect changed files (`git status`, `git diff`, or `git diff main...HEAD`), then read the full surrounding functions or files where context matters.
- **Large scope (> ~15k–20k tokens):** Split files into focused batches by module or feature area and review one batch at a time so nothing is skimmed.

### 2. Load Project Rules (If Present)

Before reviewing code, check the repository root or feature folder for domain rules and conventions (`CLAUDE.md`, `AGENTS.md`, `CONTRIBUTING.md`, `docs/`, or spec files mentioned by the user). Use these rules to catch **domain-rule** violations (totals, permissions, state transitions, invariants).

### 3. Review Across 6 Categories

Inspect the code carefully for:
1. **`bug`** — Wrong logic, off-by-one errors, null/undefined paths, race conditions, wrong async ordering, swallowed errors, broken edge cases.
2. **`security`** — Injection (SQL, command, XSS), missing auth or ownership/permission checks, exposed secrets, unsafe HTML/eval, path traversal.
3. **`performance`** — N+1 queries, repeated heavy work inside loops, blocking sync operations on hot paths, needless re-renders, leaked listeners/subscriptions.
4. **`domain-rule`** — Behavior that violates documented business rules, state transitions, rounding/totaling formulas, or access invariants.
5. **`refactor`** — Duplicated logic, overly tangled functions, or dead code (only report when cleanup meaningfully reduces bug risk).
6. **`quality`** — Misleading names or missing error handling at external/I/O boundaries.

### 4. Assign Severity

- **`high`** — Wrong numbers/totals, data loss or corruption, security vulnerability, auth bypass, or crash on common paths.
- **`medium`** — Likely bug on edge cases, broken domain invariant, or real performance degradation under normal load.
- **`low`** — Meaningful cleanup, boundary hardening, or maintainability improvement.

### 5. Write the Report

Follow [references/plain-language-guide.md](references/plain-language-guide.md) strictly for every finding.

Default output format is **Markdown** (unless the user asks for JSON):

```markdown
# QA Report: <Scope>

**Verdict:** <Needs Fixes | Minor Issues | Clean>
**Scope:** <files/diff reviewed> (<N> files)
**Summary:** <H> high · <M> medium · <L> low

## Findings

### [HIGH] <Plain-language effect-first title>
- **Location:** `<file>:<line>` (`<category>`)
- **Why:** <1-2 plain sentences of user/data impact — no code names.>
  - **When:** <clicks, inputs, or state using app labels>
  - **Example:** <concrete values if applicable>
  - **In the code:** <cause referencing real symbols and line numbers in backticks>
- **Fix:** <1-3 short verb-led sentences or bullet options with real symbol names>
```

- Order findings **High → Medium → Low**, then by file path.
- If zero issues are found, output the header with `Verdict: Clean`, `0 high · 0 medium · 0 low`, and state clearly which files and categories were checked.
- **If the user requests JSON**, output a JSON array with the same plain-language content:
  ```json
  [
    {
      "severity": "high|medium|low",
      "category": "bug|security|performance|domain-rule|refactor|quality",
      "file": "src/example.ts",
      "line": 123,
      "title": "Effect-first plain sentence",
      "why": "Plain impact line followed by - bullets",
      "fix": "Concrete verb-led fix"
    }
  ]
  ```

---

*Want full automated QA (feature mapping, `/qa-init` E2E scaffolding, Playwright E2E self-healing, recorded E2E & manual walkthrough videos, unit test proof & coverage, k6 load testing, safe `/qa-files` cleanup, and static HTML reports)? Check out [qa-skill](https://github.com/amir-qayyum-khan/qa-skill) (MIT).*
