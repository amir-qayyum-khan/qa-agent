import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { copyRepo, mutateLine, pickMutants, runMutation } from '../bin/mutation.mjs';

test('mutateLine flips the first operator it knows', () => {
  const cases = [
    ['if (a === b) {', 'ts', 'if (a !== b) {', '=== → !=='],
    ['ok = a !== b;', 'ts', 'ok = a === b;', '!== → ==='],
    ['return a && b;', 'ts', 'return a || b;', '&& → ||'],
    ['return a or b', 'py', 'return a and b', 'or → and'],
    ['flag = True', 'py', 'flag = False', 'True → False'],
    ['let x = false;', 'ts', 'let x = true;', 'false → true'],
    ['if (n >= 3) {', 'ts', 'if (n > 3) {', '>= → >'],
    ['if (n < max) {', 'ts', 'if (n <= max) {', '< → <='],
    ['total = a + b;', 'ts', 'total = a - b;', '+ → -'],
    ['if x == 1:', 'py', 'if x != 1:', '== → !='],
  ];
  for (const [line, lang, mutant, op] of cases) assert.deepEqual(mutateLine(line, lang), { mutant, op }, line);
});

test('mutateLine skips comments, imports and lines with nothing to flip', () => {
  for (const [line, lang] of [['// a === b', 'ts'], ['# a and b', 'py'], ["import { a } from 'b';", 'ts'], ['from x import y', 'py'], ['const a = b;', 'ts'], [' * true story', 'ts'], ['const f = (): Map<string, number> => x;', 'ts']])
    assert.equal(mutateLine(line, lang), null, line);
});

test('pickMutants spreads picks evenly over covered lines, deterministically', () => {
  const text = Array.from({ length: 20 }, (_, i) => `if (a === ${i}) {`).join('\n');
  const files = [{ repo: 'app', path: 'a.ts', lang: 'ts', text, covered: new Set(Array.from({ length: 20 }, (_, i) => i + 1)) }];
  const a = pickMutants(files, 4);
  assert.deepEqual(a.map((m) => m.line), [1, 6, 11, 16]);
  assert.deepEqual(pickMutants(files, 4), a);
  assert.equal(pickMutants([{ ...files[0], covered: new Set([2]) }], 4).length, 1);
});

/** A tiny git repo, its coverage and a "test" that fails when the code says !==. */
function fixture() {
  const repo = mkdtempSync(join(tmpdir(), 'qa-mut-repo-'));
  mkdirSync(join(repo, 'src'));
  const code = 'export function one(x) {\n  if (x === 1) return true;\n  return false;\n}\n';
  writeFileSync(join(repo, 'src', 'a.ts'), code);
  const git = (...a) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...a], { cwd: repo });
  git('init', '-q'); git('add', '.'); git('commit', '-qm', 'init');
  const runDir = mkdtempSync(join(tmpdir(), 'qa-mut-run-'));
  mkdirSync(join(runDir, 'coverage', 'app'), { recursive: true });
  writeFileSync(join(runDir, 'coverage', 'app', 'lcov.info'), 'SF:src/a.ts\nDA:2,1\nDA:3,0\nend_of_record\n');
  const script = 'const t=require("fs").readFileSync("src/a.ts","utf8");console.log(t.includes("!==")?"TOTAL: 1 FAILED, 0 SUCCESS":"TOTAL: 1 SUCCESS")';
  const cfg = { repos: { app: { path: repo } }, mutation: { maxMutants: 8, app: { kind: 'karma', cmd: ['node', '-e', script, '{test}'] } } };
  const map = { files: [{ repo: 'app', path: 'src/a.ts', lang: 'ts' }], unitTests: { app: ['t1'] } };
  return { repo, runDir, cfg, map, code };
}

test('runMutation kills a mutant in a copy and leaves the repo untouched', async () => {
  const { repo, runDir, cfg, map, code } = fixture();
  const r = await runMutation(runDir, cfg, map);
  assert.equal(r.status, 'done');
  assert.deepEqual([r.killed, r.survived.length, r.invalid, r.score], [1, 0, 0, 1]);
  assert.equal(readFileSync(join(repo, 'src', 'a.ts'), 'utf8'), code);
  assert.ok(!existsSync(join(runDir, 'mutation')), 'no copy inside the run folder');
  assert.ok(!readdirSync(tmpdir()).some((d) => d.startsWith('qa-mut-copy-app-')), 'temp copy removed');
});

test('uncommitted work in the repo is part of the copy', async () => {
  const { repo, runDir, cfg, map } = fixture();
  // Uncommitted edit: now the only mutable line is "a + b", which the fake test cannot catch.
  writeFileSync(join(repo, 'src', 'a.ts'), 'export function one(x) {\n  return x + 1;\n}\n');
  const r = await runMutation(runDir, cfg, map);
  assert.deepEqual(r.survived.map((s) => [s.path, s.line, s.op]), [['src/a.ts', 2, '+ → -']]);
});

