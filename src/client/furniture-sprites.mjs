/* Carrega o atlas moveis.png e transforma o fundo branco em transparência. */
export const FurnitureAtlas = {
  async load(metaUrl = 'assets/moveis.json') {
    const meta = await fetch(metaUrl).then(response => {
      if (!response.ok) throw new Error(`Não foi possível carregar ${metaUrl}`);
      return response.json();
    });
    const image = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`Não foi possível carregar ${meta.image}`));
      img.src = new URL(meta.image, new URL(metaUrl, document.baseURI)).href;
    });
    const sprites = {};
    for (const [id, item] of Object.entries(meta.items)) {
      const canvas = document.createElement('canvas');
      canvas.width = item.w; canvas.height = item.h;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(image, item.x, item.y, item.w, item.h, 0, 0, item.w, item.h);
      const pixels = ctx.getImageData(0, 0, item.w, item.h);
      const nearWhite = (x, y) => {
        const i = (y * item.w + x) * 4;
        return pixels.data[i] > 247 && pixels.data[i + 1] > 247 && pixels.data[i + 2] > 247;
      };
      const seen = new Uint8Array(item.w * item.h), queue = [];
      for (let x = 0; x < item.w; x++) { queue.push([x, 0], [x, item.h - 1]); }
      for (let y = 0; y < item.h; y++) { queue.push([0, y], [item.w - 1, y]); }
      while (queue.length) {
        const [x, y] = queue.pop();
        if (x < 0 || y < 0 || x >= item.w || y >= item.h) continue;
        const index = y * item.w + x;
        if (seen[index] || !nearWhite(x, y)) continue;
        seen[index] = 1;
        pixels.data[index * 4 + 3] = 0;
        queue.push([x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]);
      }
      ctx.putImageData(pixels, 0, 0);
      let minX = item.w, minY = item.h, maxX = -1, maxY = -1;
      for (let y = 0; y < item.h; y++) for (let x = 0; x < item.w; x++) {
        if (pixels.data[(y * item.w + x) * 4 + 3] > 0) {
          minX = Math.min(minX, x); minY = Math.min(minY, y);
          maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
        }
      }
      const trimmed = document.createElement('canvas');
      if (maxX >= 0) {
        trimmed.width = maxX - minX + 1; trimmed.height = maxY - minY + 1;
        trimmed.getContext('2d').drawImage(canvas, minX, minY, trimmed.width, trimmed.height, 0, 0, trimmed.width, trimmed.height);
      } else {
        trimmed.width = 1; trimmed.height = 1;
      }
      sprites[id] = { ...item, image: trimmed };
    }
    return { meta, image, sprites };
  },
  draw(ctx, sprite, object) {
    if (!sprite?.image) return;
    const sx = object.w / sprite.image.width;
    const sy = object.h / sprite.image.height;
    const scale = Math.min(sx, sy) * (object.scale || 1);
    const width = Math.round(sprite.image.width * scale);
    const height = Math.round(sprite.image.height * scale);
    const x = object.x + object.w / 2;
    const y = object.y + object.h / 2;
    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.rotate((object.rotation || 0) * Math.PI / 180);
    ctx.drawImage(sprite.image, 0, 0, sprite.image.width, sprite.image.height, -width / 2, -height / 2, width, height);
    ctx.restore();
  },
};
