/* Interface compartilhada (index e teste). Uso: ZS.mountStudio({ onRefresh }) */
ZS.mountStudio = (opt = {}) => {
  const $ = s => document.querySelector(s);
  ZS.load();
  const cur = { a:'idle', d:'down', f:0, play:true, fps:6, z:6 }, A = () => ZS.ANIMS.find(x => x.name == cur.a);
  ZS.ITEM_ART = null;
  $('#sel-anim').innerHTML = ZS.ANIMS.map(a => `<option value="${a.name}">${a.label}</option>`).join('');
  const box = $('#custom-controls');
  box.innerHTML = `<div class="row"><label>Preset</label><select id="sel-preset">${Object.keys(ZS.PRESETS).map(k => `<option>${k}</option>`).join('')}</select><button id="btn-preset">Aplicar</button></div>` +
    ZS.FIELDS.map(([k, t, l, o]) => `<div class="row"><label>${l}</label>` + (t == 'sel' ? `<select data-k="${k}">${o.map((x, i) => `<option value="${i}">${x}</option>`).join('')}</select>` : t == 'range' ? `<input type="range" data-k="${k}" min="0" max="${o}">` : `<input type="${t == 'num' ? 'number' : 'color'}" data-k="${k}">`) + '</div>').join('');
  const sync = () => box.querySelectorAll('[data-k]').forEach(e => e.value = ZS.state[e.dataset.k]);
  const ed = ZS.makeEditor($('#editor'), () => [cur.a, cur.d, cur.f], () => { ZS.save(); refresh(); });
  ed.onPick = c => $('#pick-color').value = c;
  const play = () => { $('#btn-play').textContent = cur.play ? '⏸ Pausar' : '▶ Reproduzir'; $('#btn-play').className = cur.play ? 'on' : ''; };
  function refresh(light) {
    const f = ZS.spriteFrame(ZS.state, cur.a, cur.d, cur.f, ZS.edits), pv = $('#preview');
    pv.width = ZS.W * cur.z; pv.height = ZS.H * cur.z;
    const g = pv.getContext('2d'); g.imageSmoothingEnabled = false;
    const showItem = $('#chk-show-item')?.checked;
    const pose = showItem ? ZS.handPose(cur.a, cur.d, cur.f) : null;
    const itemId = $('#sel-preview-item')?.value || 'taco';
    const drawPreviewItem = () => showItem && ZS.drawItemPreview(g, pose, itemId, cur.z, cur.d);
    if (pose?.layer === 'back') drawPreviewItem();
    g.drawImage(f, 0, 0, pv.width, pv.height);
    if (pose?.layer !== 'back') drawPreviewItem();
    const artStatus = $('#item-art-status');
    if (artStatus) artStatus.textContent = showItem && !ZS.ITEM_ART
      ? 'Adicione public/assets/items/itens.json e itens-empunhados.png para pré-visualizar.'
      : '';
    ed.show(f); $('#frame-info').textContent = `${cur.f + 1} / ${A().frames}`;
    const st = $('#frames-strip');
    if (light === true && st.children.length == A().frames) [...st.children].forEach((c, i) => c.className = i == cur.f ? 'active' : '');
    else { st.innerHTML = ''; for (let i = 0; i < A().frames; i++) { const c = ZS.spriteFrame(ZS.state, cur.a, cur.d, i, ZS.edits); c.style.width = '64px'; c.className = i == cur.f ? 'active' : ''; c.onclick = () => { cur.f = i; refresh(); }; st.appendChild(c); }
      $('#phaser-code').textContent = ZS.phaserCode(); }
    opt.onRefresh && opt.onRefresh(cur);
  }
  let timer; const restart = () => { clearInterval(timer); timer = setInterval(() => { if (cur.play) { cur.f = (cur.f + 1) % A().frames; refresh(true); } }, 1000 / cur.fps); };
  box.oninput = e => { const k = e.target.dataset.k; if (!k) return; ZS.state[k] = e.target.type == 'color' ? e.target.value : +e.target.value; ZS.save(); refresh(); };
  box.onclick = e => { if (e.target.id == 'btn-preset') { ZS.preset($('#sel-preset').value); sync(); refresh(); } };
  $('#sel-anim').onchange = e => { cur.a = e.target.value; cur.f = 0; cur.fps = A().rate; $('#rng-fps').value = cur.fps; $('#fps-val').textContent = cur.fps; restart(); refresh(); };
  $('#sel-dir').onchange = e => { cur.d = e.target.value; refresh(); };
  $('#btn-play').onclick = () => { cur.play = !cur.play; play(); };
  const step = n => { cur.play = false; play(); cur.f = (cur.f + n + A().frames) % A().frames; refresh(true); };
  $('#btn-prev').onclick = () => step(-1); $('#btn-next').onclick = () => step(1);
  $('#rng-fps').oninput = e => { cur.fps = +e.target.value; $('#fps-val').textContent = cur.fps; restart(); };
  $('#rng-zoom').oninput = e => { cur.z = +e.target.value; $('#zoom-val').textContent = cur.z + '×'; refresh(true); };
  document.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => { ed.tool = b.dataset.tool; document.querySelectorAll('[data-tool]').forEach(x => x.className = x == b ? 'on' : ''); });
  $('#pick-color').oninput = e => ed.color = e.target.value;
  $('#chk-grid').onchange = e => { ed.grid = e.target.checked; refresh(true); };
  $('#chk-show-item')?.addEventListener('change', () => refresh());
  $('#sel-preview-item')?.addEventListener('change', () => refresh());
  $('#btn-undo').onclick = ed.doUndo; $('#btn-redo').onclick = ed.doRedo; $('#btn-reset-frame').onclick = ed.resetFrame;
  $('#btn-random').onclick = () => { ZS.random(); sync(); refresh(); };
  $('#btn-reset').onclick = () => { ZS.reset(); sync(); refresh(); };
  $('#btn-export-png').onclick = () => ZS.sheet().toBlob(b => ZS.download('player.png', b));
  $('#btn-export-json').onclick = () => ZS.download('player.json', JSON.stringify(ZS.phaserJSON(), null, 2));
  $('#btn-export-hands')?.addEventListener('click', () =>
    ZS.download('player-hands.json', JSON.stringify(ZS.handsJSON(), null, 2)));
  $('#btn-use-in-game').onclick = () => {
    const status = $('#apply-status');
    try {
      const spriteData = ZS.sheet().toDataURL('image/png');
      localStorage.setItem('sobreviva.orion.playerAppearance', JSON.stringify({
        version: 1,
        spriteData,
        profile: { ...ZS.state, weapon: 0 },
        handData: ZS.handsJSON(),
        returnToMenu: true,
        requestId: Date.now(),
      }));
      if (window.opener && !window.opener.closed) {
        status.textContent = 'Visual aplicado. Voltando ao menu do jogo…';
        window.opener.focus();
        window.close();
      } else {
        status.textContent = 'Visual aplicado. Abrindo o menu do Sobreviva…';
        window.location.assign(new URL('../../../index.html?menu=1', location.href));
      }
    } catch (error) {
      console.error('Não foi possível aplicar o visual no jogo.', error);
      status.textContent = 'Não foi possível salvar o visual neste navegador.';
    }
  };
  $('#btn-copy-code').onclick = () => navigator.clipboard && navigator.clipboard.writeText(ZS.phaserCode());
  $('#btn-download-code').onclick = () => ZS.download('player-phaser.js', ZS.phaserCode());
  ZS.loadItemArt().then(art => {
    ZS.ITEM_ART = art;
    if (art) refresh();
  }).catch(error => {
    console.error('Não foi possível carregar a arte dos itens para a pré-visualização.', error);
    const status = $('#item-art-status');
    if (status) status.textContent = 'Falha ao carregar os arquivos de arte dos itens.';
  });
  $('#fps-val').textContent = cur.fps; $('#rng-fps').value = cur.fps;
  sync(); play(); restart(); refresh();
  return { cur, refresh, sync };
};
if (document.body.dataset.page == 'index') ZS.mountStudio();
