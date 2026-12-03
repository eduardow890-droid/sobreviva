window.ApartmentMap = (() => {
  const palette = {
    living: ['#b9c2c4', '#9aa7aa'], kitchen: ['#c9d0cf', '#aab6b5'],
    hall: ['#aeb9bb', '#8f9da0'], bedroom: ['#b9b7ae', '#9e9f99'],
    bathroom: ['#c5d8d8', '#9eb9bb'],
  };
  const tile = (ctx, x, y, size, room) => {
    const [base, shade] = palette[room.type] || palette.hall;
    const X = x * size, Y = y * size;
    ctx.fillStyle = base; ctx.fillRect(X, Y, size, size);
    ctx.fillStyle = shade;
    ctx.fillRect(X, Y + size - 2, size, 2);
    ctx.fillRect(X + size - 2, Y, 2, size);
    if ((x * 7 + y * 13) % 11 === 0) {
      ctx.fillStyle = 'rgba(255,255,255,.22)';
      ctx.fillRect(X + 3, Y + 4, 1, 1);
      ctx.fillRect(X + 10, Y + 11, 1, 1);
    }
    if (room.type === 'living' || room.type === 'bedroom') {
      ctx.fillStyle = 'rgba(255,255,255,.08)';
      ctx.fillRect(X + 1, Y + 2, size - 3, 1);
      if ((x + y) % 3 === 0) ctx.fillRect(X + 5, Y + 8, size - 9, 1);
    }
    if (room.type === 'kitchen') {
      ctx.strokeStyle = 'rgba(255,255,255,.13)';
      ctx.strokeRect(X + .5, Y + .5, size - 1, size - 1);
    }
    if (room.type === 'bathroom' && (x + y) % 2 === 0) {
      ctx.strokeStyle = 'rgba(215,240,240,.12)';
      ctx.strokeRect(X + .5, Y + .5, size - 1, size - 1);
    }
  };
  function drawDecoration(ctx, d, size) {
    const X = d.x * size, Y = d.y * size, W = d.w * size, H = d.h * size;
    switch (d.type) {
      case 'rug':
      case 'runner':
        ctx.fillStyle = 'rgba(30,42,48,.2)'; ctx.fillRect(X + 2, Y + H - 1, W - 3, 3);
        ctx.fillStyle = d.color || '#899b9c'; ctx.fillRect(X, Y, W, H);
        ctx.strokeStyle = 'rgba(255,255,255,.38)'; ctx.strokeRect(X + 2.5, Y + 2.5, W - 5, H - 5);
        ctx.fillStyle = 'rgba(255,255,255,.18)';
        for (let i = 5; i < W - 2; i += 8) ctx.fillRect(X + i, Y + 4, 2, Math.max(2, H - 8));
        break;
      case 'picture':
        ctx.fillStyle = '#6b5140'; ctx.fillRect(X, Y, W, H);
        ctx.fillStyle = d.color || '#759a9b'; ctx.fillRect(X + 3, Y + 2, W - 6, H - 4);
        ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.fillRect(X + 4, Y + 3, W - 9, 1);
        break;
      case 'mirror':
        ctx.fillStyle = '#9e8063'; ctx.fillRect(X, Y, W, H);
        ctx.fillStyle = '#a8d0d0'; ctx.fillRect(X + 2, Y + 2, W - 4, H - 4);
        ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillRect(X + 4, Y + 3, W - 8, 1);
        break;
      case 'curtain':
        ctx.fillStyle = '#d9c6b0'; ctx.fillRect(X, Y, W, H);
        ctx.fillStyle = 'rgba(120,145,148,.28)';
        for (let i = 2; i < W; i += 5) ctx.fillRect(X + i, Y, 2, H);
        break;
      case 'lamp':
        ctx.fillStyle = '#b98b5f'; ctx.fillRect(X + 6, Y + 6, 4, 7);
        ctx.fillStyle = '#f6d88a'; ctx.fillRect(X + 2, Y + 2, 12, 5);
        ctx.fillStyle = 'rgba(255,227,145,.35)'; ctx.fillRect(X, Y + 1, 16, 1);
        break;
    }
  }
  const rect = (ctx, o, size, fill, stroke = null) => {
    const X = o.x * size, Y = o.y * size, W = o.w * size, H = o.h * size;
    ctx.fillStyle = fill; ctx.fillRect(X, Y, W, H);
    if (stroke) { ctx.strokeStyle = stroke; ctx.strokeRect(X + .5, Y + .5, W - 1, H - 1); }
  };
  function drawObject(ctx, o, size) {
    const X = o.x * size, Y = o.y * size, W = o.w * size, H = o.h * size;
    ctx.fillStyle = 'rgba(30,42,48,.25)'; ctx.fillRect(X + 2, Y + H - 2, W - 2, 3);
    const inner = (color, inset = 2) => { ctx.fillStyle = color; ctx.fillRect(X + inset, Y + inset, W - inset * 2, H - inset * 2); };
    switch (o.type) {
      case 'sofa': inner('#718592'); ctx.fillStyle = '#9eafb7'; ctx.fillRect(X + 2, Y + 2, W - 4, 4); ctx.fillStyle = '#52656e'; ctx.fillRect(X + W / 2 - 1, Y + 5, 2, H - 7); break;
      case 'bed': inner('#829bb3'); ctx.fillStyle = '#e4e8e7'; ctx.fillRect(X + 3, Y + 3, W - 6, 7); ctx.fillStyle = '#5c7893'; ctx.fillRect(X + 3, Y + 10, W - 6, H - 13); break;
      case 'table': inner('#b18760'); ctx.fillStyle = '#d1a779'; ctx.fillRect(X + 2, Y + 2, W - 4, 2); break;
      case 'tv': inner('#27353c'); ctx.fillStyle = '#94c5c5'; ctx.fillRect(X + 3, Y + 3, W - 6, H - 7); ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.fillRect(X + 5, Y + 4, W - 10, 1); break;
      case 'counter': inner('#aeb9ba'); ctx.fillStyle = '#e2e6e5'; ctx.fillRect(X, Y, W, 2); ctx.fillStyle = '#53666a'; ctx.fillRect(X + 3, Y + 6, W - 6, H - 8); break;
      case 'fridge': inner('#d7dede'); ctx.fillStyle = '#8c9ca0'; ctx.fillRect(X + W - 4, Y + 3, 1, H - 6); ctx.fillStyle = '#a8b8ba'; ctx.fillRect(X + 3, Y + 2, 1, H - 5); break;
      case 'wardrobe': inner('#8b989c'); ctx.fillStyle = '#c2cccd'; ctx.fillRect(X + 2, Y + 2, W - 4, 2); ctx.fillStyle = '#54666c'; ctx.fillRect(X + W / 2 - 1, Y + 5, 2, H - 8); break;
      case 'plant': ctx.fillStyle = '#b5825c'; ctx.fillRect(X + 4, Y + H - 7, W - 8, 6); ctx.fillStyle = '#4d875f'; ctx.fillRect(X + 2, Y + 3, W - 4, H - 8); ctx.fillStyle = '#7ab56e'; ctx.fillRect(X + 5, Y + 1, 4, 5); break;
      case 'bath': inner('#e5eceb'); ctx.fillStyle = '#ffffff'; ctx.fillRect(X + 3, Y + 3, W - 6, H - 7); ctx.fillStyle = '#8db8ba'; ctx.fillRect(X + 5, Y + 5, W - 10, H - 11); break;
      case 'sink': inner('#9eb8ba'); ctx.fillStyle = '#eef3f2'; ctx.fillRect(X + 3, Y + 3, W - 6, 6); break;
      case 'toilet': inner('#e6eeee'); ctx.fillStyle = '#a5c1c1'; ctx.fillRect(X + 5, Y + 2, W - 10, H - 5); break;
      default: inner('#89989b');
    }
  }
  function render(data) {
    const canvas = document.createElement('canvas');
    canvas.width = data.width * data.tileSize; canvas.height = data.height * data.tileSize;
    const ctx = canvas.getContext('2d'); ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#d4dcdb'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (const room of data.rooms) for (let y = room.y; y < room.y + room.h; y++) for (let x = room.x; x < room.x + room.w; x++) tile(ctx, x, y, data.tileSize, room);
    for (const wall of data.walls) { rect(ctx, wall, data.tileSize, '#d5dcda', '#8c9b9d'); ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillRect(wall.x * data.tileSize, wall.y * data.tileSize, wall.w * data.tileSize, 2); ctx.fillStyle = 'rgba(65,80,84,.18)'; ctx.fillRect(wall.x * data.tileSize, (wall.y + wall.h) * data.tileSize - 3, wall.w * data.tileSize, 3); }
    for (const door of data.doors || []) { rect(ctx, door, data.tileSize, '#c99b6e', '#886348'); ctx.fillStyle = 'rgba(247,226,193,.65)'; ctx.fillRect(door.x * data.tileSize + 3, door.y * data.tileSize + 3, Math.max(2, door.w * data.tileSize - 6), Math.max(2, door.h * data.tileSize - 6)); }
    for (const win of data.windows || []) { rect(ctx, win, data.tileSize, '#79aeb8', '#dae8e7'); ctx.fillStyle = 'rgba(224,247,247,.62)'; ctx.fillRect(win.x * data.tileSize + 3, win.y * data.tileSize + 3, win.w * data.tileSize - 6, win.h * data.tileSize - 6); ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.fillRect(win.x * data.tileSize + 3, win.y * data.tileSize + 4, win.w * data.tileSize - 6, 1); }
    for (const decoration of data.decorations || []) drawDecoration(ctx, decoration, data.tileSize);
    for (const object of data.objects || []) drawObject(ctx, object, data.tileSize);
    ctx.fillStyle = 'rgba(28,42,46,.07)'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (const light of data.lights || []) {
      if (light.dead) continue;
      const g = ctx.createRadialGradient(light.x * data.tileSize, light.y * data.tileSize, 3, light.x * data.tileSize, light.y * data.tileSize, light.radius * data.tileSize);
      g.addColorStop(0, 'rgba(255,248,215,.38)'); g.addColorStop(1, 'rgba(255,248,215,0)');
      ctx.fillStyle = g; ctx.fillRect((light.x - light.radius) * data.tileSize, (light.y - light.radius) * data.tileSize, light.radius * 2 * data.tileSize, light.radius * 2 * data.tileSize);
      ctx.fillStyle = '#fff4c7'; ctx.fillRect(light.x * data.tileSize - 8, light.y * data.tileSize - 2, 16, 4);
    }
    return canvas;
  }
  function collisions(data) {
    const size = data.tileSize;
    return [...(data.walls || []), ...(data.objects || []).filter(o => o.solid)].map(o => ({ x: o.x * size, y: o.y * size, w: o.w * size, h: o.h * size, kind: o.type ? 'object' : 'wall' }));
  }
  function overlay(ctx, data) {
    const size = data.tileSize;
    for (const c of collisions(data)) { ctx.fillStyle = c.kind === 'object' ? 'rgba(255,160,60,.22)' : 'rgba(255,70,70,.14)'; ctx.fillRect(c.x, c.y, c.w, c.h); }
  }
  return { render, collisions, overlay };
})();
