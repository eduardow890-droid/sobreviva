# Relatório — reorganização do projeto

## 1. Resumo e status

1. A estrutura foi reorganizada em `public/`, `src/`, `tools/`, `tests/`, `docs/` e `legacy/`.
2. Os caminhos de dados/assets foram centralizados; os seis scripts clássicos principais viraram módulos ES explícitos.
3. A lógica compartilhada ficou em `src/shared/` e a integração de navegador em `src/client/`; o servidor HTTP e WebSocket foi unificado.
4. README, contexto e scripts npm foram atualizados; não houve alteração intencional de comportamento, eventos, JSONs ou formato de save.
5. Testes permitidos passaram: 31 testes unitários, validadores de eventos/sistemas e sintaxe JavaScript. O teste de gameplay não foi executado.

| Item | Status | Motivo |
|---|---|---|
| Commit pré-reorganização | FEITO | O estado inicial já estava commitado (`234f09a`); não foi necessário criar um commit adicional antes de reorganizar. |
| 1. Mover arquivos para a estrutura-alvo | FEITO | 104 renomes detectados no histórico; tabela completa na seção 3. |
| 2. Centralizar caminhos | FEITO | `src/shared/paths.mjs` centraliza caminhos, nomes de arquivos e helpers usados por consumidores e validação. |
| 3. Converter scripts clássicos em ES modules | FEITO | `event-runner`, `lighting`, `audio-bus`, `furniture-sprites`, `companion` e `network-client` usam import/export explícitos. |
| 4. Separar shared e client | FEITO | A busca por `document`, `window` e `localStorage` em `src/shared/` não encontrou referências. |
| 5. Unificar servidor | FEITO | `src/server/index.mjs` atende `public/`, disponibiliza `/src`, mantém WebSocket e usa `PORT`. Verificação HTTP anterior recebeu 200 nas rotas esperadas e 404 para caminho fora da raiz servida. |
| 6. Criar contexto | FEITO | `docs/CONTEXTO.md` documenta arquitetura, convenções, execução, decisões e pendências. |
| 7. README, scripts e ignore | FEITO | README e scripts npm foram atualizados. `.gitignore` já ignorava `node_modules/` e resultados Playwright; não precisou de alteração. |
| `npm test` | FEITO | 31 passaram, 0 falharam. |
| `validate:events` | FEITO | 1 evento, 35 passos e 11 salas válidos; sem referências quebradas. |
| `validate:systems` | FEITO | 11 mapas; portas, setores e itens sem referências quebradas. |
| `node --check` | FEITO | Todos os arquivos `.js` e `.mjs` encontrados fora de dependências/resultados passaram; saída sem erros. |
| `test:gameplay` | NÃO EXECUTADO por instrução | Não foi executado nesta fase, conforme instrução explícita. Não está classificado como aprovado ou reprovado. O histórico anterior registra a falha já conhecida no percurso até `alojamentos-locker-1`. |

## 2. Árvore relevante e papéis

```text
public/
  index.html, manifest.webmanifest, sw.js, ícones
  styles/                 estilos da página do jogo
  data/                   eventos, itens, nave, setores e terminais
  assets/maps/            mapas JSON e imagens das salas
  assets/sprites/         atlas e sprites do jogo
src/
  shared/                 regras sem DOM e módulo de caminhos
  client/                 jogo Canvas, iluminação, áudio, sprites e rede
  server/index.mjs        servidor HTTP + WebSocket
tools/
  validate-*.mjs          validadores de dados e mapas
  map-generator/          ferramenta do gerador de mapas
  sprite-studio/          ferramentas de edição de sprites
tests/
  unit/                   testes de Node
  e2e/                    teste Playwright de jogabilidade
docs/
  CONTEXTO.md             arquitetura e instruções de desenvolvimento
  relatorios/             relatórios das fases
legacy/apartamento/       aplicação antiga preservada, fora da entrada atual
```

