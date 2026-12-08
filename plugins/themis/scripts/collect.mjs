#!/usr/bin/env node
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';

const { values: opts, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    title: { type: 'string' },
    task: { type: 'string', default: '' },
    'base-url': { type: 'string', default: '' },
    command: { type: 'string', default: '' },
    mp4: { type: 'boolean', default: false },
    pr: { type: 'string', default: '' },
    'jira-site': { type: 'string', default: '' },
    review: { type: 'boolean', default: false },
  },
});

const outDir = positionals[0];
if (!outDir || !opts.title) {
  console.error('usage: collect.mjs <proof-dir> --title "..." [--task KEY] [--jira-site HOST] [--pr URL] [--base-url URL] [--command "..."] [--mp4] [--review]');
  process.exit(2);
}
const resultsFile = join(outDir, 'results.json');
if (!existsSync(resultsFile)) {
  console.error(`missing ${resultsFile}: run Playwright with the proof config (json reporter) first`);
  process.exit(2);
}

const results = JSON.parse(readFileSync(resultsFile, 'utf8'));
const mediaDir = join(outDir, 'media');
mkdirSync(mediaDir, { recursive: true });

const run = (cmd, args) => {
  try {
    return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
};
const ffmpeg = opts.mp4 ? [process.env.FFMPEG_PATH, 'ffmpeg'].find((bin) => bin && run(bin, ['-version'])) : undefined;
if (opts.mp4 && !ffmpeg) console.error('ffmpeg not found (set FFMPEG_PATH): keeping videos as .webm');

const slug = (text) =>
  String(text)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 50) || 'item';
const stripAnsi = (text) => String(text ?? '').replace(/\u001b\[[0-9;]*m/g, '');
const seconds = (ms) => `${(ms / 1000).toFixed(1)}s`;
const extByType = { 'application/json': '.json', 'text/plain': '.txt', 'text/html': '.html', 'image/png': '.png', 'image/jpeg': '.jpg', 'video/webm': '.webm' };

const scenarios = [];
const walk = (suite, parents) => {
  const titles = suite.title && suite.title !== suite.file ? [...parents, suite.title] : parents;
  for (const spec of suite.specs ?? []) {
    for (const t of spec.tests ?? []) {
      const result = t.results?.at(-1);
      if (result) scenarios.push({ title: [...titles, spec.title].join(' › '), project: t.projectName, result });
    }
  }
  for (const child of suite.suites ?? []) walk(child, titles);
};
for (const suite of results.suites ?? []) walk(suite, []);

const media = [];
const saveAttachment = (attachment, index, scenarioSlug, n) => {
  const base = `${String(index).padStart(2, '0')}-${scenarioSlug}-${String(n).padStart(2, '0')}-${slug(attachment.name)}`;
  if (attachment.path && existsSync(attachment.path)) {
    const ext = extname(attachment.path) || extByType[attachment.contentType] || '';
    if (ext === '.webm' && ffmpeg) {
      const target = join(mediaDir, `${base}.mp4`);
      execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', attachment.path, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', target]);
      return `media/${base}.mp4`;
    }
    copyFileSync(attachment.path, join(mediaDir, base + ext));
    return `media/${base}${ext}`;
  }
  if (attachment.body !== undefined) {
    const ext = extByType[attachment.contentType] || '.txt';
    writeFileSync(join(mediaDir, base + ext), Buffer.from(attachment.body, 'base64'));
    return `media/${base}${ext}`;
  }
  return null;
};

const icon = (status) => (status === 'passed' ? '✅' : status === 'skipped' ? '⏭️' : '❌');
const stepLines = (steps, depth = 0) =>
  (steps ?? []).flatMap((step) => [
    `${'   '.repeat(depth)}1. ${step.error ? '❌' : '✅'} ${step.title} _(${seconds(step.duration)})_`,
    ...stepLines(step.steps, depth + 1),
  ]);

