# Delivery formats: Jira task and PR

The pattern comes from WebDiet: task WDV5-13 and PR Tecsa-Group/webdiet5#390. Follow it in any product, so reviewers find the same parts in the same place.

## PR description (already written by whoever opened the PR)

In English. The first section, `## Why`, cites the task key and what it asks for:

```markdown
## Why

WDV5-13 asks for rich text that keeps its layout when content is pasted from outside, and for inline spell checking.
```

The proof does not rewrite the description. When the task key is missing from it, suggest the line to the user.

## Jira comment (`jira-comment.md`)

In Brazilian Portuguese, for PO and QA. The first line links the PR, then three bold sections. The proof fills **Validação**.

```markdown
Implementação em revisão: https://github.com/Tecsa-Group/webdiet5/pull/390

**O que entrou**

* **Formatação preservada na anamnese:** alinhamento, cor do texto, cor de fundo e tamanho da fonte agora ficam salvos.
* **Corretor ortográfico inline:** sublinhado vermelho e sugestões no botão direito, no idioma da conta.

**Escopo combinado:** os estilos salvos valem só para a anamnese por enquanto.

**Validação**

✅ Prova e2e PASSOU: 2 de 2 cenários passaram · commit `1a2b3c4d5e6f` · https://homolog.webdiet.com.br

* ✅ mantém a tabela colada do Word depois de salvar (8.4s)
* ✅ sublinha palavra errada na anamnese (3.1s)

**Não coberto:** Safari e Firefox; app do paciente (WDV5-68).

Vídeo e prints da execução abaixo.
```

- Each "O que entrou" item has a bold name and one sentence on what changes for the user. No class names or file paths.
- Leave "Escopo combinado" out when nothing was cut from the task.
- A failed proof keeps the same shape, with `❌ Prova e2e FALHOU` and the failed scenario's first error line.

Posting with media through the Atlassian MCP: convert the final markdown to simple HTML (`<p>`, `<strong>`, `<ul><li>`, `<code>`), send it with `contentFormat: html`, and pass the uploaded files in `inlineFileId`, `inlineFileCollection` and `inlineFileName`. They are appended after the text, which is why the draft ends with "Vídeo e prints da execução abaixo".

## PR comment (`pr-comment.md`)

In English, for the code reviewer. The result, a link to the task, the scenario table and the gaps; the media lives on the task.

```markdown
## E2E proof: ✅ PASSED (2/2)

Task: [WDV5-13](https://tecsagroup-b2c.atlassian.net/browse/WDV5-13)
Commit: `1a2b3c4d5e6f`
Environment: https://homolog.webdiet.com.br

| # | Scenario | Result | Duration |
|---|---|---|---|
| 1 | keeps the table pasted from Word after save | ✅ passed | 8.4s |
| 2 | underlines a misspelled word in the anamnesis | ✅ passed | 3.1s |

**Not covered:** Safari and Firefox; patient app (WDV5-68).

Video and screenshots are attached to WDV5-13.
```

## Sites

| Product | Jira site | Example key |
|---|---|---|
| WebDiet, Dietbox | `tecsagroup-b2c.atlassian.net` | `WDV5-13` |

When the user gives a task link, take the site from it. Otherwise ask once and pass it to `collect.mjs --jira-site`.
