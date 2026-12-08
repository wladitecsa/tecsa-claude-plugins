---
name: themis
description: "Prove that a finished task works and deliver the proof where it gets reviewed: run an end-to-end test of the delivered feature locally or in homolog, record a video and/or screenshots, write the proof report, then (after the user says OK) post it as a comment with the media on the Jira task and comment the result with the task link on the GitHub PR. Use whenever a task, story or PR is done, before moving a Jira task to Homologação, when a hook says a proof is missing after git push or gh pr create, or when the user asks for 'proof', 'evidence', 'prova', 'evidência', 'homologar', 'grava um vídeo da feature', 'print da tela pra task', 'posta a prova no Jira', 'e2e de aceite', 'demo of the change', even without naming the skill. Sets itself up: installs Playwright, Chromium and ffmpeg in the user profile and checks the gh and acli logins. Not for writing a project's permanent regression suite, unit tests, or debugging a failing CI run."
license: MIT
metadata:
  author: Wladinar Veras
  category: quality
  version: 2.0.0
---

# Themis

Turn "it's done" into evidence a reviewer can check in one minute: an end-to-end run of the delivered feature, recorded, with a short report that says what was verified, what passed, and what was not covered, delivered on the Jira task and the PR where the homologation happens.

The proof is for a human (reviewer, PO, QA) who did not watch the work happen. Every choice below serves that reader: real user flows over internals, one clear video over many clips, honest failures over a green report that proves nothing.

## Workflow

### 1. Scope the proof

Find what the task promised. In order: the Jira issue or task text the user gave, the PR description, the commit messages, then the diff (`git diff <base>...HEAD --stat`). Write down 1–5 acceptance criteria in plain words. Each becomes one scenario: the happy path, plus one edge case only when the task is about that edge (validation, permission, empty state).

When the change has no user-visible surface (refactor, infra, pure backend), say so and prove it through the API instead (see "Backend-only changes"). If nothing is testable end to end, stop and tell the user rather than recording something unrelated.

### 2. Preflight

- Machine load: on macOS check `uptime` and `sysctl vm.swapusage`. With load above ~10 or swap above 4 GB, tell the user and reduce load before launching browsers; a starved machine produces timeouts that look like app bugs.
- Dependencies: run `node <skill-dir>/scripts/setup.mjs <project-dir>`. It checks Node, Playwright, Chromium, ffmpeg, `gh` and `acli`, installs what is missing in the user profile (a repo without `package.json` gets `.proof-harness/`), and prints the exact command for anything it must not do alone: installing `gh`/`acli` and logging in (`gh auth login`, `acli jira auth login --web`). Ask the user to run those once; their credentials stay in the system keychain, never in a file. Use `--check` to only look. Most users have no admin rights, so never use `sudo`, `--with-deps` or a system installer; `references/setup.md` has the manual steps when the script cannot run.
- App under test: reuse what the project already has. Look at an existing `playwright.config.*` (`webServer`, `baseURL`, `storageState`), `package.json` scripts, `docker-compose*`, README. If the app is not running, start it in the background and stop it when done. If it needs credentials or a seeded user you cannot find, ask.
- Full stack (API and database): build it the way the project's CI e2e job does; that workflow file is the recipe. Use a throwaway database whose name ends in `_testing`, seeded with synthetic data, and containers with a memory limit. Never point the proof at a database copied from production: the video and screenshots would publish real customer data. `references/setup.md` has the steps and the usual traps.
- Note `git status --short` before starting the app. Dev servers sometimes rewrite tracked files (an i18n extractor reordering catalogs, a lockfile, generated types).

### 3. Pick the evidence

| The change is… | Evidence |
|---|---|
| One screen or state: copy, layout, a badge, a column, a static page | Screenshots only, one per criterion |
| A flow: 3+ interactions, navigation across pages, a form with validation, async loading, a modal, drag and drop, an animation | Video of the whole flow + a screenshot at each checkpoint |
| Backend/API only | No browser: request/response captured as text attachments |

When in doubt, record the video. It is cheap with `workers: 1`, and a sequence the reviewer can watch beats a set of stills they have to reassemble.