## 3. Arquivos criados/alterados e tabela completa de movimentos

Arquivos criados nesta etapa final:

- `README.md`: requisitos, inicialização, service worker, comandos de teste e estrutura.
- `docs/CONTEXTO.md`: arquitetura, convenções, árvore, fluxo de desenvolvimento e pendências.
- `docs/relatorios/RELATORIO_REORGANIZACAO.md`: este relatório.

Arquivos alterados nesta etapa final:

- `package.json`: acrescentados `test:e2e` e `validate:apartment`; preservados os comandos existentes.
- `.gitignore`: já continha `node_modules/`, `test-results/`, `playwright-report/` e cache Playwright; nenhuma alteração necessária.

Os commits de reorganização foram separados por etapa:

- `25a8752` — estrutura de diretórios e movimentação sem alterações de conteúdo.
- `ae7d3fa` — centralização dos caminhos.
- `a2e8242` — conversão dos scripts clássicos em módulos.
- `89f3662` — separação entre lógica compartilhada e cliente.
- `e6646e0` — servidor HTTP e WebSocket unificado.
- `9810480` — documentação de contexto.
- O commit da etapa 7 inclui README, `package.json` e este relatório.

A tabela abaixo lista todos os **104 renomes** detectados por Git desde o commit anterior à reorganização (`234f09a`). Os arquivos eventualmente modificados para atualizar caminhos/imports continuam listados pelo par origem → destino; os conteúdos não foram tratados como byte-idênticos quando as etapas seguintes precisaram atualizar referências.

