# Setup: what the proof needs, installed in the user profile

Most people running this skill are standard users without admin rights. Everything below installs under the home directory: no `sudo`, no `brew` on a shared machine, no system installers, no admin prompts. If a step would need admin rights, stop and tell the user what is missing instead of trying it.

Check before installing; install only what is missing.

| Need | Check | Needed for |
|---|---|---|
| Node.js 18+ | `node -v` | everything |
| `@playwright/test` | `npx playwright --version` inside the project | running the proof |
| Chromium for Playwright | `ls ~/Library/Caches/ms-playwright` (macOS), `ls ~/.cache/ms-playwright` (Linux), `dir %LOCALAPPDATA%\ms-playwright` (Windows) | running the proof |
| ffmpeg | `ffmpeg -version` or `$FFMPEG_PATH -version` | only `--mp4` conversion |
| Playwright MCP or CLI | `claude mcp list`, `codex mcp list`, `playwright-cli --version` | only exploring the app before writing the spec |

## 1. A user-level npm prefix

Global npm installs go to `~/.local`, so they never need admin rights:

```bash
mkdir -p ~/.local/bin
npm config set prefix ~/.local
```

Skip this step when Node comes from nvm: nvm already keeps globals in `~/.nvm` and refuses a custom prefix.

Make sure `~/.local/bin` is on `PATH` (add `export PATH="$HOME/.local/bin:$PATH"` to `~/.zshrc` or `~/.bashrc`; on Windows, `%USERPROFILE%\.local` goes on the user `Path` through "Edit environment variables for your account", which needs no admin).

## 2. Node.js, only if missing

Use a user-level version manager, never a system installer:

- macOS/Linux: [nvm](https://github.com/nvm-sh/nvm) installs into `~/.nvm`. Then `nvm install --lts`.
- Windows: download the **zip** (not the `.msi`) from nodejs.org, extract it to `%LOCALAPPDATA%\node`, and add that folder to the user `Path`.

## 3. Playwright test runner and browser

Inside a project with `package.json`, use its package manager and pin to the version the project already uses, or the current stable when it has none:

```bash
pnpm add -D @playwright/test@1.65.2    # or: npm i -D / yarn add -D
pnpm exec playwright install chromium  # or: npx playwright install chromium
```

- Install only `chromium`. It ships the headless shell the proof uses; other browsers are hundreds of MB the proof does not need.
- Browsers land in the user cache (paths in the table above), so no admin is needed. If a compatible build is already cached, Playwright reuses it.
- **Never pass `--with-deps`**: on Linux it runs `apt` with `sudo`. If Chromium fails to start because system libraries are missing, report the error and the missing libraries to the user; installing them needs whoever administers the machine.

**Repo without `package.json`** (PHP, .NET, Python, legacy): keep the proof harness out of the product code. Create `.proof-harness/` at the repo root with its own `package.json`, install there, put the proof config and specs inside it, and add `.proof-harness/` and `proof/` to `.git/info/exclude`.

## 4. ffmpeg, only for `--mp4`

Playwright records `.webm`, which browsers and GitHub play fine. Convert to mp4 only when the destination needs it (Jira previews, some chat tools).

```bash
npm i -g ffmpeg-static@5.3.0
ln -sf ~/.local/lib/node_modules/ffmpeg-static/ffmpeg ~/.local/bin/ffmpeg
```

On Windows the binary is `%USERPROFILE%\.local\node_modules\ffmpeg-static\ffmpeg.exe`; set `FFMPEG_PATH` to it instead of linking. Playwright's own bundled ffmpeg only records video and cannot encode mp4, so it is not a substitute.

## 5. Playwright MCP or CLI, optional

These let the agent open the app, click around and read selectors before writing the spec. The proof itself runs through `@playwright/test` and does not need either.

Install pinned, under the user prefix, and point the agent at the binary. Registering `npx @playwright/mcp@latest` makes every session re-resolve the package from the network, which is slow and drifts between versions.

```bash
npm i -g @playwright/mcp@0.0.86
claude mcp add playwright -s user -- ~/.local/bin/playwright-mcp --headless
codex mcp add playwright -- ~/.local/bin/playwright-mcp --headless
```

Or the token-lighter CLI:

```bash
npm i -g @playwright/cli@0.1.25
playwright-cli --help
```

Keep the browser headless. Upgrade by installing a newer pinned version and re-registering.

## 6. A full stack for the proof (API and database)

When the feature needs the backend, rebuild what the project's CI e2e job does; read that workflow first, it lists the database version, the schema scripts, the seed command and the env vars.

1. **Database.** One container, memory capped, bound to `127.0.0.1`, and a database name ending in `_testing` so test commands that refuse other names still work:
   ```bash
   docker run -d --name <app>-proof-db --memory 1g -p 127.0.0.1:3306:3306 \
     -e MYSQL_ROOT_PASSWORD=local-only -e MYSQL_DATABASE=<app>_testing mysql:8.0
   ```
   Load the schema with the same scripts CI uses, then the project's own e2e seed command (it usually creates the test login).
2. **Synthetic data for the scenario.** Create what the criteria need (a patient, a template, a plan) with the project's factories or a short script run inside the app, and delete it afterwards. Multi-tenant apps often need the tenant set before a factory runs.
3. **API.** Match the runtime version in the CI file. When it is not installed, run it in a container with the extensions the lockfile requires, mounting the repo; a local `.env` (git-ignored) points it at the proof database. Give the server several workers (`PHP_CLI_SERVER_WORKERS=4` for `php artisan serve`), since a browser fires requests in parallel.
4. **Web.** Start the dev server pointing at the local API, in the background, and keep its PID to stop it later.
5. **Afterwards.** Stop the containers and the dev server, and revert tracked files the run changed (`git status --short`).

Traps seen in practice:
- Composer or npm fails on a missing PHP/Node extension: add it to the container, never skip the platform check.
- `mysql` client from a slim image refuses the server's self-signed TLS: pass `--skip-ssl` for the local container.
- Env overrides on the command line can lose to a cached config: edit the local `.env` and clear the config cache.
- Accents look broken in the terminal but fine on screen: set the client charset (`--default-character-set=utf8mb4`) before calling it a bug.
