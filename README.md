# Tecsa Claude Code plugins

<img src="assets/themis-icon.png" width="96" alt="Themis">

Marketplace de plugins do Claude Code usados pelo time da Tecsa. Um comando instala o plugin com tudo o que ele precisa (skills, hooks, scripts), sem editar `settings.json` nem copiar arquivos.

| Plugin | O que faz | Exemplo de uso |
|---|---|---|
| [`themis`](./plugins/themis/) | Homologa uma task concluída: roda um teste end-to-end da feature, grava vídeo e prints, escreve o relatório e, depois do seu OK, posta a prova na task do Jira e no PR. Instala as próprias dependências no perfil do usuário, sem admin. | "Homologa a WDV5-62 e posta no Jira" |

---

## Instalar

No Claude Code:

```text
/plugin marketplace add wladitecsa/tecsa-claude-plugins
/plugin install themis@tecsa
```

Reinicie a sessão. A skill aparece como `themis:themis` e é acionada sozinha quando você termina uma task ou pede "prova", "homologar", "grava a feature", "posta no Jira".

### Primeiro uso do `themis`

Ele confere o que falta e diz o comando exato. Os únicos passos manuais são os logins, feitos uma vez:

```bash
gh auth login                  # GitHub CLI, para comentar no PR
acli jira auth login --web     # Atlassian CLI, fallback do Jira
```

Para postar vídeo e prints no Jira, conecte o conector Atlassian (MCP) no Claude Code. Nenhum token fica salvo em arquivo.

### No app do Claude (claude.ai e desktop)

1. Baixe `themis.zip` da [última release](https://github.com/wladitecsa/tecsa-claude-plugins/releases/latest).
2. Configurações → Plugins → Skills → adicionar/enviar skill → escolha o zip.

No app a skill roda no ambiente de nuvem do Claude: ela posta a prova pelo conector do Jira, mas não roda o seu app local. Para gravar a prova de um app rodando na sua máquina, use o Claude Code.

### Atualizar e remover

```text
/plugin marketplace update tecsa
/plugin uninstall themis@tecsa
```

Para ativar a atualização automática: `/plugin` → Marketplaces → `tecsa` → Enable auto-update.

---

## Configurar para todo o time (admin)

Para o marketplace já aparecer registrado em todas as máquinas, inclua nas managed settings da organização ou no `.claude/settings.json` de um repositório:

```json
{
  "extraKnownMarketplaces": {
    "tecsa": { "source": { "source": "github", "repo": "wladitecsa/tecsa-claude-plugins" } }
  },
  "enabledPlugins": { "themis@tecsa": true }
}
```

Num `.claude/settings.json` de projeto, o Claude Code pergunta a quem abre o repo se quer instalar o marketplace e os plugins.

---

## Estrutura

```text
.claude-plugin/marketplace.json   catálogo (nome: tecsa)
plugins/
└── themis/
    ├── .claude-plugin/plugin.json
    ├── SKILL.md                  instruções da skill
    ├── hooks/hooks.json          lembrete de prova após git push / gh pr create
    ├── scripts/                  setup, coleta da prova, hook e selftest
    ├── assets/                   config e fixture do Playwright
    ├── references/               setup manual e formato de entrega
    └── evals/                    casos de avaliação (claude plugin eval)
```

## Adicionar ou alterar um plugin

1. Crie `plugins/<nome>/` com `.claude-plugin/plugin.json` e os componentes (`SKILL.md` na raiz para plugin de uma skill, ou `skills/<skill>/SKILL.md`).
2. Registre em `.claude-plugin/marketplace.json` com `"source": "./plugins/<nome>"`.
3. Suba a `version` do `plugin.json` a cada mudança: é ela que faz os usuários receberem a atualização.
4. Valide antes do PR (o CI roda o mesmo):
   ```bash
   claude plugin validate . --strict
   claude plugin validate plugins/<nome> --strict
   bash plugins/<nome>/scripts/selftest.sh
   ```

Código, commits e nomes de branch em inglês; textos para o usuário final em pt-BR.
