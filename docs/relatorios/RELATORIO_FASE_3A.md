# Relatório — Fase 3A: infectados, combate e sobrevivência

## 1. Resumo e status

1. Foram adicionados quatro tipos de infectado, configuração de spawns por sala e validadores próprios.
2. A IA compartilhada cobre percepção, alerta, memória, estados, ruído, luz e A* em grade de 16 px.
3. Combate, armas, queda/reanimação, esconderijo e arremesso foram conectados ao jogo.
4. O save passou à versão 2, com migração e persistência de estado de jogadores e infectados.
5. Testes finais: 46 unitários, 15 E2E e todos os validadores executados passaram.

| Item | Status | Evidência / limite |
|---|---|---|
| Dados de inimigos e spawns por sala, sem respawn após salvar | FEITO | `validate:enemies`, `validate:spawns` e testes de save/migração passaram. |
| Comum, rastejante, mutante e adormecido | PARCIAL | Estados e diferenças de vida/escala são testados. Comportamentos completos de cada tipo não têm um E2E individual. |
| IA: ruído, luz, visão/linha de visão, alerta, memória e patrulha | FEITO | Testes unitários de transições/LOS e E2E de ruído/luz passaram. |
| Pathfinding A* em grade, fora do caminho crítico por frame | FEITO | Teste de rota e de destino inacessível passou; cliente agenda recálculo a cada 0,4 s. |
| Armas, atordoamento, morte e dano | FEITO | E2E: quatro golpes de punho e três de taco; unitário: mutante exige 10 golpes de punho ou 6 de taco. |
| Caído, sangramento, reanimação e fim de partida | FEITO | Testes unitários e E2E de reanimação e de ambos caídos passaram. |
| Esconderijo e descoberta pelo infectado | FEITO | Unitário e E2E passaram; o infectado investiga e encontra o jogador no armário. |
| Arremessar item e gerar ruído | FEITO | Unitário e E2E passaram; a lata sai do inventário, vira objeto no mapa e alerta o infectado. |
| Co-op e escolha de alvo | PARCIAL | Escala de população por número de jogadores e reanimação local são testadas. A priorização entre jogadores não tem teste dedicado; IA online não é sincronizada pelo servidor nesta fase. |
| Debug protegido por `?debug=1` | PARCIAL | Smoke testa a presença/ausência do objeto; E2E usa criação, ruído e luz. Não foi feito teste E2E de overlay/raios nem do bloqueio específico em sessão online. |
| Persistência de inimigos entre salas e reload | PARCIAL | Unitários cobrem serialização, migração e inimigos vivos/mortos. O E2E de navegação/persistência existente não confirma especificamente inimigos mortos e vivos após trocar de sala e recarregar. |

## 2. Árvore relevante

```text
public/
  data/
    enemies.json              # tipos, parâmetros, limites e ruídos
    spawns.json               # infectados iniciais por sala
    items.json                # armas e item arremessável
  assets/maps/
    mapa-alojamentos.json     # loot de armas e lata
    mapa-ala-medica.json      # loot de faca
src/
  client/
    orion-game.js             # integração Canvas, input, IA, combate, save e debug
  shared/
    enemy-ai.js               # percepção, estados e transições da IA
    pathfinding.js            # A* e colisões
    orion-combat.mjs          # resolução de ataques
    orion-survival.mjs        # queda, reanimação, esconderijo e arremesso
    orion-controls.mjs        # comandos de teclado/gamepad
    orion-save.mjs            # formato v2 e migração
    orion-systems.mjs         # inventário, armas e eventos de ruído
    paths.mjs                 # caminhos de dados
tools/
  enemy-validation.mjs        # validação pura de tipos/spawns/mapas
  validate-enemies.mjs        # CLI de validação de infectados
  validate-spawns.mjs         # CLI de validação de spawns
  validate-systems.mjs        # valida também parâmetros de armas/arremesso
tests/
  unit/orion-enemies.test.mjs # IA, A*, armas, sobrevivência e save
  e2e/combat.spec.mjs         # golpes reais de punho e taco
  e2e/enemy-behavior.spec.mjs # ruído, luz e estados
  e2e/survival.spec.mjs       # esconderijo, arremesso, revive e game over
```

## 3. Arquivos criados e alterados

**Criados**
- `public/data/enemies.json`, `public/data/spawns.json`: contratos orientados a dados e 22 spawns em 11 salas.
- `src/shared/enemy-ai.js`, `pathfinding.js`, `orion-combat.mjs`, `orion-survival.mjs`: módulos puros de regras.
- `tools/enemy-validation.mjs`, `validate-enemies.mjs`, `validate-spawns.mjs`: validações de parâmetros, referências, colisões e patrulhas.
- `tests/unit/orion-enemies.test.mjs`: testes de IA, população, armas, sobrevivência, A* e migração.
- `tests/e2e/combat.spec.mjs`, `enemy-behavior.spec.mjs`, `survival.spec.mjs`: testes de navegador com debug habilitado.
- Este relatório.

