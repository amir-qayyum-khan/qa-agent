# Cross-Platform `qa-agent` & Packager Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans or superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make full `qa-agent` (`/qa`) and `scripts/pack-skill.mjs` install, run, and pass all tests natively on Linux, macOS, and Windows using Node.js 24+ built-ins and `git` only.

**Architecture:** Isolate OS-specific logic (symlinks vs junctions/copy fallback, `.cmd` shim resolution, process-tree kills, Docker `host.docker.internal` rewriting, `git ls-files` working-tree copying, CRLF preservation, POSIX path normalization, and pure-Node PKZIP 2.0) into small exported helpers tested deterministically across `linux`, `darwin`, and `win32`.

**Tech Stack:** Node.js 24+ ESM (`node:fs`, `node:os`, `node:path`, `node:url`, `node:zlib`, `node:child_process`, `node:test`, `node:assert/strict`), `git`.

**Spec:** `docs/superpowers/specs/2026-12-08-cross-platform-design.md`

## Global Constraints
- Zero third-party npm dependencies (`package.json` is not added).
- Leave `packages/qa-report/` untouched (already prompt-based and cross-platform).
- Never delete target files behind an existing symlink (`lstatSync` + `unlinkSync` on symlinks before `rmSync`).
- All tests run via `node --test 'skill/test/*.test.mjs'` with 0 failures.

## Review Focus
- Broken/stale symlinks in `~/.claude/skills/qa` or `~/.claude/agents/` when re-running `install.mjs`.
- Windows `.cmd`/`.bat` shims (`npm`, `npx`, `ng`, `agent-browser`) failing when spawned without `shell: true`, and child processes left hanging on timeout.
- Windows CRLF line endings or `\` paths in `lcov.info`, `checks`, `cost`, `unit`, and `report` HTML links.
- Non-git repos passed to `mutation.mjs` reporting a clear failure message instead of crashing.
- PKZIP CRC-32 unsigned values and UTF-8 entry names verifying cleanly with `unzip -t`.

---

### Task 1: Cross-Platform Installer (`install.mjs` + `install.sh`)
- **Files:** Create `install.mjs`, `skill/test/install.test.mjs`; modify `install.sh`.
- **Interfaces:** `installQa({ repoRoot, homeDir, platform, linkFile, copyFile })` → `{ skillDest, agentsDir, linkedAgents, copiedAgents }`.
- [ ] Write failing test `skill/test/install.test.mjs` covering POSIX symlinks, stale symlink replacement, and `win32` junction + `EPERM` copy fallback.
- [ ] Run `node --test skill/test/install.test.mjs` and confirm failure.
- [ ] Implement `install.mjs` and update `install.sh` to wrap `node "$REPO/install.mjs"`.
- [ ] Run `node --test skill/test/install.test.mjs` and confirm pass; commit.

### Task 2: Process Spawning & Path Utilities (`skill/lib/util.mjs`)
- **Files:** Modify `skill/lib/util.mjs`, `skill/test/util.test.mjs`.
- **Interfaces:** `toPosix(p)`, `stripRepoPrefix(filePath, repoPath, platform)`, `buildSpawnSpec(cmd, { platform, env })`, `runCmd(cmd, opts)`, `resolveProject(cwd)`.
- [ ] Update `skill/test/util.test.mjs` (use `process.execPath` for timeout tests + add tests for `toPosix`, `stripRepoPrefix`, `buildSpawnSpec`).
- [ ] Run `node --test skill/test/util.test.mjs` and confirm failure.
- [ ] Implement helpers and Windows `taskkill` timeout cleanup in `skill/lib/util.mjs`.
- [ ] Run `node --test skill/test/util.test.mjs` and confirm pass; commit.

### Task 3: Cross-Platform Docker Load Runner (`skill/bin/load.mjs`)
- **Files:** Modify `skill/bin/load.mjs`, `skill/test/load.test.mjs`.
- **Interfaces:** `rewriteLocalUrlForDocker(baseUrl, platform)`, `dockerK6Args({ dir, target, platform, uid, gid })`.
- [ ] Add failing tests to `skill/test/load.test.mjs` for `linux`, `darwin`, and `win32`.
- [ ] Run `node --test skill/test/load.test.mjs` and confirm failure.
- [ ] Implement and wire helpers into `runLoad` in `skill/bin/load.mjs`.
- [ ] Run `node --test skill/test/load.test.mjs` and confirm pass; commit.

### Task 4: Pure `git` + Node Mutation Copier & CRLF Support (`skill/bin/mutation.mjs`)
- **Files:** Modify `skill/bin/mutation.mjs`, `skill/test/mutation.test.mjs`.
- **Interfaces:** `copyRepo(repoPath, dest, links, { platform })`, CRLF-preserving mutation in `runMutation`.
- [ ] Add failing tests to `skill/test/mutation.test.mjs` for `copyRepo` and CRLF preservation.
- [ ] Run `node --test skill/test/mutation.test.mjs` and confirm failure.
- [ ] Replace `bash | tar` with `git ls-files -c -o --exclude-standard -z` + `cpSync` and CRLF handling.
- [ ] Run `node --test skill/test/mutation.test.mjs` and confirm pass; commit.

### Task 5: Windows Path & Spawn Fixes in Remaining Runners
- **Files:** Modify `cost.mjs`, `coverage.mjs`, `checks.mjs`, `unit.mjs`, `report.mjs`, `film.mjs` and tests `cost.test.mjs`, `coverage.test.mjs`, `unit.test.mjs`, `report.test.mjs`.
- [ ] Add failing assertions for Windows paths (`\`, `C:\`, `file:///`) across the 4 test files.
- [ ] Run those 4 test files and confirm failure.
- [ ] Update the 6 runner modules to use `stripRepoPrefix`, `toPosix`, `pathToFileURL`, and `buildSpawnSpec`.
- [ ] Run all 6 test files and confirm pass; commit.

### Task 6: Pure-Node PKZIP Builder & Reader (`scripts/pack-skill.mjs`)
- **Files:** Modify `scripts/pack-skill.mjs`, `skill/test/pack-skill.test.mjs`.
- **Interfaces:** `readZipEntries(zipPath)`, pure-Node `packSkill(skillDir, outZipPath)`.
- [ ] Add `readZipEntries` test assertions to `skill/test/pack-skill.test.mjs`.
- [ ] Run `node --test skill/test/pack-skill.test.mjs` and confirm failure.
- [ ] Implement pure-Node PKZIP 2.0 writer (`node:zlib`) and `readZipEntries`.
- [ ] Run `node --test skill/test/pack-skill.test.mjs` and `node scripts/pack-skill.mjs qa-report && unzip -t dist/qa-report.zip`; commit.

### Task 7: Docs, Local Install Smoke Test & Full Verification
- **Files:** Modify `README.md`, `skill/SKILL.md`.
- [ ] Update `README.md` and `skill/SKILL.md` for Linux, macOS, and Windows (`node install.mjs`).
- [ ] Run `node install.mjs` and verify `~/.claude` symlinks point to this repo.
- [ ] Run `node --test 'skill/test/*.test.mjs'` (100% pass) and `node scripts/pack-skill.mjs qa-report && unzip -t dist/qa-report.zip`.
- [ ] Commit docs and verify `git status --short` is clean.
