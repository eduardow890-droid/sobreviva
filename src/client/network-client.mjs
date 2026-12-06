export class OrionNetwork {
  constructor(url, callbacks = {}) {
    this.url = url;
    this.callbacks = callbacks;
    this.ws = null;
    this.room = null;
    this.playerId = null;
    this.token = null;
    this.action = 'create';
    this.connected = false;
    this.sequence = 0;
    this.retryTimer = null;
    this.closedByUser = false;
  }

  connect(action, room = null, token = null) {
    this.action = action;
    this.room = room;
    this.token = token;
    this.closedByUser = false;
    this.open();
  }

  open() {
    if (this.closedByUser || this.ws?.readyState === WebSocket.OPEN
      || this.ws?.readyState === WebSocket.CONNECTING) return;
    this.ws = new WebSocket(this.url);
    this.ws.onopen = () => {
      this.connected = true;
      this.sequence = 0;
      this.ws.send(JSON.stringify({
        type: this.action,
        room: this.room,
        token: this.token,
      }));
      this.callbacks.status?.('conectando');
    };
    this.ws.onmessage = event => {
      let message;
      try { message = JSON.parse(event.data); }
      catch (error) {
        this.callbacks.error?.(`Resposta inválida do servidor: ${error.message}`);
        return;
      }
      if (message.type === 'welcome') {
        this.room = message.room;
        this.playerId = message.playerId;
        this.token = message.token;
        this.action = 'join';
        this.callbacks.welcome?.(message);
      }
      if (message.type === 'error') this.callbacks.error?.(message.message);
      this.callbacks.message?.(message);
    };
    this.ws.onclose = () => {
      this.connected = false;
      this.callbacks.status?.('reconectando');
      if (!this.closedByUser) {
        clearTimeout(this.retryTimer);
        this.retryTimer = setTimeout(() => this.open(), 1200);
      }
    };
    this.ws.onerror = () => this.callbacks.status?.('conexão instável');
  }

  input(command) {
    if (!this.connected || this.ws?.readyState !== WebSocket.OPEN) return;
    this.sequence += 1;
    this.ws.send(JSON.stringify({ type: 'input', seq: this.sequence, command }));
  }

  signal(signal) {
    if (!['come', 'danger', 'help', 'silence', 'ping'].includes(signal)
      || !this.connected || this.ws?.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'signal', signal }));
  }

  setLobbyState(ready, appearance) {
    if (!this.connected || this.ws?.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({
      type: 'lobby',
      ready: ready === true,
      appearance: ['amber', 'cyan', 'violet'].includes(appearance) ? appearance : 'amber',
    }));
  }

  reconnectIfNeeded() {
    if (this.closedByUser) return;
    if (this.ws?.readyState !== WebSocket.OPEN) this.open();
  }

  close() {
    this.closedByUser = true;
    clearTimeout(this.retryTimer);
    this.ws?.close();
  }
}
