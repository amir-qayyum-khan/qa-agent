# Cross-Platform Design Spec (`qa-agent` & Packager)

## 1. Goal & Non-Goals

- **Goal:** Make full `qa-agent` (`/qa`) and `scripts/pack-skill.mjs` install, run, and pass all unit tests natively on **Linux, macOS, and Windows** using only Node.js 24+ built-ins and `git` (zero third-party npm dependencies).
- **Non-Goals:**
  - Rewriting `skill/SKILL.md` for Agensi's no-install runtime (a separate `qa-suite` Skill Pack would handle that later).
  - Adding unit-test runners beyond the existing Karma/Angular and Django/Python support.
  - Modifying `packages/qa-report/` (already 100% prompt-based and cross-platform; no Agensi resubmission needed).

## 2. Architecture Overview

Every OS-specific behavior is isolated into small, pure or dependency-injected helpers so each branch can be tested deterministically on any host OS without mocking filesystems:

| Area | File(s) | Current Blocker | Cross-Platform Design |
|---|---|---|---|
| Installer | `install.mjs`, `install.sh` | Bash + `ln -sfn` only | Pure Node installer (junctions/copies on Windows); `install.sh` delegates to `node` |
| Process & Paths | `skill/lib/util.mjs` | POSIX `process.kill(-pid)`, no `.cmd` shim resolution, `/` assumptions | `buildSpawnSpec`, Windows `taskkill`, `toPosix`, `stripRepoPrefix`, case-insensitive `win32` matching |
| Docker Load | `skill/bin/load.mjs` | `process.getuid()`, `--network host` | `rewriteLocalUrlForDocker`, `dockerK6Args` (`host.docker.internal` on Mac/Win, optional `--user`) |
| Mutation Copy | `skill/bin/mutation.mjs` | `bash -c 'git archive \| tar'`, `symlinkSync` | `git ls-files -c -o --exclude-standard -z` + `cpSync`, Windows junctions/copy fallback, CRLF-safe |
| Runner Paths | `cost.mjs`, `coverage.mjs`, `checks.mjs`, `unit.mjs`, `report.mjs`, `film.mjs` | `/` regexes, `file://${abs}`, unshimmed `agent-browser` | `[/\\:.]` slug, `stripRepoPrefix` + `toPosix`, `pathToFileURL`, `buildSpawnSpec` |
| Skill Packager | `scripts/pack-skill.mjs` | External `zip` / `unzip` binaries | Pure-Node PKZIP 2.0 writer (`node:zlib`) + `readZipEntries` reader |

## 3. Component Designs

### 3.1 Cross-Platform Installer (`install.mjs` & `install.sh`)
- **Exported API:** `installQa({ repoRoot, homeDir = homedir(), platform = process.platform } = {})` returning `{ skillDest, agentsDir, linkedAgents, copiedAgents }`.
- **Targets:** `<homeDir>/.claude/skills/qa` ← `<repoRoot>/skill` and `<homeDir>/.claude/agents/qa-*.md` ← `<repoRoot>/agents/qa-*.md`.
- **Behavior:**
  - Create `<homeDir>/.claude/skills` and `<homeDir>/.claude/agents` recursively.
  - Remove any pre-existing target safely via `rmSync(dest, { recursive: true, force: true })` before linking (safe even for stale/broken symlinks).
  - **POSIX (`linux`, `darwin`):** Create symlinks via `symlinkSync(src, dest)`.
  - **Windows (`win32`):**
    - Use a directory junction (`symlinkSync(src, dest, 'junction')`) for `skill/` → `~/.claude/skills/qa` (works without Administrator privileges or Developer Mode).
    - For each `agents/qa-*.md` file, attempt `symlinkSync(src, dest, 'file')`; if Windows throws `EPERM` or `EACCES`, fall back to `copyFileSync(src, dest)` and record the filename in `copiedAgents`.
  - **CLI output (`isMain`):** Prints each linked path, and if `copiedAgents.length > 0`, prints a clear note to re-run `node install.mjs` after pulling updates to refresh copied agent files.
- **Wrapper:** Update `install.sh` to check `command -v node` and execute `exec node "$REPO/install.mjs"`.

### 3.2 Process Spawning & Path Utilities (`skill/lib/util.mjs`)
- **`toPosix(p)`:** Returns `String(p).replaceAll('\\', '/')`.
- **`stripRepoPrefix(filePath, repoPath, platform = process.platform)`:**
  - Normalizes both inputs with `toPosix`.
  - Strips trailing `/` from `repoPath`, then checks prefix match (case-insensitive when `platform === 'win32'`).
  - Strips any leading `./` on relative paths and returns a POSIX-style relative path.
