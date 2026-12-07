// Step 7a: record this run's test numbers in <knowledge>/<feature>.trend.jsonl and compare with the last run.
// Usage: node trend.mjs <runDir>   writes trend.json {prev, cur} for the report
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { writeJson, isMain, QA_ROOT } from '../lib/util.mjs';
import { loadRun, pwTests } from './report.mjs';

/**
 * This run's numbers. A part that did not run is null, so it is never read as zero.
 * @param {string} runDir
 * @returns {{runId,date,unit:{total,failed}|null,coveragePct,findings,high,confirmed,e2ePass,e2eFail,mutationScore}}
 */
export function entry(runDir) {
  const d = loadRun(runDir);
  const ran = (Array.isArray(d.checks?.steps) ? d.checks.steps : []).filter((s) => s.unit && s.ran).map((s) => s.ran);
  const tests = d.pw ? pwTests(d.pw) : null;
  const prove = Array.isArray(d.prove?.items) ? d.prove.items : null;
  return {
    runId: basename(runDir),
    date: (d.run.startedAt ?? '').slice(0, 10),
    unit: ran.length ? ran.reduce((a, b) => ({ total: a.total + b.total, failed: a.failed + b.failed })) : null,
    coveragePct: d.coverage?.status === 'done' ? d.coverage.total?.pct ?? null : null,
    findings: d.findings.length,
    high: d.findings.filter((f) => f.severity === 'high').length,
    confirmed: prove ? prove.filter((p) => p.result === 'confirmed').length : null,
    e2ePass: tests ? tests.filter((t) => t.status === 'pass').length : null,
    e2eFail: tests ? tests.filter((t) => t.status === 'fail').length : null,
    mutationScore: d.mutation?.status === 'done' ? d.mutation.score : null,
  };
}

/**
 * Add or replace this run in the feature's trend file and find the run before it.
 * @param {string} runDir
 * @param {string} knowledgeDir
 * @returns {{prev:object|null, cur:object}} also written to <runDir>/trend.json
 */
export function recordTrend(runDir, knowledgeDir) {
  const cur = entry(runDir);
  const feature = loadRun(runDir).run.feature;
  mkdirSync(knowledgeDir, { recursive: true });
  const file = join(knowledgeDir, `${feature}.trend.jsonl`);
  const parse = (l) => { try { return JSON.parse(l); } catch { return null; } };
  const old = existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map(parse).filter(Boolean) : [];
  const others = old.filter((e) => e.runId !== cur.runId);
  // Rerunning the same run (e.g. after a fix) replaces its line instead of adding a duplicate.
  if (others.length !== old.length) writeFileSync(file, others.concat(cur).map((e) => JSON.stringify(e)).join('\n') + '\n');
  else appendFileSync(file, `${JSON.stringify(cur)}\n`);
  const prev = others.filter((e) => e.runId < cur.runId).at(-1) ?? null;
  const out = { prev, cur };
  writeJson(join(runDir, 'trend.json'), out);
  return out;
}

if (isMain(import.meta.url)) {
  try {
    const runDir = process.argv[2];
    const project = loadRun(runDir).run.project;
    const { prev, cur } = recordTrend(runDir, process.argv[3] ?? join(QA_ROOT, 'projects', project, 'knowledge'));
    console.log(`trend: ${prev ? `vs ${prev.runId}` : 'first run'} · unit ${cur.unit ? `${cur.unit.total - cur.unit.failed}/${cur.unit.total}` : '—'} · coverage ${cur.coveragePct ?? '—'}%`);
  } catch (e) {
    console.log(`trend error: ${e.message}`);
    process.exitCode = 1;
  }
}
