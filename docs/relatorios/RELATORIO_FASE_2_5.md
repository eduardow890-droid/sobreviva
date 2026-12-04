# Relatório Fase 2.5 — diagnóstico e testes de jogabilidade

## 1. Resumo, diagnóstico e status

### Diagnóstico antes de alterar os testes

- O mapa inicial dos Alojamentos tinha `spawn.player` em `(512, 592)`, no corredor de entrada, e não dentro da sala junto às camas. O teste antigo registrou o jogador em `(512, 578.8)`, a aproximadamente `597.5 px` do armário `alojamentos-locker-1`.
- Com a porta fechada, o BFS não encontra caminho do corredor ao armário: a porta bloqueia a passagem. Depois de abrir a porta, o BFS encontra uma posição de interação a `48 px` do armário; o limite do jogo é `52 px`. Portanto, o alcance do armário funciona quando a porta está aberta.
- Conclusão: a falha original de navegação era principalmente do teste, que não abria a porta nem conduzia o jogador por um percurso válido; o spawn antigo no corredor também contradizia a premissa de início dentro dos Alojamentos. Não havia uma falha geométrica no alcance do armário após abrir a porta.
- Uma execução preliminar na Ala Médica também não conseguia voltar do terminal porque o teste não abria a porta elétrica da sala. O teste separado de porta/terminal agora abre essa porta antes de sair.

### Resumo em cinco linhas

1. Dividi a jornada em oito testes E2E independentes, com timeouts e mensagens próprios.
2. Corrigi o início do prólogo para usar pontos de spawn separados do ponto de chegada por transição.
3. Expus leitura de estado, `skipPrologue()` e `teleportToObject()` somente com `?debug=1`.
4. Corrigi a coleta da lanterna e o posicionamento do botão que podia sobrepor a zona do conector.
5. Resultado final: 33 testes unitários, validadores e os oito testes E2E passaram; nenhuma espera fixa é usada nos testes E2E.

| Item | Status | Motivo |
|---|---|---|
| Diagnóstico do spawn, BFS e alcance de interação | FEITO | Evidências e conclusão registradas acima. |
| Spawn do prólogo dentro dos Alojamentos e entrada separada | FEITO | Teste E2E confirma as posições dos dois jogadores; validador verifica os pontos de spawn. |
| Divisão em smoke, prólogo, lanterna, inventário, empurrão, porta/terminal, navegação e persistência | FEITO | Oito arquivos independentes passaram isolados e no conjunto. |
| Debug condicionado a `?debug=1` | FEITO | Teste confirma as funções com a flag e ausência de `__SOBREVIVA_DEBUG__` sem ela. |
| Teleporte de debug e interações reais | FEITO | Testes usam teleporte para aproximar e teclas reais para interagir/empurrar. |
| Movimento real por BFS e teclas | FEITO | Navegação usa BFS sobre colisões e WASD; nenhum `waitForTimeout` está presente. |
| Captura de screenshot, trace e estado em falha | FEITO | Falhas isoladas iniciais produziram artefatos em `test-results/`; configuração mantém trace em falhas. |
| Correção dos defeitos encontrados | FEITO | Autoequip da lanterna ao coletar e tratamento da abertura do mapa no conector. |
| Testes manuais fora do Playwright | NÃO FEITO | Não executei uma sessão manual; validação funcional foi automatizada. |

## 2. Árvore relevante

```text
public/
└── assets/maps/
    ├── mapa-alojamentos.json       # spawns e objetos dos Alojamentos
    ├── mapa-ala-medica.json         # porta elétrica e terminal
    └── mapa-*.json                  # pontos de entrada das demais salas
src/
├── client/orion-game.js             # loop, debug e interação de jogo
└── shared/orion-simulation.mjs      # lógica compartilhada de estado
tests/
├── e2e/
│   ├── helpers.mjs                  # fixture, BFS, teleporte e espera condicional
│   ├── smoke.spec.mjs
│   ├── prologue.spec.mjs
│   ├── lantern.spec.mjs
│   ├── inventory.spec.mjs
│   ├── push.spec.mjs
│   ├── door-terminal.spec.mjs
│   ├── navigation.spec.mjs
│   └── persistence.spec.mjs
└── unit/orion-navigation.test.mjs   # validação unitária de spawns e estado
tools/validate-navigation.mjs        # valida os pontos de spawn
playwright.config.mjs                # servidor, viewport, SW e artefatos
package.json                         # comando test:gameplay
docs/relatorios/RELATORIO_FASE_2_5.md
```

## 3. Arquivos criados e alterados