**Alterados**
- `src/client/orion-game.js`: spawns, movimento de infectados, percepção de luz/ruído, perseguição, ataques, empurrão, queda, reanimação, esconderijo, arremesso, debug e busca por posição livre para infectado criado em debug.
- `src/shared/orion-save.mjs`: versão do save 2, normalização de jogador/infectado e migração de versão 1.
- `src/shared/orion-controls.mjs`, `orion-systems.mjs`: comandos de esconder/arremessar, armas equipáveis e raios de ruído.
- `src/shared/paths.mjs`: caminhos dos novos JSONs.
- `public/data/items.json`: punho, taco, barra de ferro, faca, frigideira e lata.
- `public/assets/maps/mapa-alojamentos.json`, `mapa-ala-medica.json`: loot correspondente.
- `public/index.html`: controles visíveis para esconder e arremessar.
- `tools/validate-systems.mjs`: validação de dano, alcance, cooldown e ruído.
- `package.json`: scripts `test:quick`, `validate:enemies` e `validate:spawns`.
- `tests/unit/orion-navigation.test.mjs`: expectativas atualizadas para os campos padrão e versão 2 do save.

## 4. API pública e chamadas

- `enemy-ai.js`
  - `createEnemy(spawn, definition, roomId) -> enemy`: cria estado serializável e semente determinística.
  - `lineOfSight(from, to, obstacles) -> boolean`.
  - `applyNoise(enemy, noise, definition) -> enemy`; `applyLight(enemy, source, definition, dt?) -> enemy`.
  - `updateEnemyAI(enemy, dt, context) -> { enemy, screamed }`.
  - `damageEnemy(enemy, amount, stunSeconds?) -> enemy`.
  - `enemiesFromSpawns(roomId, spawns, definitions, playerCount?) -> enemy[]`.
- `pathfinding.js`: `findPath(map, start, goal, { gridSize?, radius?, maxVisited? }) -> point[] | null`.
- `orion-combat.mjs`: `resolveWeaponAttack(attacker, enemies, weapon, obstacles?) -> { enemies, hitIds, noiseRadius, cooldown }`.
- `orion-survival.mjs`: `advanceBleed`, `advanceRevive`, `revivePlayer`, `setHidden` e `throwInventoryItem`; todas recebem estado/dados e devolvem estado/resultado sem DOM.
- `orion-save.mjs`: `createSaveSnapshot`, `migrateSave`, `snapshotRoomWorld` e `restoreRoomWorld`.
- `enemy-validation.mjs`: `validateEnemies({ enemies, spawns, maps }) -> string[]`.
- `orion-game.js` importa os módulos compartilhados. O loop atualiza percepção/IA e chama A* somente quando o timer de rota expira; ataques chamam o resolvedor de combate; ações e transições atualizam o estado serializado.
- Só com `?debug=1` e fora do modo online, `window.__SOBREVIVA_DEBUG__` fornece snapshot congelado e funções `skipPrologue()`, `teleportToObject(id, playerId?)`, `createEnemy(type, x?, y?)`, `forceNoise(source?, radius?)` e `forceLight(intensity?)`.

## 5. Esquemas JSON

**`enemies.json` — definição real resumida**

```json
{
  "version": 1,
  "thresholds": { "investigate": 0.35, "pursue": 0.8, "memorySeconds": 7 },
  "survival": { "bleedSeconds": 30, "reviveSeconds": 3, "reviveHealthPercent": 0.3 },
  "types": {
    "comum": {
      "health": 100, "walkSpeed": 30, "runSpeed": 58, "damage": 8,
      "attackCooldown": 1.2, "visionRadius": 240, "visionAngle": 110,
      "hearingMultiplier": 1, "lightSensitivity": 1, "scale": 1,
      "variant": "common",
      "behaviors": ["patrol", "investigate", "pursue", "attack", "scream"]
    }
  }
}
```

**`spawns.json` — entrada real**

```json
{
  "version": 1,
  "rooms": {
    "alojamentos": [
      { "id": "alojamentos-rastejante-1", "type": "rastejante", "x": 240, "y": 400, "initialState": "oculto", "patrol": [] },
      { "id": "alojamentos-adormecido-1", "type": "adormecido", "x": 800, "y": 400, "initialState": "dormindo", "patrol": [] }
    ]
  }
}
```

**`items.json` — formato real de arma**

```json
{
  "taco": {
    "name": "Taco",
    "category": "weapon",
    "effect": "equip_weapon",
    "weapon": { "damage": 45, "range": 58, "cooldown": 0.62, "noiseRadius": 104 }
  },
  "lata": {
    "name": "Lata vazia",
    "category": "common",
    "throwable": { "noiseRadius": 260 }
  }
}
```

**Save v2 — fragmento dos campos novos**

```json
{
  "version": 2,
  "players": [{ "equippedWeapon": "punho", "downed": false, "bleedRemaining": 0, "hidden": false }],
  "world": {
    "rooms": {
      "alojamentos": {
        "objects": [],
        "zombies": [{ "id": "infectado-1", "type": "comum", "health": 100, "state": "patrulha", "dead": false }]
      }
    }
  }
}
```

