# Relatório — Fase 1

## 1. Resumo e status

### Resumo (5 linhas)

- Auditei a aplicação Orion-7, o ciclo de jogo, os mapas, o atlas, os sprites e o runner de eventos.
- Implementei controles locais para dois jogadores, leitura de gamepads e regras puras de combate/relocação.
- Reescrevi a abertura orientada por eventos, com calma de 40 s, alerta, transmissão, apagão e objetivo da lanterna.
- Bloqueei o acesso à Ponte tanto no cliente quanto no servidor, sem conclusão de capítulo.
- Ajustei a colisão nos corredores de 32 px e a seleção de interação dos armários; testes de geometria específicos passaram.
- Os testes automatizados passaram; os testes visuais de combate, empurrão, morte e abertura completa ainda precisam ser feitos.

| Item | Status | Motivo |
|---|---|---|
| A. Auditoria da estrutura, loop e formatos | FEITO | Estrutura e esquemas estão documentados nas seções 2 e 5. |
| B1. J2 IJKL/UOPM e Gamepad API | FEITO | Mapeamento, deadzone 0,25 e índices fixos 0/1 estão implementados; teclado J2 e gamepad simulado no navegador foram exercitados. Não havia controle físico disponível para teste. |
| B2. Ataque, 25 de dano, hit, morte e paralisia | PARCIAL | Alcance/direção e quatro aplicações de 25 foram testados em unidade; os estados `hit`, `death` e `dead` estão ligados às animações existentes. Não validei quatro golpes e a sequência visual de sprites em combate real. |
| B3. PA bloqueia input e pular libera | FEITO | Teste automatizado isolado do `EventRunner` verificou bloqueio, sequência de PAs e liberação ao pular o último. |
| B4. Empurrar enquanto E está segurado | PARCIAL | Movimento agora usa `dt`, peso, colisões e liberação/parada; não fiz percurso manual até um objeto empurrável para testar o resultado em jogo. |
| B5. `loadRoom` preserva os dois jogadores | PARCIAL | Relocação mantém vida, lanterna e inventário por jogador em teste unitário. Não exercitei uma transição de sala real; a rota disponível à Ponte está deliberadamente bloqueada. |
| B6. Vida zero deixa jogador caído e mostra aviso | PARCIAL | Código marca `downed`, remove resposta a input e exibe aviso/HUD; não levei um jogador a zero em uma sessão de jogo. |
| C. Abertura nova, na ordem solicitada | PARCIAL | JSON validado, duração calma calculada em 40 s e ordem verificada automaticamente. Não assisti à sequência completa nem validei áudio/iluminação em execução prolongada. |
| D. Ponte bloqueada e sem fim de capítulo | FEITO | Mensagem confirmada no navegador; teste WebSocket recebeu `accessDenied` sem evento de entrada na Ponte. |
| Colisão dos vãos e acesso aos armários | FEITO | Causa identificada: diâmetro de colisão 36 px em corredores de 32 px; raio reduzido a 12 px e interação agora usa a distância até a borda do objeto. Testes unitários e percurso real do spawn até o armário, com retirada da lanterna, confirmaram a correção. |
| Testes solicitados | FEITO | `node --check`, testes unitários e validador de eventos concluíram sem falhas. |

## 2. Árvore de arquivos relevantes e papel

