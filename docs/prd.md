# QA Agent — PRD

## Why
QA today is manual and inconsistent. We want one command that tests a feature end to end — code, behaviour, load — and hands the author a report they can act on, at a token cost low enough to run often.

## Who
- **Runner:** any developer, on demand, on their own machine (`/qa <feature>`).
- **Reader:** the author/developer of the feature (from git history) — gets the report to review and fix.

## What it does
1. **Learns the project** — reads the graphify graph (`graphify-out/`), git history, CLAUDE.md, and its own notes from earlier runs. Refreshes the graph when it is older than the last commit.
2. **Understands one feature** — e.g. `checkout`, `billing`, `auth`: finds its components, endpoints, models, existing tests and catalog file.
3. **Test cases** — reads cases the developer supplies (file or pasted), merges them with existing catalog cases, then adds its own (edge cases, domain rules from the project's `rulesFiles`). Stored in `e2e/catalog/<feature>.md` in the existing format.
4. **Runs the checks** (responsibilities list):
   | Responsibility | How |
   |---|---|
   | Code quality & optimisation | ESLint, ruff, bandit, semgrep on the feature's files + AI review |
   | Refactoring opportunities | AI review of the feature's files |
   | Automated tests | Existing Karma/Django tests for the feature + new Playwright specs |
   | Load & performance | k6 against the feature's endpoints (local/stage only) |
   | Manual testing | Playwright exploratory pass with screenshots + a human checklist for what can't be automated |
   | Weaknesses & potential issues | AI review + tool findings, ranked |
5. **Report** — multi-page HTML with screenshots, addressed to the author.
6. **Remembers** — writes what it learned about the feature (map, flaky spots, known bugs) so the next run is faster and cheaper.

## Success
- One command produces a report for a feature with no manual steps beyond starting the app.
- A typical feature run costs noticeably less than doing the same review in a plain chat session (measured from headroom `/stats` before/after, shown in the report).
- Generated specs pass or are clearly marked as failing because of an app bug, not a broken spec.

## Non-goals
- CI / per-PR runs (on demand only, decided).
- Auto-fixing app code, committing, or opening PRs.
- Posting to Jira/Slack (report is a file; sharing is the developer's call).
- Cross-browser and visual-regression baselines.

## Anti-goals (failure even if it "works")
- Reading the whole repo on each run (token blow-up).
- Committing flaky specs.
- Load testing production, or hammering shared stage users.
- Touching data outside the seeded e2e workspaces/orgs.
