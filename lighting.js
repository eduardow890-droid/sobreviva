(() => {
  'use strict';

  class LightingSystem {
    constructor(width, height) {
      this.canvas = document.createElement('canvas');
      this.canvas.width = width; this.canvas.height = height;
      this.ctx = this.canvas.getContext('2d');
      this.state = { state: 'on', level: 1, pulse: false };
      this.reduced = false;
    }

    set(value) {
      Object.assign(this.state, value);
      if (this.reduced) this.state.pulse = false;
    }

    update(dt) {
      if (this.state.pulse && !this.reduced) this.state.phase = (this.state.phase || 0) + dt;
    }

    draw(target, players, time) {
      const s = this.state;
      if (s.state === 'on' && s.level >= .99) return;
      const g = this.ctx;
      g.clearRect(0, 0, this.canvas.width, this.canvas.height);
      let darkness = 1 - (s.level ?? .4);
      if (s.state === 'emergency' && s.pulse && !this.reduced) {
        const frequency = Math.min(1, Math.max(0, s.pulseHz ?? .45));
        darkness += Math.max(0, Math.sin(time * Math.PI * 2 * frequency)) * .08;
      }
      g.fillStyle = s.state === 'emergency' ? `rgba(90,0,0,${Math.min(.9, darkness)})` : `rgba(0,0,0,${Math.min(.96, darkness)})`;
      g.fillRect(0, 0, this.canvas.width, this.canvas.height);
      const lights = players.filter(p => p.flashlight?.on && p.flashlight.intensity > 0);
      for (const p of lights) {
        const radius = p.flashlight?.renderRadius || 0;
        if (radius <= 0) continue;
        const gradient = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, radius);
        gradient.addColorStop(0, 'rgba(255,246,196,.95)');
        gradient.addColorStop(.5, 'rgba(255,226,150,.58)');
        gradient.addColorStop(.82, 'rgba(255,226,150,.16)');
        gradient.addColorStop(1, 'rgba(0,0,0,0)');
        g.globalCompositeOperation = 'destination-out';
        g.fillStyle = gradient;
        g.beginPath();
        g.arc(p.x, p.y, radius, 0, Math.PI * 2);
        g.fill();
        g.globalCompositeOperation = 'source-over';
      }
      target.drawImage(this.canvas, 0, 0);
    }
  }

  window.LightingSystem = LightingSystem;
})();