```text
.
├── prologo.html                 # Página principal da Orion-7; carrega módulos, HUD e canvas
├── prologo.css                  # Layout do prólogo e controles
├── orion-game.js                # Loop Canvas, input, interação, combate, salas e renderização
├── orion-controls.mjs           # Regras puras de teclado/gamepad e combinação de comandos
├── orion-simulation.mjs         # Regras puras de ataque, dano, velocidade de empurrão e relocação
├── event-runner.js              # Execução serial de eventos JSON e bloqueios de input
├── events.json                  # Abertura e eventos de história
├── lighting.js                  # Overlay de luz, emergência e lanterna
├── audio-bus.js                 # Efeitos sintetizados, alarme e ventilação
├── companion.js                 # Acompanhante solo e falas
├── network-client.js            # Cliente WebSocket online
├── server.mjs                   # Servidor WebSocket e estado online parcial
├── furniture-sprites.js         # Carregamento/desenho do atlas de objetos
├── sw.js                        # Cache offline da página e assets
├── game.html / game.js          # Demo separada do apartamento; não é a página Orion-7
├── assets/
│   ├── orion-mapas/mapa-*.json  # Geometria, colisões, spawn e objetos das salas
│   ├── orion-mapas/orion-objetos.json # Recortes/definições do atlas de objetos
│   ├── player.json              # Metadados e animações do sprite do jogador
│   └── zombie.json              # Metadados e animações do infectado
├── validate-events.mjs          # Valida tipos e referências usados por events.json
├── tests/orion-logic.test.mjs   # Testes de controles, combate, relocalização e eventos
└── docs/RELATORIO_FASE_1.md     # Este relatório
```

### Estrutura atual e loop

`prologo.html` é a entrada da Orion-7. Carrega os scripts clássicos de atlas, runner, iluminação, áudio, acompanhante e rede; `orion-game.js` é carregado como módulo e importa os dois módulos puros. `boot()` lê eventos, metadados de sprites e atlas, carrega `alojamentos`, configura o runner e inicia `requestAnimationFrame`.

Cada frame limita `dt` a 50 ms; lê teclado e Gamepad; atualiza jogadores, infectados, botões/portas, runner, iluminação e tremor; verifica a tentativa de transição; desenha mapa, objetos, atores e overlay de luz. O cliente online envia comandos ao `server.mjs`, que atualiza posições e transmite snapshots. Esse servidor ainda não é a simulação compartilhada completa prevista para `sim.mjs`.

O workspace já continha duas experiências: a demo antiga de apartamento (`game.html`/`game.js`) e a página Orion-7 (`prologo.html`/`orion-game.js`). Esta fase alterou apenas a Orion-7 e recursos diretamente ligados a ela.

## 3. Arquivos criados e alterados

### Criados

- `orion-controls.mjs`: mapeamento puro de teclado, comandos Gamepad, deadzone e escolha do índice de controle.
- `orion-simulation.mjs`: seleção de alvos à frente, aplicação de dano, relocação de ator e velocidade de empurrão.
- `validate-events.mjs`: valida estrutura dos eventos e referências a salas/objetos existentes.
- `tests/orion-logic.test.mjs`: oito testes automatizados.
- `docs/RELATORIO_FASE_1.md`: documentação pedida.

### Alterados

- `orion-game.js`: integração dos módulos puros; controles J2/gamepad; combate e dano; jogador caído; empurrão por `dt`; inventário/lanterna por jogador; preservação de estado em relocação; bloqueio local da Ponte e HUD. No online, envia comando neutro ao servidor enquanto o input está bloqueado.
- `orion-game.js`: raio de colisão do jogador reduzido de 18 para 12 px para caber nos vãos de 32 px; interação agora usa distância até a borda do móvel, inclusive armários.
- `events.json`: abertura de calma (40 s), turbulência, luz de emergência lenta, alarme, transmissão, apagão por 3 s, batida, grito, infectado distante e objetivo da lanterna. Removido o evento que completava capítulo ao entrar na Ponte.
- `event-runner.js`: bloqueio automático de input durante PAs, cadeia sem intervalo de desbloqueio, skip e suporte aos passos globais de alarme/ventilação.
- `lighting.js`: frequência de pulso configurável e limitada a 1 Hz; sem círculo de luz artificial quando não há lanterna.
- `audio-bus.js`: alarme contínuo modulado, ventilação sintetizada e efeitos de batida/grito.
- `server.mjs`: não promove alojamentos para Ponte; emite aviso de acesso negado com limite de repetição.
- `prologo.html`: controles de J2 documentados no rodapé e `orion-game.js` como módulo ES.
- `sw.js`: cache v3 e inclusão dos dois módulos ES novos.
- `package.json`: comandos `test` e `validate:events`.

Nenhum JSON de mapa, atlas ou sprite foi alterado. O worktree já estava composto por arquivos não rastreados antes do trabalho; não usei comandos de checkout/reset e não criei commit.

