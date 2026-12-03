/* Editor de pixels: pincel, borracha, conta-gotas, grade, desfazer/refazer, resetar frame. */
ZS.makeEditor = (cv, getKey, onChange) => {
  const E = { tool:'brush', color:'#ff0000', grid:true, Z:10, undo:[], redo:[], frame:null, onPick:null };
  const snap = () => JSON.stringify(ZS.edits);
  E.show = f => {
    E.frame = f; cv.width = ZS.W * E.Z; cv.height = ZS.H * E.Z;
    const g = cv.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(f, 0, 0, cv.width, cv.height);
    if (E.grid) { g.strokeStyle = 'rgba(255,255,255,.08)'; g.beginPath();
      for (let x = 0; x <= ZS.W; x++) { g.moveTo(x*E.Z+.5, 0); g.lineTo(x*E.Z+.5, cv.height); }
      for (let y = 0; y <= ZS.H; y++) { g.moveTo(0, y*E.Z+.5); g.lineTo(cv.width, y*E.Z+.5); }
      g.stroke(); }
  };
  const px = e => { const r = cv.getBoundingClientRect(); return [Math.floor((e.clientX-r.left)*ZS.W/r.width), Math.floor((e.clientY-r.top)*ZS.H/r.height)]; };
  let down = 0;
  const paint = e => {
    const [x, y] = px(e); if (x < 0 || y < 0 || x >= ZS.W || y >= ZS.H) return;
    if (E.tool == 'picker') { const d = E.frame.getContext('2d').getImageData(x, y, 1, 1).data;
      if (d[3]) { E.color = '#' + [d[0], d[1], d[2]].map(v => v.toString(16).padStart(2, '0')).join(''); E.onPick && E.onPick(E.color); } return; }
    const k = ZS.key(...getKey()); (ZS.edits[k] = ZS.edits[k] || {})[x + ',' + y] = E.tool == 'eraser' ? '' : E.color; onChange();
  };
  cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); down = 1; if (E.tool != 'picker') { E.undo.push(snap()); E.redo = []; } paint(e); };
  cv.onpointermove = e => { if (down) paint(e); };
  cv.onpointerup = () => { down = 0; };
  E.doUndo = () => { if (!E.undo.length) return; E.redo.push(snap()); ZS.edits = JSON.parse(E.undo.pop()); onChange(); };
  E.doRedo = () => { if (!E.redo.length) return; E.undo.push(snap()); ZS.edits = JSON.parse(E.redo.pop()); onChange(); };
  E.resetFrame = () => { E.undo.push(snap()); E.redo = []; delete ZS.edits[ZS.key(...getKey())]; onChange(); };
  document.addEventListener('keydown', e => { if (!(e.ctrlKey || e.metaKey)) return; if (e.key == 'z') { e.preventDefault(); E.doUndo(); } if (e.key == 'y') { e.preventDefault(); E.doRedo(); } });
  return E;
};
