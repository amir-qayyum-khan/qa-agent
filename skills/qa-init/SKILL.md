---
name: qa-init
description: Scaffolds a project's e2e folder structure (specs, catalog, fixtures, .auth, .env.e2e.example, starter Playwright config if missing) and starter qa.config.json without overwriting existing files. Use when the user asks to set up QA in a project or runs /qa-init.
---

# /qa-init — Project Setup

Set up the required `e2e/` directories, `.env.e2e.example`, and `projects/<name>/qa.config.json` in the current project safely (never overwrites existing files).

## Steps

1. Resolve the `qa-skill` root folder from whichever skill symlink exists:
   - Claude Code: `~/.claude/skills/qa/..` (PowerShell: `$env:USERPROFILE\.claude\skills\qa\..`)
   - Cursor: `~/.cursor/skills/qa/..` (PowerShell: `$env:USERPROFILE\.cursor\skills\qa\..`)
   - Antigravity: `~/.gemini/config/skills/qa/..` (PowerShell: `$env:USERPROFILE\.gemini\config\skills\qa\..`)

2. Run the project initializer in the project root:
   ```bash
   node <qaRoot>/scripts/init-project.mjs "$PWD"
   ```
   (Optional flags: `--name <project-name>` and `--e2e <relative-e2e-dir>`.)

3. Show the user what was created (`+ created`) vs kept (`= kept`), and ask them to:
   - Copy `<e2eDir>/.env.e2e.example` to `<e2eDir>/.env.e2e` and fill in real test credentials / seeded IDs.
   - Edit `projects/<name>/qa.config.json` to add their real features (`aliases`, `catalog`, `specDir`), app URLs, and lint/unit checks.
   - Start the app and run `/qa <feature>`.