## 4. API pública dos módulos novos

### `orion-controls.mjs`

- `keyboardCommand(keys, playerIndex = 0)` → `{ x, y, interact, attack, run, crouch }`. Lê `Set<string>`; índice 1 seleciona IJKL/UOPM.
- `gamepadCommand(pad, deadzone = 0.25)` → mesmo formato ou `null`. Usa eixos 0/1; A=0, B=1, X=2, RT=7 e RB=5.
- `mergeCommands(keyboard, pad)` → comando combinado; os eixos ativos do gamepad têm precedência.
- `gamepadAt(gamepads, index)` → gamepad naquele índice ou `null`; não compacta índices vazios.

Chamador: `orion-game.js`, a cada frame. Pad 0 controla J1; pad 1 controla J2 local.

### `orion-simulation.mjs`

- `targetsInFront(actor, targets, options?)` → lista de alvos vivos até 52 px no cone à frente.
- `applyDamage(health, amount)` → `{ health, downed }`, com vida limitada a zero.
- `circleOverlapsRect(x, y, radius, rect)` → `boolean`, colisão círculo-retângulo compartilhada.
- `distanceToRect(x, y, rect)` → distância mínima entre um ponto e o retângulo do objeto.
- `PLAYER_COLLISION_RADIUS` → raio comum do jogador (12 px), usado pelo cliente e servidor.
- `relocateActor(actor, x, y)` → novo objeto na posição de spawn, preservando outros dados (inclusive vida, lanterna e inventário) e limpando estados transitórios.
- `pushSpeed(weight = 1, baseSpeed = 72)` → velocidade em px/s reduzida pelo peso.

Chamador: `orion-game.js` usa seleção/dano no ataque, `pushSpeed` no empurrão e `relocateActor` ao carregar sala. Os testes importam estas funções sem DOM.

### `validate-events.mjs`

- `validateEvents(definition, maps)` → lista de mensagens de erro; lista vazia significa validação aprovada.
- Executado pela CLI do mesmo arquivo e por `npm run validate:events`.

Fluxo geral: `prologo.html` → `orion-game.js` → `orion-controls.mjs`/`orion-simulation.mjs`; `orion-game.js` → `event-runner.js` → contextos de áudio, iluminação, HUD, objetivo e input. No modo online, `orion-game.js` → `network-client.js` → `server.mjs`.

## 5. Esquemas JSON e exemplos

### Eventos (`events.json`, alterado)

Esquema: `{ version, chapter, events[] }`; cada evento tem `id`, `trigger`, `once` e `steps[]`. Gatilhos reconhecidos pelo validador: `onStart`, `onEnterRoom`, `onFlag`, `onInteract`, `onTimer`. Passos reconhecidos: `wait`, `lights`, `sfx`, `dialog`, `pa`, `cameraShake`, `lockInput`, `unlockInput`, `objective`, `spawn`, `doorState`, `flag`, `companion`, `hint`, `alarm`, `ventilation`.

Trecho real da abertura:

```json
{
  "id": "prologue-start",
  "trigger": { "type": "onStart" },
  "once": true,
  "steps": [
    { "type": "lights", "sector": "all", "state": "on", "level": 1 },
    { "type": "ventilation", "level": 0.65 },
    { "type": "lights", "sector": "all", "state": "emergency", "level": 0.32, "pulse": true, "pulseHz": 0.5 },
    { "type": "alarm", "enabled": true },
    { "type": "lockInput" },
    {
      "type": "pa",
      "speaker": "TRANSMISSÃO AUTOMÁTICA — PRIORIDADE MÁXIMA",
      "text": "Falha de contenção no setor de pesquisa biológica.",
      "duration": 3
    },
    { "type": "lights", "sector": "all", "state": "off", "level": 0 },
    { "type": "wait", "seconds": 3 },
    { "type": "objective", "text": "Encontre uma lanterna" },
    { "type": "unlockInput" }
  ]
}
```

### Mapa (`assets/orion-mapas/mapa-alojamentos.json`, existente e não alterado)