| Origem | Destino |
|---|---|
| `docs/RELATORIO_FASE_1.md` | `docs/relatorios/RELATORIO_FASE_1.md` |
| `docs/RELATORIO_FASE_2.md` | `docs/relatorios/RELATORIO_FASE_2.md` |
| `docs/RELATORIO_FASE_2_5.md` | `docs/relatorios/RELATORIO_FASE_2_5.md` |
| `apartamento.html` | `legacy/apartamento/apartamento.html` |
| `apartment-map.js` | `legacy/apartamento/apartment-map.js` |
| `assets/apartamento-vazio.json` | `legacy/apartamento/assets/apartamento-vazio.json` |
| `assets/apartamento-vazio.png` | `legacy/apartamento/assets/apartamento-vazio.png` |
| `assets/moveis-novo.json` | `legacy/apartamento/assets/moveis-novo.json` |
| `assets/moveis-novo.png` | `legacy/apartamento/assets/moveis-novo.png` |
| `game.css` | `legacy/apartamento/game.css` |
| `game.html` | `legacy/apartamento/game.html` |
| `game.js` | `legacy/apartamento/game.js` |
| `assets/orion-mapas/mapa-ala-medica-preview.png` | `public/assets/maps/mapa-ala-medica-preview.png` |
| `assets/orion-mapas/mapa-ala-medica.json` | `public/assets/maps/mapa-ala-medica.json` |
| `assets/orion-mapas/mapa-ala-medica.png` | `public/assets/maps/mapa-ala-medica.png` |
| `assets/orion-mapas/mapa-alojamentos-preview.png` | `public/assets/maps/mapa-alojamentos-preview.png` |
| `assets/orion-mapas/mapa-alojamentos.json` | `public/assets/maps/mapa-alojamentos.json` |
| `assets/orion-mapas/mapa-alojamentos.png` | `public/assets/maps/mapa-alojamentos.png` |
| `assets/orion-mapas/mapa-convivencia-preview.png` | `public/assets/maps/mapa-convivencia-preview.png` |
| `assets/orion-mapas/mapa-convivencia.json` | `public/assets/maps/mapa-convivencia.json` |
| `assets/orion-mapas/mapa-convivencia.png` | `public/assets/maps/mapa-convivencia.png` |
| `assets/orion-mapas/mapa-engenharia-preview.png` | `public/assets/maps/mapa-engenharia-preview.png` |
| `assets/orion-mapas/mapa-engenharia.json` | `public/assets/maps/mapa-engenharia.json` |
| `assets/orion-mapas/mapa-engenharia.png` | `public/assets/maps/mapa-engenharia.png` |
| `assets/orion-mapas/mapa-hangar-preview.png` | `public/assets/maps/mapa-hangar-preview.png` |
| `assets/orion-mapas/mapa-hangar.json` | `public/assets/maps/mapa-hangar.json` |
| `assets/orion-mapas/mapa-hangar.png` | `public/assets/maps/mapa-hangar.png` |
| `assets/orion-mapas/mapa-laboratorio-preview.png` | `public/assets/maps/mapa-laboratorio-preview.png` |
| `assets/orion-mapas/mapa-laboratorio.json` | `public/assets/maps/mapa-laboratorio.json` |
| `assets/orion-mapas/mapa-laboratorio.png` | `public/assets/maps/mapa-laboratorio.png` |
| `assets/orion-mapas/mapa-observatorio-preview.png` | `public/assets/maps/mapa-observatorio-preview.png` |
| `assets/orion-mapas/mapa-observatorio.json` | `public/assets/maps/mapa-observatorio.json` |
| `assets/orion-mapas/mapa-observatorio.png` | `public/assets/maps/mapa-observatorio.png` |
| `assets/orion-mapas/mapa-ponte-preview.png` | `public/assets/maps/mapa-ponte-preview.png` |
| `assets/orion-mapas/mapa-ponte.json` | `public/assets/maps/mapa-ponte.json` |
| `assets/orion-mapas/mapa-ponte.png` | `public/assets/maps/mapa-ponte.png` |
| `assets/orion-mapas/mapa-quarentena-preview.png` | `public/assets/maps/mapa-quarentena-preview.png` |
| `assets/orion-mapas/mapa-quarentena.json` | `public/assets/maps/mapa-quarentena.json` |
| `assets/orion-mapas/mapa-quarentena.png` | `public/assets/maps/mapa-quarentena.png` |
| `assets/orion-mapas/mapa-reator-preview.png` | `public/assets/maps/mapa-reator-preview.png` |
| `assets/orion-mapas/mapa-reator.json` | `public/assets/maps/mapa-reator.json` |
| `assets/orion-mapas/mapa-reator.png` | `public/assets/maps/mapa-reator.png` |
| `assets/orion-mapas/mapa-suporte-vida-preview.png` | `public/assets/maps/mapa-suporte-vida-preview.png` |
| `assets/orion-mapas/mapa-suporte-vida.json` | `public/assets/maps/mapa-suporte-vida.json` |
| `assets/orion-mapas/mapa-suporte-vida.png` | `public/assets/maps/mapa-suporte-vida.png` |
| `assets/orion-mapas/orion-objetos.json` | `public/assets/sprites/orion-objetos.json` |
| `assets/orion-mapas/orion-objetos.png` | `public/assets/sprites/orion-objetos.png` |
| `assets/player.json` | `public/assets/sprites/player.json` |
| `assets/player.png` | `public/assets/sprites/player.png` |
| `assets/zombie.json` | `public/assets/sprites/zombie.json` |
| `assets/zombie.png` | `public/assets/sprites/zombie.png` |
| `assets/zombie1.png` | `public/assets/sprites/zombie1.png` |
| `events.json` | `public/data/events.json` |
| `items.json` | `public/data/items.json` |
| `nave.json` | `public/data/nave.json` |
| `sectors.json` | `public/data/sectors.json` |
| `terminais.json` | `public/data/terminais.json` |
| `favicon.svg` | `public/favicon.svg` |
| `icon-192.png` | `public/icon-192.png` |
| `icon-512.png` | `public/icon-512.png` |
| `prologo.html` | `public/index.html` |
| `manifest.webmanifest` | `public/manifest.webmanifest` |
| `prologo.css` | `public/styles/prologo.css` |
| `audio-bus.js` | `src/client/audio-bus.mjs` |
| `furniture-sprites.js` | `src/client/furniture-sprites.mjs` |
| `lighting.js` | `src/client/lighting.mjs` |
| `network-client.js` | `src/client/network-client.mjs` |
| `orion-game.js` | `src/client/orion-game.js` |
| `server.mjs` | `src/server/index.mjs` |
| `companion.js` | `src/shared/companion.mjs` |
| `event-runner.js` | `src/shared/event-runner.mjs` |
| `orion-controls.mjs` | `src/shared/orion-controls.mjs` |
| `orion-flashlight.mjs` | `src/shared/orion-flashlight.mjs` |
| `orion-navigation.mjs` | `src/shared/orion-navigation.mjs` |
| `orion-save.mjs` | `src/shared/orion-save.mjs` |
| `orion-simulation.mjs` | `src/shared/orion-simulation.mjs` |
| `orion-systems.mjs` | `src/shared/orion-systems.mjs` |
| `tests/gameplay.spec.mjs` | `tests/e2e/gameplay.spec.mjs` |
| `tests/orion-logic.test.mjs` | `tests/unit/orion-logic.test.mjs` |
| `tests/orion-navigation.test.mjs` | `tests/unit/orion-navigation.test.mjs` |
| `tests/orion-systems.test.mjs` | `tests/unit/orion-systems.test.mjs` |
| `assets/orion-mapas/gerador.py` | `tools/map-generator/gerador.py` |
| `player-studio/index.html` | `tools/sprite-studio/player-studio/index.html` |
| `player-studio/player-editor.js` | `tools/sprite-studio/player-studio/player-editor.js` |
| `player-studio/player-export.js` | `tools/sprite-studio/player-studio/player-export.js` |
| `player-studio/player-renderer.js` | `tools/sprite-studio/player-studio/player-renderer.js` |
| `player-studio/player-state.js` | `tools/sprite-studio/player-studio/player-state.js` |
| `player-studio/script.js` | `tools/sprite-studio/player-studio/script.js` |
| `player-studio/style.css` | `tools/sprite-studio/player-studio/style.css` |
| `player-studio/teste.html` | `tools/sprite-studio/player-studio/teste.html` |
| `player-studio/teste.js` | `tools/sprite-studio/player-studio/teste.js` |
| `zumbi-studio/character-state.js` | `tools/sprite-studio/zumbi-studio/character-state.js` |
| `zumbi-studio/index.html` | `tools/sprite-studio/zumbi-studio/index.html` |
| `zumbi-studio/script.js` | `tools/sprite-studio/zumbi-studio/script.js` |
| `zumbi-studio/style.css` | `tools/sprite-studio/zumbi-studio/style.css` |
| `zumbi-studio/teste.html` | `tools/sprite-studio/zumbi-studio/teste.html` |
| `zumbi-studio/teste.js` | `tools/sprite-studio/zumbi-studio/teste.js` |
| `zumbi-studio/zombie-editor.js` | `tools/sprite-studio/zumbi-studio/zombie-editor.js` |
| `zumbi-studio/zombie-export.js` | `tools/sprite-studio/zumbi-studio/zombie-export.js` |
| `zumbi-studio/zombie-renderer.js` | `tools/sprite-studio/zumbi-studio/zombie-renderer.js` |
| `validate-apartment.mjs` | `tools/validate-apartment.mjs` |
| `validate-events.mjs` | `tools/validate-events.mjs` |
| `validate-navigation.mjs` | `tools/validate-navigation.mjs` |
| `validate-systems.mjs` | `tools/validate-systems.mjs` |

