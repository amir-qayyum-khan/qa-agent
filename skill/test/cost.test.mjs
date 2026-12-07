import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sumUsage, transcriptFiles, slugFor } from '../bin/cost.mjs';

const line = (id, model, ts, u = {}) => JSON.stringify({ type: 'assistant', timestamp: ts, message: { id, model,
  usage: { input_tokens: 10, cache_creation_input_tokens: 100, cache_read_input_tokens: 1000, output_tokens: 5, ...u } } });

test('the same message id on several lines is counted once', () => {
  const lines = [line('m1', 'claude-opus-5-5', '2026-11-20T10:00:00Z'), line('m1', 'claude-opus-5-5', '2026-11-20T10:00:01Z'), line('m1', 'claude-opus-5-5', '2026-11-20T10:00:02Z')];
  assert.deepEqual(sumUsage(lines, '2026-11-20T09:00:00Z'), { 'claude-opus-5-5': { input: 10, cacheWrite: 100, cacheRead: 1000, output: 5 } });
});

test('entries before the run started are excluded and models are kept apart', () => {
  const lines = [line('old', 'claude-opus-5-5', '2026-11-20T08:00:00Z'), line('a', 'claude-opus-5-5', '2026-11-20T10:00:00Z'),
    line('b', 'claude-haiku-5-5', '2026-11-20T10:00:00Z', { output_tokens: 7 }), 'not json', JSON.stringify({ type: 'user', timestamp: '2026-11-20T10:00:00Z' })];
  const r = sumUsage(lines, '2026-11-20T09:00:00Z');
  assert.deepEqual(Object.keys(r).sort(), ['claude-haiku-5-5', 'claude-opus-5-5']);
  assert.equal(r['claude-opus-5-5'].input, 10);
  assert.equal(r['claude-haiku-5-5'].output, 7);
});

test('slugFor turns every /, \\, :, and . into -', () => {
  assert.equal(slugFor('/work/2026/sample-app/web'), '-work-2026-sample-app-web');
  assert.equal(slugFor('/home/a/my.app'), '-home-a-my-app');
  assert.equal(slugFor('C:\\Users\\Amir\\app.v1'), 'C--Users-Amir-app-v1');
});

function fakeHome() {
  const home = mkdtempSync(join(tmpdir(), 'qa-home-'));
  const proj = join(home, '.claude', 'projects', '-w-dash');
  mkdirSync(join(proj, 'S1', 'subagents'), { recursive: true });
  writeFileSync(join(proj, 'S1.jsonl'), '');
  writeFileSync(join(proj, 'S1', 'subagents', 'agent-a.jsonl'), '');
  writeFileSync(join(proj, 'S2.jsonl'), '');
  return home;
}

test('with a session id only that session and its subagents are read', () => {
  const files = transcriptFiles({ home: fakeHome(), sessionId: 'S1', cwd: '/elsewhere' }).map((f) => f.split('/projects/')[1]).sort();
  assert.deepEqual(files, ['-w-dash/S1.jsonl', '-w-dash/S1/subagents/agent-a.jsonl']);
});

test('without a session id every session in the cwd project folder is read', () => {
  const files = transcriptFiles({ home: fakeHome(), cwd: '/w/dash' }).map((f) => f.split('/projects/')[1]).sort();
  assert.deepEqual(files, ['-w-dash/S1.jsonl', '-w-dash/S1/subagents/agent-a.jsonl', '-w-dash/S2.jsonl']);
});
