#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

if (process.env.THEMIS_HOOK === 'off') process.exit(0);

let input = {};
try {
  input = JSON.parse(readFileSync(0, 'utf8') || '{}');
} catch {
  process.exit(0);
}

const command = input.tool_input?.command ?? '';
if (!/\bgit\s+push\b|\bgh\s+pr\s+create\b/.test(command)) process.exit(0);

const git = (...args) => {
  try {
    return execFileSync('git', args, { cwd: input.cwd || process.cwd(), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
};

const root = git('rev-parse', '--show-toplevel');
const head = git('rev-parse', 'HEAD');
if (!root || !head) process.exit(0);

const upstream = git('rev-parse', '--abbrev-ref', 'origin/HEAD');
const base = [upstream, 'origin/main', 'origin/master'].filter(Boolean).map((ref) => git('merge-base', 'HEAD', ref)).find(Boolean);
if (!base || base === head) process.exit(0);

const appFile = new RegExp(process.env.THEMIS_PATTERN || '\\.(vue|svelte|[cm]?[jt]sx?|html?|css|scss|less|php|cshtml|razor|erb|py|rb|go|java|kt|cs)$', 'i');
const ignored = /(^|\/)(tests?|__tests__|e2e|docs?|\.github|\.claude)\/|\.(spec|test)\.[^/]+$/i;
const changed = git('diff', '--name-only', base, head)
  .split('\n')
  .filter((file) => file && appFile.test(file) && !ignored.test(file));
if (!changed.length) process.exit(0);

const proofDir = join(root, 'proof');
const proven = existsSync(proofDir) && readdirSync(proofDir).some((dir) => {
  try {
    return JSON.parse(readFileSync(join(proofDir, dir, 'proof.json'), 'utf8')).commit === head;
  } catch {
    return false;
  }
});
if (proven) process.exit(0);

const sample = changed.slice(0, 8).join(', ') + (changed.length > 8 ? `, +${changed.length - 8} more` : '');
const reason = [
  `No e2e proof exists for commit ${head.slice(0, 12)}, which changes app files (${sample}).`,
  'Use the themis skill: scope the proof from the branch diff and the task/PR description, run it, and write proof/<task-slug>/report.md.',
  'Do not redo the push or PR. If this change has nothing a user or API client can observe, say so in one line and skip the proof.',
].join(' ');

process.stdout.write(JSON.stringify({ decision: 'block', reason }));
