/* Estado do personagem, presets, valores padrão e persistência (localStorage). */
window.ZS = window.ZS || {};
ZS.W = 32; ZS.H = 40; ZS.COLS = 8;
ZS.ANIMS = [['idle',4,6,1],['walk',6,10,1],['run',6,14,1],['attack',5,12,0],['scream',4,6,1],['crouch',4,6,1],['crawl',6,8,1],['hit',3,10,0],['death',7,8,0],['dead',1,1,0]]
  .map(([name, frames, rate, loop]) => ({ name, frames, rate, loop }));
ZS.DIRS = ['down','up','left','right'];
ZS.DEFAULT = { skin:'#9bb08a', eyes:'#d8e84a', hair:'#2b211a', hs:0, ss:0, shirt:'#3f4c5c', inner:'#42594a', pants:'#252d36', shoes:'#181c22', badge:'#9ec4c5', body:1, decay:40, wounds:2, tears:2, seed:1 };
ZS.PRESETS = {
  comum: {},
  rastejante: { body:0, skin:'#829679', eyes:'#d4e34b', shirt:'#38493d', decay:68, wounds:3, tears:4, hs:4 },
  mutante: { body:2, skin:'#849c78', eyes:'#f0bf45', shirt:'#5c2f2f', pants:'#352a36', decay:78, wounds:5, tears:4, hs:2 },
  adormecido: { body:1, skin:'#a8b59a', eyes:'#c2d0b6', shirt:'#59636b', decay:24, wounds:1, tears:1, hs:0 },
};
ZS.FIELDS = [
  ['skin','color','Pele'],['eyes','color','Olhos'],['hair','color','Cor do cabelo'],
  ['hs','sel','Estilo do cabelo',['Curto','Longo','Careca','Boné','Desgrenhado']],
  ['ss','sel','Roupa',['Uniforme','Jaqueta','Camiseta']],
  ['shirt','color','Camisa'],['inner','color','Camisa interna'],['pants','color','Calça'],['shoes','color','Sapatos'],['badge','color','Crachá'],
  ['body','sel','Tipo físico',['Magro','Normal','Brutamontes']],
  ['decay','range','Decomposição',100],['wounds','range','Ferimentos',5],['tears','range','Rasgos',5],['seed','num','Seed']
];
ZS.state = Object.assign({}, ZS.DEFAULT);
ZS.edits = {}; // chave "animacao/direcao/frame" -> { "x,y": "#cor" | "" (apagado) }
ZS.key = (a, d, f) => `${a}/${d}/${f}`;
ZS.save = () => { try { localStorage.setItem('zs.char', JSON.stringify(ZS.state)); localStorage.setItem('zs.edits', JSON.stringify(ZS.edits)); } catch (e) {} };
ZS.load = () => { try { Object.assign(ZS.state, JSON.parse(localStorage.getItem('zs.char') || '{}')); ZS.edits = JSON.parse(localStorage.getItem('zs.edits') || '{}'); } catch (e) {} };
ZS.reset = () => { ZS.state = Object.assign({}, ZS.DEFAULT); ZS.save(); };
ZS.preset = n => { ZS.state = Object.assign({}, ZS.DEFAULT, ZS.PRESETS[n]); ZS.save(); };
ZS.random = () => {
  const R = a => a[Math.random() * a.length | 0];
  Object.assign(ZS.state, {
    skin: R(['#9bb08a','#b8a48a','#8fa39a','#a9b58f','#7e8f6f']), eyes: R(['#d8e84a','#e84a4a','#ffffff','#4ae8d8']),
    hair: R(['#2b211a','#5a361d','#c8a24a','#888888','#141414']), hs: R([0,1,2,3,4]), ss: R([0,1,2]),
    shirt: R(['#3f4c5c','#5c2f2f','#354f3d','#695d2d','#484d57','#4b355c']), inner: R(['#42594a','#d8dee9','#7a2e2e','#2b3a4a']),
    pants: R(['#252d36','#2b3a55','#3d3124','#1d1f24']), shoes: R(['#181c22','#36271e','#cfd4dc']), badge: R(['#9ec4c5','#e0c040','#e88d8d','#ffffff']),
    body: R([0,1,2]), decay: Math.random() * 100 | 0, wounds: Math.random() * 6 | 0, tears: Math.random() * 6 | 0, seed: Math.random() * 9999 | 0
  });
  ZS.save();
};
