import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packSkill, parseFrontmatter, readZipEntries, validateSkillDir } from '../../scripts/pack-skill.mjs';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

function makeTempSkill(files) {
  const dir = mkdtempSync(join(tmpdir(), 'qa-pack-'));
  for (const [rel, content] of Object.entries(files)) {
    const abs = join(dir, rel);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content);
  }
  return dir;
}

test('parseFrontmatter parses scalars, quoted values, inline arrays, and bullet lists', () => {
  const md = `---
name: qa-report
description: "Use when reviewing code, PRs, or diffs for plain-language QA."
summary: 'Plain-language code review report.'
version: 1.0.0
tags: [code-review, qa, security]
use_cases:
  - Review a pull request
  - Audit a feature folder
---

# QA Report
Body text.
`;
  const { data, body } = parseFrontmatter(md);
  assert.equal(data.name, 'qa-report');
  assert.equal(data.description, 'Use when reviewing code, PRs, or diffs for plain-language QA.');
  assert.equal(data.summary, 'Plain-language code review report.');
  assert.equal(data.version, '1.0.0');
  assert.deepEqual(data.tags, ['code-review', 'qa', 'security']);
  assert.deepEqual(data.use_cases, ['Review a pull request', 'Audit a feature folder']);
  assert.match(body, /^# QA Report/);
});

test('parseFrontmatter throws when frontmatter is missing or unterminated', () => {
  assert.throws(() => parseFrontmatter('# No frontmatter'), /frontmatter/i);
  assert.throws(() => parseFrontmatter('---\nname: qa-report\n# Never closed'), /unterminated/i);
});

test('validateSkillDir accepts valid skill and excludes LISTING.md and logo.png', () => {
  const dir = makeTempSkill({
    'SKILL.md': '---\nname: sample-skill\ndescription: Use when testing valid packaging.\n---\n\n# Sample\n',
    'references/guide.md': '# Guide\nKeep it concise.\n',
    'LISTING.md': '# Listing\nShould be excluded.\n',
    'logo.png': Buffer.from([0x89, 0x50, 0x4e, 0x47]),
  });
  const res = validateSkillDir(dir);
  assert.equal(res.valid, true, res.errors.join('; '));
  assert.equal(res.meta.name, 'sample-skill');
  assert.deepEqual(res.files, ['SKILL.md', 'references/guide.md']);
});

test('validateSkillDir rejects invalid names and missing or oversized descriptions', () => {
  for (const badName of ['QA-Report', 'qa_report', '-qa', 'qa-', 'a'.repeat(65)]) {
    const dir = makeTempSkill({
      'SKILL.md': `---\nname: ${badName}\ndescription: Use when testing.\n---\n`,
    });
    const res = validateSkillDir(dir);
    assert.equal(res.valid, false, `Expected ${badName} to fail`);
  }

  const noDesc = makeTempSkill({ 'SKILL.md': '---\nname: valid-name\n---\n' });
  assert.equal(validateSkillDir(noDesc).valid, false);

  const longDesc = makeTempSkill({
    'SKILL.md': `---\nname: valid-name\ndescription: ${'x'.repeat(1025)}\n---\n`,
  });
  assert.equal(validateSkillDir(longDesc).valid, false);
});

test('validateSkillDir rejects hardcoded local paths in skill markdown', () => {
  for (const badPath of ['~/.claude/skills/qa', '/home/amir/work', '/Users/alice/code', '/mnt/Ubuntu/work']) {
    const dir = makeTempSkill({
      'SKILL.md': '---\nname: valid-name\ndescription: Use when checking paths.\n---\n',
      'references/guide.md': `Read from ${badPath} before running.\n`,
    });
    const res = validateSkillDir(dir);
    assert.equal(res.valid, false, `Expected ${badPath} to fail`);
    assert.match(res.errors.join('\n'), /local path/i);
  }
});

test('validateSkillDir rejects binary image or PDF files inside included skill files', () => {
  const dir = makeTempSkill({
    'SKILL.md': '---\nname: valid-name\ndescription: Use when checking binaries.\n---\n',
    'references/diagram.png': Buffer.from([0x89, 0x50, 0x4e, 0x47]),
    'references/spec.pdf': '%PDF-1.4',
  });
  const res = validateSkillDir(dir);
  assert.equal(res.valid, false);
  assert.match(res.errors.join('\n'), /diagram\.png/);
  assert.match(res.errors.join('\n'), /spec\.pdf/);
});

test('packSkill creates zip with SKILL.md at root and omits LISTING.md and logo.png', () => {
  const dir = makeTempSkill({
    'SKILL.md': '---\nname: sample-skill\ndescription: Use when packing a zip.\n---\n\n# Sample\n',
    'references/guide.md': '# Guide\nPlain text.\n',
    'LISTING.md': '# Excluded\n',
    'logo.png': Buffer.from([0x89, 0x50, 0x4e, 0x47]),
  });
  const outDir = mkdtempSync(join(tmpdir(), 'qa-dist-'));
  const zipPath = join(outDir, 'sample-skill.zip');
  const packed = packSkill(dir, zipPath);

  assert.equal(packed.outZipPath, zipPath);
  assert.ok(packed.bytes > 0);
  assert.deepEqual(readZipEntries(zipPath), ['SKILL.md', 'references/guide.md']);
  if (spawnSync('unzip', ['-v']).status === 0) {
    execFileSync('unzip', ['-t', zipPath]);
    const entries = execFileSync('unzip', ['-Z1', zipPath], { encoding: 'utf8' })
      .trim()
      .split('\n')
      .sort();
    assert.deepEqual(entries, ['SKILL.md', 'references/guide.md']);
  }
});

test('validateSkillDir passes on packages/qa-report', () => {
  const res = validateSkillDir(join(REPO_ROOT, 'packages/qa-report'));
  assert.equal(res.valid, true, res.errors.join('; '));
  assert.equal(res.meta.name, 'qa-report');
  assert.ok(res.files.includes('SKILL.md'));
  assert.ok(res.files.includes('references/plain-language-guide.md'));
  assert.equal(res.files.includes('LISTING.md'), false);
  assert.equal(res.files.includes('logo.png'), false);
});
