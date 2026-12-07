# QA Agent — Report UI

Static HTML, no server, opens from disk; works offline and in dark mode. One folder per run, shareable as a zip or (on request) a private claude.ai Artifact link.

## Pages
| Page | Contents |
|---|---|
| `index.html` — Summary | Feature, date, verdict, counts per area, top 5 issues, trend vs previous run |
| `cases.html` — Test cases | Every case: source (supplied / catalog / generated), type (auto / manual), status, link to spec |
| `tests.html` — Automated results | Playwright + unit test results, failure messages, screenshots and trace links |
| `quality.html` — Code quality & refactoring | Lint/ruff/bandit/semgrep findings by file, AI refactoring suggestions with file:line |
| `performance.html` — Load & performance | k6 p50/p95/p99, error rate, throughput per endpoint, thresholds pass/fail |
| `issues.html` — Weaknesses & potential issues | Ranked findings: severity, file:line, why it matters, suggested fix |
| `manual.html` — Manual checklist | Steps a human must do, with screenshots from the exploratory pass and tick boxes |

## Layout
```
┌ QA · checkout · 2026-11-20 ───────────────────────────────────────┐
│ Summary | Cases | Tests | Quality | Performance | Issues | Council | Manual │
├────────────────────────────────────────────────────────────────────┤
│ [12 pass] [2 fail] [3 high issues] [p95 840ms]                     │
│ Top issues                                                         │
│  ● HIGH  Promo clear wipes cart items       cart.service.ts:412    │
│  ● MED   N+1 query on /orders               views.py:88            │
└────────────────────────────────────────────────────────────────────┘
```
Screenshots: thumbnails inline, click to open full size. Severity uses text labels plus colour (not colour alone).
