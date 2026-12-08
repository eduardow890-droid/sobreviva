# Sobreviva — contexto do projeto

## Arquitetura

O projeto é um jogo 2D Canvas em JavaScript/Node para a nave Orion-7. `public/` contém apenas arquivos entregues ao navegador; `src/client/` integra DOM, Canvas, áudio, WebSocket e dados visuais; `src/shared/` contém regras sem dependência do navegador; `src/server/` combina o servidor HTTP de desenvolvimento e WebSocket.

Dados de jogo permanecem declarativos em JSON. Os formatos de mapas, eventos, itens, energia, terminais e saves são mantidos por seus módulos e validadores; mudanças nesta reorganização foram de localização e importação, não de esquema ou regra.

## Árvore relevante

```text
public/
  index.html, manifest.webmanifest, sw.js, favicon.svg, icon-*.png
  styles/{prologo,orion-interface}.css
  data/{events,items,nave,objectives,sectors,terminais,ui-messages,visual-config}.json
  assets/fonts/                  # fonte Silkscreen e licença OFL
  assets/maps/                  # mapas JSON e imagens
  assets/sprites/               # atlas e sprites de player/infectados
src/
  shared/
    sim.js                      # simulação serializável usada pelas salas online
    objectives.mjs              # progressão determinística da história compartilhada
    orion-puzzles.mjs            # interações determinísticas de puzzles
    orion-visuals.mjs            # câmera, visibilidade e partículas sem dependência do DOM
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
- `src/shared/paths.mjs` centraliza nomes e caminhos compartilhados. Para adicionar um arquivo de dados ou asset, atualizar o módulo e os consumidores/cache correspondentes.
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
- `public/data/visual-config.json` configura câmera, qualidade, iluminação, pós-processo
  e partículas. A câmera usa zoom inteiro 2×/3× conforme a tela e o DPR, acompanha o
  jogador com suavização exponencial e zona morta, e limita o deslocamento às bordas.
- O deslocamento da câmera é arredondado uma vez por quadro para a grade de pixels do
  dispositivo e compartilhado pelo mundo e pela máscara de luz. A colisão move por eixo
  e avança até o contato sem reposicionar o ator para trás.
- `src/shared/orion-visuals.mjs` mantém o cálculo de câmera, raycast de visibilidade e
  atualização determinística de partículas sem DOM; `src/client/lighting.mjs` desenha
  a oclusão, memória fraca de áreas vistas, emissores e pós-processo em buffers leves.
  A opção de qualidade Baixa/Média/Alta reduz as resoluções internas e a quantidade de
  raios/fontes/partículas; “Reduzir efeitos” desativa o pós-processo e partículas.
- A cena ordena atores e objetos pela profundidade e desenha sombras elípticas,
  emissivos e partículas simples sem novos assets pesados. `?debug=1` mostra o FPS;
  as teclas `1`, `2` e `3` alternam tremor, suavização e iluminação para diagnóstico.
- `src/client/orion-interface.mjs` mantém uma fila priorizada, sem sobreposição, com
  deduplicação, limite de frequência, rádio digitado, legendas, avisos e preferência
  de efeitos reduzidos. O retrato usa o sprite existente do jogador.
- Cada cliente online mostra seu próprio HUD e o estado/direção do parceiro. Os botões
  de ordens rápidas enviam apenas mensagens de interface; o transporte é WebSocket.
- A abertura/menu e a sala de espera são por aparelho. A sala retransmite apenas
  presença, pronto e aparência cosmética; pausa e opções permanecem locais, e a
  simulação/regras do jogo não são alteradas por essas telas.
- Os studios de sprites do jogador e de infectados ficam em
  `tools/sprite-studio/{player-studio,zumbi-studio}` e são servidos pelo dev server e
  copiados para o build do Pages. O editor do jogador exporta spritesheet sem armas;
  o botão “Montar personagem” abre o studio, salva o PNG no armazenamento local e o
  aplica ao jogador deste aparelho e retorna ao menu. A aplicação também é detectada
  quando o studio está em outra aba, com confirmação visível no jogo. Cores de
  pele/cabelo/roupa, tipo físico e mochila são configuráveis no studio.
- O studio exporta `player-hands.json` junto com o spritesheet. A estrutura é
  `{ version, frameWidth, frameHeight, animations }`, com `animations[animacao][direcao][quadro]`
  contendo `hand: { x, y }`, `angle` em graus, `visible` e `layer` (`front`/`back`).
  A âncora usa pixels do quadro 32×40; a coordenada esquerda já considera o espelhamento.
  Também é aceita a estrutura do calibrador manual
  `{ frame, anims[animacao][direcao][quadro] }`, em que cada quadro contém
  `x`, `y`, `angle`, `flip`, `sx`, `layer` e `visible`. Nela, `angle=0` aponta para
  a direita e `sx` comprime a largura antes da rotação. Também é incluída no visual
  aplicado pelo studio para alinhar itens imediatamente.
  Sem o arquivo estático, o jogo usa âncoras de fallback do rig padrão; para spritesheets
  personalizados, aplicar o visual no studio inclui os dados exatos, ou baixar o JSON
  e salvá-lo como `public/assets/sprites/player-hands.json`.
- A arte opcional de itens fica em `public/assets/items/`: `itens-icones.png` é uma
  grade de cinco colunas com células 16×16, `itens-empunhados.png` é o atlas de itens,
  e `itens.json` descreve cada item em `items` (ou `itens`). Cada entrada pode usar
  `icone: { x, y, w, h }` e `empunhado: { x, y, w, h, empunhadura, comprimento }`;
  a lanterna pode conter variantes `apagada` e `ligada`. Também são aceitos os nomes
  `icon`, `held`, `grip` e `length`. Sem corte de ícone explícito,
  a ordem é lanterna, cartões 1/2, fusível, ferramenta, taco, faca, barra, frigideira,
  punho. As imagens e o JSON são opcionais no carregamento e cache offline.
- No jogo, arma equipada tem prioridade sobre ferramenta e lanterna; a ferramenta só
  pode ser equipada sem arma. A lanterna ligada/desligada escolhe seu sprite visual,
  mas sua fonte de luz continua centrada no jogador. Equipamento continua salvo com a
  partida; dano e alcance permanecem os valores existentes em `public/data/items.json`.
  O item acompanha a orientação local do personagem (rotação de 90° para cima/baixo,
  espelhamento à esquerda e compressão de perspectiva em cima/baixo). Ícones do
  inventário usam nearest-neighbor em escala inteira e mostram nome em hover ou ao
  segurar o toque.
- Os infectados mantêm seus tipos e comportamentos existentes, mas recebem paletas
  visuais próprias por tipo e pequenas variações estáveis por `variantSeed`; presets
  para comum, rastejante, mutante e adormecido também estão disponíveis no studio.
- A interface móvel prioriza paisagem, áreas seguras, controles contextuais e HUD
  compacto. A tela inicial usa estrelas e silhueta da nave geradas em CSS porque não
  há arte `public/assets/ui/menu-bg.png`; a fonte Silkscreen é distribuída com OFL.
- A interferência visual usa o alerta local disponível. O snapshot online atual não
  fornece alerta de infectados, portanto esse efeito não representa ameaça online.
- No modo solo, três corredores laterais cobrem os setores superior, central e inferior;
  as portas visíveis seguem as conexões existentes em `nave.json` e mantêm seus
  requisitos de história. Entradas e saídas agora exigem interação contextual ao lado
  da porta; o mapa de destinos não abre automaticamente. As portas usam a alcançabilidade
  pela rede de rotas, evitando bloquear salas só por não haver uma ligação direta com a
  sala de origem. Nos corredores laterais, os limites de movimento não são usados como
  paredes para o raycast; emissores espaçados criam focos de luz sem faixa horizontal.
  Também há infectados persistentes.
  Os mapas das salas permanecem intactos; o co-op ainda usa a transição direta até a
  navegação por corredor ser integrada à simulação do servidor.
- O service worker foi atualizado para cachear a camada visual, o catálogo, a fonte e
  os módulos de cliente relacionados.

## História e progressão

- `public/data/objectives.json` define a cadeia do capítulo; `src/shared/objectives.mjs`
  deriva o objetivo atual de itens, portas, terminais, energia, salas visitadas e flags
  do mundo. No co-op, o servidor mantém um único progresso para a sala.
- O progresso, salas visitadas e tempo do jogo são persistidos no save local (formato 3)
  e no save da sala online. Saves anteriores são migrados e ignoram o antigo segundo
  ator no modo solo.
- `public/data/terminais.json` contém gravações em português e a transmissão final da
  ORION-IA. O pensamento do protagonista usa o passo `thought`, sem falas do J2.
- O solo não cria nem desenha acompanhante; jogador caído encerra a partida e permite
  tentar novamente a partir do último autosave.
- A Engenharia inicia sem energia auxiliar; o cartão nível 1 está na Ala Médica e o
  fusível no Hangar. O painel auxiliar da Engenharia libera a porta do Laboratório.
  No Reator, o fusível inicia uma sequência de painéis com janela de 20 s no solo; no
  co-op, jogadores diferentes acionam cada painel. A porta de carga pesada requer
  dois tripulantes próximos no co-op e a ferramenta no solo. As variantes ficam nos
  próprios objetos dos mapas.
- A sequência foi ajustada para corresponder aos itens e travas reais dos mapas:
  lanterna → saída dos Alojamentos → cartão 1 e gravação 0417 → energia auxiliar →
  registros e cartão 2 do Laboratório → fusível no Hangar → energia principal no
  Reator → transmissão da Ponte e fim do capítulo.

## Como rodar

```bash
npm install
npm run dev
```

Abra `http://localhost:8080/`. O servidor HTTP entrega `public/` na raiz e expõe os módulos em `/src`; o mesmo servidor aceita WebSocket. A porta padrão é 8080 e pode ser alterada com `PORT`.

O service worker não é registrado em `localhost`, `127.0.0.1` ou subdomínios `.localhost`, salvo com `?sw=1`. Em produção, o cache usa versão explícita no nome.

## GitHub Pages

O workflow `.github/workflows/pages.yml` publica automaticamente após push em `main`.
No GitHub, configure **Settings → Pages → Build and deployment → Source: GitHub Actions**.
O comando `npm run build:pages` monta `dist/` com os arquivos de `public/` e os módulos
de navegador de `src/client/` e `src/shared/`, usando caminhos relativos compatíveis
com o subcaminho do repositório no Pages.

O GitHub Pages é estático e não executa Node nem WebSocket. Por isso, esse build mantém
o modo solo disponível e desativa a entrada do co-op com uma mensagem explicativa.
Para reativar co-op, hospede `src/server/index.mjs` em um serviço Node acessível por
`wss://` e configure o cliente para usar esse endpoint externo.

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
