# qa-agent

On-demand QA for one feature of a project, for **Claude Code**, **Cursor**, and **Antigravity**:

```text
/qa <feature> [--cases <path|sheet-url|paste>] [--only quality,tests,load,manual,review]
              [--target local|stage] [--load-writes] [--refresh-map] [--mutation] [--council]
```

It maps the feature, runs lint/security tools and unit tests, writes test cases and Playwright specs, runs e2e and a k6 load test, **records videos of every Playwright e2e test and captioned walkthrough videos for manual cases**, reviews the code chunk by chunk, proves high/medium findings with failing unit tests, and writes a static multi-page HTML report with all videos embedded.

## Quickstart

1. **Clone and link** into Claude Code (`~/.claude`), Cursor (`~/.cursor`), and Antigravity (`~/.gemini/config/skills/qa`):
   ```bash
   git clone https://github.com/amir-qayyum-khan/qa-agent.git
   cd qa-agent
   node install.mjs         # Linux, macOS, and Windows (bash install.sh also wraps this)
   # Optional: target specific hosts only
   node install.mjs --clients claude,cursor,antigravity
   ```
   Restart Claude Code / Cursor / Antigravity once so it picks up the skill and agents. On Linux/macOS (and Windows with Developer Mode), edits in this repo are live via symlinks/junctions; otherwise re-run `node install.mjs` after pulling updates to refresh copied agent files.

2. **Check and install video recording prerequisites** (`agent-browser`, `ffmpeg`, `ffprobe`):
   ```bash
   node scripts/setup-prereqs.mjs            # Check what is installed
   node scripts/setup-prereqs.mjs --install  # Install missing video prerequisites
   ```

3. **Add your project config** (see [projects/example/qa.config.json](projects/example/qa.config.json)):
   ```bash
   mkdir -p projects/my-app
   cp projects/example/qa.config.json projects/my-app/qa.config.json
   ```
   Edit `projects/my-app/qa.config.json` with your local `root`, repo paths, app URLs, e2e paths, checks, and `features`. (`projects/*/` except `projects/example/` is gitignored so local paths and staging URLs stay private.)

4. **Run `/qa`** from your **project root** (not inside a single sub-repo if your project has both frontend and backend), passing a configured feature key or alias from `qa.config.json` (do not pass a raw PR URL instead of a feature name, or the runner will not match a configured feature):
   ```text
   /qa checkout
   ```

## Video Recording

Every full `/qa` run automatically records and embeds videos in the HTML report:

- **Automated Playwright E2E videos:** `pw.mjs` generates a temporary Playwright config that forces `video: 'on'` (default `1280x720`) across both top-level `use` and all `projects[].use` entries, attaching `.webm` recordings to the **Tests** and **Cases** tabs.
- **Manual walkthrough videos:** `qa-film` + `film.mjs` drive `agent-browser` step by step to record captioned `720p` `.mp4` walkthroughs for manual test cases, embedded in the **Manually tested** and **Cases** tabs. If `ffprobe`/`ffmpeg` are missing, non-empty `.mp4` recordings are still attached unscaled and a notice is shown in the report.
- **Custom resolution:** Set `"film": { "width": 1920, "height": 1080 }` in `qa.config.json` to override the `1280x720` default.

## Requirements & Platform Support

- **Platform:** **Linux, macOS, and Windows 11** (zero `bash`/`tar` dependencies).
  - *macOS / Windows Docker Desktop:* local k6 load tests automatically map `127.0.0.1` / `localhost` to `host.docker.internal`.
  - *macOS / Windows Karma:* update `CHROME_BIN` in your `qa.config.json` to your local Chrome path (e.g., `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome` on macOS, or `C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe` on Windows).
- **Core:** Claude Code, Cursor, or Antigravity; Node.js 24+; `git`.
- **Video recording prerequisites** (auto-installable via `node scripts/setup-prereqs.mjs --install`):
  - **All platforms (`agent-browser`):**
    ```bash
    npm install -g agent-browser && agent-browser install
    ```
  - **Windows 11 (`ffmpeg` + `ffprobe`):**
    ```powershell
    winget install Gyan.FFmpeg
    # or: choco install ffmpeg -y
    # or: scoop install ffmpeg
    ```
  - **macOS (`ffmpeg` + `ffprobe`):**
    ```bash
    brew install ffmpeg
    ```
  - **Linux (`ffmpeg` + `ffprobe`):**
    ```bash
    sudo apt-get install -y ffmpeg   # Debian / Ubuntu (or dnf install -y ffmpeg / pacman -S ffmpeg)
    ```
  - Restart your IDE/terminal after installing so `PATH` picks up `ffmpeg`, `ffprobe`, and `agent-browser`.
- **Optional (enabled per step):**
  - `graphify` on `PATH` — code graph queries (`qa-scout`) and method-level chunking (`chunks.mjs`)
  - Docker — `semgrep/semgrep` (SAST) and `grafana/k6` (load tests)
  - `ruff` and `bandit` on `PATH` — Python lint & security checks
  - Your project's Playwright setup (`e2e/` + `.env.e2e` + `.auth/storageState.json`) — e2e runs & healing (records `.webm` videos automatically via `pw.mjs`)
  - `ffmpeg`, `ffprobe`, and `agent-browser` on `PATH` — captioned 720p `.mp4` walkthrough videos for manual cases
  - Python `coverage` (backend coverage) and `openpyxl` (`--cases *.xlsx`)
  - External `review-council` skill — required only when passing `--council`
  - Google Drive MCP connector — required only when passing a Google Sheet URL to `--cases`

