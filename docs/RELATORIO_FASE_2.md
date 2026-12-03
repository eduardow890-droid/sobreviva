# Relatório — Fase 2 (ajuste subsequente da lanterna)

## 1. Resumo e status

### Resumo (5 linhas)

- Implementei energia por setor e o passo de evento `power`, ligado à abertura, aos terminais e à iluminação.
- Configurei portas de seis mecanismos, coleta de itens-chave e inventário de quatro slots com usar, largar e entregar; corrigi também a inicialização dos slots para J1/J2 locais.
- Integrei lanterna circular, falhas intermitentes determinísticas e eventos de ruído e de infectado visto pela luz.
- Adicionei terminais/gravações com leitura persistida, validação cruzada dos JSONs e cobertura automatizada dos sistemas.
- Fiz smoke test no navegador para dois jogadores locais e ausência de bateria no HUD/inventário; não fiz percurso completo, teste com controle físico nem validação visual detalhada das falhas da lanterna.

| Item | Status | Motivo |
|---|---|---|
| 1. Energia por setor | FEITO | `sectors.json` mapeia as 11 salas; os estados `off`, `emergencia`, `auxiliar` e `principal` alimentam a luz e as regras de portas/terminais. O EventRunner aplica `power`; unit tests e validadores cobrem estados e referências. |
| 2. Portas | FEITO | As regras de botão, cartão 1/2, código, energia, manual e bloqueio remoto foram implementadas e testadas com sucesso/falha; cada mapa tem configuração de porta e botões referenciados são validados. Não fiz percurso manual por cada tipo. |
| 3. Itens-chave | FEITO | Cartões, fusível e ferramenta usam `keyItems`, fora dos quatro slots, com lista própria no HUD; os pontos de loot estão nos JSONs e são validados. |
| 4. Inventário | FEITO | Painel lista slots dos jogadores locais e oferece usar, largar e entregar; itens largados podem ser recolhidos com E. As operações puras passaram nos testes e o painel foi aberto no navegador, mas não testei todas as ações em uma sessão completa. |
| 5. Lanterna | FEITO | Ajuste posterior: luz 360°, liga/desliga por F/N ou botão Y, falhas por jogador com semente, instabilidade por evento/setor e modo de efeitos reduzidos. Testes automatizados passaram; o efeito visual completo ainda não foi avaliado manualmente. |
| 6. Ruído | FEITO | Corrida, portas, impacto/ataque, queda de item e coleta geram `ruido` com fonte, posição e raio; o runner despacha o gatilho. Os dados e o disparo do runner foram testados automaticamente. |
| 7. Terminais e gravações | FEITO | Objetos `use` exibem texto, respeitam energia mínima e registram leitura em flags persistidas; há tela de leitura e painel de registros. O módulo foi testado; no smoke test só confirmei a tela vazia de registros, não uma leitura in-game. |
| Testes e checklist manual | PARCIAL | Testes Node, validação de dados e sintaxe concluíram sem falhas. Controles físicos, playthrough, efeitos visuais no jogo e cada interação real ainda exigem checklist manual. |

## 2. Árvore de arquivos relevantes e papel

```text
.
├── prologo.html                 # Página Orion-7, controles, HUD e painéis
├── prologo.css                  # Estilo do HUD e dos painéis de inventário/terminal
├── orion-game.js                # Loop Canvas e integração dos sistemas com input/objetos
├── orion-controls.mjs           # Teclado/gamepad; agora também sinaliza alternância da lanterna
├── orion-simulation.mjs         # Geometria, dano, alvos e relocação (mantido da Fase 1)
├── orion-systems.mjs            # Regras puras de energia, portas, inventário, ruído e terminais
├── orion-flashlight.mjs         # RNG determinístico e ciclo serializável de falhas da lanterna
├── event-runner.js              # Passo power e despacho de ruido/luz_vista
├── events.json                  # Abertura; inclui mudanças de energia do setor habitacional
├── sectors.json                 # Estados iniciais e sala→setor
├── items.json                   # Definições de itens comuns, equipamentos e itens-chave
├── terminais.json               # Registros explícitos e textos padrão por tipo de objeto
├── lighting.js                  # Overlay Canvas e luz radial 360°
├── sw.js                        # Cache v6 e atualização/limpeza dos caches antigos
├── assets/orion-mapas/
│   ├── mapa-*.json              # 11 mapas; configuração das portas e objetos com loot
│   └── orion-objetos.json       # Atlas existente; sem sprites novos nesta fase
├── validate-events.mjs          # Tipos, gatilhos, passos, salas e eventos power
├── validate-systems.mjs         # Referências entre setores, portas, loot e terminais
├── tests/
│   ├── orion-logic.test.mjs     # Testes prévios; inclui controle de alternância da lanterna
│   └── orion-systems.test.mjs   # Energia, portas, inventário, falhas, luz 360°, ruído e terminais
└── docs/
    ├── RELATORIO_FASE_1.md      # Contexto anterior, lido antes desta fase
    └── RELATORIO_FASE_2.md      # Este relatório
```

