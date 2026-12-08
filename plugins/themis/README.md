# ⚖️ Themis Skill

Proves that a finished task works and delivers the proof where it is reviewed: runs an end-to-end test of the delivered feature with Playwright, records a video and/or screenshots, writes a proof report, and after your OK posts it on the Jira task (with the media) and on the GitHub PR (with the task link).

---

## 🚀 What it does

- **Scopes the proof** from the task, PR or diff: 1–5 acceptance criteria, one scenario each.
- **Picks the evidence**: screenshots for a single screen, video plus checkpoint screenshots for a flow, request/response captures for backend-only changes.
- **Runs once, bounded**, headless, reusing the project's own Playwright config, dev server and auth.
- **Writes `proof/<task>/report.md`** with result, commit, steps, screenshots, video, what was not covered and how to reproduce, plus `proof.json` for automation.
- **Sets itself up**: `scripts/setup.mjs` installs Playwright, Chromium and ffmpeg in the user profile without `sudo` or admin rights, and checks the `gh` and `acli` logins.
- **Delivers on Jira and the PR** in the WebDiet pattern (`references/delivery.md`): preview first, post only after OK, status moved only on request.
- **Records failures honestly**: if the app is broken, the failing run is the proof.

```text
proof/icn-123-export-visits/
├── report.md
├── jira-comment.md
├── pr-comment.md
├── proof.json
├── media/
│   ├── 01-exports-the-filtered-visits-01-visits-report-loaded.png
│   ├── 01-exports-the-filtered-visits-02-export-finished.png
│   └── 01-exports-the-filtered-visits-03-video.mp4
└── results.json
```

---

## 📦 Install

In Claude Code, as a plugin (the skill and the hook below come together, nothing to configure):

```text
/plugin marketplace add wladitecsa/tecsa-claude-plugins
/plugin install themis@tecsa
```

Updates arrive with `/plugin marketplace update tecsa`. For other agents (Codex), install only the skill:

```bash
npx skills add wladitecsa/tecsa-claude-plugins --skill themis -g
```

---

## 🔑 One-time logins

```bash
node ~/.claude/skills/themis/scripts/setup.mjs --check   # what is missing
gh auth login                                                # GitHub CLI
acli jira auth login --web                                   # Atlassian CLI (Jira)
```

Posting media on Jira uses the Atlassian MCP (OAuth), so no API token is stored anywhere.

---

## 🪝 Run it automatically after push or PR

`scripts/proof-gate.mjs` is a Claude Code `PostToolUse` hook. After `git push` or `gh pr create`, if the branch changed app files and there is no `proof/*/proof.json` for the current commit, it tells the agent to run this skill. It stays quiet otherwise, so it does not nag mid-task.

The plugin turns it on by itself. With the skill installed through `npx skills`, add it to `~/.claude/settings.json` (adjust the path if the skill is installed elsewhere):

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          { "type": "command", "command": "node ~/.claude/skills/themis/scripts/proof-gate.mjs", "timeout": 10 }
        ]
      }
    ]
  }
}
```

Tuning, through environment variables:
- `THEMIS_HOOK=off` turns the hook off for a session or repo.
- `THEMIS_PATTERN` replaces the regex for which changed files count as app files.

Evidence stays local in `proof/`. Keep it out of git with `echo proof/ >> .git/info/exclude`.

---

## 💡 Usage examples (Exemplos de Uso)

```text
"Task ICN-123 is done, generate the e2e proof with video"
"Gera a prova da feature de exportação de CSV pra anexar na task"
"Tira prints da nova tela de campanhas pra mostrar que está pronta"
"Prove that the /api/visits/export endpoint returns the filtered rows"
"Terminei a WDV5-13, grava a prova em homolog e posta no Jira e no PR"
```