### 4. Write the proof spec

Copy `assets/playwright.proof.config.ts` and `assets/proof-fixture.ts` into the project (next to the existing e2e tests, or `e2e/proof/` when there are none). If the project has its own `playwright.config.*`, make the proof config extend it: `export default defineConfig(base, { ...proof overrides })`, so `webServer`, auth and `baseURL` keep working.

Write one spec per task, `e2e/proof/<task-slug>.spec.ts`:

```ts
import { test, expect } from './proof-fixture';

test.describe('ICN-123 Export visits as CSV', () => {
  test('exports the filtered visits', async ({ page, checkpoint }) => {
    await test.step('open the visits report', async () => {
      await page.goto('/reports/visits');
      await expect(page.getByRole('heading', { name: 'Visits' })).toBeVisible();
      await checkpoint('visits report loaded');
    });
    await test.step('filter by campaign and export', async () => {
      await page.getByLabel('Campaign').selectOption('black-friday');
      const download = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Export CSV' }).click();
      expect((await download).suggestedFilename()).toMatch(/\.csv$/);
      await checkpoint('export finished');
    });
  });
});
```

Why it is written this way:
- `test.step` titles become the step list in the report, so write them as user actions a PO would recognise.
- `checkpoint(label)` takes a full-page screenshot and attaches it. Call it right after the assertion that proves a criterion, so the picture shows the proven state.
- Assert on what the user sees (`getByRole`, `getByLabel`, `getByText`). A proof that only checks a URL or a status code proves little to a reviewer.
- No `waitForTimeout`; wait on the UI state. Fixed sleeps make the video slow and the run flaky.
- Use test accounts and seed data. Never record real customer data; pass `mask: [locator]` to the checkpoint for anything sensitive that must appear on screen.

### 5. Run once, bounded

```bash
PROOF_OUT=proof/<task-slug> PROOF_VIDEO=on PROOF_BASE_URL=<url> \
  npx playwright test -c e2e/proof/playwright.proof.config.ts e2e/proof/<task-slug>.spec.ts
```

Set `PROOF_VIDEO=off` for screenshot-only proofs. Add `proof/` to `.git/info/exclude` so evidence never lands in a commit by accident.

When it fails, read the error and the failure screenshot before touching anything, then decide:
- **The test is wrong** (selector, timing, data): fix the spec and rerun. Two fix attempts, then stop and report.
- **The app is wrong**: do not bend the test to pass. Keep the failing run; a recorded failure is a valid and useful proof. Tell the user the task is not done.

### 6. Collect and write the report

```bash
node <skill-dir>/scripts/collect.mjs proof/<task-slug> \
  --title "ICN-123 Export visits as CSV" --task ICN-123 \
  --jira-site <site>.atlassian.net --pr <pr-url> \
  --base-url <url> --command "<the exact command from step 5>" --mp4
```

It reads Playwright's JSON results, copies videos and screenshots into `proof/<task-slug>/media/` (converting video to mp4 when `--mp4` is set and ffmpeg exists), and writes `report.md` plus `proof.json` (commit, branch, status; the hook reads it). Run it after committing so the proof points at the commit being delivered.

Besides `report.md` it writes the two comment drafts used in step 8, `jira-comment.md` (pt-BR) and `pr-comment.md` (English).

Then finish the report by hand, because only you know these:
- **Summary**: two or three sentences: what the feature does for the user and what this run proves.
- **Not covered**: what you did not test and why (other browsers, mobile, roles, real integrations that were mocked). An honest gap list is what makes the green part trustworthy.

Who runs the proof changes the Jira draft. The author of the change uses the default draft ("Implementação em revisão", "O que entrou", "Escopo combinado"). Someone homologating a delivered task (QA, PO, a reviewer; the task is in Homologação or the PR is merged) passes `--review`: the draft starts with "Homologação do PR <url>" and keeps only the validation, because what entered was already described by the author.

Write the report in the language of the task (Portuguese task → Portuguese report). Fill the `TODO`s of both drafts the same way; "O que entrou" lists what changes for the user, one line per item, in plain words a PO understands.