## 3. Arquivos criados e alterados

### Criados

- `orion-systems.mjs`: funções de regra sem DOM para energia, acesso a portas, slots/itens-chave, uso de itens, ruído e leitura de terminal.
- `orion-flashlight.mjs`: módulo puro de RNG determinístico e ciclos serializáveis de falha; adicionado no ajuste subsequente da lanterna.
- `sectors.json`: setores, nomes, estados iniciais e relação de cada mapa com seu setor.
- `items.json`: dados de lanterna, cartões, fusível e ferramenta.
- `terminais.json`: textos por sprite e três registros identificados por objeto.
- `validate-systems.mjs`: validador de mapas, setores, portas, itens, terminais e eventos.
- `tests/orion-systems.test.mjs`: testes dos sistemas novos e integração do runner de eventos.
- `docs/RELATORIO_FASE_2.md`: este relatório.

### Alterados

- `orion-game.js`: integração de energia, portas, manual hold, loot, itens-chave, painel de inventário, uso/largar/transferir, falhas por jogador, ruído, terminais, registros e eventos de luz vista.
- `orion-controls.mjs`: comando de lanterna por F/N e pelo botão Y (`3`) do gamepad; os mapeamentos anteriores e deadzone 0,25 foram mantidos.
- `event-runner.js`: reconhece `power` e expõe `noise()`/`lightSeen()` para os gatilhos `ruido`/`luz_vista`.
- `validate-events.mjs`: reconhece `power`, `ruido` e `luz_vista`, e valida setor/estado quando recebe o JSON de setores.
- `events.json`: define transição do setor habitacional para emergência e depois offline durante o prólogo.
- `lighting.js`: gradiente radial 360°, raio oscilante e controle de intensidade da lanterna.
- `audio-bus.js`: som curto de falha elétrica.
- `prologo.html` / `prologo.css`: controles, HUD de itens-chave, painéis de inventário/código/terminal e gravações lidas.
- `sw.js`: cache v6, inclusão do módulo da lanterna, limpeza de caches antigos da Orion-7 e leitura do cache atual somente.
- `package.json`: script `validate:systems`.
- `tests/orion-logic.test.mjs`: confirma os sinais de alternância de lanterna no mapeamento já existente.
- `assets/orion-mapas/mapa-*.json` (11 mapas): portas com configurações próprias; loot inicial da lanterna/cartão e loot de ferramenta, cartão 2 e fusível em objetos existentes.

Nenhuma dependência foi adicionada. Não fiz commit. O worktree já continha arquivos não rastreados de fases anteriores e eles foram preservados.

## 4. API pública dos módulos novos e fluxo

### `orion-systems.mjs`

- `createPowerGrid(definition, overrides = {})` → `{ mapSectors, states }`.
- `sectorForMap(grid, mapId)` → ID do setor ou `null`.
- `powerState(grid, sectorId)` → estado atual.
- `setPowerState(grid, sectorId, nextState)` → `{ ok, grid, state, message }`; devolve um novo grid, sem alterar o original.
- `hasRequiredPower(currentState, minimumState)` → booleano.
- `checkDoorAccess(door, options)` → `{ allowed, message }`; `options` aceita `keyItems`, `code`, `power`, `buttonActivated` e `manualComplete`.
- `advanceManualDoor(door, progress, dt, pressed)` → `{ progress, complete, cancelled }`.
- `addInventoryItem(inventory, itemId, capacity = 4)` → `{ ok, inventory, message }`; preenche primeiro um slot vazio.
- `removeInventoryItem(inventory, index)` → `{ ok, inventory, item }`; preserva posição vazia.
- `transferInventoryItem(from, to, index, capacity = 4)` → resultado com os dois inventários, item e mensagem.
- `transferKeyItem(from, to, itemId)` → resultado com as duas listas de itens-chave.
- `useInventoryItem(inventory, index, actor, itemDefinitions)` → `{ ok, inventory, actor, consumed, message }`.
- `createNoise(source, position, intensity = 1)` → `{ type: "ruido", source, position, radius }` ou `null` para fonte desconhecida.
- `readTerminal(registry, objectId, sprite, readIds = [])` → registro e nova lista de IDs lidos; não altera argumentos.

### `orion-flashlight.mjs`

