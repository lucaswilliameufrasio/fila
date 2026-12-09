# fila

TUI para acompanhar as automações do OpenCode: o que está ativo, o que rodou,
o que falhou e quando é a próxima execução. Lê um retrato em JSON produzido
pelo próprio `fila`, então abre instantaneamente e não toca no banco do
OpenCode enquanto você navega.

```
fila · automações do opencode                    3 ativas · 4 pausadas · 2 concluídas
filtro: (digite)
estado     automação                                  última   rodadas    rodou   próxima
● ativa    Fila de PRs            rodou        19     há 8m     em 2m
● ativa    Monitoramento de anomalias    falhou      194     há 1m     em 1m
◐ pausada  Publicar otimização de visitas        0      há 2d         —
```

## Como funciona

Dois binários, um contrato:

- **`npm run collect`** (Node) lê a tabela `automation` de
  `~/.local/share/opencode/opencode.db` em modo somente leitura e grava
  `~/.local/state/fila/snapshot.json` de forma atômica.
- **`fila`** (TUI) lê só esse JSON. Pode compilar para nativo com `scriptc`;
  abre em ~2 ms e mostra o último retrato mesmo com o OpenCode parado.

O retrato é regravado por um timer do systemd a cada 30 s (veja `systemd/`).
Se o timer parar, a tela marca o retrato como velho em vermelho.

## Uso

```sh
npm install
npm run collect      # grava um retrato agora
npm run dev          # abre a TUI no Node
npm run build        # gera o binário nativo ./fila (precisa de clang)
npm test             # testes da lógica e da tela (headless)
```

O binário também grava o retrato: `fila collect`. A TUI usa o mesmo
caminho no popup do Herdr.

Teclas: `↑↓` escolhe, `enter` abre os detalhes, `/` filtra, `esc` volta ou
limpa o filtro, `ctrl+t` pausa/retoma, `ctrl+o` roda agora, `r` relê o
retrato, `ctrl+c` sai. As ações pedem confirmação (`enter`) e podem ser
canceladas com `esc`.

## Ações

```sh
fila pause <id>    # pausa
fila resume <id>   # retoma
fila run <id>      # roda agora
```

Falam com a API de automação do OpenCode (`/api/experimental/automation/…`),
não escrevem no banco. Depois da ação, o retrato é atualizado. A TUI usa o
mesmo caminho pelos atalhos `ctrl+t`/`ctrl+o`.

## Watchdog

```sh
fila watch          # lista o que está falhando/atrasado/velho; exit 1 quando há problema
fila watch --json
```

Serve para cron, automação ou um alerta seu. `exit 0` = tudo em dia; `exit 2` =
não conseguiu ler o retrato.

Com `--notify`, quando há problema ele manda um `notify-send` e grava a
assinatura em `~/.local/state/fila/watch.json`. A mesma assinatura não repete
antes de 6 h; quando o conjunto muda, avisa de novo. Sem problema, fica em
silêncio e limpa o estado.

### Timer

```sh
ln -sfn "$PWD/bin/fila-watch" ~/.local/bin/fila-watch
mkdir -p ~/.config/systemd/user
cp systemd/fila-watch.* ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now fila-watch.timer
```

O `fila-watch` roda o `collect` antes do `watch`, então o retrato nunca está
velho quando o aviso dispara. O serviço inclui `~/.local/share/mise/shims` no
`PATH` porque o coletor roda no Node.

## MCP

`fila mcp` sobe um servidor MCP em stdin/stdout, só leitura, sem abrir a TUI:

| tool | o que devolve |
|---|---|
| `list_automations` | estado, gatilho, próxima execução, últimas rodadas (filtros `status` e `query`) |
| `get_automation` | a automação completa pelo `id`, inclusive o último output |
| `get_problems` | falhas, atrasos e se o retrato está velho |

No `opencode.json`:

```json
"mcp": {
  "fila": { "type": "local", "command": ["fila", "mcp"], "enabled": true }
}
```

O MCP lê o mesmo retrato da TUI, então a idade vem em `snapshotAgeSeconds`.
Sem o timer, rode `npm run collect` antes de confiar nos horários.

## Popup no Herdr

`bin/fila` atualiza o retrato com `collect` e abre a TUI — prefere o binário
nativo `./fila` e cai para `node src/main.ts` sem ele:

```sh
ln -sfn "$PWD/bin/fila" ~/.local/bin/fila
```

Com a tecla conferida como livre (`herdr --default-config` e seu `config.toml`):

```toml
[[keys.command]]
key = "prefix+f"
type = "popup"
command = "fila"
description = "fila: automações do opencode"
width = "90%"
height = "80%"
```

Depois: `herdr config check && herdr server reload-config`. Assim o timer do
systemd deixa de ser necessário para o popup, porque ele coleta ao abrir.

## Instalação

Nada é instalado fora do repositório automaticamente. Os passos abaixo são
manuais, copiáveis e reversíveis.

### 1. Binário

```sh
npm install
npm run build
install -m 0755 fila ~/.local/bin/fila
```

`~/.local/bin` precisa estar no `PATH`.

### 2. Coletor no systemd (usuário)

O timer regrava o retrato a cada 30 s. Sem ele, a TUI só mostra o que você
gerou com `npm run collect`.

```sh
mkdir -p ~/.config/systemd/user
cp systemd/fila-collect.* ~/.config/systemd/user/
```

O serviço chama `node` pelo `PATH` do systemd, que **não** enxerga `mise`,
`fnm` ou `nvm`. Aponte para o Node absoluto:

```sh
NODE="$(command -v node)"
sed -i "s|/usr/bin/env node|$NODE|" ~/.config/systemd/user/fila-collect.service
```

Se o checkout não estiver em `~/projects/fila`, ajuste o caminho também:

```sh
sed -i "s|%h/projects/fila|$PWD|" ~/.config/systemd/user/fila-collect.service
```

Ative:

```sh
systemctl --user daemon-reload
systemctl --user enable --now fila-collect.timer
```

### 3. Conferir

```sh
systemctl --user list-timers fila-collect.timer
systemctl --user status fila-collect.service --no-pager
journalctl --user -u fila-collect.service -n 20 --no-pager
ls -l ~/.local/state/fila/snapshot.json
fila
```

Esperado: o timer aparece com "next" em até 30 s, o journal mostra
`fila: 9 automações (…)` e o `snapshot.json` muda de hora a cada 30 s. Se a TUI
marcar o retrato em vermelho, o coletor parou — veja o `status` e o `journal`.

### 4. Desligar ou remover

```sh
systemctl --user disable --now fila-collect.timer
rm ~/.config/systemd/user/fila-collect.{service,timer}
systemctl --user daemon-reload
rm ~/.local/bin/fila ~/.local/state/fila/snapshot.json
```

### Sem systemd

Rode `npm run collect` quando quiser, ou use cron:

```cron
* * * * * /caminho/absoluto/para/node /caminho/absoluto/para/fila/src/collect.ts
```

## Variáveis

- `FILA_DB` — caminho do banco do OpenCode (padrão acima).
- `FILA_SNAPSHOT` — caminho do retrato (padrão acima).

## Limites conhecidos

- O retrato copia poucos campos; `last_output` é cortado em 8 000 caracteres.
- O schema da tabela `automation` é interno do OpenCode e pode mudar. Se a
  tabela sumir ou mudar de forma, o `collect` falha com mensagem clara e a TUI
  continua mostrando o último retrato bom.
- A TUI e o MCP são somente leitura; só `fila pause|resume|run <id>` altera
  automações, pela API do OpenCode, e o retrato é regravado depois.
