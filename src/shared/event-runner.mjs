export class EventRunner {
    constructor(definition, context, options = {}) {
      this.events = definition.events || [];
      this.context = context;
      this.flags = { ...(options.flags || {}) };
      this.storageKey = options.storageKey || 'sobreviva.orion.flags';
      this.storage = options.storage;
      this.queue = null;
      this.current = null;
      this.wait = 0;
      this.stepStarted = false;
      this.skipRequested = false;
      this.debug = false;
      this.paOwnsLock = false;
      this.loadFlags();
    }

    loadFlags() {
      if (!this.storage) return;
      try { Object.assign(this.flags, JSON.parse(this.storage.getItem(this.storageKey) || '{}')); } catch (_) { /* storage indisponível */ }
    }

    saveFlags() {
      if (!this.storage) return;
      try { this.storage.setItem(this.storageKey, JSON.stringify(this.flags)); } catch (_) { /* modo privado */ }
    }

    hasFlag(name, expected = true) { return this.flags[name] === expected; }

    trigger(type, payload = {}) {
      for (const event of this.events) {
        if (!this.matches(event, type, payload)) continue;
        if (event.once && this.hasFlag(`event:${event.id}`)) continue;
        this.start(event);
        break;
      }
    }

    interact(payload = {}) { this.trigger('onInteract', payload); }
    timer(payload = {}) { this.trigger('onTimer', payload); }
    noise(payload = {}) { this.trigger('ruido', payload); }
    lightSeen(payload = {}) { this.trigger('luz_vista', payload); }

    matches(event, type, payload) {
      const trigger = event.trigger || {};
      if (trigger.type !== type) return false;
      if (type === 'onEnterRoom') return trigger.room === payload.room;
      if (type === 'onFlag') return this.hasFlag(trigger.name, trigger.value ?? true);
      if (type === 'onNoise' || type === 'ruido') return (!trigger.source || trigger.source === payload.source)
        && (!trigger.room || trigger.room === payload.room)
        && (payload.radius || 0) >= (trigger.minimumRadius || 0);
      if (type === 'onLightSeen' || type === 'luz_vista') return (!trigger.room || trigger.room === payload.room);
      return true;
    }

    start(event) {
      if (this.queue) return;
      this.queue = event;
      this.current = 0;
      this.wait = 0;
      this.stepStarted = false;
      if (event.once) { this.flags[`event:${event.id}`] = true; this.saveFlags(); }
    }

    skip() { this.skipRequested = true; }

    update(dt) {
      if (!this.queue) return;
      const step = this.queue.steps[this.current];
      if (!step) { this.queue = null; this.current = 0; return; }
      if (this.skipRequested && (this.debug || this.context.allowSkip?.())) {
        this.skipRequested = false;
        if (step.type === 'pa') this.finishPa();
        this.wait = 0;
        this.current += 1;
        this.stepStarted = false;
        return;
      }
      if (this.wait > 0) {
        this.wait = Math.max(0, this.wait - dt);
        if (this.wait === 0 && this.queue.steps[this.current]?.type === 'pa') this.finishPa();
        return;
      }
      if (!this.stepStarted) {
        this.stepStarted = true;
        this.execute(step);
      }
      if (this.wait <= 0 && !this.isAsyncStep(step)) {
        this.current += 1;
        this.stepStarted = false;
      }
    }

    isAsyncStep(step) { return ['wait', 'dialog', 'pa', 'thought', 'cameraShake', 'hint', 'lockInput'].includes(step.type) && this.wait > 0; }

    finishPa() {
      if (this.queue?.steps[this.current + 1]?.type === 'pa') return;
      if (this.paOwnsLock) this.context.input?.lock(false);
      this.paOwnsLock = false;
    }

    execute(step) {
      const c = this.context;
      switch (step.type) {
        case 'wait': this.wait = Math.max(0, step.seconds || 0); break;
        case 'lights': c.lights?.set(step); break;
        case 'sfx': c.audio?.play(step.name); break;
        case 'dialog': this.wait = step.duration ?? Math.max(1.5, step.text.length / 18); c.dialog?.show(step.speaker || '', step.text, step.duration); break;
        case 'thought': this.wait = step.duration ?? Math.max(1, step.text.length / 22); c.thought?.(step.text || '', step.duration); break;
        case 'pa':
          if (!this.paOwnsLock && !(c.input?.isLocked?.() ?? false)) {
            this.paOwnsLock = true;
            c.input?.lock(true);
          }
          this.wait = step.duration ?? Math.max(1.5, step.text.length / 15);
          c.audio?.play('pa-beep');
          c.dialog?.show(step.speaker || 'COMANDANTE', step.text, step.duration);
          break;
        case 'cameraShake': this.wait = step.duration || .4; c.camera?.shake(step.strength || 2, this.wait); break;
        case 'lockInput': c.input?.lock(true); break;
        case 'unlockInput': c.input?.lock(false); break;
        case 'alarm': c.audio?.setAlarm(step.enabled); break;
        case 'ventilation': c.audio?.setVentilation(step.level); break;
        case 'objective': c.objective?.set(step.text, step.targetRoom); break;
        case 'spawn': c.spawn?.(step); break;
        case 'doorState': c.doors?.set(step.id, step.state); break;
        case 'power': c.power?.set(step.sector, step.state); break;
        case 'flashlight': c.flashlight?.set(step); break;
        case 'flag': this.flags[step.name] = step.value ?? true; this.saveFlags(); c.flags?.changed(step.name, this.flags[step.name]); break;
        case 'hint':
          if (!this.hasFlag(`hint:${step.id}`)) {
            c.dialog?.hint(step.text);
            this.flags[`hint:${step.id}`] = true;
            this.saveFlags();
          }
          this.wait = step.duration || 2;
          break;
        default: c.log?.(`Evento desconhecido: ${step.type}`);
      }
    }
}
