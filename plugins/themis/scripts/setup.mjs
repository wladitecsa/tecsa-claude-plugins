#!/usr/bin/env node
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir, platform } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const PLAYWRIGHT_VERSION = '1.65.2';
const FFMPEG_STATIC_VERSION = '5.3.0';

const { values: opts, positionals } = parseArgs({
  allowPositionals: true,
  options: { check: { type: 'boolean', default: false }, json: { type: 'boolean', default: false } },
});

const projectDir = resolve(positionals[0] ?? process.cwd());
const win = platform() === 'win32';
const userPrefix = join(homedir(), '.local');

const probe = (cmd, args, cwd) => {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', shell: win, stdio: ['ignore', 'pipe', 'pipe'] });
  return r.status === 0 ? (r.stdout || r.stderr).trim().split('\n')[0] : null;
};
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: 'inherit', shell: win });
const readJson = (file) => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

const target = existsSync(join(projectDir, 'package.json')) ? projectDir : join(projectDir, '.proof-harness');
const pkg = readJson(join(target, 'package.json'));
const declared = pkg && { ...pkg.dependencies, ...pkg.devDependencies }['@playwright/test'];
const wantedVersion = declared ? declared.replace(/^[^\d]*/, '') : PLAYWRIGHT_VERSION;

const pm = existsSync(join(target, 'pnpm-lock.yaml'))
  ? { name: 'pnpm', add: ['add', '-D'], exec: ['exec'] }
  : existsSync(join(target, 'yarn.lock'))
    ? { name: 'yarn', add: ['add', '-D'], exec: [] }
    : { name: 'npm', add: ['install', '-D'], exec: ['exec', '--'] };

const browsersDir =
  process.env.PLAYWRIGHT_BROWSERS_PATH ||
  (win
    ? join(process.env.LOCALAPPDATA ?? homedir(), 'ms-playwright')
    : platform() === 'darwin'
      ? join(homedir(), 'Library', 'Caches', 'ms-playwright')
      : join(homedir(), '.cache', 'ms-playwright'));

const checks = {
  node: () => {
    const major = Number(process.versions.node.split('.')[0]);
    return { ok: major >= 18, version: process.versions.node, hint: 'Node 18+ required: install it with nvm (macOS/Linux) or the nodejs.org zip (Windows), never a system installer' };
  },
  playwright: () => {
    const installed = readJson(join(target, 'node_modules', '@playwright', 'test', 'package.json'));
    return { ok: Boolean(installed), version: installed?.version, hint: `${pm.name} ${pm.add.join(' ')} @playwright/test@${wantedVersion} (in ${target})` };
  },
  chromium: () => {
    if (process.env.PROOF_BROWSER_PATH) return { ok: existsSync(process.env.PROOF_BROWSER_PATH), version: process.env.PROOF_BROWSER_PATH, hint: 'PROOF_BROWSER_PATH does not exist' };
    const core = join(target, 'node_modules', 'playwright-core', 'browsers.json');
    const wanted = readJson(core)?.browsers?.find((b) => b.name === 'chromium-headless-shell')?.revision;
    const builds = existsSync(browsersDir) ? readdirSync(browsersDir).filter((d) => /^chromium/.test(d)) : [];
    const ok = wanted ? builds.includes(`chromium_headless_shell-${wanted}`) : builds.length > 0;
    return {
      ok,
      version: wanted ? `needs chromium_headless_shell-${wanted}` : builds.join(', ') || undefined,
      hint: `${pm.name} ${pm.exec.join(' ')} playwright install chromium (never --with-deps), or reuse a cached build with PROOF_BROWSER_PATH=<path to chrome-headless-shell>${builds.length ? ` (cached: ${builds.join(', ')})` : ''}`,
    };
  },
  ffmpeg: () => {
    const version = [process.env.FFMPEG_PATH, 'ffmpeg'].filter(Boolean).map((bin) => probe(bin, ['-version'])).find(Boolean);
    return { ok: Boolean(version), version, hint: `only for --mp4: npm i -g --prefix ~/.local ffmpeg-static@${FFMPEG_STATIC_VERSION}` };
  },
  gh: () => {
    const version = probe('gh', ['--version']);
    return { ok: Boolean(version), version, hint: 'GitHub CLI: download the release archive from https://github.com/cli/cli/releases into ~/.local/bin (no admin)' };
  },
  'gh-auth': () => ({ ok: probe('gh', ['auth', 'status']) !== null, hint: 'run once: gh auth login' }),
  acli: () => {
    const version = probe('acli', ['--version']);
    return { ok: Boolean(version), version, hint: 'Atlassian CLI: https://developer.atlassian.com/cloud/acli/guides/install-acli/ (put the binary in ~/.local/bin)' };
  },
  'acli-auth': () => ({ ok: probe('acli', ['jira', 'auth', 'status']) !== null, hint: 'run once: acli jira auth login --web' }),
};

const check = () =>
  Object.entries(checks).map(([name, fn]) => {
    const { ok, version, hint } = fn();
    return { name, ok, ...(version ? { version } : {}), ...(ok ? {} : { hint }) };
  });

const install = (items) => {
  const missing = new Set(items.filter((i) => !i.ok).map((i) => i.name));
  if (missing.has('node')) return;
  if (missing.has('playwright')) {
    if (!existsSync(join(target, 'package.json'))) {
      mkdirSync(target, { recursive: true });
      writeFileSync(join(target, 'package.json'), JSON.stringify({ name: 'proof-harness', private: true }, null, 2) + '\n');
    }
    run(pm.name, [...pm.add, `@playwright/test@${wantedVersion}`], target);
  }
  if (missing.has('chromium') || missing.has('playwright')) run(pm.name, [...pm.exec, 'playwright', 'install', 'chromium'], target);
  if (missing.has('ffmpeg')) {
    run('npm', ['install', '-g', '--prefix', userPrefix, `ffmpeg-static@${FFMPEG_STATIC_VERSION}`]);
    const bin = join(userPrefix, win ? '' : 'lib', 'node_modules', 'ffmpeg-static', win ? 'ffmpeg.exe' : 'ffmpeg');
    if (!win) {
      mkdirSync(join(userPrefix, 'bin'), { recursive: true });
      const link = join(userPrefix, 'bin', 'ffmpeg');
      if (!existsSync(link)) symlinkSync(bin, link);
    } else console.error(`set FFMPEG_PATH=${bin}`);
  }
};

let items = check();
if (!opts.check) {
  install(items);
  items = check();
}

if (opts.json) console.log(JSON.stringify({ target, items }, null, 2));
else {
  console.log(`proof harness: ${target}`);
  for (const i of items) console.log(`${i.ok ? '✓' : '✗'} ${i.name}${i.version ? ` (${i.version})` : ''}${i.ok ? '' : ` → ${i.hint}`}`);
}
process.exit(items.find((i) => i.name === 'node').ok ? 0 : 1);
