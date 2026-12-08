#!/usr/bin/env bash
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
fail() { echo "FAIL: $*" >&2; exit 1; }

echo "setup --check without package.json"
mkdir -p "$tmp/legacy"
node "$here/setup.mjs" "$tmp/legacy" --check --json > "$tmp/setup.json" || fail "setup --check exited non-zero"
node -e '
const r = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
const need = ["node", "playwright", "chromium", "ffmpeg", "gh", "gh-auth", "acli", "acli-auth"];
if (!r.target.endsWith(".proof-harness")) throw new Error("target " + r.target);
for (const n of need) {
  const item = r.items.find((i) => i.name === n);
  if (!item || typeof item.ok !== "boolean") throw new Error("missing item " + n);
  if (!item.ok && !item.hint) throw new Error("no hint for " + n);
}
' "$tmp/setup.json" || fail "setup --check output"
[ ! -e "$tmp/legacy/.proof-harness" ] || fail "--check must not create files"

echo "setup --check with package.json"
mkdir -p "$tmp/app" && echo '{"name":"app","devDependencies":{"@playwright/test":"^1.50.0"}}' > "$tmp/app/package.json"
node "$here/setup.mjs" "$tmp/app" --check --json > "$tmp/setup2.json"
node -e '
const r = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
if (r.target !== process.argv[2]) throw new Error("target " + r.target);
' "$tmp/setup2.json" "$tmp/app" || fail "target with package.json"

echo "collect writes delivery drafts"
proof="$tmp/proof/wdv5-13"
mkdir -p "$proof"
cat > "$proof/results.json" <<'JSON'
{
  "stats": { "startTime": "2026-12-08T12:00:00.000Z", "duration": 4200 },
  "suites": [{
    "title": "wdv5-13.spec.ts", "file": "wdv5-13.spec.ts",
    "suites": [{
      "title": "WDV5-13 Keep pasted formatting",
      "specs": [
        { "title": "keeps the table after save", "tests": [{ "projectName": "chromium", "results": [{ "status": "passed", "duration": 2100, "steps": [{ "title": "paste from Word", "duration": 900 }], "attachments": [{ "name": "table kept", "contentType": "image/png", "body": "iVBORw0KGgo=" }] }] }] },
        { "title": "spell checker underlines typos", "tests": [{ "projectName": "chromium", "results": [{ "status": "failed", "duration": 2100, "steps": [], "errors": [{ "message": "expected spellcheck=true" }], "attachments": [] }] }] }
      ]
    }]
  }]
}
JSON
echo '{"delivered":{"jira":"58500"}}' > "$proof/proof.json"
set +e
(cd "$tmp" && node "$here/collect.mjs" proof/wdv5-13 --title "WDV5-13 Keep pasted formatting" --task WDV5-13 \
  --jira-site tecsagroup-b2c.atlassian.net --pr https://github.com/Tecsa-Group/webdiet5/pull/390 > /dev/null 2>&1)
code=$?
set -e
[ "$code" = 1 ] || fail "collect must exit 1 on a failed scenario, got $code"
jira="$proof/jira-comment.md"; pr="$proof/pr-comment.md"
grep -q "FALHOU" "$jira" || fail "jira draft must say FALHOU"
grep -q "❌ spell checker underlines typos" "$jira" || fail "jira draft must list the failed scenario"
grep -q "Implementação em revisão: https://github.com/Tecsa-Group/webdiet5/pull/390" "$jira" || fail "jira draft must start with the PR link"
grep -q "\*\*Validação\*\*" "$jira" || fail "jira draft must have Validação"
grep -q "https://tecsagroup-b2c.atlassian.net/browse/WDV5-13" "$pr" || fail "pr draft must link the task"
grep -q "FAILED" "$pr" || fail "pr draft must say FAILED"
grep -q '"jira": "58500"' "$proof/proof.json" || fail "proof.json must keep delivered"

echo "collect without task"
mkdir -p "$tmp/proof/no-task" && cp "$proof/results.json" "$tmp/proof/no-task/"
(cd "$tmp" && node "$here/collect.mjs" proof/no-task --title "No task" > /dev/null 2>&1) || true
grep -q "Sem task vinculada" "$tmp/proof/no-task/jira-comment.md" || fail "jira draft without task"

echo "collect in review mode"
mkdir -p "$tmp/proof/review" && cp "$proof/results.json" "$tmp/proof/review/"
(cd "$tmp" && node "$here/collect.mjs" proof/review --title "WDV5-62" --task WDV5-62 --review \
  --pr https://github.com/Tecsa-Group/webdiet5/pull/444 > /dev/null 2>&1) || true
review="$tmp/proof/review/jira-comment.md"
grep -q "^Homologação do PR https://github.com/Tecsa-Group/webdiet5/pull/444" "$review" || fail "review draft must start with Homologação do PR"
grep -q "O que entrou" "$review" && fail "review draft must not have O que entrou"
grep -q "\*\*Validação\*\*" "$review" || fail "review draft must have Validação"

echo "OK"
