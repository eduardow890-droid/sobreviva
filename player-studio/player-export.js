/* Exportação: spritesheet PNG (256x1600), JSON Phaser, atlas JSON, código Phaser, validação de limites. */
ZS.rows = () => { const r = []; ZS.ANIMS.forEach(A => ZS.DIRS.forEach(d => r.push([A, d]))); return r; };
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