- **`buildSpawnSpec(cmd, { platform = process.platform, env = process.env } = {})`:**
  - When `platform !== 'win32'`: returns `{ bin: cmd[0], args: cmd.slice(1), shell: false, detached: true }`.
  - When `platform === 'win32'`:
    - Resolves `cmd[0]` against `env.PATH` (or `env.Path`) using `env.PATHEXT` (default `.COM;.EXE;.BAT;.CMD`) when `cmd[0]` has no explicit extension and is not a direct file path.
    - Sets `shell: /\.(cmd|bat)$/i.test(resolved)` so Windows batch shims (`npm`, `npx`, `ng`, `agent-browser`) execute cleanly while `.exe` binaries stay `shell: false`.
    - Sets `detached: false`.
- **`runCmd(cmd, { cwd, timeoutMs = 600000, env } = {})`:**
  - Spawns using `buildSpawnSpec(cmd, { env: { ...process.env, ...env } })`.
  - On timeout:
    - On POSIX: `process.kill(-child.pid, 'SIGKILL')` with `child.kill('SIGKILL')` fallback.
    - On Windows: `spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })` with `child.kill('SIGKILL')` fallback so grandchild processes (Karma/Chrome) are terminated.
- **`resolveProject(cwd)`:**
  - Resolves `cwd`, `cfg.root`, and each `r.path` via `resolve()`.
  - Compares directory ownership case-insensitively on `process.platform === 'win32'`.

### 3.3 Docker Load Runner (`skill/bin/load.mjs`)
- **`rewriteLocalUrlForDocker(baseUrl, platform = process.platform)`:**
  - On `linux`: returns `baseUrl` unchanged.
  - On `darwin` or `win32`: parses `new URL(baseUrl)` and, if `hostname` is `127.0.0.1` or `localhost`, sets `hostname` to `host.docker.internal` while preserving protocol, port, path, and query.
- **`dockerK6Args({ dir, target, platform = process.platform, uid = process.getuid?.(), gid = process.getgid?.() })`:**
  - Starts with `['run', '--rm']`.
  - Adds `'--network', 'host'` **only** when `platform === 'linux'`.
  - Adds `'--user', `${uid}:${gid}`` **only** when `typeof uid === 'number' && typeof gid === 'number'`.
  - Appends `['-e', 'QA_TOKEN', '-v', `${dir}:/s`, 'grafana/k6', 'run', '--quiet', '/s/script.js']`.
- **`runLoad` integration:**
  - Passes `target === 'local' ? rewriteLocalUrlForDocker(limits.baseUrl) : limits.baseUrl` into `buildK6Script(...)`.
  - Invokes `runCmd(['docker', ...dockerK6Args({ dir: resolve(runDir, 'load'), target: base.target })], ...)`.

### 3.4 Mutation Repo Copier (`skill/bin/mutation.mjs`)
- **`copyRepo(repoPath, dest, links = [], { platform = process.platform } = {})`:**
  - Creates `dest` recursively.
  - Runs `git -C <repoPath> ls-files -c -o --exclude-standard -z` (lists all tracked and non-ignored untracked files). If `code !== 0`, returns `'copy failed: ...'`.
  - Copies each existing file with `cpSync(join(repoPath, f), join(dest, f), { verbatimSymlinks: true })` after ensuring `mkdirSync(dirname(dst), { recursive: true })`.
  - Applies `links` (`node_modules`, `.env`, etc.):
    - If `platform === 'win32'` and source is a directory → `symlinkSync(src, dst, 'junction')`.
    - If `platform === 'win32'` and source is a file → try `symlinkSync(src, dst, 'file')`; on `EPERM`/`EACCES`, fall back to `cpSync(src, dst)`.
    - Otherwise (POSIX) → `symlinkSync(src, dst)`.
- **CRLF preservation in `runMutation`:**
  - Detect original line ending (`const eol = original.includes('\r\n') ? '\r\n' : '\n'`), split on `/\r?\n/`, replace `mu.line - 1`, and join with `eol`.