## Current Stack Support

- **Static checks** (`checks` in `qa.config.json`) can run any tool that prints JSON (eslint, ruff, bandit, semgrep), JUnit XML, or exit codes.
- **Built-in unit-test proof/fill & coverage** currently target **Angular/Karma** (`*.qa.spec.ts`, lcov) and **Django/Python** (`test_qa_*.py`, `coverage` → lcov).
- **Feature mapping & chunking** currently classify `.ts`, `.html`, and `.py` files.
- **Load test auth** reads a Bearer token from `localStorage.token` in Playwright's `storageState.json` and passes it to k6 via `QA_TOKEN` in the container environment (never written to `script.js`).

## Flags

| Flag | Meaning |
|---|---|
| `--cases <file>` | Your own test cases: `.md`, `.csv`, `.txt`, `.xlsx`, a Google Sheet link, or `paste`. Merged with the catalog and marked `supplied`. |
| `--only a,b` | Run only selected areas: `quality`, `tests`, `load`, `manual`, `review`. Map, report, and learning always run. |
| `--target stage` | Load test `stage` instead of `local`. Shows the plan and waits for your explicit `yes`. Any other target is refused. |
| `--load-writes` | Also load write endpoints (`PUT`/`POST`/…) on `local`. Off by default because they mutate seed data. Never allowed on `stage`. |
| `--refresh-map` | Ignore the cached feature map and map again. |
| `--mutation` | Run sampled mutation testing (8 one-operator changes on covered lines, in a temp copy of each repo). About 1–2 min per mutant. |
| `--council` | Run the external `review-council` skill over the whole feature after unit proof and add a Council review tab to the report. |

## Unit testing

- **Coverage**: feature unit tests run with coverage enabled (Karma istanbul, Python `coverage`). The Tests page lists line coverage per feature file, lowest first, and flags files no test loads.
- **Proof**: for up to 5 high/medium review findings, `qa-unit` writes one minimal test asserting the correct behaviour. A script runs it: a failing test marks the finding **confirmed by test**; a passing one marks it **not reproduced**.
- **New tests**: for up to 3 feature files under 50% coverage, `qa-unit` writes tests (`*.qa.spec.ts` with Karma entry + tsconfig, or `test_qa_*.py`). They are left uncommitted.
- **Trend**: each run appends a line to `projects/<project>/knowledge/<feature>.trend.jsonl`, and the Summary page shows what changed since the last run.
- **Mutation** (`--mutation`): shows the mutation score and every mutant that survived (marking an assertion gap).

## Output

`runs/<project>/<feature>/<YYYYMMDD-HHMM>/index.html` (gitignored) with 8 static pages:
**Summary**, **Cases**, **Tests**, **Quality**, **Performance**, **Issues**, **Council review**, **Manually tested**.
Open directly from disk; works offline and in dark mode.

New e2e specs, catalog lines, and `*.qa.spec.ts` / `test_qa_*.py` unit tests are written into the target project and left **uncommitted** for you to review with `git diff`. The agent never commits and never edits app code.

## What it remembers

`projects/<project>/knowledge/<feature>.md`, `<feature>.map.json`, and `<feature>.trend.jsonl`: where the feature lives, flaky specs, confirmed bugs, and run metrics. When no mapped file has a new commit, the next run reuses the map and skips `qa-scout` (cheaper).

## Cost

| Step | Who |
|---|---|
| Map | `qa-scout` on Haiku |
| Lint, security, unit tests, load, chunking, report | scripts, no model tokens |
| Test cases, specs, spec healing | `qa-cases` on Sonnet |
| Unit tests (proof, new tests) | `qa-unit` on Sonnet; scripts run them |
| Code review | `qa-review` on Opus, one chunk (≤ 20k tokens) at a time |
| Plain-language rewrite of findings | `qa-plain` on Sonnet |
| Walkthrough videos of manual cases | `qa-film` on Sonnet, driving `agent-browser`; 720p mp4 with step captions |

The review covers the whole feature every run. Its token estimate is printed before it starts, with exact tokens per model read from Claude Code's own transcripts.

Tips:
- Disable MCP connectors you don't need during QA runs; their tool definitions cost tokens on every call.
- If using Headroom proxy (`headroom proxy --port 8787`), set `export HEADROOM_BEACON=off` in `~/.bashrc` to disable anonymous telemetry.

## Adding a project

Create `projects/<name>/qa.config.json` by copying `projects/example/qa.config.json`: set `root`, `repos`, `app` URLs and `startCommands`, `e2e` folder/CLI/env files, `checks`, `unit` / `mutation` / `coverage` runners, `load` limits for `local` and `stage`, and `features` with aliases, `catalog`, and `specDir`.

## Standalone skills

- **[`qa-report`](packages/qa-report/SKILL.md)** — Zero-dependency plain-language code & domain-rule reviewer maintained here as the single source of truth for direct install or marketplace packaging. Build the `.zip` with `node scripts/pack-skill.mjs qa-report`.

## Develop

```bash
node --test 'skill/test/*.test.mjs'
```

Design docs are in `docs/` (`prd.md`, `trd.md`, `appflow.md`, `ui-ux.md`).
