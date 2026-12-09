#!/usr/bin/env node
import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, realpathSync, rmSync, symlinkSync, unlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO_ROOT = dirname(fileURLToPath(import.meta.url));

export const SUPPORTED_CLIENTS = ['claude', 'cursor', 'antigravity'];

function clientDirs(homeDir) {
  return {
    claude: { skillsDir: join(homeDir, '.claude', 'skills'), agentsDir: join(homeDir, '.claude', 'agents') },
    cursor: { skillsDir: join(homeDir, '.cursor', 'skills'), agentsDir: join(homeDir, '.cursor', 'agents') },
    antigravity: { skillsDir: join(homeDir, '.gemini', 'config', 'skills'), agentsDir: null },
  };
}

function removeExisting(dest) {
  const st = lstatSync(dest, { throwIfNoEntry: false });
  if (!st) return;
  if (st.isSymbolicLink()) {
    unlinkSync(dest);
  } else {
    rmSync(dest, { recursive: true, force: true });
  }
}

/**
 * Link (or copy on Windows without symlink privileges) the qa skill and agents into Claude Code, Cursor, and Antigravity.
 */
export function installQa({
  repoRoot = REPO_ROOT,
  homeDir = homedir(),
  platform = process.platform,
  clients = SUPPORTED_CLIENTS,
  linkFile = symlinkSync,
  copyFile = copyFileSync,
} = {}) {
  const dirsMap = clientDirs(homeDir);
  for (const c of clients) {
    if (!dirsMap[c]) throw new Error(`Unknown client "${c}". Supported: ${SUPPORTED_CLIENTS.join(', ')}`);
  }

  const absRepo = resolve(repoRoot);
  const skillSrc = join(absRepo, 'skill');
  const srcAgentsDir = join(absRepo, 'agents');
  const agentFiles = existsSync(srcAgentsDir)
    ? readdirSync(srcAgentsDir).filter((f) => /^qa-.*\.md$/.test(f)).sort()
    : [];

  const results = [];
  for (const client of clients) {
    const { skillsDir, agentsDir } = dirsMap[client];
    mkdirSync(skillsDir, { recursive: true });
    const skillDest = join(skillsDir, 'qa');
    removeExisting(skillDest);
    linkFile(skillSrc, skillDest, platform === 'win32' ? 'junction' : undefined);

    const linkedAgents = [];
    const copiedAgents = [];
    if (agentsDir) {
      mkdirSync(agentsDir, { recursive: true });
      for (const name of agentFiles) {
        const src = join(srcAgentsDir, name);
        const dest = join(agentsDir, name);
        removeExisting(dest);
        if (platform === 'win32') {
          try {
            linkFile(src, dest, 'file');
            linkedAgents.push(name);
          } catch (err) {
            if (err.code !== 'EPERM' && err.code !== 'EACCES') throw err;
            copyFile(src, dest);
            copiedAgents.push(name);
          }
        } else {
          linkFile(src, dest);
          linkedAgents.push(name);
        }
      }
    }
    results.push({ client, skillDest, agentsDir, linkedAgents, copiedAgents });
  }

  const primary = results.find((r) => r.client === 'claude') ?? results[0] ?? {
    skillDest: null, agentsDir: null, linkedAgents: [], copiedAgents: [],
  };
  return {
    skillDest: primary.skillDest,
    agentsDir: primary.agentsDir,
    linkedAgents: primary.linkedAgents,
    copiedAgents: primary.copiedAgents,
    skillSrc,
    srcAgentsDir,
    results,
  };
}

function parseClientsArg(argv) {
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--clients' && argv[i + 1]) return argv[i + 1].split(',').map((s) => s.trim()).filter(Boolean);
    if (argv[i].startsWith('--clients=')) return argv[i].slice('--clients='.length).split(',').map((s) => s.trim()).filter(Boolean);
  }
  return SUPPORTED_CLIENTS;
}

if (process.argv[1] && realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1])) {
  const res = installQa({ clients: parseClientsArg(process.argv.slice(2)) });
  let anyCopied = false;
  for (const r of res.results) {
    console.log(`[${r.client}] linked ${r.skillDest} -> ${res.skillSrc}`);
    for (const name of r.linkedAgents) {
      console.log(`[${r.client}] linked ${join(r.agentsDir, name)} -> ${join(res.srcAgentsDir, name)}`);
    }
    for (const name of r.copiedAgents) {
      anyCopied = true;
      console.log(`[${r.client}] copied ${join(r.agentsDir, name)} <- ${join(res.srcAgentsDir, name)}`);
    }
  }
  if (anyCopied) {
    console.log('note: Windows file symlinks require Developer Mode or Admin; re-run `node install.mjs` after pulling updates to refresh copied agent files.');
  }
}
