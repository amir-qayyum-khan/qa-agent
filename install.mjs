#!/usr/bin/env node
import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, realpathSync, rmSync, symlinkSync, unlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO_ROOT = dirname(fileURLToPath(import.meta.url));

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
 * Link (or copy on Windows without symlink privileges) the qa skill and agents into ~/.claude.
 */
export function installQa({
  repoRoot = REPO_ROOT,
  homeDir = homedir(),
  platform = process.platform,
  linkFile = symlinkSync,
  copyFile = copyFileSync,
} = {}) {
  const absRepo = resolve(repoRoot);
  const skillsDir = join(homeDir, '.claude', 'skills');
  const agentsDir = join(homeDir, '.claude', 'agents');
  mkdirSync(skillsDir, { recursive: true });
  mkdirSync(agentsDir, { recursive: true });

  const skillSrc = join(absRepo, 'skill');
  const skillDest = join(skillsDir, 'qa');
  removeExisting(skillDest);
  linkFile(skillSrc, skillDest, platform === 'win32' ? 'junction' : undefined);

  const srcAgentsDir = join(absRepo, 'agents');
  const agentFiles = existsSync(srcAgentsDir)
    ? readdirSync(srcAgentsDir).filter((f) => /^qa-.*\.md$/.test(f)).sort()
    : [];

  const linkedAgents = [];
  const copiedAgents = [];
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

  return { skillDest, agentsDir, linkedAgents, copiedAgents, skillSrc, srcAgentsDir };
}

if (process.argv[1] && realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1])) {
  const res = installQa();
  console.log(`linked ${res.skillDest} -> ${res.skillSrc}`);
  for (const name of res.linkedAgents) {
    console.log(`linked ${join(res.agentsDir, name)} -> ${join(res.srcAgentsDir, name)}`);
  }
  for (const name of res.copiedAgents) {
    console.log(`copied ${join(res.agentsDir, name)} <- ${join(res.srcAgentsDir, name)}`);
  }
  if (res.copiedAgents.length) {
    console.log('note: Windows file symlinks require Developer Mode or Admin; re-run `node install.mjs` after pulling updates to refresh copied agent files.');
  }
}