Usa `coordinateSystem: "pixels"`, largura/altura em pixels, `collisions[]` retangulares, `spawn.player` e `objects[]`. Os objetos podem conter `id`, `sprite`, `x/y/w/h`, `solid`, `movable`, `interaction` e `weight`. Exemplo real de objeto:

```json
{
  "id": "alojamentos-caixa-25",
  "sprite": "caixa",
  "x": 64,
  "y": 416,
  "w": 32,
  "h": 32,
  "solid": true,
  "movable": true,
  "interaction": "push",
  "weight": 1
}
```

### Atlas de objetos (`assets/orion-mapas/orion-objetos.json`, existente e não alterado)

Raiz com `image`, `width`, `height`, `tileSize` e `items{}`; cada item define recorte `x/y/w/h`, células, solidez, mobilidade e interação opcional. Exemplo real:

```json
{
  "image": "orion-objetos.png",
  "width": 800,
  "height": 800,
  "tileSize": 32,
  "items": {
    "locker": {
      "x": 238,
      "y": 198,
      "w": 32,
      "h": 64,
      "cells": [1, 2],
      "solid": true,
      "movable": false,
      "interaction": "open"
    }
  }
}
```

### Metadados de sprites (`assets/player.json` e `assets/zombie.json`, existentes)

Raiz `{ meta, animations }`. `meta` informa imagem, dimensões de frame, colunas, linhas e total; cada animação fornece `start`, `end`, `frameRate` e `repeat`. Exemplos reais: `player-attack-down` usa frames 128–133; `zombie-hit-down` usa 224–226; `zombie-death-down` usa 256–262; `zombie-dead-down` usa o frame 288.

### Manifesto do projeto (`package.json`, alterado)

Mantém `type: "module"` e a dependência `ws`; foram adicionados scripts:

```json
{
  "scripts": {
    "server": "node server.mjs",
    "test": "node --test",
    "validate:events": "node validate-events.mjs"
  }
}
```

## 6. Como rodar e testar

Requer Node.js e as dependências do projeto instaladas.

```bash
# Servir a página (fetch de JSON e módulos ES requer HTTP)
python3 -m http.server 8123
```

Abra `http://localhost:8123/prologo.html`; para local com dois jogadores, use `http://localhost:8123/prologo.html?mode=local2`.

Para a modalidade online parcial, em outro terminal:

```bash
npm run server
```

Testes:

```bash
npm test
npm run validate:events
find . -type f \( -name '*.js' -o -name '*.mjs' \) -print0 | xargs -0 -n1 node --check
```

## 7. Resultados dos testes

| Comando/teste | Resultado |
|---|---|
| `npm test` | 10 testes, 10 passaram, 0 falharam. Inclui teclado J1/J2, deadzone/mapeamento de gamepad, quatro danos de 25, alvo à frente, dano, preservação por relocalização, passagem em vão de 32 px, alcance de interação dos armários, sequência de abertura e bloqueio/skip de PA. |
| `npm run validate:events` | `events.json válido: 1 evento(s), 32 passo(s), 11 sala(s); sem referências quebradas.` |
| `find ... \| xargs node --check` | Código de saída 0; nenhuma saída de erro em todos os `.js`/`.mjs`, incluindo dependências locais. |
| Navegador — `?mode=local2` | J2 respondeu ao movimento `L`; movimento observado até a colisão do mapa. |
| Navegador — gamepad simulado no índice 1 | Eixo analógico moveu J2 até a parede; validou integração com o loop, não um controle físico. |
| Navegador — spawn até armário | J1 atravessou a passagem estreita, abriu a porta central com E, chegou ao armário e o inventário passou a 1/4 ao interagir. |
| Navegador — saída da sala inicial | HUD permaneceu em `alojamentos`; diálogo exibiu `Acesso negado: energia principal offline`. |
| Smoke test WebSocket | `denied=true, bridgeRoom=false`: servidor negou a tentativa e não anunciou entrada na Ponte. |

### Checklist manual restante

