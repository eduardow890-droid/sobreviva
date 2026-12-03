# Sobreviva — contexto do projeto

## Arquitetura

O projeto é um jogo 2D Canvas em JavaScript/Node para a nave Orion-7. `public/` contém apenas arquivos entregues ao navegador; `src/client/` integra DOM, Canvas, áudio, WebSocket e dados visuais; `src/shared/` contém regras sem dependência do navegador; `src/server/` combina o servidor HTTP de desenvolvimento e WebSocket.

Dados de jogo permanecem declarativos em JSON. Os formatos de mapas, eventos, itens, energia, terminais e saves são mantidos por seus módulos e validadores; mudanças nesta reorganização foram de localização e importação, não de esquema ou regra.

## Árvore relevante

```text
public/
  index.html, manifest.webmanifest, sw.js, favicon.svg, icon-*.png
  styles/prologo.css
  data/{events,items,nave,sectors,terminais}.json
  assets/maps/                  # mapas JSON e imagens
  assets/sprites/               # atlas e sprites de player/infectados
src/
  shared/                       # paths, controles e regras puras de jogo
  client/                       # orion-game, Canvas, áudio e rede do navegador
  server/index.mjs              # servidor HTTP estático + WebSocket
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
- O modo online ainda é parcial e não sincroniza todos os sistemas de jogo.
- O legado de apartamento foi movido para arquivo e não é servido pela raiz pública.