## 4. API pública dos módulos novos/convertidos

O módulo novo `src/shared/paths.mjs` exporta:

- `PATHS`: caminhos relativos para pastas públicas e legado.
- `DATA_FILES`, `MAP_ROOMS`, `SPRITE_FILES`: nomes e identificadores declarados do conteúdo.
- `dataUrl(file)`, `mapDataUrl(roomId, extension = 'json')`, `mapImageUrl(filename)`, `spriteUrl(filename)`, `styleUrl(filename)`: criam URLs web relativas para os respectivos tipos de arquivo.

O cliente usa os helpers para formar URLs dos dados/assets; validadores e servidor usam `PATHS` para resolver caminhos locais. `public/sw.js` mantém uma lista explícita de arquivos precacheados e o cache versionado.

Módulos convertidos para import/export explícitos:

- `EventRunner` (`src/shared/event-runner.mjs`) executa eventos e recebe dependências de armazenamento por injeção.
- `CompanionSystem` (`src/shared/companion.mjs`) implementa regras do acompanhante.
- `LightingSystem`, `AudioBus`, `FurnitureAtlas` e `OrionNetwork` (`src/client/`) implementam, respectivamente, iluminação, áudio, atlas de móveis e comunicação do cliente.
- `src/shared/orion-controls.mjs` exporta `keyboardCommand`, `gamepadCommand`, `mergeCommands`, `gamepadAt`.
- `src/shared/orion-navigation.mjs` exporta `evaluateRouteRequirements`, `connectedDestinations`, `reachableRooms`.
- `src/shared/orion-flashlight.mjs` exporta `createFlashlightState`, `toggleFlashlight`, `updateFlashlight`, `flashlightRadius`, `flashlightSees`.
- `src/shared/orion-save.mjs` exporta `SAVE_FORMAT_VERSION`, `createSaveSnapshot`, `migrateSave`, `snapshotRoomWorld`, `restoreRoomWorld`.
- `src/shared/orion-simulation.mjs` e `src/shared/orion-systems.mjs` expõem regras puras de simulação e sistemas, usadas pelo cliente, servidor e testes.

