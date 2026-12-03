/* Estado do personagem jogador: animações, campos, presets e persistência. */
window.ZS = window.ZS || {};
ZS.W = 32; ZS.H = 40; ZS.COLS = 8;
ZS.ANIMS = [['idle','Parado',4,6,1],['walk','Andar',6,10,1],['run','Correr',6,14,1],['crouch','Agachar',4,6,0],['attack','Bater',6,14,0],['pickup','Pegar',5,8,0],['push','Empurrar',6,8,1],['open','Abrir',5,8,0]]
  .map(([name, label, frames, rate, loop]) => ({ name, label, frames, rate, loop }));
ZS.DIRS = ['down','up','left','right'];
ZS.DEFAULT = { skin:'#d5a67e', eyes:'#1c1c24', hair:'#2b211a', hs:0, ss:2, shirt:'#4a6a8a', inner:'#d8dee9', pants:'#2f3a4d', shoes:'#1b1d22', body:1, pack:1, bag:'#6a4a2e', weapon:1 };
ZS.PRESETS = { sobrevivente: {}, forte: { body:2, shirt:'#6b3a2a', weapon:3, hs:2 }, magro: { body:0, ss:1, shirt:'#3d5a3d', weapon:2, hs:1 } };
ZS.FIELDS = [
  ['skin','color','Pele'],['eyes','color','Olhos'],['hair','color','Cor do cabelo'],['hs','sel','Estilo do cabelo',['Curto','Longo','Careca','Boné','Desgrenhado']],
  ['ss','sel','Roupa',['Camisa com colarinho','Jaqueta','Camiseta']],['shirt','color','Camisa'],['inner','color','Camisa interna'],['pants','color','Calça'],['shoes','color','Sapatos'],
  ['body','sel','Tipo físico',['Magro','Normal','Forte']],['pack','sel','Mochila',['Sem mochila','Com mochila']],['bag','color','Cor da mochila'],
  ['weapon','sel','Arma na mão',['Nenhuma','Taco de beisebol','Faca','Barra de ferro','Frigideira']]
];
ZS.state = Object.assign({}, ZS.DEFAULT);
ZS.edits = {};
ZS.key = (a, d, f) => `${a}/${d}/${f}`;
ZS.save = () => { try { localStorage.setItem('ps.char', JSON.stringify(ZS.state)); localStorage.setItem('ps.edits', JSON.stringify(ZS.edits)); } catch (e) {} };
ZS.load = () => { try { Object.assign(ZS.state, JSON.parse(localStorage.getItem('ps.char') || '{}')); ZS.edits = JSON.parse(localStorage.getItem('ps.edits') || '{}'); } catch (e) {} };
ZS.reset = () => { ZS.state = Object.assign({}, ZS.DEFAULT); ZS.save(); };
ZS.preset = n => { ZS.state = Object.assign({}, ZS.DEFAULT, ZS.PRESETS[n]); ZS.save(); };
ZS.random = () => {
  const R = a => a[Math.random() * a.length | 0];
  Object.assign(ZS.state, { skin: R(['#f1c9a5','#d5a67e','#c68863','#8d5a3b','#5e3a26']), hair: R(['#2b211a','#5a361d','#c8a24a','#888888','#141414','#962d1b']), hs: R([0,1,2,3,4]), ss: R([0,1,2]),
    shirt: R(['#4a6a8a','#8a3a3a','#4a7a52','#8a7a3a','#5a5f6a','#6a4a8a']), inner: R(['#d8dee9','#7a2e2e','#2b3a4a']), pants: R(['#2f3a4d','#3d3124','#1d1f24','#4a4f3a']),
    shoes: R(['#1b1d22','#36271e','#cfd4dc']), body: R([0,1,2]), pack: R([0,1]), bag: R(['#6a4a2e','#3a4a3a','#7a2e2e','#2e3a6a']), weapon: R([0,1,2,3,4]) });
  ZS.save();
};