test('a baseline that fails in the copy skips mutation with a reason', async () => {
  const { runDir, cfg, map } = fixture();
  cfg.mutation.app.cmd = ['node', '-e', 'console.log("TOTAL: 1 FAILED, 0 SUCCESS")'];
  const r = await runMutation(runDir, cfg, map);
  assert.equal(r.status, 'skipped');
  assert.match(r.reason, /baseline fails in copy/);
});

test('no coverage data means nothing to mutate', async () => {
  const { cfg, map } = fixture();
  const r = await runMutation(mkdtempSync(join(tmpdir(), 'qa-mut-run-')), cfg, map);
  assert.deepEqual([r.status, r.reason], ['skipped', 'no covered lines to mutate (coverage did not run)']);
});

test('a copy that fails reports the first error line without bash/tar noise', async () => {
  const { runDir, cfg, map } = fixture();
  const plain = mkdtempSync(join(tmpdir(), 'qa-mut-plain-'));
  mkdirSync(join(plain, 'src'));
  writeFileSync(join(plain, 'src', 'a.ts'), readFileSync(join(cfg.repos.app.path, 'src', 'a.ts')));
  cfg.repos.app.path = plain;
  const r = await runMutation(runDir, cfg, map);
  assert.equal(r.status, 'skipped');
  assert.doesNotMatch(r.reason, /Exiting with failure status/);
});

test('copyRepo copies tracked and untracked files, skips gitignored files, and links deps without bash/tar', async () => {
  const repo = mkdtempSync(join(tmpdir(), 'qa-mut-copy-src-'));
  mkdirSync(join(repo, 'src'));
  mkdirSync(join(repo, 'node_modules', 'pkg'), { recursive: true });
  writeFileSync(join(repo, '.gitignore'), 'node_modules/\nignored.txt\n');
  writeFileSync(join(repo, 'src', 'a.ts'), 'export const a = 1;\n');
  writeFileSync(join(repo, 'src', 'del.ts'), 'export const d = 1;\n');
  writeFileSync(join(repo, 'ignored.txt'), 'secret\n');
  writeFileSync(join(repo, 'node_modules', 'pkg', 'index.js'), 'module.exports = 1;\n');
  const git = (...a) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...a], { cwd: repo });
  git('init', '-q'); git('add', '.'); git('commit', '-qm', 'init');
  writeFileSync(join(repo, 'src', 'untracked.ts'), 'export const u = 2;\n');
  rmSync(join(repo, 'src', 'del.ts'));

  const dest = mkdtempSync(join(tmpdir(), 'qa-mut-copy-dst-'));
  const err = await copyRepo(repo, dest, ['node_modules']);
  assert.equal(err, null);
  assert.equal(existsSync(join(dest, 'src', 'a.ts')), true);
  assert.equal(existsSync(join(dest, 'src', 'untracked.ts')), true);
  assert.equal(existsSync(join(dest, 'src', 'del.ts')), false);
  assert.equal(existsSync(join(dest, 'ignored.txt')), false);
  assert.equal(existsSync(join(dest, 'node_modules', 'pkg', 'index.js')), true);
});

test('runMutation preserves CRLF line endings when mutating and restoring', async () => {
  const repo = mkdtempSync(join(tmpdir(), 'qa-mut-crlf-'));
  mkdirSync(join(repo, 'src'));
  const code = 'export function one(x) {\r\n  if (x === 1) return true;\r\n  return false;\r\n}\r\n';
  writeFileSync(join(repo, 'src', 'a.ts'), code);
  const git = (...a) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...a], { cwd: repo });
  git('init', '-q'); git('add', '.'); git('commit', '-qm', 'init');
  const runDir = mkdtempSync(join(tmpdir(), 'qa-mut-crlf-run-'));
  mkdirSync(join(runDir, 'coverage', 'app'), { recursive: true });
  writeFileSync(join(runDir, 'coverage', 'app', 'lcov.info'), 'SF:src/a.ts\nDA:2,1\nend_of_record\n');
  const script = 'const t=require("fs").readFileSync("src/a.ts","utf8");const hasCrlf=t.includes("\\r\\n");console.log(t.includes("!==") || !hasCrlf ? "TOTAL: 1 FAILED, 0 SUCCESS" : "TOTAL: 1 SUCCESS")';
  const cfg = { repos: { app: { path: repo } }, mutation: { maxMutants: 8, app: { kind: 'karma', cmd: ['node', '-e', script, '{test}'] } } };
  const map = { files: [{ repo: 'app', path: 'src/a.ts', lang: 'ts' }], unitTests: { app: ['t1'] } };

  const r = await runMutation(runDir, cfg, map);
  assert.equal(r.status, 'done');
  assert.equal(r.killed, 1);
  assert.equal(readFileSync(join(repo, 'src', 'a.ts'), 'utf8'), code);
});
