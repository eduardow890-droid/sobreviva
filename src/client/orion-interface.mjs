const normalize = value => String(value || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export class OrionInterface {
  constructor(elements, catalog) {
    this.elements = elements;
    this.catalog = catalog;
    this.clock = 0;
    this.queue = [];
    this.active = null;
    this.cooldown = 0;
    this.started = [];
    this.recent = new Map();
    this.lastRenderedText = '';
    this.portraitSource = null;
    this.lastInterference = -1;
    this.setReducedEffects(false);
  }

  categoryFor(text, fallback = 'information') {
    const value = normalize(text);
    for (const rule of this.catalog.classification || []) {
      if (rule.contains.some(term => value.includes(normalize(term)))) return rule.category;
    }
    return fallback;
  }

  enqueueText(text) {
    const source = String(text || '').trim();
    if (!source) {
      this.dismissCurrent();
      return;
    }
    const match = /^([^:]{2,64}):\s+([\s\S]*)$/.exec(source);
    const speaker = match?.[1] || '';
    const content = match?.[2] || source;
    const automatic = normalize(speaker).includes('transmissao automatica');
    const companion = normalize(speaker).includes('companheiro');
    this.enqueue({
      text: content,
      speaker,
      category: this.categoryFor(content),
      mode: automatic || companion ? 'radio' : undefined,
      channel: automatic ? 'ORION-7 · CANAL AUTOMÁTICO' : companion ? 'ORION-7 · CANAL INTERNO' : '',
      portrait: !automatic && companion,
      priority: automatic ? 95 : undefined,
    });
  }

  enqueue(message) {
    const preset = this.catalog.messages?.[message.id] || {};
    const item = { ...preset, ...message };
    item.text = String(item.text || '').trim();
    if (!item.text) return false;
    item.category = this.catalog.categories[item.category]
      ? item.category
      : this.categoryFor(item.text);
    item.mode ||= ['critical', 'system', 'information', 'confirmation', 'communication'].includes(item.category)
      ? 'notice'
      : 'subtitle';
    item.priority = Number(item.priority ?? this.catalog.categories[item.category]?.priority ?? 40);
    item.duration = Math.max(1, Number(item.duration) || Math.max(2.2, item.text.length / 19 + 1));
    item.charactersPerSecond = Math.max(12, Number(item.charactersPerSecond) || 36);
    item.holdSeconds = Math.max(0, Number(item.holdSeconds) || 0.6);
    item.key = `${item.id || item.category}:${normalize(item.speaker)}:${normalize(item.text)}`;
    const duplicateWindow = Number(this.catalog.queue?.dedupeSeconds) || 6;
    if (this.active?.key === item.key || this.queue.some(entry => entry.key === item.key)
      || this.clock - (this.recent.get(item.key) ?? -Infinity) < duplicateWindow) return false;
    this.recent.set(item.key, this.clock);
    item.age = 0;
    item.progress = 0;

    if (this.active && item.priority >= Number(this.catalog.queue?.criticalPriority || 100)
      && item.priority > this.active.priority) {
      this.active.progress = Math.floor(this.active.age * this.active.charactersPerSecond);
      this.queue.push(this.active);
      this.active = null;
      this.hideAll();
    }
    this.queue.push(item);
    this.queue.sort((a, b) => b.priority - a.priority);
    if (this.queue.length > 32) this.queue.pop();
    return true;
  }

  dismissCurrent() {
    this.active = null;
    this.cooldown = 0;
    this.hideAll();
  }

  hideAll() {
    for (const key of ['notice', 'radio', 'subtitle']) {
      this.elements[key].hidden = true;
    }
  }

  startNext() {
    const policy = this.catalog.queue || {};
    const windowSeconds = Number(policy.windowSeconds) || 10;
    this.started = this.started.filter(time => this.clock - time < windowSeconds);
    const next = this.queue[0];
    if (!next || this.cooldown > 0) return;
    const max = Number(policy.maximumPerWindow) || 7;
    if (this.started.length >= max && next.priority < Number(policy.criticalPriority || 100)) return;
    this.active = this.queue.shift();
    this.active.age = Math.max(0, Number(this.active.progress) || 0) / this.active.charactersPerSecond;
    this.started.push(this.clock);
    this.renderActive();
  }

  renderActive() {
    this.hideAll();
    if (!this.active) return;
    const item = this.active;
    const category = this.catalog.categories[item.category] || {};
    const surface = item.mode === 'radio' ? this.elements.radio
      : item.mode === 'subtitle' ? this.elements.subtitle
        : this.elements.notice;
    surface.hidden = false;
    surface.dataset.category = item.category;
    surface.setAttribute('aria-live', item.category === 'critical' ? 'assertive' : 'polite');
    if (item.mode === 'notice') {
      this.elements.noticeIcon.textContent = category.icon || '●';
      this.elements.noticeLabel.textContent = category.label || 'INFORMAÇÃO';
      this.elements.noticeText.textContent = item.text;
      this.lastRenderedText = item.text;
    } else if (item.mode === 'radio') {
      this.elements.radioChannel.textContent = item.channel || 'ORION-7 · CANAL INTERNO';
      this.elements.radioName.textContent = item.speaker || 'TRIPULANTE';
      this.elements.radioText.textContent = '';
      this.elements.radioPortrait.hidden = item.portrait === false
        || normalize(item.speaker).includes('transmissao automatica');
      this.drawPortrait();
      this.active.age = Math.max(0, Number(item.progress) || 0) / item.charactersPerSecond;
      this.lastRenderedText = '';
    } else {
      this.elements.subtitleText.textContent = item.text;
      this.lastRenderedText = item.text;
    }
  }

  update(dt) {
    const delta = Math.max(0, Number(dt) || 0);
    this.clock += delta;
    this.cooldown = Math.max(0, this.cooldown - delta);
    for (const [key, time] of this.recent) {
      if (this.clock - time > 20) this.recent.delete(key);
    }
    if (this.active) {
      this.active.age += delta;
      if (this.active.mode === 'radio') {
        const visible = Math.min(this.active.text.length,
          Math.floor(this.active.age * this.active.charactersPerSecond));
        if (visible !== this.active.progress) {
          this.active.progress = visible;
          this.elements.radioText.textContent = this.active.text.slice(0, visible);
          this.lastRenderedText = this.elements.radioText.textContent;
        }
      }
      const typingTime = this.active.mode === 'radio'
        ? this.active.text.length / this.active.charactersPerSecond
        : 0;
      if (this.active.age >= Math.max(this.active.duration, typingTime + this.active.holdSeconds)) {
        this.active = null;
        this.cooldown = Number(this.catalog.queue?.minimumGapSeconds) || 0.35;
        this.hideAll();
      }
    }
    if (!this.active) this.startNext();
  }

  drawPortrait() {
    const canvas = this.elements.radioPortrait;
    const context = canvas.getContext('2d');
    context.clearRect(0, 0, canvas.width, canvas.height);
    if (!this.portraitSource) return;
    const { image, frameWidth, frameHeight } = this.portraitSource;
    context.imageSmoothingEnabled = false;
    context.drawImage(image, 10, 4, 12, 14, 0, 0, canvas.width, canvas.height);
  }

  setPortrait(image, meta) {
    this.portraitSource = {
      image,
      frameWidth: meta.meta.frameWidth,
      frameHeight: meta.meta.frameHeight,
    };
    this.drawPortrait();
  }

  setReducedEffects(enabled) {
    document.documentElement.classList.toggle('effects-reduced', !!enabled);
  }

  setInterference(level) {
    const value = clamp(Number(level) || 0, 0, 1);
    if (Math.abs(value - this.lastInterference) < 0.025) return;
    this.lastInterference = value;
    document.documentElement.style.setProperty('--sensor-noise', String(value));
    document.documentElement.classList.toggle('signal-disturbed', value >= 0.3);
  }
}