Fluxo de chamadas: `public/index.html` importa `src/client/orion-game.js`; o jogo importa módulos de `src/client/` e regras de `src/shared/`; `src/server/index.mjs` importa a regra compartilhada de colisão e o módulo de paths; testes e validadores importam diretamente os módulos compartilhados/dados.

## 5. JSONs alterados ou adicionados

Não foram adicionados nem intencionalmente alterados esquemas JSON nesta reorganização. Os arquivos de dados foram movidos; referências a caminhos foram atualizadas. Exemplos reais preservando os formatos atuais:

**Evento**, em `public/data/events.json`:

```json
{
  "id": "prologue-start",
  "trigger": { "type": "onStart" },
  "once": true,
  "steps": [
    { "type": "lights", "sector": "all", "state": "on", "level": 1 },
    { "type": "wait", "seconds": 9 }
  ]
}
```

**Definição de item**, em `public/data/items.json`:

```json
{
  "lanterna": {
    "name": "Lanterna",
    "category": "equipment",
    "effect": "equip_flashlight",
    "radius": 190,
    "flicker": {
      "minInterval": 6,
      "maxInterval": 14,
      "stutters": [2, 5],
      "stutterMs": [60, 160],
      "blackoutMs": [300, 1200],
      "longChance": 0.15,
      "emberLevel": 0.15
    }
  }
}
```

**Cabeçalho de mapa**, em `public/assets/maps/mapa-alojamentos.json`:

```json
{
  "id": "alojamentos",
  "name": "Alojamentos",
  "image": "mapa-alojamentos.png",
  "atlas": "orion-objetos.json",
  "tileSize": 32,
  "cols": 32,
  "rows": 21,
  "width": 1024,
  "height": 672,
  "pixelScale": 2,
  "coordinateSystem": "pixels",
  "collisions": [
    { "x": 0, "y": 0, "w": 1024, "h": 32 }
  ]
}
```

O trecho de `collisions` é uma amostra real do mapa; o arquivo contém retângulos adicionais.

