(() => {
  'use strict';
  class OrionNetwork {
    constructor(url, callbacks = {}) { this.url = url; this.callbacks = callbacks; this.ws = null; this.room = null; this.playerId = null; this.connected = false; }
    connect(action, room) { this.ws = new WebSocket(this.url); this.ws.onopen = () => { this.connected = true; this.ws.send(JSON.stringify({ type: action, room })); this.callbacks.status?.('conectado'); }; this.ws.onmessage = e => { const m = JSON.parse(e.data); if (m.type === 'welcome') { this.room = m.room; this.playerId = m.playerId; } this.callbacks.message?.(m); }; this.ws.onclose = () => { this.connected = false; this.callbacks.status?.('desconectado'); }; }
    input(command) { if (this.connected) this.ws.send(JSON.stringify({ type: 'input', command })); }
    storyComplete() { if (this.connected) this.ws.send(JSON.stringify({ type: 'story-complete' })); }
    close() { this.ws?.close(); }
  }
  window.OrionNetwork = OrionNetwork;
})();
