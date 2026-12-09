#!/usr/bin/env node
import { isMain, resolveBin, runCmd } from '../skill/lib/util.mjs';

function ffmpegHint(platform) {
  if (platform === 'win32') return 'winget install Gyan.FFmpeg';
  if (platform === 'darwin') return 'brew install ffmpeg';
  return 'sudo apt-get install -y ffmpeg   # or dnf/pacman/apk';
}

function hintFor(id, platform) {
  switch (id) {
    case 'node': return 'Install Node.js 24+ (https://nodejs.org)';
    case 'git': return platform === 'win32' ? 'winget install Git.Git' : platform === 'darwin' ? 'xcode-select --install' : 'sudo apt-get install -y git';
    case 'agent-browser': return 'npm install -g agent-browser && agent-browser install';
    case 'ffmpeg':
    case 'ffprobe': return ffmpegHint(platform);
    case 'docker': return 'Install Docker Desktop / Docker Engine';
    case 'python': return platform === 'win32' ? 'winget install Python.Python.3.12' : platform === 'darwin' ? 'brew install python' : 'sudo apt-get install -y python3 python3-pip';
    case 'ruff': return 'pip install ruff';
    case 'bandit': return 'pip install bandit';
    case 'graphify': return 'pip install graphify';
    default: return '';
  }
}

/**
 * Inspect installed core, video recording, and optional QA prerequisites.
 * @param {{platform?:string, env?:Record<string,string>, nodeVersion?:string}} [opts]
 * @returns {{id:string, label:string, group:'core'|'video'|'optional', ok:boolean, path:string|null, hint:string}[]}
 */
export function checkPrereqs({ platform = process.platform, env = process.env, nodeVersion = process.versions.node } = {}) {
  const major = Number(String(nodeVersion).split('.')[0] || 0);
  const bin = (name) => resolveBin(name, { platform, env });
  const pyPath = bin('python3') ?? bin('python');

  const specs = [
    { id: 'node', label: `Node.js 24+ (v${nodeVersion})`, group: 'core', ok: major >= 24, path: process.execPath },
    { id: 'git', label: 'git', group: 'core', path: bin('git') },
    { id: 'agent-browser', label: 'agent-browser (manual videos)', group: 'video', path: bin('agent-browser') },
    { id: 'ffmpeg', label: 'ffmpeg (video scaling)', group: 'video', path: bin('ffmpeg') },
    { id: 'ffprobe', label: 'ffprobe (video metadata)', group: 'video', path: bin('ffprobe') },
    { id: 'docker', label: 'docker (semgrep + k6 load)', group: 'optional', path: bin('docker') },
    { id: 'python', label: 'python3 (coverage / xlsx)', group: 'optional', path: pyPath },
    { id: 'ruff', label: 'ruff (Python lint)', group: 'optional', path: bin('ruff') },
    { id: 'bandit', label: 'bandit (Python security)', group: 'optional', path: bin('bandit') },
    { id: 'graphify', label: 'graphify (code graph)', group: 'optional', path: bin('graphify') },
  ];

  return specs.map((s) => ({
    id: s.id,
    label: s.label,
    group: s.group,
    ok: s.ok ?? Boolean(s.path),
    path: s.path ?? null,
    hint: hintFor(s.id, platform),
  }));
}

function planFfmpegCmd({ platform, env }) {
  const has = (name) => Boolean(resolveBin(name, { platform, env }));
  if (platform === 'win32') {
    if (has('winget')) return ['winget', 'install', '--id', 'Gyan.FFmpeg', '-e', '--accept-source-agreements', '--accept-package-agreements'];
    if (has('choco')) return ['choco', 'install', 'ffmpeg', '-y'];
    if (has('scoop')) return ['scoop', 'install', 'ffmpeg'];
    return null;
  }
  if (platform === 'darwin') return has('brew') ? ['brew', 'install', 'ffmpeg'] : null;
  if (has('apt-get')) return ['sudo', 'apt-get', 'install', '-y', 'ffmpeg'];
  if (has('dnf')) return ['sudo', 'dnf', 'install', '-y', 'ffmpeg'];
  if (has('pacman')) return ['sudo', 'pacman', '-S', '--noconfirm', 'ffmpeg'];
  if (has('apk')) return ['sudo', 'apk', 'add', 'ffmpeg'];
  return null;
}

