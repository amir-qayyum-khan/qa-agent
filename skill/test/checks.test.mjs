import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parsers, runChecks, countTests } from '../bin/checks.mjs';

const fx = (name) => readFileSync(new URL(`./fixtures/tools/${name}`, import.meta.url), 'utf8');

for (const [parser, file] of [['eslint', 'eslint.json'], ['ruff', 'ruff.json'], ['bandit', 'bandit.json'], ['semgrep', 'semgrep.json']]) {
  test(`${parser} parser counts 2 errors and 1 warning and fails`, () => {
    const r = parsers[parser](fx(file), 1);
    assert.deepEqual(r.counts, { error: 2, warning: 1, info: 0 });
    assert.equal(r.status, 'fail');
    assert.equal(r.top[0].severity, 'error');
    assert.equal(r.top.at(-1).severity, 'warning');
    assert.ok(r.top.every((t) => t.file && t.line && t.rule && t.message));
  });
}

test('junit parser counts failures and errors', () => {
  const r = parsers.junit(fx('pytest.xml'), 1);
  assert.deepEqual(r.counts, { error: 2, warning: 0, info: 0 });
  assert.equal(r.status, 'fail');
  assert.equal(r.top[0].rule, 'test_vat_rounds');
  assert.equal(r.top[1].message, "fixture 'org' not found");
});

test('clean output passes for every parser', () => {
  const clean = { eslint: '[{"filePath":"a.ts","messages":[]}]', ruff: '[]', bandit: '{"results":[]}', semgrep: '{"results":[],"errors":[]}', junit: '<testsuite tests="1"><testcase name="t"/></testsuite>', exit: '' };
  for (const [p, out] of Object.entries(clean)) assert.equal(parsers[p](out, 0).status, 'pass', p);
});

test('exit parser fails on a non-zero code', () => {
  assert.equal(parsers.exit('boom\n', 1).status, 'fail');
});

test('unparseable tool output is an error, not a pass', () => {
  assert.throws(() => parsers.eslint('Oops: config not found', 2));
});

const map = { files: [{ repo: 'app', path: 'a.ts', lang: 'ts' }], unitTests: { frontend: [], backend: [] } };
const repos = { app: { path: tmpdir() } };

test('a missing binary errors while another check in the same run still passes', async () => {
  const checks = [
    { name: 'broken', repo: 'app', cmd: ['nonexistent-bin-xyz', '{files}'], langs: ['ts'], parser: 'eslint', needsFiles: true },
    { name: 'ok', repo: 'app', cmd: ['node', '-e', 'console.log("[]")'], langs: ['py'], parser: 'ruff', needsFiles: false },
  ];
  const steps = await runChecks(checks, map, { runDir: mkdtempSync(join(tmpdir(), 'qa-ck-')), repos });
  assert.equal(steps[0].status, 'error');
  assert.match(steps[0].reason, /nonexistent-bin-xyz/);
  assert.equal(steps[1].status, 'pass');
});

test('needsFiles with no matching files is skipped with the exact reason', async () => {
  const checks = [{ name: 'ruff', repo: 'app', cmd: ['ruff', 'check', '{files}'], langs: ['py'], parser: 'ruff', needsFiles: true }];
  const [s] = await runChecks(checks, map, { runDir: mkdtempSync(join(tmpdir(), 'qa-ck-')), repos });
  assert.deepEqual([s.status, s.reason], ['skipped', 'no py files in feature']);
});

test('a check with no mapped unit tests is skipped with the exact reason', async () => {
  const checks = [{ name: 'pytest', repo: 'app', cmd: ['pytest', '{tests}'], langs: [], parser: 'junit', needsFiles: false, tests: 'backend' }];
  const [s] = await runChecks(checks, map, { runDir: mkdtempSync(join(tmpdir(), 'qa-ck-')), repos });
  assert.deepEqual([s.status, s.reason], ['skipped', 'no backend unit tests mapped']);
});

test('perTest runs once per test and merges the results', async () => {
  const m = { ...map, unitTests: { frontend: ['0', '3'], backend: [] } };
  const checks = [{ name: 'karma', repo: 'app', cmd: ['node', '-e', 'process.exit(Number(process.argv[1]))', '{test}'], langs: [], parser: 'exit', needsFiles: false, tests: 'frontend', perTest: true }];
  const [s] = await runChecks(checks, m, { runDir: mkdtempSync(join(tmpdir(), 'qa-ck-')), repos });
  assert.equal(s.status, 'fail');
  assert.equal(s.counts.error, 1);
});

test('a check past its timeout is an error with the reason', async () => {
  const checks = [{ name: 'slow', repo: 'app', cmd: ['sleep', '5'], langs: [], parser: 'exit', needsFiles: false, timeoutMs: 200 }];
  const [s] = await runChecks(checks, map, { runDir: mkdtempSync(join(tmpdir(), 'qa-ck-')), repos });
  assert.deepEqual([s.status, s.reason], ['error', 'timed out after 200 ms']);
});

test('junit with zero tests collected is an error, not a pass', () => {
  assert.throws(() => parsers.junit('<testsuites><testsuite tests="0" failures="0" errors="0" /></testsuites>', 5), /no tests collected/);
});

