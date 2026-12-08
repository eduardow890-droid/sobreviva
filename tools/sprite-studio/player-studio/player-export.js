/* Exportação: spritesheet PNG (256x1600), JSON Phaser, atlas JSON, código Phaser, validação de limites. */
ZS.rows = () => { const r = []; ZS.ANIMS.forEach(A => ZS.DIRS.forEach(d => r.push([A, d]))); return r; };
ZS.handPose = (a, d, f) => {
  const animation = ZS.ANIMS.find(x => x.name == a);
  if (!animation) return null;
  const canvas = document.createElement('canvas');
  canvas.width = ZS.W; canvas.height = ZS.H;
  const pose = ZS.drawZombie(canvas.getContext('2d'), ZS.state, a, d, f);
  pose.layer = d === 'up' ? 'back' : 'front';
  pose.visible = !!pose.hand && !['pickup', 'push', 'open'].includes(a);
  return pose;
};
ZS.handsJSON = () => {
  const animations = {};
  ZS.ANIMS.forEach(A => {
    animations[A.name] = {};
    ZS.DIRS.forEach(d => {
      animations[A.name][d] = Array.from({ length: A.frames }, (_, f) => {
        const pose = ZS.handPose(A.name, d, f);
        return {
          hand: pose?.hand || { x: 0, y: 0 },
          angle: Number(pose?.wa) || 0,
          visible: !!pose?.hand && !['pickup', 'push', 'open'].includes(A.name),
          layer: d === 'up' ? 'back' : 'front',
        };
      });
    });
  });
  return { version: 1, frameWidth: ZS.W, frameHeight: ZS.H, animations };
};
ZS.loadItemArt = async () => {
  const response = await fetch('../../../assets/items/itens.json');
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('Falha ao carregar public/assets/items/itens.json');
  const metadata = await response.json();
  const held = await new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Falha ao carregar itens-empunhados.png'));
    image.src = '../../../assets/items/itens-empunhados.png';
  });
  return { metadata, held };
};
ZS.itemArtEntry = itemId => {
  const aliases = { lanterna_apagada: 'lanterna', lanterna_ligada: 'lanterna' };
  const assetId = ZS.ITEM_ART?.metadata?.aliases?.[itemId] || aliases[itemId] || itemId;
  const items = ZS.ITEM_ART?.metadata?.items || ZS.ITEM_ART?.metadata?.itens || ZS.ITEM_ART?.metadata;
  return items?.[itemId] || items?.[assetId] || null;
};
ZS.drawItemPreview = (context, pose, itemId, zoom, direction) => {
  if (!ZS.ITEM_ART || !pose?.visible || !Number.isFinite(pose.wa)) return false;
  const entry = ZS.itemArtEntry(itemId);
  let frame = entry?.held || entry?.empunhado || entry?.sprite || entry?.frame || entry?.position || entry;
  if (!Number.isFinite(Number(frame?.x))) {
    const variant = itemId === 'lanterna_ligada' ? 'ligada' : 'apagada';
    frame = frame?.[variant] || frame?.ligada || frame?.apagada;
  }
  if (!frame || ![Number(frame.x), Number(frame.y), Number(frame.w ?? frame.width), Number(frame.h ?? frame.height)].every(Number.isFinite)) return false;
  const width = Number(frame.w ?? frame.width);
  const height = Number(frame.h ?? frame.height);
  const length = Number(frame.length ?? frame.comprimento ?? entry.length ?? entry.comprimento);
  const imageScale = length > 0 ? length / width : 1;
  const drawWidth = width * imageScale * zoom;
  const drawHeight = height * imageScale * zoom;
  const grip = frame.grip || frame.empunhadura || entry.grip || entry.empunhadura || { x: 0, y: height / 2 };
  const gripX = Number(grip.x) * imageScale * zoom;
  const gripY = Number(grip.y) * imageScale * zoom;
  if (![gripX, gripY, drawWidth, drawHeight].every(Number.isFinite)) return false;
  const mirrored = direction === 'left';
  const renderAngle = direction === 'left' ? -pose.wa
    : direction === 'down' ? pose.wa + 90
      : direction === 'up' ? pose.wa - 90 : pose.wa;
  context.save();
  context.translate(pose.hand.x * zoom, pose.hand.y * zoom);
  context.rotate(renderAngle * Math.PI / 180);
  context.scale(mirrored ? -1 : 1, 1);
  if (direction === 'up' || direction === 'down') context.scale(0.35, 1);
  context.imageSmoothingEnabled = false;
  context.drawImage(
    ZS.ITEM_ART.held,
    Number(frame.x), Number(frame.y), width, height,
    mirrored ? gripX - drawWidth : -gripX, -gripY, drawWidth, drawHeight,
  );
  context.restore();
  return true;
};
ZS.sheet = () => {
  const c = document.createElement('canvas'); c.width = ZS.W * ZS.COLS; c.height = ZS.H * ZS.ANIMS.length * 4; const g = c.getContext('2d');
  ZS.rows().forEach(([A, d], row) => { for (let f = 0; f < A.frames; f++) g.drawImage(ZS.spriteFrame(ZS.state, A.name, d, f, ZS.edits), f * ZS.W, row * ZS.H); });
  return c;
};
ZS.phaserJSON = () => {
  const animations = {};
  ZS.rows().forEach(([A, d], row) => { animations[`player-${A.name}-${d}`] = { start: row * ZS.COLS, end: row * ZS.COLS + A.frames - 1, frameRate: A.rate, repeat: A.loop ? -1 : 0 }; });
  return { meta: { image:'player.png', frameWidth:ZS.W, frameHeight:ZS.H, columns:ZS.COLS, rows:ZS.ANIMS.length*4, totalFrames:ZS.ANIMS.length*4*ZS.COLS }, animations };
};
ZS.atlasJSON = () => {
  const frames = {};
  ZS.rows().forEach(([A, d], row) => { for (let f = 0; f < A.frames; f++) frames[`player-${A.name}-${d}-${f}`] = { frame:{ x:f*ZS.W, y:row*ZS.H, w:ZS.W, h:ZS.H }, sourceSize:{ w:ZS.W, h:ZS.H }, spriteSourceSize:{ x:0, y:0, w:ZS.W, h:ZS.H } }; });
  return { frames, meta: { image:'player.png', size:{ w:ZS.W*ZS.COLS, h:ZS.H*ZS.ANIMS.length*4 }, scale:'1' } };
};
ZS.phaserCode = () => `// Phaser 3
const PLAYER_ANIMS = ${JSON.stringify(ZS.phaserJSON().animations)};

preload() {
  this.load.spritesheet('player', 'player.png', { frameWidth: 32, frameHeight: 40 });
}

create() {
  for (const [key, a] of Object.entries(PLAYER_ANIMS)) {
    this.anims.create({ key, frames: this.anims.generateFrameNumbers('player', { start: a.start, end: a.end }), frameRate: a.frameRate, repeat: a.repeat });
  }
  const player = this.add.sprite(100, 100, 'player');
  player.anims.play('player-walk-down');
}`;
ZS.download = (name, data) => { const a = document.createElement('a'); a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data])); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
// Retorna a lista de frames com pixels nas bordas do canvas (corpo fora do limite) ou vazios.
ZS.check = () => {
  const bad = [];
  ZS.rows().forEach(([A, d]) => { for (let f = 0; f < A.frames; f++) {
    const D = ZS.spriteFrame(ZS.state, A.name, d, f).getContext('2d').getImageData(0, 0, ZS.W, ZS.H).data; let any = 0, edge = 0;
    for (let y = 0; y < ZS.H; y++) for (let x = 0; x < ZS.W; x++) if (D[(y*ZS.W+x)*4+3]) { any = 1; if (x == 0 || y == 0 || x == ZS.W-1 || y == ZS.H-1) edge = 1; }
    if (!any || edge) bad.push(`${ZS.key(A.name, d, f)} ${any ? 'toca a borda' : 'vazio'}`);
  } });
  return bad;
};