## 6. Como rodar e testar

```sh
npm run dev
npm test
npm run test:quick
npm run validate:events
npm run validate:systems
npm run validate:nave
npm run validate:enemies
npm run validate:spawns
npm run test:gameplay
```

O Playwright inicia/reutiliza o servidor `npm run dev`, usa Chromium, viewport fixo, bloqueia service workers e grava screenshot/trace/estado debug quando um teste falha.

## 7. Resultados dos testes

| Comando | Resultado real |
|---|---|
| `npm test` | 46 testes; 46 passaram; 0 falharam. |
| `npm run test:quick` | 13 testes; 13 passaram; 0 falharam. |
| `npm run validate:events` | `events.json válido: 1 evento(s), 35 passo(s), 11 sala(s); sem referências quebradas.` |
| `npm run validate:systems` | `Dados validos: 11 mapas, portas configuradas, setores e itens sem referencias quebradas.` |
| `npm run validate:nave` | `nave.json valido: 11 salas, 12 conexoes; requisitos e alcance verificados.` |
| `npm run validate:enemies` | `Infectados validos: 4 tipos e 22 posicoes iniciais validas.` |
| `npm run validate:spawns` | `Spawns validos: 22 posicoes em 11 salas; sem referencias quebradas.` |
| `node --check` | Todos os arquivos `.js`/`.mjs` em `public`, `src`, `tools` e `tests` passaram. |
| Busca de pureza em `src/shared` | Sem `Math.random`, `window`, `document` ou `localStorage` nos módulos novos. |
| `npm run test:gameplay` | 15 testes passaram, 0 falharam (4,7 min). |

E2E confirmados no conjunto: punho 4 golpes; taco 3 golpes; ruído/luz; cartão/terminal; inventário; lanterna; navegação; persistência geral de objetos/porta; prólogo; empurrar; esconderijo; arremesso; reanimação; ambos caídos/tela de fim; smoke/debug.

**Iterações com falha durante o desenvolvimento (não são o resultado final):**
- Um unitário inicial revelou que ruído muito próximo acordava o rastejante/adormecido já em perseguição. A lógica foi ajustada para o despertar iniciar em investigação e o unitário passou.
- O round-trip inicial ainda esperava o formato v1 sem os defaults da v2; a expectativa foi atualizada para o contrato migrado e o teste passou.
- E2E inicial de combate usava `keyboard.press`, curto demais para o loop que amostra input por frame, e um spawn de teste ficava atrás de colisões. O teste agora segura a tecla até a condição de dano e usa posição legal; combate real passa.
- O primeiro E2E de esconderijo esperava o estado intermediário, mas o infectado já havia chegado ao armário e revelado o jogador. A asserção passou a verificar o resultado final; teste passou.
- Uma execução completa inicial teve 14/15 testes: crawler de debug foi criado dentro do raio de despertar por proximidade. O fixture foi reposicionado explicitamente; nova execução completa passou 15/15.
- O teste de game over primeiro consultava o campo no nível errado do snapshot (`transition.gameOver`); corrigido no teste, sem alteração da lógica de fim de partida.

**Automático vs. manual:** não foi feita uma sessão manual de jogo. Animações reutilizam sprites existentes e o E2E comprova estados/resultado, mas não contém asserção visual de cada frame (crawl, hit, death/reverse-death ou escala). Persistência de inimigos em troca de sala/reload também não foi exercitada em E2E específico.

## 8. Problemas conhecidos, riscos e decisões

- IA/infectados não são autoridade compartilhada pelo servidor; o estado online de inimigos não está sincronizado entre clientes.
- A priorização de alvo usa visibilidade, distância, corrida e ruído recente; não existe ainda medição comparativa extensa entre múltiplos jogadores.
- O teste de save verifica migração e serialização de infectados vivos/mortos, mas não prova a ida/volta de sala e reload com ambos os estados no browser.
- A animação inversa de levantar e variações visuais foram conectadas por dados/sprites e código Canvas, mas precisam de inspeção visual manual.
- A contagem da população usa os limites declarados em `enemies.json`; o ajuste avançado de densidade/encounters fica para balanceamento futuro.
- Decisão: manter o save em v2, preservar todos os campos desconhecidos de jogador/infectado ao normalizar e não introduzir nova arte nem história.
- As falhas intermediárias de E2E foram corrigidas no teste/setup quando a saída mostrou causa de amostragem/fixture/assertion; não foram ocultadas como falhas finais.

## 9. Pendente para a próxima fase

- E2E de escolha de alvo entre J1/J2 por ruído, visibilidade e distância.
- E2E de infectado morto/vivo persistindo especificamente ao sair/voltar de sala e recarregar.
- Testes visuais das animações e do mutante empurrando o jogador.
- Validação online/sincronização de IA, spawns, dano e estados de infectados.
- Balanceamento em jogo real de ruído, cooldowns, velocidades, visão e quantidade de infectados.