test('a crashed tool reports its Error line as the reason', async () => {
  const checks = [{ name: 'eslint', repo: 'app', cmd: ['node', '-e', 'console.log("Oops! Something went wrong! :(\\n\\nESLint: 8\\n\\nError: Failed to load plugin x"); process.exit(2)'], langs: [], parser: 'eslint', needsFiles: false }];
  const [s] = await runChecks(checks, map, { runDir: mkdtempSync(join(tmpdir(), 'qa-ck-')), repos });
  assert.equal(s.status, 'error');
  assert.equal(s.reason, 'unreadable eslint output: Error: Failed to load plugin x');
});

test('a junit run with no tests gives "no tests collected" as the reason', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'qa-ck-'));
  const checks = [{ name: 'pytest', repo: 'app', cmd: ['node', '-e', `require('fs').mkdirSync('${dir}/tools',{recursive:true});require('fs').writeFileSync('${dir}/tools/p.xml','<testsuite tests="0"/>');console.log('=== warnings summary ===')`], langs: [], parser: 'junit', needsFiles: false, outputFile: '{runDir}/tools/p.xml' }];
  const [s] = await runChecks(checks, map, { runDir: dir, repos });
  assert.equal(s.reason, 'unreadable junit output: no tests collected');
});

test('unit test checks are marked unit so the report can put them on the tests page', async () => {
  const m = { ...map, unitTests: { frontend: ['0'], backend: [] } };
  const checks = [
    { name: 'karma', repo: 'app', cmd: ['node', '-e', '0', '{test}'], langs: [], parser: 'exit', needsFiles: false, tests: 'frontend', perTest: true },
    { name: 'lint', repo: 'app', cmd: ['node', '-e', 'console.log("[]")'], langs: [], parser: 'ruff', needsFiles: false },
  ];
  const s = await runChecks(checks, m, { runDir: mkdtempSync(join(tmpdir(), 'qa-ck-')), repos });
  assert.deepEqual(s.map((x) => x.unit), [true, false]);
});

test('a tool that fails before printing JSON reports its last stderr line', async () => {
  const checks = [{ name: 'semgrep', repo: 'app', cmd: ['node', '-e', 'console.error("docker: Cannot connect to the Docker daemon"); process.exit(125)'], langs: [], parser: 'semgrep', needsFiles: false }];
  const [s] = await runChecks(checks, map, { runDir: mkdtempSync(join(tmpdir(), 'qa-ck-')), repos });
  assert.equal(s.status, 'error');
  assert.equal(s.reason, 'unreadable semgrep output: docker: Cannot connect to the Docker daemon (exit 125)');
});

test('{testModules} turns mapped test files into dotted module names (Django runner)', async () => {
  const m = { ...map, unitTests: { frontend: [], backend: ['organisation/tests/test_a.py', 'pkg/test_b.py'] } };
  const want = 'organisation.tests.test_a,pkg.test_b';
  const checks = [{ name: 'django', repo: 'app', cmd: ['node', '-e', `process.exit(process.argv.slice(1).join(',') === '${want}' ? 0 : 1)`, '{testModules}'], langs: [], parser: 'exit', needsFiles: false, tests: 'backend' }];
  const [s] = await runChecks(checks, m, { runDir: mkdtempSync(join(tmpdir(), 'qa-ck-')), repos });
  assert.equal(s.status, 'pass');
});

test('countTests reads Karma and Django totals, null when nothing ran', () => {
  assert.deepEqual(countTests('Executed 26 of 26 SUCCESS\nTOTAL: 26 SUCCESS\n'), { total: 26, failed: 0 });
  assert.deepEqual(countTests('TOTAL: 2 FAILED, 24 SUCCESS\n'), { total: 26, failed: 2 });
  assert.equal(countTests('Error: src/app/x.ts:3:1 - error TS2304: Cannot find name'), null);
  assert.deepEqual(countTests('Ran 36 tests in 2.1s\n\nOK\n'), { total: 36, failed: 0 });
  assert.deepEqual(countTests('Ran 13 tests in 1s\n\nFAILED (failures=2, errors=1)\n'), { total: 13, failed: 3 });
});

test('a step records how many tests ran, summed over perTest runs', async () => {
  const m = { ...map, unitTests: { frontend: ['a', 'b'], backend: [] } };
  const checks = [{ name: 'karma', repo: 'app', cmd: ['node', '-e', 'console.log("TOTAL: 1 FAILED, 2 SUCCESS")', '{test}'], langs: [], parser: 'exit', needsFiles: false, tests: 'frontend', perTest: true }];
  const [s] = await runChecks(checks, m, { runDir: mkdtempSync(join(tmpdir(), 'qa-ck-')), repos });
  assert.deepEqual(s.ran, { total: 6, failed: 2 });
});

test('env values get {runDir} and {qaDir}, and the coverage folder exists before the run', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'qa-ck-'));
  const checks = [{ name: 'env', repo: 'app', cmd: ['node', '-e', 'const fs=require("fs");process.exit(fs.existsSync(process.env.COV) && fs.existsSync(process.env.QA + "/skill/bin/checks.mjs") ? 0 : 1)'], langs: [], parser: 'exit', needsFiles: false, env: { COV: '{runDir}/coverage/app', QA: '{qaDir}' } }];
  const [s] = await runChecks(checks, map, { runDir: dir, repos });
  assert.equal(s.status, 'pass');
});