- `createFlashlightState({ seed, radius, flicker, has, on })` → estado serializável individual da lanterna.
- `toggleFlashlight(flashlight, { instability })` → novo estado ligado/desligado e mensagem.
- `updateFlashlight(flashlight, dt, { instability, forceFailure, reducedEffects })` → `{ state, failed }`; avança o ciclo de falhas de forma determinística.
- `flashlightRadius(flashlight, time)` → raio circular efetivo.
- `flashlightSees(flashlight, source, target, time, minimumIntensity = 0.3)` → booleano de visibilidade radial.

### `validate-systems.mjs`

- `validateSystems({ maps, events, sectors, items, terminals })` → lista de mensagens de erro, vazia quando todos os dados e referências são válidos.
- Executado como script por `npm run validate:systems`; lê os arquivos do projeto e retorna código de saída não-zero se encontrar problemas.

### Quem chama quem

`orion-game.js` importa `orion-systems.mjs` e `orion-flashlight.mjs` e chama suas regras na interação e no loop. Ao correr, abrir porta, bater, largar ou coletar, `emitNoise()` envia posição, fonte e raio ao `EventRunner.noise()`. `flashlightSees()` sinaliza `lightSeen()` apenas acima de intensidade 0,3 e dentro do raio circular; nenhum comportamento de IA foi associado. O `EventRunner` aplica `power` e `flashlight` via seus contextos. `lighting.js` apenas desenha o resultado recebido; não contém regra de energia ou RNG. Os JSONs são carregados pelo boot. Os validadores leem os JSONs sem depender do navegador.

## 5. Esquemas JSON e exemplos reais

### Setores (`sectors.json`)

```json
{
  "version": 1,
  "sectors": {
    "habitacao": { "name": "Alojamentos", "state": "principal" }
  },
  "mapSectors": {
    "alojamentos": "habitacao"
  }
}
```

O arquivo real inclui os 11 mapas, cada um com exatamente um setor definido.

### Itens (`items.json`)

```json
{
  "items": {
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
    },
    "cartao_nivel_1": {
      "name": "Cartao de acesso nivel 1",
      "category": "key"
    }
  }
}
```

`category: "key"` guarda o item em `keyItems`; a lanterna fica nos slots comuns e não é consumida ao equipar.

### Terminais (`terminais.json`)

```json
{
  "defaults": {
    "terminal": {
      "title": "Terminal de bordo",
      "minimumPower": "auxiliar",
      "text": "Sem novos avisos. Sistema de bordo em espera."
    }
  },
  "records": {
    "alojamentos-terminal-2": {
      "title": "Quadro de avisos — Alojamentos",
      "minimumPower": "emergencia",
      "text": "Lembrete: mantenha lanternas no armario comum."
    }
  }
}
```

O registro é localizado por ID de objeto e depois por sprite; o fallback `*` garante texto para qualquer objeto `use`.

### Evento de energia (`events.json`)

Passo real durante o apagão:

```json
{ "type": "power", "sector": "habitacao", "state": "off" }
```

Os estados aceitos são `off`, `emergencia`, `auxiliar` e `principal`.

Passo real de evento para instabilidade e falha forçada:

```json
{ "type": "flashlight", "instability": 0.8, "forceFailure": true }
```

### Porta e loot de mapa (`assets/orion-mapas/mapa-alojamentos.json`)

```json
{
  "id": "alojamentos-porta",
  "interaction": "door",
  "state": "closed",
  "door": {
    "kind": "button"
  }
}
```

Exemplo real de coleta associada a um armário:

```json
{
  "id": "alojamentos-locker-1",
  "interaction": "open",
  "loot": ["lanterna"]
}
```

As demais portas declaram seus dados no próprio objeto: `kind` pode ser `card`, `code`, `power`, `manual` ou `remote`, com `level`, `code`, `minimumPower` ou `holdSeconds` conforme o tipo.

## 6. Como rodar e testar

Requer Node.js e dependências já disponíveis no projeto.

```bash
# Servir a página da Orion-7
python3 -m http.server 8123
```

Abra `http://localhost:8123/prologo.html`; para dois jogadores locais, use `http://localhost:8123/prologo.html?mode=local2`.

```bash
# Testes e validação de dados
npm test
npm run validate:events
npm run validate:systems

# Sintaxe de todos os arquivos JS/MJS do projeto, excluindo dependências instaladas
find . -path './node_modules' -prune -o -type f \( -name '*.js' -o -name '*.mjs' \) -print0 | xargs -0 -n1 node --check
```

O servidor WebSocket parcial permanece disponível com `npm run server`; ele não sincroniza os novos estados de inventário, energia, lanterna, portas ou eventos.

## 7. Resultados dos testes

