// Step 1: resolve project + feature, create the run folder, write run.json, record the cost baseline,
// and reuse the cached feature map when no mapped file has changed.
// Usage: node start.mjs <cwd> <feature words…> [--cases X] [--only a,b] [--target local|stage] [--load-writes] [--refresh-map] [--mutation] [--council]
// Prints a few key=value lines for the skill to read.
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { QA_ROOT, loadConfig, resolveProject, runCmd, toPosix, writeJson, isMain } from '../lib/util.mjs';
import { headroomRemoved } from './cost.mjs';
import { isMapFresh } from './map.mjs';

async function listUntracked(repoPath) {
  if (!repoPath || !existsSync(repoPath)) return [];
  const r = await runCmd(['git', '-C', repoPath, 'ls-files', '--others', '--exclude-standard'], { timeoutMs: 10000 });
  if (r.code !== 0) return [];
  return r.stdout.split(/\r?\n/).map((s) => toPosix(s.trim())).filter(Boolean).sort();
}

/**
 * Find the config key for a feature name or alias.
 * @param {string} name what the user typed
 * @param {Record<string,{aliases?:string[]}>} features config.features
 * @returns {string|null}
 */
export function resolveFeature(name, features) {
  const n = name.trim().toLowerCase();
  for (const [key, f] of Object.entries(features)) {
    if (key.toLowerCase() === n || (f.aliases ?? []).some((a) => a.toLowerCase() === n)) return key;
  }
  return null;
}

/**
 * Split /qa arguments into the feature name and flags.
 * @param {string[]} argv words after /qa
 * @returns {{feature:string, cases?:string, only?:string, target:string, loadWrites:boolean, refreshMap:boolean, flags:string[]}}
 * @throws {Error} when --target is not local or stage
 */
export function parseArgs(argv) {
  const words = [], flags = [];
  const out = { target: 'local', loadWrites: false, refreshMap: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--cases' || a === '--only' || a === '--target') {
      out[a.slice(2)] = argv[i + 1];
      flags.push(a, argv[++i]);
    } else if (a === '--load-writes') { out.loadWrites = true; flags.push(a); }
    else if (a === '--refresh-map') { out.refreshMap = true; flags.push(a); }
    else if (a === '--mutation' || a === '--council') flags.push(a);
    else words.push(a);
  }
  if (out.target !== 'local' && out.target !== 'stage') throw new Error(`--target must be local or stage, got "${out.target}"`);
  return { feature: words.join(' '), ...out, flags };
}

/**
 * Create the run folder and run.json.
 * @param {string} cwd where /qa was run
 * @param {string[]} argv /qa arguments
 * @param {{runsRoot?:string, knowledgeDir?:string}} [opts] defaults: <QA_ROOT>/runs and projects/<p>/knowledge
 * @returns {Promise<{project, feature, runDir, configPath, knowledgePath, mapFresh:boolean}>}
 */
export async function startRun(cwd, argv, { runsRoot = join(QA_ROOT, 'runs'), knowledgeDir } = {}) {
  const args = parseArgs(argv);
  const project = resolveProject(cwd);
  const cfg = loadConfig(project);
  const feature = resolveFeature(args.feature, cfg.features);
  if (!feature) throw new Error(`Unknown feature "${args.feature}". Known: ${Object.keys(cfg.features).join(', ')}`);

  const now = new Date();
  const stamp = now.toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-');
  let runDir = join(runsRoot, project, feature, stamp);
  // Two runs in the same minute get a suffix instead of sharing a folder.
  for (let i = 2; existsSync(runDir); i++) runDir = join(runsRoot, project, feature, `${stamp}-${i}`);
  const baselineUntracked = {};
  for (const [name, repo] of Object.entries(cfg.repos ?? {})) {
    baselineUntracked[name] = await listUntracked(repo.path);
  }
  mkdirSync(runDir, { recursive: true });
  writeJson(join(runDir, 'run.json'), {
    project, feature, startedAt: now.toISOString(), target: args.target, flags: args.flags, cwd,
    sessionId: process.env.CLAUDE_CODE_SESSION_ID ?? null, headroomStart: await headroomRemoved(),
    baselineUntracked,
  });

  knowledgeDir ??= join(QA_ROOT, 'projects', project, 'knowledge');
  const cachedMap = join(knowledgeDir, `${feature}.map.json`);
  const mapFresh = !args.refreshMap && await isMapFresh(cachedMap, cfg);
  if (mapFresh) copyFileSync(cachedMap, join(runDir, 'map.json'));
  return { project, feature, runDir, configPath: join(QA_ROOT, 'projects', project, 'qa.config.json'), knowledgePath: join(knowledgeDir, `${feature}.md`), mapFresh, qaRoot: QA_ROOT };
}

if (isMain(import.meta.url)) {
  try {
    const r = await startRun(process.argv[2], process.argv.slice(3));
    for (const [k, v] of Object.entries(r)) console.log(`${k}=${v}`);
  } catch (e) {
    console.log(`start error: ${e.message}`);
    process.exitCode = 1;
  }
}
