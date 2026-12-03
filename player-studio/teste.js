/* Oficina avançada: mesmo renderer/modelo, mais atlas, validação e controle das edições. */
(() => {
  const $ = q => document.querySelector(q);
  const s = ZS.mountStudio({ onRefresh: () => { const n = $('#edit-count'); if (n) n.textContent = `${Object.keys(ZS.edits).length} frame(s) editado(s)`; } });
  const bar = $('#adv');
  bar.innerHTML = '<button id="btn-atlas">⬇ Atlas JSON</button><button id="btn-check">✔ Validar frames</button><button id="btn-clear-edits">Limpar todas as edições</button><span id="edit-count" class="hint"></span>';
  $('#btn-atlas').onclick = () => ZS.download('player-atlas.json', JSON.stringify(ZS.atlasJSON(), null, 2));
  $('#btn-check').onclick = () => { const b = ZS.check(); alert(b.length ? `${b.length} problema(s):\n` + b.slice(0, 20).join('\n') : 'OK: todos os frames dentro de 32×40, nenhum vazio.'); };
  $('#btn-clear-edits').onclick = () => { if (confirm('Apagar as edições de todos os frames?')) { ZS.edits = {}; ZS.save(); s.refresh(); } };
  s.refresh();
})();
