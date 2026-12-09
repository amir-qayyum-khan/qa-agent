import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveFeature, parseArgs, startRun } from '../bin/start.mjs';
import { readJson } from '../lib/util.mjs';

const FIXTURE_PROJECTS = fileURLToPath(new URL('./fixtures/projects', import.meta.url));

const features = { 'working-tab': { aliases: ['wt', 'working tab'] }, heading: { aliases: ['headings'] } };

test('resolveFeature matches the key, an alias, or a spaced alias, case-insensitively', () => {
  assert.equal(resolveFeature('working-tab', features), 'working-tab');
  assert.equal(resolveFeature('WT', features), 'working-tab');
  assert.equal(resolveFeature('working tab', features), 'working-tab');
  assert.equal(resolveFeature('Headings', features), 'heading');
  assert.equal(resolveFeature('scenario', features), null);
});

test('parseArgs reads the feature words and every flag', () => {
  assert.deepEqual(parseArgs(['working', 'tab', '--only', 'quality,review', '--target', 'stage', '--load-writes', '--cases', 'a.csv']), {
    feature: 'working tab', only: 'quality,review', target: 'stage', cases: 'a.csv', loadWrites: true, refreshMap: false,
    flags: ['--only', 'quality,review', '--target', 'stage', '--load-writes', '--cases', 'a.csv'] });
  assert.equal(parseArgs(['heading']).target, 'local');
});

test('parseArgs refuses a target other than local or stage', () => {
  assert.throws(() => parseArgs(['heading', '--target', 'https://x.com']), /local or stage/);
});

test('startRun creates the run folder and run.json for the sample project', async () => {
  const runsRoot = mkdtempSync(join(tmpdir(), 'qa-runs-'));
  process.env.QA_PROJECTS_DIR = FIXTURE_PROJECTS;
  try {
    const r = await startRun('/tmp/qa-sample/frontend', ['bill', '--only', 'quality'], { runsRoot, knowledgeDir: mkdtempSync(join(tmpdir(), 'qa-kn-')) });
    assert.equal(r.project, 'sample');
    assert.equal(r.feature, 'billing');
    assert.ok(r.runDir.startsWith(join(runsRoot, 'sample', 'billing')));
    const run = readJson(join(r.runDir, 'run.json'));
    assert.equal(run.target, 'local');
    assert.deepEqual(run.flags, ['--only', 'quality']);
    assert.ok(existsSync(join(r.runDir, 'run.json')));
    assert.equal(r.mapFresh, false);
    assert.ok(r.qaRoot && existsSync(join(r.qaRoot, 'skill', 'bin', 'start.mjs')));
  } finally {
    delete process.env.QA_PROJECTS_DIR;
  }
});

test('startRun lists the known features when the name is unknown', async () => {
  process.env.QA_PROJECTS_DIR = FIXTURE_PROJECTS;
  try {
    await assert.rejects(startRun('/tmp/qa-sample', ['nope'], { runsRoot: tmpdir() }), /Unknown feature "nope". Known: billing, checkout/);
  } finally {
    delete process.env.QA_PROJECTS_DIR;
  }
});

test('startRun reuses a cached map whose files have no new commits', async () => {
  const { execFileSync } = await import('node:child_process');
  const dir = mkdtempSync(join(tmpdir(), 'qa-start-git-'));
  const projectsDir = join(dir, 'projects');
  const fe = join(dir, 'repo-fe');
  mkdirSync(join(projectsDir, 'sample'), { recursive: true });
  mkdirSync(join(fe, 'src'), { recursive: true });
  const git = (...a) => execFileSync('git', ['-C', fe, '-c', 'user.name=Test', '-c', 'user.email=t@example.com', ...a], { encoding: 'utf8' }).trim();
  git('init');
  const filePath = 'src/billing.ts';
  writeFileSync(join(fe, filePath), 'export const total = 1;\n');
  git('add', filePath);
  git('commit', '-qm', 'init');
  const sha = git('log', '-1', '--format=%H', '--', filePath);

  writeFileSync(join(projectsDir, 'sample', 'qa.config.json'), JSON.stringify({
    name: 'sample',
    root: fe,
    rulesFiles: [],
    repos: { frontend: { path: fe, graph: 'graph.json' } },
    app: { backendUrl: 'http://127.0.0.1:8000', frontendUrl: 'http://127.0.0.1:4200' },
    e2e: { dir: join(fe, 'e2e'), envFile: '.env.e2e' },
    checks: [],
    load: {},
    features: { billing: { aliases: [] } },
  }));

  const knowledgeDir = mkdtempSync(join(tmpdir(), 'qa-kn-'));
  writeFileSync(join(knowledgeDir, 'billing.map.json'), JSON.stringify({ files: [{ repo: 'frontend', path: filePath }], heads: { frontend: sha } }));
  writeFileSync(join(fe, 'src', 'preexisting-untracked.ts'), '// keep me\n');

  process.env.QA_PROJECTS_DIR = projectsDir;
  try {
    const r = await startRun(fe, ['billing'], { runsRoot: mkdtempSync(join(tmpdir(), 'qa-runs-')), knowledgeDir });
    assert.equal(r.mapFresh, true);
    assert.deepEqual(readJson(join(r.runDir, 'map.json')).heads, { frontend: sha });
    assert.deepEqual(readJson(join(r.runDir, 'run.json')).baselineUntracked, { frontend: ['src/preexisting-untracked.ts'] });
  } finally {
    delete process.env.QA_PROJECTS_DIR;
  }
});

test('--mutation is a flag, not part of the feature name', () => {
  const a = parseArgs(['working', 'tab', '--mutation']);
  assert.equal(a.feature, 'working tab');
  assert.deepEqual(a.flags, ['--mutation']);
});

test('--council is a flag, not part of the feature name', () => {
  const a = parseArgs(['heading', '--council']);
  assert.equal(a.feature, 'heading');
  assert.deepEqual(a.flags, ['--council']);
});
