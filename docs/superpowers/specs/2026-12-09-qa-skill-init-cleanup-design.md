# `qa-skill` Rename, Project Scaffolding (`/qa-init`), and Safe Task-File Manager (`/qa-files`) Design

**Date:** 2026-12-09

## 1. Repository Rename (`qa-agent` → `qa-skill`)

- Rename the GitHub repository `amir-qayyum-khan/qa-agent` → `amir-qayyum-khan/qa-skill` via `gh repo rename qa-skill --yes` and update `origin` to `git@github.com:amir-qayyum-khan/qa-skill.git`.
- Update active references (`README.md`, `packages/qa-report/SKILL.md`, `packages/qa-report/LISTING.md`, `skill/lib/util.mjs`, `.superpowers/handoff-agensi.md`) to `qa-skill`.
- Local working directory rename is performed manually by the user after closing the IDE workspace, followed by `node install.mjs` to refresh symlinks/junctions.

## 2. Project Scaffolding (`scripts/init-project.mjs`, `install.mjs --project`, `/qa-init`)

- **Auto-detection:** Inspects `<projectDir>` for `frontend/` and `backend/` subdirectories to configure `repos` (`frontend` + `backend`, `frontend`, or `app`) and `e2e` (`frontend/e2e` or `e2e`).
- **Non-destructive creation:** Only creates missing directories and files; never overwrites existing project files:
  - `e2e/specs/`, `e2e/catalog/`, `e2e/fixtures/`, `e2e/.auth/`
  - `e2e/.env.e2e.example`, `e2e/catalog/README.md`
  - `e2e/.gitignore` (creates or appends missing `.env.e2e` and `.auth/` lines without duplicating or removing existing lines)
  - Starter `e2e/playwright.config.ts` and `e2e/global-setup.ts` only when no `playwright.config.{ts,js,mjs,cjs}` exists
  - `projects/<name>/qa.config.json` wired to detected paths (only if missing)
- **Entry points:** `node scripts/init-project.mjs <projectDir>`, `node install.mjs --project <projectDir>`, and `/qa-init` skill (linked into Claude Code, Cursor, and Antigravity via `install.mjs`).

## 3. Task-Generated File Manager (`skill/bin/files.mjs` + `/qa-files`)

- **Baseline snapshot (`start.mjs`):** Records `baselineUntracked` per repo in `<runDir>/run.json` via `git ls-files --others --exclude-standard` before any agent writes files.
- **Manifest (`files.mjs record`):** Captures newly created untracked task files (`unit-qa-spec`, `karma-scaffold`, `e2e-spec`) with SHA-256 hashes in `<runDir>/created.json`, plus any modified tracked `catalog` files under `modifiedTracked`.
- **Actions:** `record`, `list`, `bundle` (copies files + `manifest.json` + `catalog.patch` to `<runDir>/bundle/`), `keep` (marks `kept: true`, optional `--stage` to `git add`), and `clean` (dry-run by default; `--apply` deletes).
- **6-layer safety guardrails for `clean`:**
  1. Manifested and allowlisted task-file kinds only (`*.qa.spec.ts`, `test_qa_*.py`, `test-qa-*.ts`, `tsconfig.qa-*.spec.json`, new `*.spec.*`/`*.test.*` in `specDir`).
  2. Hard protected denylist (`qa.config.json`, `playwright.config.*`, `global-setup.*`, `.env*`, `.auth/`, `fixtures/`, `catalog/README.md`, `CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, `README.md`, `package.json`, `.gitignore`, `.git/`, `node_modules/`, `projects/*/knowledge/`, and `qa-skill` itself).
  3. Git-untracked only (`git ls-files --error-unmatch` refuses committed/staged files).
  4. SHA-256 verification flags user-edited files as `modified-by-user` (skipped unless `--force-modified`).
  5. Dry-run preview first (`--apply` required to delete, and `/qa-files` requires explicit user confirmation).
  6. Strict path containment inside project repos (`runDir` itself is removed only with `--include-run` when strictly inside `runsRoot`).