### 3.5 Path & Spawn Fixes in Remaining Runners
- **`skill/bin/cost.mjs`:** Update `slugFor(cwd)` to `cwd.replace(/[/\\:.]/g, '-')`.
- **`skill/bin/coverage.mjs`:** Update `fileHits(data, path, repoPath)` to match `stripRepoPrefix(p, repoPath) === toPosix(path)`.
- **`skill/bin/checks.mjs`:** Replace `String(t.file).replace(ctx.repoPath + sep, '').replace(/^\.\//, '')` with `stripRepoPrefix(String(t.file), ctx.repoPath)`.
- **`skill/bin/unit.mjs`:** In `scaffold()`, use `toPosix(relative('src', spec)).replace(/\.ts$/, '')` so generated TypeScript imports always use `/`.
- **`skill/bin/report.mjs`:** In attachment normalization, replace `` `file://${abs}` `` with `pathToFileURL(abs).href` (`node:url`) so Windows paths become valid `file:///C:/...` URIs.
- **`skill/bin/film.mjs`:** Route `agent-browser`, `ffprobe`, and `ffmpeg` calls through `buildSpawnSpec` (or `runCmd` / helper) so `.cmd` shims resolve on Windows.

### 3.6 Pure-Node ZIP Builder (`scripts/pack-skill.mjs`)
- Replace `execFileSync('zip', ...)` with an internal pure-Node PKZIP 2.0 archive builder using `node:zlib` (`deflateRawSync`) and a standard IEEE 802.3 CRC-32 table:
  - Encodes entry filenames as UTF-8 POSIX paths (`SKILL.md`, `references/...`), sets UTF-8 bit flag (`0x0800`), deflate method (`8`), deterministic DOS timestamp, local file headers, Central Directory headers, and End of Central Directory record.
- Export `readZipEntries(zipPath)` (reads the Central Directory from a `.zip` buffer) so `skill/test/pack-skill.test.mjs` verifies zip contents on every OS without depending on an external `unzip` binary (system `unzip -t` can still be optionally asserted when present).

### 3.7 Documentation Updates (`README.md` & `skill/SKILL.md`)
- **`README.md`:**
  - Quickstart shows `node install.mjs` as the primary cross-platform command (noting `bash install.sh` remains as a wrapper for Linux/macOS/Git Bash).
  - Requirements & Platform Support documents **Linux, macOS, and Windows** explicitly (Chrome binary path note for macOS/Windows Karma runs; Docker Desktop `host.docker.internal` behavior for local k6 runs).
- **`skill/SKILL.md`:** Update command path note so `Q` resolves cleanly across shells (`~/.claude/skills/qa/bin` or `%USERPROFILE%\.claude\skills\qa\bin` on Windows PowerShell).

## 4. Verification & Testing Plan

All tests must pass via `node --test 'skill/test/*.test.mjs'` with zero mocks of real local filesystems where temp dirs can be used:

1. **`skill/test/install.test.mjs` (new):** Tests linking `skill/` and `agents/qa-*.md` into temp home dirs, idempotent re-runs replacing stale/broken links, and simulated `win32` behavior (junction + copy fallback).
2. **`skill/test/util.test.mjs`:** Replace POSIX-only `sleep`/`sh` timeout tests with `process.execPath` child-process scripts (which run identically on Linux, macOS, and Windows), plus tests for `toPosix`, `stripRepoPrefix` (POSIX + Windows case-insensitivity), and `buildSpawnSpec` (`.cmd` resolution vs `.exe` vs POSIX).
3. **`skill/test/load.test.mjs`:** Add tests for `rewriteLocalUrlForDocker` (`linux`, `darwin`, `win32`, non-localhost URLs) and `dockerK6Args` (network flag + uid/gid omission on Windows).
4. **`skill/test/mutation.test.mjs`:** Verify `copyRepo` copies tracked + untracked files, omits gitignored files, deletes removed tracked files, links dependencies without `bash`/`tar`, and preserves CRLF line endings.
5. **`skill/test/cost.test.mjs`, `coverage.test.mjs`, `unit.test.mjs`, `report.test.mjs`:** Add assertions for Windows paths (`C:\repo\src\...`, `\` separators, `file:///C:/...`).
6. **`skill/test/pack-skill.test.mjs`:** Verify zip entries via `readZipEntries` (and validate archive integrity via `unzip -t` when `unzip` is on `PATH`).
7. **Live smoke test:** Run `node install.mjs` locally and verify `~/.claude/skills/qa` and `~/.claude/agents/qa-*.md` point to `/mnt/Ubuntu/work/2026/swiftwf/qa-agent/`.
