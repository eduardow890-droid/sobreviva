# Sobreviva — contexto do projeto

## Arquitetura

O projeto é um jogo 2D Canvas em JavaScript/Node para a nave Orion-7. `public/` contém apenas arquivos entregues ao navegador; `src/client/` integra DOM, Canvas, áudio, WebSocket e dados visuais; `src/shared/` contém regras sem dependência do navegador; `src/server/` combina o servidor HTTP de desenvolvimento e WebSocket.

Dados de jogo permanecem declarativos em JSON. Os formatos de mapas, eventos, itens, energia, terminais e saves são mantidos por seus módulos e validadores; mudanças nesta reorganização foram de localização e importação, não de esquema ou regra.

## Árvore relevante

```text
public/
  index.html, manifest.webmanifest, sw.js, favicon.svg, icon-*.png
  styles/{prologo,orion-interface}.css
  data/{events,items,nave,sectors,terminais,ui-messages}.json
  assets/fonts/                  # fonte Silkscreen e licença OFL
  assets/maps/                  # mapas JSON e imagens
  assets/sprites/               # atlas e sprites de player/infectados
src/
  shared/
    sim.js                      # simulação serializável usada pelas salas online
    ...                         # paths, controles e regras puras de jogo
  client/                       # Canvas, HUD, áudio, controles e transporte WebSocket
    orion-interface.mjs         # fila de avisos, rádio, legendas e interferência visual
  server/index.mjs              # HTTP, salas WebSocket, ticks, snapshots e saves
tools/
  validate-*.mjs
  map-generator/
  sprite-studio/{player-studio,zumbi-studio}/
tests/
  unit/
  e2e/
docs/
  CONTEXTO.md
  relatorios/
legacy/apartamento/              # aplicação antiga e seus dados, arquivados
```

## Convenções

- Dados do jogo ficam em `public/data`, mapas em `public/assets/maps` e sprites em `public/assets/sprites`.
- `src/shared/paths.mjs` centraliza nomes e caminhos compartilhados. Para adicionar um arquivo de dados ou asset, atualizar o módulo e os consumidores/validador/cache correspondentes.
- Regras determinísticas e sem DOM devem ficar em `src/shared`; integração com DOM, Canvas, áudio ou rede deve ficar em `src/client`.
- Módulos usam `import`/`export`; a página carrega `src/client/orion-game.js` como ES module.
- Não alterar nomes de eventos, formatos JSON nem versão/estrutura de save sem uma tarefa explícita de migração e testes.
- `legacy/apartamento/` é arquivo histórico, não a entrada principal da aplicação.
- Mensagens e sinais rápidos da interface usam `public/data/ui-messages.json`; não
  alteram o estado simulado. No online, sinais são retransmitidos pelo servidor como
  mensagens de interface, separados dos comandos de jogo.

## Interface Orion-7

- `public/styles/orion-interface.css` desenha HUDs, painéis e controles touch por cima
  do Canvas; a página ocupa toda a viewport e solicita tela cheia/paisagem após o
  primeiro toque, quando o navegador permite. O menu agrupa salas, configurações e
  telas de consulta, deixando a área de jogo mais limpa.
- A câmera mantém o jogador local no centro durante a exploração e limita o
  deslocamento às bordas do mapa; o zoom preserva o tamanho da janela do Canvas.
- `src/client/orion-interface.mjs` mantém uma fila priorizada, sem sobreposição, com
  deduplicação, limite de frequência, rádio digitado, legendas, avisos e preferência
  de efeitos reduzidos. O retrato usa o sprite existente do jogador.
- Cada cliente online mostra seu próprio HUD e o estado/direção do parceiro. Os botões
  de ordens rápidas enviam apenas mensagens de interface; o transporte é WebSocket.
- A interferência visual usa o alerta local disponível. O snapshot online atual não
  fornece alerta de infectados, portanto esse efeito não representa ameaça online.
- O service worker foi atualizado para cachear a camada visual, o catálogo, a fonte e
  os módulos de cliente relacionados.

## Como rodar

```bash
npm install
npm run dev
```

Abra `http://localhost:8080/`. O servidor HTTP entrega `public/` na raiz e expõe os módulos em `/src`; o mesmo servidor aceita WebSocket. A porta padrão é 8080 e pode ser alterada com `PORT`.

O service worker não é registrado em `localhost`, `127.0.0.1` ou subdomínios `.localhost`, salvo com `?sw=1`. Em produção, o cache usa versão explícita no nome.

## Como testar

```bash
npm test
npm run validate:events
npm run validate:systems
npm run validate:nave
npm run test:e2e
```

O teste E2E usa Playwright/Chromium. Os testes unitários e validadores de dados não exigem navegador.

## Decisões e pendências

- A fase de reorganização não deve alterar comportamento de jogo nem os contratos de dados.
- O teste E2E de jogabilidade tem um problema de percurso preexistente ao tentar alcançar `alojamentos-locker-1`; foi explicitamente deixado fora da execução nesta fase.
- O online usa o servidor como autoridade para movimento, colisões, interações básicas,
  energia, inventário, lanterna, eventos iniciais e estado de objetos/salas. A migração
  ainda é parcial: combate/infectados, previsão/interpolação e alguns passos de eventos
  não estão compartilhados.
- Para testar em dois dispositivos na mesma rede, execute `npm run dev`, descubra o IP
  local do computador e abra `http://IP_DO_COMPUTADOR:8080/` nos dois aparelhos. Crie
  uma sala no primeiro e entre com o código no segundo. Em produção, configure TLS e
  proxy WebSocket para `wss://`.
- O legado de apartamento foi movido para arquivo e não é servido pela raiz pública.
