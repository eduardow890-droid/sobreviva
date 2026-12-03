# Sobreviva — Orion-7

Jogo 2D de sobrevivência em JavaScript/Canvas, ambientado na nave Orion-7.

## Requisitos

- Node.js com suporte a ES modules e `npm`

## Instalação e execução

```bash
npm install
npm run dev
```

Abra <http://localhost:8080/>. O servidor entrega os arquivos de `public/` na raiz, disponibiliza `src/` em `/src` e aceita WebSocket na mesma porta. Defina `PORT` para escolher outra porta.

Em desenvolvimento, o service worker fica desativado em `localhost` e endereços equivalentes; acrescente `?sw=1` para ativá-lo manualmente. Em produção, o cache usa um identificador versionado.

## Testes e validação

```bash
npm test
npm run validate:events
npm run validate:systems
npm run validate:nave
npm run validate:apartment
npm run test:e2e
```

`npm test` executa os testes unitários de Node. Os validadores verificam os dados de eventos, sistemas, navegação e o mapa legado de apartamento. `npm run test:e2e` executa os testes Playwright e requer os navegadores Playwright instalados.

## Estrutura

- `public/`: página, estilos, dados JSON, mapas, sprites e service worker.
- `src/shared/`: lógica sem dependência do navegador e caminhos compartilhados.
- `src/client/`: integração do jogo com DOM, Canvas, áudio e rede.
- `src/server/`: servidor HTTP de desenvolvimento e WebSocket.
- `tools/`: validadores e ferramentas de autoria.
- `tests/`: testes unitários e E2E.
- `docs/`: contexto e relatórios.
- `legacy/apartamento/`: aplicação antiga arquivada.

Consulte [docs/CONTEXTO.md](docs/CONTEXTO.md) para a arquitetura, convenções e pendências.