- `src/client/orion-game.js`: start usa `spawn.start`; transições usam `spawn.entry`; debug somente com `?debug=1`; coleta de item com efeito `equip_flashlight` equipa a lanterna sem removê-la do inventário; a conclusão de uma transição não é liberada antes de `loadRoom`.
- `src/shared/orion-simulation.mjs`: função pura `allPlayersDowned(players)`.
- `public/assets/maps/mapa-alojamentos.json`: define spawns distintos para prólogo e chegada; move o botão interno da porta para `(448, 416)`, afastando sua área de interação do conector.
- `public/assets/maps/mapa-ala-medica.json`, `mapa-convivencia.json`, `mapa-engenharia.json`, `mapa-hangar.json`, `mapa-laboratorio.json`, `mapa-observatorio.json`, `mapa-ponte.json`, `mapa-quarentena.json`, `mapa-reator.json` e `mapa-suporte-vida.json`: adiciona/normaliza `spawn.entry`.
- `tools/validate-navigation.mjs`: valida entradas e, nos Alojamentos, os dois pontos de início contra colisões.
- `tests/unit/orion-navigation.test.mjs`: testa spawn junto às camas e o estado de fim de jogo.
- `playwright.config.mjs`: configura Chromium, viewport fixo, `serviceWorkers: 'block'`, `npm run dev` via `webServer`, screenshot e trace em falhas.
- `package.json`: `test:gameplay` agora executa todos os specs de `tests/e2e/`.
- `tests/e2e/helpers.mjs` e oito specs listados na árvore: fixture com captura de estado, BFS de navegação, teleporte e interações reais.
- `tests/e2e/gameplay.spec.mjs`: removido por ser monolítico e conter esperas/estratégia de controle inadequadas.
- Este relatório foi criado em `docs/relatorios/RELATORIO_FASE_2_5.md`.

## 4. API pública e fluxo

### Debug do jogo

- `window.__SOBREVIVA_DEBUG__`: getter disponível apenas com `?debug=1`; devolve snapshot congelado do estado (sala, jogadores, inventários, luz, energia, flags, mundo e painéis).
- `window.__SOBREVIVA_DEBUG__.skipPrologue()`: encerra o prólogo para testes e devolve `{ ok: true }` ao liberar os controles.
- `window.__SOBREVIVA_DEBUG__.teleportToObject(id, playerId = 'player1')`: posiciona o jogador em uma posição livre de interação; devolve `{ ok: true, position }` ou `{ ok: false, reason }`.
- Não implementei `step(n)`: era explicitamente opcional; a simulação de jogo segue o loop normal.

### `tests/e2e/helpers.mjs`

- `startGame(page)`: inicia partida local de dois jogadores, usa `skipPrologue()` e foca o canvas.
- `readDebug(page)`: lê uma cópia serializada do snapshot.
- `waitForDebug(page, predicate, arg?, timeout?)`: espera uma condição sobre o estado; padrão de 8 segundos.
- `focusCanvas(page)`: foca o canvas antes de teclas.
- `teleportToObject(page, objectId, playerId?)`: usa o teleporte de debug e devolve a posição.
- `interactUntil(page, predicate, arg?)`: mantém E pressionado até a condição pedida e solta a tecla.
- `pushObjectByHold(page, objectId)`: segura E e uma direção real até detectar deslocamento; devolve a posição final.
- `moveActorByBfs(page, playerId, goal)`, `moveToPointByBfs(...)` e `moveToInteractionByBfs(...)`: calculam rota baseada no mapa/colisões e geram teclas.
- `enterConnector(page)` e `travelTo(page, roomId)`: percorrem o conector e escolhem destino no overlay.
- `openAlojamentosExit(page)`: abre a porta de saída usando a interação de botão.

Fluxo dos testes: cada spec usa `startGame`; testes de interação teletransportam o jogador para perto do objeto e usam E/F ou controles direcionais reais; navegação usa `moveActorByBfs` e o overlay normal; o fixture salva screenshot e estado se houver falha, enquanto o Playwright retém o trace.

## 5. JSON alterado

Não foi criado um novo formato de save nem alterados os esquemas de eventos ou navegação. Os mapas agora distinguem o spawn do início do prólogo e a chegada por transição. Exemplo real de `public/assets/maps/mapa-alojamentos.json`:

```json
"spawn": {
  "start": {
    "player1": { "x": 112, "y": 48 },
    "player2": { "x": 272, "y": 48 }
  },
  "entry": { "x": 512, "y": 592 },
  "player": { "x": 512, "y": 592 }
}
```

`spawn.player` permanece como compatibilidade com carregadores antigos. O botão interno dos Alojamentos conserva o mesmo ID e comportamento; só sua posição mudou para afastá-lo da zona do conector.

## 6. Como rodar e testar

