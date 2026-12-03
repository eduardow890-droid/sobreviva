/* Renderer procedural 32x40: getPose, drawZombie, spriteFrame (contorno, sombra, edições). Sem imagens externas. */
(function () {
  const BT = [[8,3,2],[10,4,3],[14,5,4]]; // largura do tronco, da perna, do braço
  const rgb = c => [1,3,5].map(i => parseInt(c.slice(i, i + 2), 16));
  const hex = v => '#' + v.map(x => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('');
  const dk = (c, a) => hex(rgb(c).map(x => x + a));
  const mix = (a, b, t) => hex(rgb(a).map((x, i) => x + (rgb(b)[i] - x) * t));
  const mk = () => { const k = document.createElement('canvas'); k.width = ZS.W; k.height = ZS.H; return k; };
  ZS.rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

  ZS.getPose = (a, f, n) => {
    const s = Math.sin(f / n * Math.PI * 2), r = Math.round, u = Math.max(0, s), w = Math.max(0, -s);
    const P = { dy:0, hy:0, hx:0, tx:0, al:[0,0], ar:[0,0], ll:0, lr:0, lie:0, mouth:0, flash:0, wa:null, item:0 };
    switch (a) {
      case 'idle': P.dy = [0,1,1,0][f]; P.al = [0,P.dy]; P.ar = [0,P.dy]; P.wa = -65; break;
      case 'walk': P.ll = r(u*3); P.lr = r(w*3); P.al = [r(-s*3), r(-s*2)]; P.ar = [r(s*3), r(s*2)]; P.dy = Math.abs(s) > .8 ? 0 : 1; P.wa = -65 + r(s*8); break;
      case 'run': P.ll = r(u*5); P.lr = r(w*5); P.al = [r(-s*4), r(-s*4)]; P.ar = [r(s*4), r(s*4)]; P.dy = r(Math.abs(s)*2); P.tx = 1; P.wa = -50 + r(s*10); break;
      case 'crouch': P.dy = [2,5,7,7][f]; P.al = [1,-1]; P.ar = [1,-1]; P.hy = 1; P.wa = -40; break;
      case 'attack': { const T = [[-2,-6],[-4,-9],[4,-3],[6,2],[3,1],[0,0]][f]; P.al = T.slice(); P.ar = T.slice(); P.wa = [-100,-150,-30,45,20,-65][f]; P.tx = [0,-2,2,4,2,0][f]; P.dy = [0,0,1,2,1,0][f]; break; }
      case 'pickup': P.dy = [0,3,6,6,2][f]; P.hy = [0,1,2,2,0][f]; P.al = [[0,0],[2,0],[4,1],[4,1],[1,-3]][f]; P.ar = [0,0]; P.item = f >= 3 ? 1 : 0; P.tx = [0,1,2,2,0][f]; break;
      case 'push': P.ll = r(u*2); P.lr = r(w*2); P.dy = 1; P.tx = 2; P.al = [8, -8 + r(s)]; P.ar = [8, -7 - r(s)]; break;
      case 'open': { const T = [[2,-3],[7,-6],[7,-6],[4,-3],[0,0]][f]; P.al = T.slice(); P.ar = [Math.max(0, T[0]-2), T[1]+1]; P.tx = [0,1,1,-1,0][f]; break; }
    }
    return P;
  };

  // Desenha o corpo "em pé" (v: 0 frente, 1 costas, 2 lado, virado para a direita)
  function body(g, c, P, v) {
    const [tw, lw, aw] = BT[c.body] || BT[1], sd = v == 2, rnd = ZS.rng(c.seed);
    const p = (x, y, w, h, k) => { g.fillStyle = k; g.fillRect(Math.round(x), Math.round(y), w, h); };
    const cx = 16 + (sd ? P.tx : 0), ty = 15 + P.dy, ly = 27 + P.dy, hh = 34 - ly, tx0 = cx - (tw >> 1);
    const sk = c.skin, skd = dk(sk, -28), pt = c.pants, sl = c.shirt, sld = dk(sl, -22), sll = dk(sl, 16), H = c.hair;
    // pernas
    if (!sd) { p(cx-lw-1, ly, lw, hh-P.ll, pt); p(cx+1, ly, lw, hh-P.lr, pt); p(cx-lw-1, 34-P.ll, lw, 2, c.shoes); p(cx+1, 34-P.lr, lw, 2, c.shoes); }
    else { const o = P.ll - P.lr, lx = cx - (lw >> 1);
      p(lx-o, ly, lw, hh-P.ll, dk(pt,-16)); p(lx-o, 34-P.ll, lw+1, 2, c.shoes);
      p(lx+o, ly, lw, hh-P.lr, pt); p(lx+o, 34-P.lr, lw+1, 2, c.shoes); }
    const arm = (sx, sy, hd, col, short) => { const hx = sx + (sd ? hd[0] : 0), hy = sy + 10 + hd[1], n = Math.max(Math.abs(hx-sx), Math.abs(hy-sy), 1);
      for (let i = 0; i <= n; i++) p(sx + (hx-sx)*i/n, sy + (hy-sy)*i/n, aw, aw, (short ? i < 3 : i < n-2) ? col : sk); return [hx, hy]; };
    const short = c.ss == 2; let hand = null;
    if (sd) arm(cx - (aw >> 1) - 1, ty + 1, P.ar, sld, short);
    if (c.pack && sd) p(tx0 - 3, ty + 1, 4, 9, c.bag);
    // tronco e roupa
    p(tx0, ty, tw, 12, sl); p(tx0, ty, 1, 12, sll); p(tx0+tw-1, ty, 1, 12, sld); p(tx0, ty+11, tw, 1, sld);
    if (v == 0) {
      if (c.ss == 0) { p(cx-2, ty, 4, 1, '#e6ecf2'); p(cx-1, ty, 2, 6, c.inner); p(tx0+tw-4, ty+5, 2, 2, c.badge); }
      else if (c.ss == 1) { p(cx-1, ty, 2, 12, c.inner); p(cx-2, ty, 1, 12, sld); p(cx+1, ty, 1, 12, sld); }
      else p(cx-2, ty, 4, 2, sld);
    } else if (sd && c.ss == 0) { p(cx, ty, 2, 8, c.inner); p(cx+1, ty+5, 2, 2, c.badge); }
    if (c.pack && v == 1) { p(tx0+1, ty+1, tw-2, 9, c.bag); p(tx0+1, ty+9, tw-2, 1, dk(c.bag, -30)); }
    if (c.pack && v == 0) { p(tx0+1, ty, 1, 7, c.bag); p(tx0+tw-2, ty, 1, 7, c.bag); }
    // braços
    if (!sd) { arm(cx - (tw >> 1) - aw, ty + 1, P.al, sl, short); hand = arm(cx + (tw >> 1), ty + 1, P.ar, sl, short); }
    else hand = arm(cx - (aw >> 1), ty + 1, P.al, sl, short);
    // cabeça
    const hw = sd ? 9 : 10, hx = (sd ? cx - 4 : cx - 5) + P.hx, hy = 6 + P.dy + P.hy;
    p(hx, hy, hw, 9, sk); p(hx, hy+8, hw, 1, skd);
    const m = 1 + P.mouth;
    if (v == 0) { p(hx+2, hy+4, 2, 2, c.eyes); p(hx+hw-4, hy+4, 2, 2, c.eyes); p(hx+3, hy+6, hw-6, m, '#2a0d0d'); }
    else if (sd) { p(hx+hw-3, hy+4, 2, 2, c.eyes); p(hx+hw-4, hy+6, 3, m, '#2a0d0d'); }
    const hs = c.hs;
    if (hs == 0) { p(hx, hy-1, hw, 3, H); if (v == 1) p(hx, hy-1, hw, 8, H); else if (sd) p(hx, hy+2, 3, 4, H); else { p(hx, hy+2, 1, 2, H); p(hx+hw-1, hy+2, 1, 2, H); } }
    if (hs == 1) { p(hx-1, hy-1, hw+2, 3, H); if (v == 1) p(hx-1, hy-1, hw+2, 13, H); else if (sd) p(hx-1, hy+2, 4, 10, H); else { p(hx-1, hy+2, 2, 10, H); p(hx+hw-1, hy+2, 2, 10, H); } }
    if (hs == 3) { p(hx, hy-2, hw, v == 1 ? 6 : 4, H); if (v == 0) p(hx-1, hy+2, hw+2, 1, dk(H,-25)); else if (sd) p(hx+hw-1, hy+2, 4, 1, dk(H,-25)); }
    if (hs == 4) { p(hx, hy-1, hw, v == 1 ? 8 : 3, H); for (let i = 0; i < 5; i++) p(hx + (rnd() * hw | 0), hy - 2, 1, 2, H); }
    const WP = [null, { len:14, hl:4, gw:2, hw:3, gc:'#3a2a20', c:'#b98a52' }, { len:7, hl:2, gw:1, hw:2, gc:'#2a2a2a', c:'#dfe5ea' }, { len:14, hl:3, gw:2, hw:2, gc:'#333', c:'#8a929c' }, { len:10, hl:5, gw:2, hw:4, gc:'#2a2a2a', c:'#444b52' }];
    if (hand && P.wa != null && c.weapon > 0) { const W = WP[c.weapon], an = P.wa * Math.PI / 180, k = sd ? 1 : .35;
      for (let i = 0; i < W.len; i++) { const q = i < W.hl; p(hand[0] + (aw >> 1) + Math.cos(an) * i * k, hand[1] + 1 + Math.sin(an) * i, q ? W.gw : W.hw, q ? W.gw : W.hw, q ? W.gc : W.c); } }
    if (hand && P.item) p(hand[0], hand[1] - 2, 3, 3, '#c9a24a');
    if (P.flash) { g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(255,60,60,.45)'; g.fillRect(0, 0, ZS.W, ZS.H); g.globalCompositeOperation = 'source-over'; }
  }

  // Compõe pose (em pé ou deitado) em g, sem contorno, sem sombra e sem espelhar.
  ZS.drawZombie = (g, c, a, d, f) => {
    const A = ZS.ANIMS.find(x => x.name == a), P = ZS.getPose(a, f, A.frames), v = d == 'down' ? 0 : d == 'up' ? 1 : 2;
    const t = mk(); body(t.getContext('2d'), c, P, v);
    if (P.lie) { const b = BT[c.body] || BT[1]; g.save(); g.translate(1, 36 - ((b[0] >> 1) + b[2])); g.rotate(Math.PI / 2); g.drawImage(t, -16, -36); g.restore(); }
    else g.drawImage(t, 0, 0);
    return P;
  };

  ZS.spriteFrame = (c, a, d, f, edits) => {
    const b = mk(), P = ZS.drawZombie(b.getContext('2d'), c, a, d, f), bt = BT[c.body] || BT[1];
    const o = mk(), og = o.getContext('2d');
    [[-1,0],[1,0],[0,-1],[0,1]].forEach(([x, y]) => og.drawImage(b, x, y));
    og.globalCompositeOperation = 'source-in'; og.fillStyle = '#10131a'; og.fillRect(0, 0, ZS.W, ZS.H);
    og.globalCompositeOperation = 'source-over'; og.drawImage(b, 0, 0);
    let out = mk(), g = out.getContext('2d');
    g.fillStyle = 'rgba(0,0,0,.32)';
    if (P.lie) g.fillRect(2, 36, 28, 2); else { const w = bt[0] + bt[2] * 2 + 4; g.fillRect(16 - (w >> 1) + (d == 'left' || d == 'right' ? P.tx : 0), 36, w, 2); }
    g.drawImage(o, 0, 0);
    if (d == 'left') { const m = mk(), q = m.getContext('2d'); q.translate(ZS.W, 0); q.scale(-1, 1); q.drawImage(out, 0, 0); out = m; g = q; g.setTransform(1,0,0,1,0,0); }
    const e = edits && edits[ZS.key(a, d, f)], q = out.getContext('2d');
    if (e) for (const k in e) { const [x, y] = k.split(',').map(Number); if (e[k]) { q.fillStyle = e[k]; q.fillRect(x, y, 1, 1); } else q.clearRect(x, y, 1, 1); }
    return out;
  };
})();
