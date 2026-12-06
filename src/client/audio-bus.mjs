export class AudioBus {
    constructor(AudioContextImpl = globalThis.AudioContext || globalThis.webkitAudioContext) {
      this.AudioContextImpl = AudioContextImpl;
      this.ctx = null; this.volume = .55; this.alarmNodes = []; this.ventilationNodes = [];
      this.ventilationLevel = 0;
    }
    ensure() { if (!this.ctx) this.ctx = new this.AudioContextImpl(); if (this.ctx.state === 'suspended') this.ctx.resume(); }
    setVolume(value) {
      this.volume = Math.max(0, Math.min(1, Number(value) || 0));
      const alarmGain = this.alarmNodes[3];
      if (alarmGain) alarmGain.gain.setTargetAtTime(0.045 * this.volume, this.ctx.currentTime, .04);
      const ventilationGain = this.ventilationNodes[1];
      if (ventilationGain) ventilationGain.gain.setTargetAtTime(
        this.ventilationLevel * 0.018 * this.volume, this.ctx.currentTime, .04,
      );
    }
    play(name) {
      try {
        this.ensure();
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator(); const gain = this.ctx.createGain();
        const config = {
          'power-down':[58,.8], breaker:[82,.35], siren:[420,1.2], 'pa-beep':[880,.12],
          door:[180,.18], distant:[65,.5], 'distant-door':[72,.7], scream:[760,.8], hit:[150,.1],
          'flashlight-failure':[1180,.07],
        }[name] || [220,.12];
        osc.frequency.setValueAtTime(config[0], now); osc.type = name === 'flashlight-failure' ? 'square' : name === 'siren' ? 'sawtooth' : 'sine';
        gain.gain.setValueAtTime(.0001, now); gain.gain.exponentialRampToValueAtTime(.08 * this.volume, now + .01); gain.gain.exponentialRampToValueAtTime(.0001, now + config[1]);
        osc.connect(gain).connect(this.ctx.destination); osc.start(now); osc.stop(now + config[1] + .03);
      } catch (_) { /* áudio opcional */ }
    }

    setAlarm(enabled) {
      if (!enabled) {
        const now = this.ctx?.currentTime || 0;
        for (const node of this.alarmNodes) {
          if (typeof node.stop === 'function') node.stop(now);
          node.disconnect();
        }
        this.alarmNodes = [];
        return;
      }
      if (this.alarmNodes.length) return;
      this.ensure();
      const tone = this.ctx.createOscillator();
      const modulation = this.ctx.createOscillator();
      const depth = this.ctx.createGain();
      const gain = this.ctx.createGain();
      tone.frequency.value = 420;
      modulation.frequency.value = 0.5;
      depth.gain.value = 65;
      gain.gain.value = 0.045 * this.volume;
      modulation.connect(depth).connect(tone.frequency);
      tone.connect(gain).connect(this.ctx.destination);
      tone.start(); modulation.start();
      this.alarmNodes = [tone, modulation, depth, gain];
    }

    setVentilation(level) {
      const amount = Math.max(0, Math.min(1, Number(level) || 0));
      if (amount === 0) {
        for (const node of this.ventilationNodes) {
          if (typeof node.stop === 'function') node.stop();
          node.disconnect();
        }
        this.ventilationNodes = [];
        this.ventilationLevel = 0;
        return;
      }
      this.ensure();
      this.ventilationLevel = amount;
      if (!this.ventilationNodes.length) {
        const tone = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        tone.frequency.value = 48;
        gain.gain.value = 0;
        tone.connect(gain).connect(this.ctx.destination);
        tone.start();
        this.ventilationNodes = [tone, gain];
      }
      this.ventilationNodes[1].gain.setTargetAtTime(amount * 0.018 * this.volume, this.ctx.currentTime, 0.4);
    }
}
