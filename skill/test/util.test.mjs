import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, resolveProject, esc, runCmd } from '../lib/util.mjs';

const FIXTURE_PROJECTS = fileURLToPath(new URL('./fixtures/projects', import.meta.url));

test('resolveProject finds sample from a nested directory', () => {
  process.env.QA_PROJECTS_DIR = FIXTURE_PROJECTS;
  try {
    assert.equal(resolveProject('/tmp/qa-sample/frontend/e2e'), 'sample');
  } finally {
    delete process.env.QA_PROJECTS_DIR;
  }
});

test('resolveProject throws for a directory no project owns', () => {
  assert.throws(() => resolveProject('/tmp'), /No qa project/);
});

test('loadConfig names the missing required field', () => {
  process.env.QA_PROJECTS_DIR = FIXTURE_PROJECTS;
  try {
    assert.throws(() => loadConfig('demo'), { message: 'qa.config: missing features' });
  } finally {
    delete process.env.QA_PROJECTS_DIR;
  }
});

test('loadConfig expands <root> in the sample config', () => {
  process.env.QA_PROJECTS_DIR = FIXTURE_PROJECTS;
  try {
    const cfg = loadConfig('sample');
    assert.equal(cfg.repos.frontend.path, '/tmp/qa-sample/frontend');
    assert.ok(!JSON.stringify(cfg).includes('<root>'));
  } finally {
    delete process.env.QA_PROJECTS_DIR;
  }
});

test('loadConfig safely expands env vars with quotes, backslashes, and newlines', () => {
  const dir = mkdtempSync(join(tmpdir(), 'qa-proj-'));
  const appRoot = join(dir, 'app');
  mkdirSync(join(dir, 'proj'), { recursive: true });
  mkdirSync(join(appRoot, 'e2e'), { recursive: true });
  writeFileSync(join(appRoot, 'e2e', '.env.e2e'), 'SPECIAL_VAL="a\\"b\\\\c"\n');
  writeFileSync(join(dir, 'proj', 'qa.config.json'), JSON.stringify({
    name: 'proj',
    root: appRoot,
    rulesFiles: [],
    repos: { app: { path: '<root>' } },
    app: { backendUrl: 'http://127.0.0.1:8000', frontendUrl: 'http://127.0.0.1:4200' },
    e2e: { dir: '<root>/e2e', envFile: '.env.e2e' },
    checks: [],
    load: { vars: { special: '${SPECIAL_VAL}', multi: '${MULTI_VAL}' } },
    features: { checkout: { aliases: [] } },
  }));
  process.env.QA_PROJECTS_DIR = dir;
  process.env.MULTI_VAL = 'line1\nline2\\end"quote';
  try {
    const cfg = loadConfig('proj');
    assert.equal(cfg.load.vars.special, 'a\\"b\\\\c');
    assert.equal(cfg.load.vars.multi, 'line1\nline2\\end"quote');
  } finally {
    delete process.env.QA_PROJECTS_DIR;
    delete process.env.MULTI_VAL;
  }
});

test('esc escapes the five HTML characters', () => {
  assert.equal(esc('<script>&"\''), '&lt;script&gt;&amp;&quot;&#39;');
});

test('runCmd reports a missing binary instead of throwing', async () => {
  const r = await runCmd(['nonexistent-bin-xyz']);
  assert.ok(r.spawnError);
  assert.equal(r.code, null);
});

test('runCmd kills a command that runs past its timeout', async () => {
  const r = await runCmd(['sleep', '5'], { timeoutMs: 200 });
  assert.equal(r.timedOut, true);
});

test('isMain is false for a module imported by a test', async () => {
  const { isMain } = await import('../lib/util.mjs');
  assert.equal(isMain(import.meta.url.replace('util.test', 'other')), false);
});

test('runCmd timeout also stops grandchildren that hold the output open', async () => {
  const t0 = Date.now();
  const r = await runCmd(['sh', '-c', 'sleep 6 | cat'], { timeoutMs: 300 });
  assert.equal(r.timedOut, true);
  assert.ok(Date.now() - t0 < 3000, `took ${Date.now() - t0} ms`);
});