const rows = [];
const sections = [];
scenarios.forEach((scenario, i) => {
  const index = i + 1;
  const { result } = scenario;
  const scenarioSlug = slug(scenario.title.split(' › ').at(-1));
  const images = [];
  const videos = [];
  const others = [];
  (result.attachments ?? []).forEach((attachment, n) => {
    const file = saveAttachment(attachment, index, scenarioSlug, n + 1);
    if (!file) return;
    media.push(file);
    if (/\.(png|jpe?g)$/.test(file)) images.push({ label: attachment.name, file });
    else if (/\.(mp4|webm)$/.test(file)) videos.push(file);
    else others.push({ label: attachment.name, file });
  });

  const evidence = [videos.length ? `[video](${videos[0]})` : '', images.length ? `${images.length} screenshot(s)` : '', others.length ? `${others.length} file(s)` : '']
    .filter(Boolean)
    .join(', ');
  rows.push(`| ${index} | ${scenario.title} | ${icon(result.status)} ${result.status} | ${seconds(result.duration)} | ${evidence || '—'} |`);

  const lines = [`## ${index}. ${scenario.title}`, '', `**Result:** ${icon(result.status)} ${result.status} · ${seconds(result.duration)} · ${scenario.project}`, ''];
  scenario.errors = (result.errors?.length ? result.errors : result.error ? [result.error] : []).map((e) => stripAnsi(e.message ?? e.value ?? ''));
  const steps = stepLines(result.steps);
  if (steps.length) lines.push('**Steps**', '', ...steps, '');
  const { errors } = scenario;
  if (errors.length) lines.push('**Error**', '', '```text', errors.join('\n\n').slice(0, 3000), '```', '');
  for (const video of videos) lines.push(`**Video:** [${video}](${video})`, '');
  for (const image of images) lines.push(`**${image.label}**`, '', `![${image.label}](${image.file})`, '');
  for (const other of others) lines.push(`- [${other.label}](${other.file})`);
  if (others.length) lines.push('');
  sections.push(lines.join('\n'));
});

const passed = scenarios.filter((s) => s.result.status === 'passed').length;
const failed = scenarios.filter((s) => !['passed', 'skipped'].includes(s.result.status)).length;
const status = scenarios.length && !failed ? 'passed' : 'failed';
const commit = run('git', ['rev-parse', 'HEAD']);
const branch = run('git', ['rev-parse', '--abbrev-ref', 'HEAD']);
const dirty = run('git', ['status', '--porcelain', '--untracked-files=no']) !== '';
const runAt = results.stats?.startTime ?? new Date().toISOString();
const duration = results.stats?.duration ?? scenarios.reduce((sum, s) => sum + s.result.duration, 0);

const report = [
  `# Proof: ${opts.title}`,
  '',
  '| | |',
  '|---|---|',
  `| Result | ${icon(status)} **${status.toUpperCase()}** (${passed}/${scenarios.length} scenarios passed) |`,
  opts.task ? `| Task | ${opts.task} |` : null,
  branch ? `| Branch | \`${branch}\` |` : null,
  commit ? `| Commit | \`${commit.slice(0, 12)}\`${dirty ? ' + uncommitted changes' : ''} |` : null,
  opts['base-url'] ? `| Environment | ${opts['base-url']} |` : null,
  `| Run at | ${runAt} |`,
  `| Duration | ${seconds(duration)} |`,
  '',
  '## Summary',
  '',
  'TODO: what the feature does for the user and what this run proves.',
  '',
  '## Scenarios',
  '',
  '| # | Scenario | Result | Duration | Evidence |',
  '|---|---|---|---|---|',
  ...rows,
  '',
  ...sections,
  '## Not covered',
  '',
  'TODO: what was not tested and why.',
  '',
  '## Reproduce',
  '',
  '```bash',
  opts.command || 'TODO: exact command used for this run',
  '```',
  '',
]
  .filter((line) => line !== null)
  .join('\n');

