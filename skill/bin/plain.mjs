// Step 6c: merge the plain-language rewrites qa-plain wrote (<runDir>/plain/<chunk>.json) into the findings.
// Usage: node plain.mjs <runDir>
// Only `why` and `fix` change. Title, file, line and severity stay as the reviewer wrote them (proofs match on
// the title), and the reviewer's own wording is kept under `orig`.
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { readJson, writeJson, isMain } from '../lib/util.mjs';

/**
 * Merge every plain/<id>.json into findings/<id>.json. A rewrite that does not line up one-to-one is skipped.
 * @param {string} runDir
 * @returns {{files:number, merged:number, skipped:string[]}}
 */
export function mergePlain(runDir) {
  const out = { files: 0, merged: 0, skipped: [] };
  const dir = join(runDir, 'plain');
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir).filter((n) => n.endsWith('.json'))) {
    const findingsPath = join(runDir, 'findings', name);
    const findings = readJson(findingsPath, null);
    const plain = readJson(join(dir, name), null);
    if (!Array.isArray(findings)) { out.skipped.push(`${name}: no findings file`); continue; }
    if (!Array.isArray(plain)) { out.skipped.push(`${name}: rewrite is not a list`); continue; }
    if (plain.length !== findings.length) { out.skipped.push(`${name}: ${plain.length} rewrites for ${findings.length} findings`); continue; }
    // An agent wrote these, so check every row before touching anything.
    const bad = plain.findIndex((p) => !p || ['why', 'fix'].some((k) => typeof p[k] !== 'string' || !p[k].trim()));
    if (bad !== -1) {
      const k = ['why', 'fix'].find((x) => typeof plain[bad]?.[x] !== 'string' || !plain[bad][x].trim());
      out.skipped.push(`${name}: empty ${k} in row ${bad + 1}`);
      continue;
    }
    findings.forEach((f, i) => {
      f.orig ??= { why: f.why, fix: f.fix };
      f.why = plain[i].why.trim();
      f.fix = plain[i].fix.trim();
    });
    writeJson(findingsPath, findings);
    out.files++;
    out.merged += findings.length;
  }
  return out;
}

if (isMain(import.meta.url)) {
  try {
    const r = mergePlain(process.argv[2]);
    console.log(`plain: ${r.merged} findings rewritten in ${r.files} files${r.skipped.length ? ` · skipped ${r.skipped.join('; ')}` : ''}`);
  } catch (e) {
    console.log(`plain error: ${e.message}`);
    process.exitCode = 1;
  }
}