```bash
npm run dev
npm test
npm run validate:events
npm run validate:systems
npm run validate:nave
find public src tests tools -type f \( -name '*.js' -o -name '*.mjs' \) -print0 | xargs -0 -n1 node --check
node --check playwright.config.mjs
```

Playwright inicia o mesmo servidor (`npm run dev`) automaticamente:

```bash
npx playwright test tests/e2e/smoke.spec.mjs
npx playwright test tests/e2e/prologue.spec.mjs
npx playwright test tests/e2e/lantern.spec.mjs
npx playwright test tests/e2e/inventory.spec.mjs
npx playwright test tests/e2e/push.spec.mjs
npx playwright test tests/e2e/door-terminal.spec.mjs
npx playwright test tests/e2e/navigation.spec.mjs
npx playwright test tests/e2e/persistence.spec.mjs
npm run test:gameplay -- --reporter=list
```

Nos testes, o service worker é bloqueado pelo Playwright e a URL também usa `sw=0`. Em localhost ele permanece desligado salvo ativação explícita com `?sw=1`.

## 7. Resultados dos testes

### Execução isolada

| Spec | Resultado final | Falha inicial e causa |
|---|---|---|
| `smoke.spec.mjs` | PASSOU | — |
| `prologue.spec.mjs` | PASSOU | — |
| `lantern.spec.mjs` | PASSOU | Primeira execução: `TimeoutError: page.waitForFunction: Timeout 8000ms exceeded`. O item estava no inventário, mas a coleta não marcava a lanterna como equipada; F era recusado pelo jogo. Corrigido no jogo e repetido com sucesso. |
| `inventory.spec.mjs` | PASSOU | — |
| `push.spec.mjs` | PASSOU | — |
| `door-terminal.spec.mjs` | PASSOU | Primeira execução: `TimeoutError: page.waitForFunction: Timeout 1500ms exceeded` no BFS, pois a posição de interação do botão podia cair na área expandida do conector; o overlay bloqueava as teclas. Botão reposicionado e helper passou a aceitar o overlay já aberto. |
| `navigation.spec.mjs` | PASSOU | — |
| `persistence.spec.mjs` | PASSOU | — |

As falhas isoladas iniciais salvaram screenshot, `trace.zip` e `debug-state.json` nos diretórios correspondentes dentro de `test-results/`.

### Execução completa e validadores

- `npm test`: **33 passaram, 0 falharam** (2.15 s).
- `npm run validate:events`: **válido**, 1 evento, 35 passos, 11 salas, sem referências quebradas.
- `npm run validate:systems`: **válido**, 11 mapas, portas, setores e itens sem referências quebradas.
- `npm run validate:nave`: **válido**, 11 salas e 12 conexões; requisitos e alcance verificados.
- `node --check` em todos os `.js`/`.mjs` sob `public`, `src`, `tests`, `tools`, mais `playwright.config.mjs`: **passou**, sem saída/erros.
- `npm run test:gameplay -- --reporter=list`: **8 passaram, 0 falharam** (3.6 min). Incluiu porta/cartão/terminal, inventário, lanterna, navegação, persistência após reload, prólogo, empurrão e smoke.
- Testes manuais: **não executados**. A evidência funcional desta fase é dos testes Playwright.

## 8. Problemas conhecidos, riscos e decisões

- Os percursos BFS são intencionais e não usam `waitForTimeout`, mas a jornada de porta/terminal e persistência pode levar mais de um minuto; os timeouts desses testes foram definidos individualmente.
- A busca BFS usa uma grade de 8 px e aproxima colisões por retângulos/círculo de raio do jogador; alterações futuras em geometria precisam manter os testes de navegação.
- A navegação E2E cobre Alojamentos → Convivência → Observatório → Ala Médica e retorno em persistência; não percorre todos os 11 mapas em browser.
- A posição do botão interno foi decidida e ajustada para não sobrepor a zona expandida do conector.
- O item lanterna permanece no inventário, mas sua coleta agora aplica o efeito de equipamento para que F funcione imediatamente; a ação “usar” continua disponível.
- `step(n)` não foi implementado por ser opcional; `skipPrologue()` e teleporte são mutações deliberadas e só existem no snapshot de debug ativado.

## 9. Pendências para a próxima fase

- Expandir a navegação E2E para os 11 mapas e cobrir os requisitos de cada ligação/porta.
- Cobrir em E2E a queda simultânea dos jogadores e o reinício; a lógica de `allPlayersDowned` tem teste unitário, mas não foi exercitada nesta suíte de browser.
- Reduzir o tempo dos percursos longos sem substituir movimento real por esperas ou teletransportes.
- Fazer uma sessão manual em browser para validação visual de HUD, transições e usabilidade.