const firstLine = (text) => text.split('\n').find((line) => line.trim())?.trim().slice(0, 200) ?? '';
const scenarioLine = (s) => `* ${icon(s.result.status)} ${s.title.split(' › ').at(-1)} (${seconds(s.result.duration)})${s.errors?.length ? `: ${firstLine(s.errors[0])}` : ''}`;
const shortCommit = commit ? commit.slice(0, 12) : '';
const taskUrl = opts.task && opts['jira-site'] ? `https://${opts['jira-site'].replace(/^https?:\/\//, '').replace(/\/$/, '')}/browse/${opts.task}` : '';

const jiraComment = [
  opts.task ? null : '> Sem task vinculada: rode o collect com --task KEY antes de postar no Jira.\n',
  ...(opts.review
    ? [opts.pr ? `Homologação do PR ${opts.pr}\n` : 'Homologação\n']
    : [
        opts.pr ? `Implementação em revisão: ${opts.pr}\n` : null,
        '**O que entrou**',
        '',
        '* TODO: o que muda para quem usa, em uma linha por item.',
        '',
        '**Escopo combinado:** TODO, ou remova se não houver recorte.',
        '',
      ]),
  '**Validação**',
  '',
  `${icon(status)} Prova e2e ${status === 'passed' ? 'PASSOU' : 'FALHOU'}: ${passed} de ${scenarios.length} cenários passaram${shortCommit ? ` · commit \`${shortCommit}\`` : ''}${opts['base-url'] ? ` · ${opts['base-url']}` : ''}`,
  '',
  ...scenarios.map(scenarioLine),
  '',
  '**Não coberto:** TODO',
  '',
  media.some((f) => /\.(mp4|webm|png|jpe?g)$/.test(f)) ? 'Vídeo e prints da execução abaixo.' : null,
]
  .filter((line) => line !== null)
  .join('\n');

const prComment = [
  `## E2E proof: ${icon(status)} ${status.toUpperCase()} (${passed}/${scenarios.length})`,
  '',
  opts.task ? `Task: ${taskUrl ? `[${opts.task}](${taskUrl})` : opts.task}` : null,
  shortCommit ? `Commit: \`${shortCommit}\`` : null,
  opts['base-url'] ? `Environment: ${opts['base-url']}` : null,
  '',
  '| # | Scenario | Result | Duration |',
  '|---|---|---|---|',
  ...scenarios.map((s, i) => `| ${i + 1} | ${s.title.split(' › ').at(-1)} | ${icon(s.result.status)} ${s.result.status} | ${seconds(s.result.duration)} |`),
  '',
  '**Not covered:** TODO',
  '',
  media.length ? (opts.task ? `Video and screenshots are attached to ${opts.task}.` : 'Video and screenshots are in the local proof report.') : null,
]
  .filter((line) => line !== null)
  .join('\n');

const previous = (() => {
  try {
    return JSON.parse(readFileSync(join(outDir, 'proof.json'), 'utf8'));
  } catch {
    return {};
  }
})();

writeFileSync(join(outDir, 'report.md'), report);
writeFileSync(join(outDir, 'jira-comment.md'), jiraComment + '\n');
writeFileSync(join(outDir, 'pr-comment.md'), prComment + '\n');
writeFileSync(
  join(outDir, 'proof.json'),
  JSON.stringify(
    { title: opts.title, task: opts.task, pr: opts.pr, status, passed, failed, total: scenarios.length, commit, branch, dirty, runAt, report: 'report.md', media, ...(previous.delivered ? { delivered: previous.delivered } : {}) },
    null,
    2,
  ) + '\n',
);
console.log(`${status.toUpperCase()} ${passed}/${scenarios.length} → ${join(outDir, 'report.md')} (${media.length} media files; drafts: jira-comment.md, pr-comment.md)`);
process.exit(status === 'passed' ? 0 : 1);