- [x] Confirmar movimento local de J2 por IJKL no navegador.
- [x] Confirmar o loop usando um gamepad simulado em índice 1.
- [x] Confirmar mensagem de bloqueio da Ponte no cliente e negação no servidor.
- [x] Reproduzir em teste geométrico o bloqueio do corredor de 32 px e confirmar que o raio novo passa.
- [x] Confirmar em teste que a interação pode alcançar o armário pela borda do retângulo.
- [x] Percorrer no navegador desde o spawn até um armário e obter a lanterna.
- [ ] Testar com controles físicos: pads 0/1, A/B/X, RT/RB e comportamento ao soltar.
- [ ] Em jogo, atingir um infectado quatro vezes e observar hit → death → dead.
- [ ] Confirmar PA bloqueando controles durante a fala na página completa.
- [ ] Empurrar caixa/cadeira mantendo E; confirmar velocidade por peso, colisão e parada ao soltar.
- [ ] Trocar efetivamente de sala fora da Ponte e conferir vida/lanterna/inventário de J1 e J2.
- [ ] Levar cada jogador a vida zero e confirmar HUD/aviso, ausência de input e ausência de reviver.
- [ ] Assistir à abertura completa; verificar duração, luz, alarme, apagão de 3 s e sons. Áudio depende de clicar em “Ativar áudio”.

## 8. Problemas conhecidos, riscos, dívida e decisões

- Os testes de Canvas/áudio não substituem teste visual em combate. O navegador foi usado apenas para smoke tests de input e bloqueio.
- O gamepad foi simulado pela API no navegador; não foi conectado hardware. O Gamepad API depende do mapeamento padrão do navegador/controle.
- `audio-bus.js` gera tons simples por Web Audio; não há gravações dedicadas para sirene, batida distante ou grito. Sem ativação de áudio do navegador, o usuário pode não ouvi-los.
- O online continua parcial: o servidor sincroniza movimento/story básico, não é uma simulação autoritativa completa de combate, inventário, lanterna ou evento sincronizado.
- Não existe fluxo normal de salas para validar `loadRoom` de ponta a ponta nesta fase. A única saída automática existente para a Ponte foi bloqueada como solicitado.
- O inventário segue sendo o armazenamento simples já existente de quatro slots; não foi implementado inventário completo, energia por setor nem tipos de porta.
- A colisão dos jogadores passou de raio 18 para 12 px para caber nos vãos de 32 px do mapa; pode permitir maior proximidade visual a móveis do que o raio anterior. O combate/infectados preserva seu raio atual.
- A porta entre o corredor inicial e o salão continua fechada ao iniciar; aproxime-se e pressione E para abrir. Depois disso, os vãos de 32 px permitem alcançar a fileira dos armários.
- Abertura escolhida: calma de 40 s (`3,2 + 4 + 9 + 3,2 + 4 + 16,6`); turbulência em 0,9 Hz; luz vermelha posterior em 0,5 Hz; transmissão automática em cinco falas; apagão de 3 s; batida, grito, spawn distante de um infectado e objetivo da lanterna.
- O infectado foi mantido no prólogo, depois do grito, para haver alvo de combate após a abertura; a posição usada é a posição histórica do spawn do evento anterior.
- `N` foi interpretado como fase 1 porque a solicitação explicitamente reserva funcionalidades para a Fase 2; o arquivo ficou `RELATORIO_FASE_1.md`.
- No estado inicial, os arquivos do projeto apareciam como não rastreados. Não foi possível comparar um diff contra uma base versionada confiável; alterações foram feitas sem apagar/resetar arquivos existentes.

## 9. Pendente para a próxima fase

- Fazer playtest de ponta a ponta dos itens ainda não verificados no checklist manual.
- Definir/implementar transições entre salas que não sejam a Ponte bloqueada e testar preservação real de estado.
- Planejar a migração de input, combate, inventário e eventos para a simulação compartilhada (`sim.mjs`).
- Completar sincronização online de vida, animações/combate, lanterna, inventário e timeline de eventos.
- Em fase futura, discutir inventário completo, energia por setor e tipos de porta; não foram implementados nesta fase.
- Definir se e como haverá reviver após `caído`; não existe reviver nesta implementação.
