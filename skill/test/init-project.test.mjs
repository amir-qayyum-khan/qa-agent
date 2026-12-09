import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { detectProjectLayout, initProject } from '../../scripts/init-project.mjs';
import { loadConfig } from '../lib/util.mjs';

test('initProject scaffolds single-repo e2e folders, starter files, and valid qa.config.json', () => {
  const base = mkdtempSync(join(tmpdir(), 'qa-init-single-'));
  const projectDir = join(base, 'my-single-app');
  const projectsRoot = join(base, 'qa-projects');
  mkdirSync(projectDir, { recursive: true });

  const res = initProject({ projectDir, projectsRoot });
  assert.equal(res.projectName, 'my-single-app');
  assert.equal(res.e2eDir, join(projectDir, 'e2e'));

  for (const rel of [
    'e2e/specs',
    'e2e/catalog',
    'e2e/fixtures',
    'e2e/.auth',
    'e2e/.env.e2e.example',
    'e2e/catalog/README.md',
    'e2e/.gitignore',
    'e2e/playwright.config.ts',
    'e2e/global-setup.ts',
  ]) {
    assert.ok(existsSync(join(projectDir, rel)), `expected ${rel} to exist`);
  }

  const gi = readFileSync(join(projectDir, 'e2e/.gitignore'), 'utf8');
  assert.match(gi, /^\.env\.e2e$/m);
  assert.match(gi, /^\.auth\/$/m);
  assert.ok(existsSync(res.configPath));

  process.env.QA_PROJECTS_DIR = projectsRoot;
  try {
    const cfg = loadConfig('my-single-app');
    assert.equal(cfg.e2e.dir, join(projectDir, 'e2e'));
    assert.equal(cfg.repos.app.path, projectDir);
  } finally {
    delete process.env.QA_PROJECTS_DIR;
  }
});

test('initProject detects frontend + backend monorepo layout and places e2e under frontend/e2e', () => {
  const base = mkdtempSync(join(tmpdir(), 'qa-init-mono-'));
  const projectDir = join(base, 'My_Mono_App');
  const projectsRoot = join(base, 'qa-projects');
  mkdirSync(join(projectDir, 'frontend'), { recursive: true });
  mkdirSync(join(projectDir, 'backend'), { recursive: true });

  const layout = detectProjectLayout(projectDir);
  assert.equal(layout.e2eSubdir, 'frontend/e2e');
  assert.deepEqual(Object.keys(layout.repos).sort(), ['backend', 'frontend']);

  const res = initProject({ projectDir, projectsRoot });
  assert.equal(res.e2eDir, join(projectDir, 'frontend', 'e2e'));
  process.env.QA_PROJECTS_DIR = projectsRoot;
  try {
    const cfg = loadConfig(res.projectName);
    assert.equal(cfg.repos.frontend.path, join(projectDir, 'frontend'));
    assert.equal(cfg.repos.backend.path, join(projectDir, 'backend'));
    assert.equal(cfg.e2e.dir, join(projectDir, 'frontend', 'e2e'));
  } finally {
    delete process.env.QA_PROJECTS_DIR;
  }
});

test('initProject never overwrites existing config/playwright files and safely updates .gitignore', () => {
  const base = mkdtempSync(join(tmpdir(), 'qa-init-keep-'));
  const projectDir = join(base, 'existing-app');
  const projectsRoot = join(base, 'qa-projects');
  mkdirSync(join(projectDir, 'e2e'), { recursive: true });
  mkdirSync(join(projectsRoot, 'existing-app'), { recursive: true });

  writeFileSync(join(projectDir, 'e2e', 'playwright.config.js'), '// custom pw config\n');
  writeFileSync(join(projectDir, 'e2e', '.env.e2e.example'), 'CUSTOM_VAR=1\n');
  writeFileSync(join(projectDir, 'e2e', '.gitignore'), 'node_modules/\n.env.e2e\n');
  writeFileSync(join(projectsRoot, 'existing-app', 'qa.config.json'), '{"name":"existing-app","custom":true}\n');

  const res = initProject({ projectDir, projectsRoot });
  assert.equal(readFileSync(join(projectDir, 'e2e', 'playwright.config.js'), 'utf8'), '// custom pw config\n');
  assert.equal(existsSync(join(projectDir, 'e2e', 'playwright.config.ts')), false);
  assert.equal(existsSync(join(projectDir, 'e2e', 'global-setup.ts')), false);
  assert.equal(readFileSync(join(projectDir, 'e2e', '.env.e2e.example'), 'utf8'), 'CUSTOM_VAR=1\n');
  assert.equal(readFileSync(join(projectsRoot, 'existing-app', 'qa.config.json'), 'utf8'), '{"name":"existing-app","custom":true}\n');

  const gi = readFileSync(join(projectDir, 'e2e', '.gitignore'), 'utf8');
  assert.equal(gi.match(/^\.env\.e2e$/gm).length, 1);
  assert.match(gi, /^\.auth\/$/m);
  assert.match(gi, /^node_modules\/$/m);
  assert.ok(res.skipped.length >= 3);
});
