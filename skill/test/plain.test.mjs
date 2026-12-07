import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mergePlain } from '../bin/plain.mjs';

/** A run folder with one findings file and, optionally, its plain rewrite. */
function run(findings, plain) {
  const dir = mkdtempSync(join(tmpdir(), 'qa-pl-'));
  mkdirSync(join(dir, 'findings'));
  mkdirSync(join(dir, 'plain'));
  writeFileSync(join(dir, 'findings', 'c001.json'), JSON.stringify(findings));
  if (plain !== undefined) writeFileSync(join(dir, 'plain', 'c001.json'), JSON.stringify(plain));
  return dir;
}
const f = (n) => ({ severity: 'high', category: 'bug', file: 'a.ts', line: n, title: `T${n}`, why: `raw why ${n}`, fix: `raw fix ${n}` });
const read = (dir) => JSON.parse(readFileSync(join(dir, 'findings', 'c001.json'), 'utf8'));

test('plain why and fix replace the originals, which are kept under orig', () => {
  const dir = run([f(1), f(2)], [{ why: 'Easy 1', fix: 'Do 1' }, { why: 'Easy 2', fix: 'Do 2' }]);
  assert.deepEqual(mergePlain(dir), { files: 1, merged: 2, skipped: [] });
  const [a] = read(dir);
  assert.deepEqual([a.why, a.fix, a.orig], ['Easy 1', 'Do 1', { why: 'raw why 1', fix: 'raw fix 1' }]);
  assert.deepEqual([a.title, a.file, a.line, a.severity], ['T1', 'a.ts', 1, 'high']);
});

test('merging twice keeps the first original', () => {
  const dir = run([f(1)], [{ why: 'Easy', fix: 'Do' }]);
  mergePlain(dir);
  writeFileSync(join(dir, 'plain', 'c001.json'), JSON.stringify([{ why: 'Easier', fix: 'Do it' }]));
  mergePlain(dir);
  assert.deepEqual(read(dir)[0].orig, { why: 'raw why 1', fix: 'raw fix 1' });
  assert.equal(read(dir)[0].why, 'Easier');
});

test('a rewrite with the wrong count or an empty field is skipped, findings untouched', () => {
  const short = run([f(1), f(2)], [{ why: 'Easy', fix: 'Do' }]);
  assert.deepEqual(mergePlain(short).skipped, ['c001.json: 1 rewrites for 2 findings']);
  assert.equal(read(short)[0].why, 'raw why 1');
  const empty = run([f(1)], [{ why: ' ', fix: 'Do' }]);
  assert.match(mergePlain(empty).skipped[0], /empty why/);
  const junk = run([f(1)], 'not an array');
  assert.equal(mergePlain(junk).skipped.length, 1);
});

test('a findings file with no rewrite is left alone', () => {
  const dir = run([f(1)]);
  assert.deepEqual(mergePlain(dir), { files: 0, merged: 0, skipped: [] });
});