Formato do save não foi migrado. `createSaveSnapshot` produz objeto versionado com `version`, `room`, `players`, `power`, `flags`, `objective`, `objectiveRoom`, `readings` e `world`; jogador normalizado conserva quatro slots comuns e `keyItems`. A versão declarada segue `SAVE_FORMAT_VERSION = 1`.

## 6. Como rodar e testar

```bash
npm install
npm run dev
```

Abrir `http://localhost:8080/`. Defina `PORT` para trocar a porta. `legacy/` e `tools/` são diretórios de arquivo/autoria e não são servidos pelo servidor; os recursos públicos ficam em `public/` e os módulos em `/src`.

Comandos verificados nesta etapa:

```bash
npm test
npm run validate:events
npm run validate:systems
find . -path './node_modules' -prune -o -path './test-results' -prune -o -path './.git' -prune -o -type f \( -name '*.js' -o -name '*.mjs' \) -print0 | xargs -0 -n1 node --check
```

Scripts disponíveis que não foram executados nesta etapa:

```bash
npm run validate:nave
npm run validate:apartment
npm run test:e2e
```

`npm run test:e2e` não deve ser confundido com resultado de validação: não foi executado por instrução.

## 7. Resultados dos testes

| Comando | Resultado resumido | Automático/manual |
|---|---|---|
| `npm test` | 31 testes passaram; 0 falharam. | Automático: unitários Node. |
| `npm run validate:events` | Válido: 1 evento, 35 passos, 11 salas; sem referências quebradas. | Automático: validador de dados. |
| `npm run validate:systems` | Válidos 11 mapas, portas, setores e itens, sem referências quebradas. | Automático: validador de dados. |
| `node --check` em todos `.js`/`.mjs` | Exit code 0; sem erros de sintaxe. | Automático: sintaxe. |
| `npm run test:gameplay` / `npm run test:e2e` | **NÃO EXECUTADO por instrução.** | Sem verificação manual nesta fase. |

Também foi feita anteriormente verificação operacional do servidor: a página raiz, um módulo em `/src` e um JSON de dados responderam 200; uma tentativa de acessar fora das raízes servidas respondeu 404. Não foi repetida como parte da lista restrita de testes desta etapa.

## 8. Problemas conhecidos, riscos, dívida técnica e decisões

- O percurso do E2E até `alojamentos-locker-1` já era uma falha conhecida. O teste não foi executado nesta fase, conforme solicitado; não se conclui que esteja corrigido ou que tenha piorado.
- O cache do service worker depende de atualização manual da versão e da lista de precache quando caminhos/arquivos públicos mudarem. O código usa `sobreviva-orion-v8`.
- Em `localhost`, o service worker não é registrado automaticamente; `?sw=1` permite ativá-lo. O HTML também tenta remover registros antigos no host local.
- O servidor serve `public/` na raiz e `src/` em `/src`; `legacy/` e `tools/` não ficam acessíveis pelo servidor atual. As ferramentas de edição/autoria podem continuar exigindo abertura local ou servidor próprio.
- O modo online permanece parcial; esta fase não expandiu sincronização nem mudou a simulação de rede.
- A validação não incluiu inspeção visual/manualmente jogar o fluxo completo, nem validou `validate:nave`, `validate:apartment` ou Playwright.
- `.gitignore` não foi modificado porque as entradas necessárias já existiam.

## 9. Pendências para a próxima fase

- Executar/reparar o percurso Playwright em uma etapa autorizada para gameplay.
- Validar visualmente o jogo e confirmar que os estúdios de sprites continuam convenientes após a mudança de diretório.
- Manter `src/shared/` sem dependências de DOM/browser e atualizar paths/cache ao adicionar dados ou assets.
- Tratar eventual evolução de save, rede ou comportamento apenas em tarefa própria, com migração e testes, não como parte desta reorganização.