| Comando/teste | Resultado |
|---|---|
| `npm test` | 25 testes passaram, 0 falharam. Inclui os testes prévios e cobre estados de energia, mecanismos de porta, inventário, sequência curta/longa de falhas, determinismo, limite de frequência, instabilidade, luz radial, ruído, leitura e dispatch de eventos. |
| `npm run validate:events` | `events.json válido: 1 evento(s), 35 passo(s), 11 sala(s); sem referências quebradas.` |
| `npm run validate:systems` | `Dados validos: 11 mapas, portas configuradas, setores e itens sem referencias quebradas.` |
| `node --check` via `find ... \| xargs` | Código de saída 0; nenhuma saída de erro nos `.js`/`.mjs` do projeto (dependências excluídas). |
| Smoke test navegador `?mode=local2` | Em origem limpa, carregou e exibiu J1/J2 ativos, quatro slots vazios por jogador e painel sem qualquer menção a bateria/pilha. A tela de gravações foi mostrada no smoke test anterior; nenhum playthrough foi feito. |

### O que foi automático e o que falta manualmente

Automático: validação das portas/dados e referências de todos os mapas, regras puras de energia, requisitos e falhas das portas, hold/cancelamento, inventário e entrega, padrões de falha, visibilidade radial, raio/posição de ruído, terminal/releitura, dispatch de eventos e sintaxe. O smoke test conferiu renderização básica dos painéis no navegador.

Não testei manualmente: coletar e equipar a lanterna, observar seu círculo/falhas no jogo, largar/recolher/transferir item em jogo, abrir terminal real e verificar persistência após reload, acionar cada porta no mapa, segurar/cancelar E, ouvir os sons, observar comportamento de luz em todas as salas, conexão de controles físicos, abertura completa e sincronização online.

## 8. Problemas conhecidos, riscos, dívida técnica e decisões

- Os testes comprovam as regras puras e a coerência dos dados; não substituem playthrough e inspeção visual de cada integração Canvas/DOM.
- O online continua parcial. Os novos sistemas são locais e não foram adicionados à autoridade/snapshot do servidor; transferências no modo online ficam desabilitadas.
- O código da porta de Engenharia é `0417` no JSON. Não há painel de teclado visual próprio; o botão associado abre o formulário de código.
- `fusivel` e `ferramenta` já podem ser coletados como itens-chave, mas ainda não reparam/alteram sistemas. Não foi adicionada ação de reparar energia por item.
- Objetos `use` sem registro próprio mostram texto genérico. Existem registros explícitos para Alojamentos, Engenharia e Suporte de Vida; os demais usam defaults por tipo.
- As portas agora validam e alteram colisão/estado, mas o código existente ainda não fornece uma rota normal de transição entre as 11 salas. A Ponte continua bloqueada conforme a fase anterior.
- O estado de jogo/inventário não é um save geral. A conclusão do prólogo mantém a energia dos Alojamentos offline ao recarregar, mas mudanças arbitrárias de outros setores não foram transformadas em sistema de save.
- Não conectei gamepad físico; o mapeamento usa a convenção padrão Gamepad API (Y para lanterna, A/B/X/RT/RB para ações).
- O cache antigo do service worker podia servir JS desatualizado. O cache foi versionado para v6 e a estratégia agora usa somente o cache atual e remove versões anteriores com o prefixo do jogo.
- Uma aba preexistente em `localhost:8123` permaneceu em “Carregando” e registrou `TypeError: Cannot read properties of undefined (reading 'filter')` em `draw()`. A porta já estava ocupada por um servidor que não iniciei; não confirmei que ele servia exatamente esta cópia do workspace. Em uma origem isolada (`localhost:8124`), a build atual carregou e o smoke test passou. A causa daquela falha permanece não confirmada.
- A lanterna oscila o raio em ±2,5%; a configuração de intervalo e duração dos stutters está em `items.json`. Esses parâmetros não foram calibrados por playtest visual.
- Não foram implementados tipos novos de infectado, puzzles cooperativos nem história da Fase 3.

## 9. O que ficou pendente para a próxima fase

- Executar checklist manual em browser com playthrough: coleta/uso da lanterna, falhas curtas/longas e efeitos reduzidos, queda/entrega, porta por porta, leitura de terminal, ruídos e eventos.
- Confirmar controle físico e animações/luz com sessão real; verificar impacto de portas fechadas em todos os caminhos.
- Implementar transições de sala e validar preservação de todos os estados nos percursos.
- Decidir e implementar persistência geral dos estados da nave, se desejada.
- Planejar sincronização autoritativa online dos novos sistemas sem duplicar regras no cliente.
- Definir ações de reparo com fusível/ferramenta e conteúdo final de gravações, respeitando o escopo futuro.
