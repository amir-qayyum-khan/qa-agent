import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { entry, recordTrend } from '../bin/trend.mjs';

/** A minimal run folder; `extra` maps file names to JSON content. */
function run(id, extra = {}) {
  const dir = join(mkdtempSync(join(tmpdir(), 'qa-tr-')), id);
  mkdirSync(join(dir, 'findings'), { recursive: true });
  const files = { 'run.json': { project: 'p', feature: 'f', startedAt: '2026-11-21T10:00:00Z' }, ...extra };
  for (const [f, v] of Object.entries(files)) {
    mkdirSync(join(dir, f, '..'), { recursive: true });
    writeFileSync(join(dir, f), JSON.stringify(v));
  }
  return dir;
}

const full = {
  'checks.json': { steps: [
    { name: 'karma', unit: true, status: 'pass', counts: {}, top: [], ran: { total: 26, failed: 0 } },
    { name: 'django', unit: true, status: 'fail', counts: {}, top: [], ran: { total: 10, failed: 2 } },
    { name: 'eslint', status: 'pass', counts: {}, top: [] },
  ] },
  'coverage.json': { status: 'done', files: [], total: { lines: 10, hit: 7, pct: 70 } },
  'findings/c1.json': [{ severity: 'high', file: 'a', line: 1, title: 't' }, { severity: 'low', file: 'b', line: 2, title: 'u' }],
  'unit/prove.json': { status: 'done', items: [{ result: 'confirmed' }, { result: 'not-reproduced' }] },
  'mutation.json': { status: 'done', score: 0.75 },
};

test('entry sums unit tests and reads every metric', () => {
  const e = entry(run('20261121-1000', full));
  assert.deepEqual(e, { runId: '20261121-1000', date: '2026-11-21', unit: { total: 36, failed: 2 }, coveragePct: 70, findings: 2, high: 1, confirmed: 1, e2ePass: null, e2eFail: null, mutationScore: 0.75 });
});

test('parts that did not run stay null', () => {
  const e = entry(run('20261121-1100'));
  assert.deepEqual([e.unit, e.coveragePct, e.confirmed, e.mutationScore], [null, null, null, null]);
});

test('recordTrend appends, replaces the same run, and returns the previous run', () => {
  const kdir = mkdtempSync(join(tmpdir(), 'qa-kn-'));
  const a = run('20261121-0900', full);
  const b = run('20261121-1000', { ...full, 'coverage.json': { status: 'done', files: [], total: { pct: 72 } } });
  assert.equal(recordTrend(a, kdir).prev, null);
  recordTrend(b, kdir);
  const again = recordTrend(b, kdir);
  assert.equal(again.prev.runId, '20261121-0900');
  assert.equal(again.cur.coveragePct, 72);
  const lines = readFileSync(join(kdir, 'f.trend.jsonl'), 'utf8').trim().split('\n');
  assert.equal(lines.length, 2);
  assert.deepEqual(JSON.parse(readFileSync(join(b, 'trend.json'), 'utf8')).prev.runId, '20261121-0900');
});

test('a corrupt trend line is skipped, not fatal', () => {
  const kdir = mkdtempSync(join(tmpdir(), 'qa-kn-'));
  writeFileSync(join(kdir, 'f.trend.jsonl'), 'not json\n');
  assert.equal(recordTrend(run('20261121-1200'), kdir).prev, null);
});

test('recordTrend creates the knowledge folder for a new project', () => {
  const kdir = join(mkdtempSync(join(tmpdir(), 'qa-kn-')), 'new', 'knowledge');
  assert.equal(recordTrend(run('20261121-1300'), kdir).prev, null);
});
