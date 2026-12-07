import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { parseLcov, featureCoverage, fileHits, runCoverage } from '../bin/coverage.mjs';

const lcov = (file, da) => `TN:\nSF:${file}\n${da.map(([l, h]) => `DA:${l},${h}`).join('\n')}\nend_of_record\n`;

test('parseLcov merges files by the highest hit count per line', () => {
  const m = parseLcov([lcov('src/a.ts', [[1, 0], [2, 3]]), lcov('src/a.ts', [[1, 2], [3, 0]])]);
  assert.deepEqual([...m.get('src/a.ts')], [[1, 2], [2, 3], [3, 0]]);
});

test('featureCoverage keeps code files only and normalises paths', () => {
  const map = { files: [
    { repo: 'frontend', path: 'src/a.ts', lang: 'ts' },
    { repo: 'frontend', path: 'src/a.spec.ts', lang: 'ts' },
    { repo: 'frontend', path: 'src/a.html', lang: 'html' },
    { repo: 'backend', path: 'org/views.py', lang: 'py' },
    { repo: 'backend', path: 'org/tests/test_views.py', lang: 'py' },
  ] };
  const byRepo = {
    frontend: parseLcov([lcov('./src/a.ts', [[1, 1], [2, 0], [3, 1], [4, 1]])]),
    backend: parseLcov([lcov('/repo/be/org/views.py', [[1, 1], [2, 0]])]),
  };
  const r = featureCoverage(map, byRepo, { frontend: '/repo/fe', backend: '/repo/be' });
  assert.deepEqual(r.files.map((f) => [f.path, f.lines, f.hit, f.pct, f.loaded]), [
    ['src/a.ts', 4, 3, 75, true], ['org/views.py', 2, 1, 50, true],
  ]);
  assert.deepEqual(r.total, { lines: 6, hit: 4, pct: 67 });
});

test('fileHits matches Windows lcov paths against POSIX map paths', () => {
  const data = parseLcov([lcov('C:\\Repo\\src\\a.ts', [[1, 1], [2, 0]])]);
  const hits = fileHits(data, 'src/a.ts', 'C:\\repo', 'win32');
  assert.equal(hits?.get(1), 1);
  assert.equal(hits?.get(2), 0);
});

test('a file no test loads shows as 0% and not loaded', () => {
  const r = featureCoverage({ files: [{ repo: 'frontend', path: 'src/b.ts', lang: 'ts' }] }, { frontend: new Map() }, { frontend: '/x' });
  assert.deepEqual(r.files[0], { repo: 'frontend', path: 'src/b.ts', lines: 0, hit: 0, pct: 0, loaded: false });
  assert.equal(r.total.pct, null);
});

test('repos with no coverage data are left out, not reported as 0%', () => {
  const r = featureCoverage({ files: [{ repo: 'backend', path: 'a.py', lang: 'py' }] }, {}, { backend: '/x' });
  assert.deepEqual(r.files, []);
});

test('runCoverage reads every lcov file under coverage/<repo>/ and writes coverage.json', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'qa-cov-'));
  mkdirSync(join(dir, 'coverage', 'frontend', '123'), { recursive: true });
  writeFileSync(join(dir, 'coverage', 'frontend', '123', 'lcov.info'), lcov('src/a.ts', [[1, 1], [2, 0]]));
  const map = { files: [{ repo: 'frontend', path: 'src/a.ts', lang: 'ts' }] };
  const r = await runCoverage(dir, { repos: { frontend: { path: '/fe' } }, coverage: {} }, map);
  assert.equal(r.status, 'done');
  assert.equal(r.files[0].pct, 50);
});

test('no coverage data at all is skipped with a reason', async () => {
  const r = await runCoverage(mkdtempSync(join(tmpdir(), 'qa-cov-')), { repos: {}, coverage: {} }, { files: [] });
  assert.deepEqual([r.status, r.reason], ['skipped', 'no coverage data (unit tests did not run)']);
});

test('a relative runDir still works when the convert command runs in the repo folder', async () => {
  const base = mkdtempSync(join(tmpdir(), 'qa-cov-'));
  process.chdir(base);
  const dir = join(base, 'run');
  mkdirSync(join(dir, 'coverage', 'backend'), { recursive: true });
  const repo = mkdtempSync(join(tmpdir(), 'qa-repo-'));
  const cmd = ['node', '-e', 'require("fs").writeFileSync(process.argv[1], "SF:a.py\\nDA:1,1\\nend_of_record\\n")', '{runDir}/coverage/backend/b.lcov'];
  const rel = relative(process.cwd(), dir);
  const r = await runCoverage(rel, { repos: { backend: { path: repo } }, coverage: { backend: { lcovCmd: cmd } } }, { files: [{ repo: 'backend', path: 'a.py', lang: 'py' }] });
  assert.equal(r.status, 'done');
  assert.equal(r.reason, undefined);
});
