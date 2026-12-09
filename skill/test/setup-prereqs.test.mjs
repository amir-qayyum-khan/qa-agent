import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkPrereqs, planInstall } from '../../scripts/setup-prereqs.mjs';

test('checkPrereqs flags missing video tools when PATH is empty and checks node >= 24', () => {
  const checks = checkPrereqs({ platform: 'linux', env: { PATH: '' }, nodeVersion: '24.1.0' });
  const byId = Object.fromEntries(checks.map((c) => [c.id, c]));
  assert.equal(byId.node.ok, true);
  assert.equal(byId.git.ok, false);
  assert.equal(byId['agent-browser'].ok, false);
  assert.equal(byId.ffmpeg.ok, false);
  assert.equal(byId.ffprobe.ok, false);

  const oldNode = checkPrereqs({ platform: 'linux', env: { PATH: '' }, nodeVersion: '22.12.0' });
  assert.equal(oldNode.find((c) => c.id === 'node').ok, false);
});

test('planInstall on win32 picks winget/choco/scoop and plans agent-browser via npm', () => {
  const dir = mkdtempSync(join(tmpdir(), 'qa-pre-win-'));
  writeFileSync(join(dir, 'winget.exe'), '');
  writeFileSync(join(dir, 'npm.cmd'), '');
  const env = { PATH: dir, PATHEXT: '.EXE;.CMD' };

  const checks = checkPrereqs({ platform: 'win32', env, nodeVersion: '24.0.0' });
  const steps = planInstall(checks, { platform: 'win32', env });
  const ffmpegSteps = steps.filter((s) => /ffmpeg/i.test(s.label));
  assert.equal(ffmpegSteps.length, 1, 'ffmpeg and ffprobe share one install step');
  assert.deepEqual(ffmpegSteps[0].cmd, ['winget', 'install', '--id', 'Gyan.FFmpeg', '-e', '--accept-source-agreements', '--accept-package-agreements']);
  assert.deepEqual(steps.filter((s) => /agent-browser/i.test(s.label)).map((s) => s.cmd), [
    ['npm', 'install', '-g', 'agent-browser'],
    ['agent-browser', 'install'],
  ]);

  const chocoDir = mkdtempSync(join(tmpdir(), 'qa-pre-choco-'));
  writeFileSync(join(chocoDir, 'choco.exe'), '');
  const chocoSteps = planInstall(checkPrereqs({ platform: 'win32', env: { PATH: chocoDir, PATHEXT: '.EXE' }, nodeVersion: '24.0.0' }), {
    platform: 'win32',
    env: { PATH: chocoDir, PATHEXT: '.EXE' },
  });
  assert.deepEqual(chocoSteps.find((s) => /ffmpeg/i.test(s.label)).cmd, ['choco', 'install', 'ffmpeg', '-y']);
});

test('planInstall picks brew on darwin and apt-get/dnf/pacman on linux', () => {
  const macDir = mkdtempSync(join(tmpdir(), 'qa-pre-mac-'));
  writeFileSync(join(macDir, 'brew'), '');
  const macSteps = planInstall(checkPrereqs({ platform: 'darwin', env: { PATH: macDir }, nodeVersion: '24.0.0' }), {
    platform: 'darwin',
    env: { PATH: macDir },
  });
  assert.deepEqual(macSteps.find((s) => /ffmpeg/i.test(s.label)).cmd, ['brew', 'install', 'ffmpeg']);

  for (const [bin, expected] of [
    ['apt-get', ['sudo', 'apt-get', 'install', '-y', 'ffmpeg']],
    ['dnf', ['sudo', 'dnf', 'install', '-y', 'ffmpeg']],
    ['pacman', ['sudo', 'pacman', '-S', '--noconfirm', 'ffmpeg']],
  ]) {
    const linDir = mkdtempSync(join(tmpdir(), `qa-pre-${bin}-`));
    writeFileSync(join(linDir, bin), '');
    const steps = planInstall(checkPrereqs({ platform: 'linux', env: { PATH: linDir }, nodeVersion: '24.0.0' }), {
      platform: 'linux',
      env: { PATH: linDir },
    });
    assert.deepEqual(steps.find((s) => /ffmpeg/i.test(s.label)).cmd, expected);
  }
});
