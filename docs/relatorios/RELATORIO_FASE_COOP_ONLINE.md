# Relatório — Coop online autoritativo

## 1. Status

| Tarefa | Status | Motivo |
|---|---|---|
| Simulação compartilhada `src/shared/sim.js` | PARCIAL | Servidor simula movimento, colisões, portas básicas, energia, empurrar, inventário, lanterna, ruído, terminais, eventos iniciais e salas. Nem todos os passos/sistemas antigos foram migrados. |
| Servidor e salas | PARCIAL | Implementados ticks a 30 Hz, snapshots a 15 Hz, código de 5 caracteres, limite de 2 conexões, limitação de mensagens e save JSON. Não executei o servidor para validar o fluxo. |
| Reconexão e pausa | PARCIAL | Token por jogador, pausa se um parceiro desconectar, tolerância de 60 s e carregamento por código implementados; não testados na rede. |
| Cliente online/mobile | PARCIAL | Entrada criar/entrar, teclado/gamepad, joystick e botões touch, sequência de comandos, snapshots, reconexão, wake lock/tela cheia/paisagem solicitados. Predição e interpolação ainda não implementadas. |
| HUD | PARCIAL | Exibe estado/vida/itens do jogador e nome/vida/conexão/sala do parceiro; não tem seta direcional fora da tela nem câmera própria por jogador. |
| Testes em casa e publicação | PARCIAL | Instruções abaixo; não fiz teste manual em dois aparelhos nem configurei proxy TLS/WSS. |

Nenhum requisito foi marcado FEITO: por instrução, não rodei testes automatizados e não validei uma sessão manual.

## 2. Arquivos criados/alterados

- Criado `src/shared/sim.js`: estado serializável, passos compartilhados e snapshots.
- Alterado `src/server/index.mjs`: salas, WebSocket, tick/snapshot, reconexão e persistência.
- Alterado `src/client/network-client.mjs`: protocolo com sequência, token e reconexão.
- Alterado `src/client/orion-game.js`: envio de comandos e aplicação de snapshots online.
- Alterado `public/index.html`: ações de criar/entrar, link da sala, inventário touch e joystick.
- Alterado `public/styles/prologo.css`: layout do joystick e código da sala.
- Alterado `.gitignore`: exclui `.room-saves/`.
- Alterado `docs/CONTEXTO.md`: arquitetura online e instruções de rede local.
- Criado este relatório.

## 3. APIs e mensagens

- `createState(maps, jogadores, { items, sectors, navigation, events, terminals, seed }) -> state`.
- `step(state, comandos, dt) -> state`; comandos indexados por `player1`/`player2`.
- `snapshot(state, playerId) -> mensagem JSON` com jogador local, parceiro, objetos, energia e eventos.
- Cliente → servidor: `{ "type":"create|join", "room":"ABCDE", "token":"uuid" }`.
- Cliente → servidor: `{ "type":"input", "seq":12, "command":{"x":1,"y":0,"interact":false,"run":true} }`.
- Servidor → cliente: `{ "type":"welcome", "room":"ABCDE", "playerId":"player1", "token":"uuid" }`; depois `snapshot`.
- Servidor persiste `{ "version":1, "code":"ABCDE", "state":{}, "sessions":{}, "playerCount":2 }`.

## 4. Rodar e testar à mão

1. No computador que hospedará a partida: `npm run dev`.
2. Descubra o IP local: `hostname -I` (Linux); permita conexões TCP na porta 8080 no firewall.
3. No primeiro celular, conectado ao mesmo Wi-Fi, abra `http://IP_DO_COMPUTADOR:8080/` e toque **Criar sala online**.
4. Compartilhe o código/link mostrado. No segundo celular, abra o mesmo endereço e digite o código em **Entrar**.
5. Teste movimento/interação nos dois aparelhos; desligue a rede de um deles e reconecte em até 60 s para observar a pausa/tentativa de reconexão.
6. Para publicar: usar HTTPS e um proxy TLS que encaminhe HTTP e upgrade WebSocket ao processo Node; o cliente usa `wss://` quando a página é HTTPS. Proxy/domínio/certificados não foram configurados.

## 5. Verificação, limitações e decisões

- Executado: `node --check src/shared/sim.js && node --check src/server/index.mjs && node --check src/client/network-client.mjs && node --check src/client/orion-game.js` — saída vazia, exit code 0.
- Não executados: `npm test`, E2E, validadores, servidor, teste manual ou teste de dois celulares.
- A simulação compartilhada cobre o núcleo de navegação/interações, mas ainda não migra integralmente o `EventRunner`, luz/setores, portas com código em todos os caminhos, nem efeitos e regras secundários.
- Caminho de corredor lógico e fallback para mapas `mapa-corredor-*` não foi integrado ao servidor; a transição atual é direta.
- Combate e IA/infectados não foram migrados para a autoridade do servidor; ficam fora do escopo de implementação desta fase. O modo online não deve ser considerado equivalente ao solo nesses sistemas.
- Sem predição/reconciliação nem interpolação temporal: snapshots autoritativos podem parecer atrasados em redes móveis. Câmera continua no mapa inteiro, sem enquadramento individual.
- Saves de sala usam versão 1 sem migração; tokens ficam no arquivo local com permissões restritas. Reinício abrupto e concorrência de vários processos não foram testados.
- Decisão: não manter simulação de dois jogadores na mesma tela fora de `?debug=1`; o co-op normal usa dois clientes separados.
- Resultado prático de jogo permanece **não verificado** até executar o roteiro em dois dispositivos.
