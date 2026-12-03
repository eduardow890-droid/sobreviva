(() => {
  'use strict';
  class CompanionSystem {
    constructor() { this.actor = null; this.message = ''; this.messageTime = 0; }
    create(player) { this.actor = { ...player, id: 'companion', x: player.x - 52, y: player.y, radius: player.radius, direction: 'right', moving: false, running: false, flashlight: { radius: 140 }, health: 100 }; return this.actor; }
    command(step) { if (step.action === 'say') { this.message = step.text || ''; this.messageTime = step.duration || 2; } }
    update(dt, player, move) {
      if (!this.actor || !player) return;
      this.messageTime = Math.max(0, this.messageTime - dt);
      const d = Math.hypot(player.x - this.actor.x, player.y - this.actor.y);
      if (d > 260) { this.actor.x = player.x - 48; this.actor.y = player.y + 24; }
      else if (d > 64) { const dx = (player.x - this.actor.x) / (d || 1); const dy = (player.y - this.actor.y) / (d || 1); move(this.actor, dx * 40 * dt, dy * 40 * dt); this.actor.moving = true; this.actor.direction = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down'); }
      else this.actor.moving = false;
    }
  }
  window.CompanionSystem = CompanionSystem;
})();