/**
 * Plan install commands for missing video recording (and optional Python lint/security) tools.
 * @param {ReturnType<typeof checkPrereqs>} checks
 * @param {{platform?:string, env?:Record<string,string>, includeOptional?:boolean}} [opts]
 * @returns {{label:string, cmd:string[]|null, note?:string}[]}
 */
export function planInstall(checks, { platform = process.platform, env = process.env, includeOptional = false } = {}) {
  const missing = new Set(checks.filter((c) => !c.ok).map((c) => c.id));
  const steps = [];

  if (missing.has('ffmpeg') || missing.has('ffprobe')) {
    const cmd = planFfmpegCmd({ platform, env });
    steps.push(cmd
      ? { label: 'Install ffmpeg + ffprobe', cmd }
      : { label: 'Install ffmpeg + ffprobe', cmd: null, note: ffmpegHint(platform) });
  }

  if (missing.has('agent-browser')) {
    if (resolveBin('npm', { platform, env })) {
      steps.push({ label: 'Install agent-browser CLI', cmd: ['npm', 'install', '-g', 'agent-browser'] });
      steps.push({ label: 'Install agent-browser Chromium runtime', cmd: ['agent-browser', 'install'] });
    } else {
      steps.push({ label: 'Install agent-browser', cmd: null, note: 'npm is required: npm install -g agent-browser && agent-browser install' });
    }
  }

  if (includeOptional) {
    const py = resolveBin('python3', { platform, env }) ?? resolveBin('python', { platform, env });
    if (py) {
      for (const pkg of ['ruff', 'bandit']) {
        if (missing.has(pkg)) steps.push({ label: `Install ${pkg}`, cmd: [py, '-m', 'pip', 'install', pkg] });
      }
    }
  }

  return steps;
}

function printReport(checks) {
  const groups = [
    ['core', 'Core'],
    ['video', 'Video recording (Playwright + manual walkthroughs)'],
    ['optional', 'Optional (static checks / coverage / load)'],
  ];
  for (const [key, title] of groups) {
    console.log(`\n${title}:`);
    for (const c of checks.filter((x) => x.group === key)) {
      const mark = c.ok ? '[ok]     ' : '[missing]';
      const detail = c.ok ? (c.path || '') : `install: ${c.hint}`;
      console.log(`  ${mark} ${c.label}${detail ? ` — ${detail}` : ''}`);
    }
  }
}

if (isMain(import.meta.url)) {
  const argv = process.argv.slice(2);
  const doInstall = argv.includes('--install');
  const includeOptional = argv.includes('--all');
  const dryRun = argv.includes('--dry-run');

  const initial = checkPrereqs();
  printReport(initial);

  const steps = planInstall(initial, { includeOptional });
  if (!steps.length) {
    console.log('\nAll video recording prerequisites are installed.');
  } else if (!doInstall || dryRun) {
    console.log('\nPlanned install steps:');
    for (const s of steps) {
      console.log(`  - ${s.label}: ${s.cmd ? s.cmd.join(' ') : s.note}`);
    }
    if (!doInstall) {
      console.log('\nRun `node scripts/setup-prereqs.mjs --install` to install missing video tools.');
    }
  } else {
    let failed = false;
    for (const s of steps) {
      if (!s.cmd) {
        console.log(`\n[manual] ${s.label}: ${s.note}`);
        failed = true;
        continue;
      }
      console.log(`\n==> ${s.label}: ${s.cmd.join(' ')}`);
      const r = await runCmd(s.cmd, { timeoutMs: 900000 });
      if (r.stdout.trim()) console.log(r.stdout.trim());
      if (r.stderr.trim()) console.error(r.stderr.trim());
      if (r.code !== 0) {
        console.error(`failed (exit ${r.code ?? 'null'}${r.spawnError ? `: ${r.spawnError}` : ''})`);
        failed = true;
      }
    }
    console.log('\nRe-checking prerequisites:');
    printReport(checkPrereqs());
    if (failed) process.exitCode = 1;
  }
}