### 7. Check the evidence, then deliver

Open each screenshot and skim the video length before claiming anything. A login page, a spinner, an error toast or a blank page means the proof does not show what the report says; fix the spec and rerun. Stop what you started (dev server, containers) and run `git status --short` again: revert any tracked file the run changed that is not part of the task, so the proof leaves the repo as it found it. Then tell the user: overall result, the report path, the media list, and anything not covered, and go on to delivery.

### 8. Deliver to Jira and the PR

The team homologates on the Jira task and reviews on the PR, so the proof goes to both, following the WebDiet pattern (see `references/delivery.md` for the exact formats and an example).

Show the user a preview first: the final `jira-comment.md`, the final `pr-comment.md`, the media files that will be uploaded, and the target task and PR. Post only after the user answers OK. A comment on a task is seen by PO and QA, and an edit afterwards is noisier than a preview now. When the user asks for changes, edit the drafts and show the preview again.

After the OK:

1. **Jira, with media.** Upload each video and screenshot with the Atlassian MCP operation `uploadAttachmentToJiraIssue` (phase 1 only: call it with the absolute `filePath`, run the returned `uploadCommand`, keep the returned `id` and the collection). One call is enough for all files: its token covers the whole upload collection for about 20 minutes, so reuse the same `curl` in a loop, changing only `name=` and `--data-binary @<file>`. Never print or save the token. Then post one comment with `addOrEditJiraIssueComment`: the draft converted to HTML, `contentFormat: html`, and the uploaded files in `inlineFileId` / `inlineFileCollection` / `inlineFileName`, so the video plays inside the comment. If the site rejects HTML, run phase 2 for each file (attach to the issue) and post the draft as markdown.
2. **Jira without the MCP.** Post the text with `acli jira workitem comment create --key <KEY> --body-file jira-comment.md` and tell the user the media stayed local: `acli` cannot upload attachments, and `--body-file` takes plain text, so the markdown shows as typed.
3. **PR.** `gh pr comment <number-or-url> --body-file pr-comment.md`. The PR description should already cite the task under "Why"; when it does not, suggest the line instead of editing the description unasked.
4. **Record it.** Add `"delivered": { "jira": "<comment id>", "pr": "<comment url>", "at": "<ISO time>" }` to `proof.json`. Before posting, check that field: when the same commit was already delivered, ask before posting again.
5. **Status.** Suggest the next transition (usually "Homologação" when the proof passed); move it with `acli jira workitem transition --key <KEY> --status "<status>" --yes` only when the user asks. A failed proof is still delivered, with the failure stated plainly, and the task is not moved.

Manual recordings: when a person prefers to record the flow by hand (for example with the jam.dev browser extension), use their link or file as the media and keep the rest of this step the same; the agent cannot drive that extension.

## Backend-only changes

Use Playwright's `request` fixture in the same spec style, one `test.step` per call, and attach the evidence:

```ts
const res = await request.post('/api/visits/export', { data: { campaign: 'black-friday' } });
expect(res.status()).toBe(200);
await test.info().attach('POST /api/visits/export', { body: JSON.stringify(await res.json(), null, 2), contentType: 'application/json' });
```

`collect.mjs` writes these attachments as files and links them in the report.

## Triggered by the hook

`scripts/proof-gate.mjs` is a `PostToolUse` hook. After `git push` or `gh pr create` in a repo whose branch changed app files, and with no `proof/*/proof.json` for the current commit, it asks you to run this skill. Scope the proof from the branch diff and the PR or task description, then follow the workflow. The proof stays local; the push or PR already happened, so do not redo it. Hook setup is in `README.md`.

## Report shape

`collect.mjs` produces this structure; keep it when editing so reviewers always find things in the same place:

```
# Proof: <title>
<table: result, task, branch, commit, environment, run at, duration>
## Summary
## Scenarios            (table: #, scenario, result, duration, evidence)
## 1. <scenario>        (steps with ✅/❌, error if any, screenshots, video link)
## Not covered
## Reproduce            (exact command)
```
