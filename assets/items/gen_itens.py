from PIL import Image, ImageDraw, ImageFont
import json, unicodedata
OL=(16,19,26,255); T=(0,0,0,0)
C=lambda *a:tuple(a)+(255,)
WOOD=C(196,146,84); WOODD=C(140,96,52); GRIP=C(58,40,32); STEEL=C(142,150,166); STEELL=C(206,214,226); STEELD=C(84,92,108)
GLASS=C(190,226,236); GOLD=C(240,200,80); SKIN=C(213,166,126); YEL=C(244,218,120); RED=C(210,70,70); DARK=C(52,58,70)
def outline(im):
    p=Image.new('RGBA',(im.width+2,im.height+2),T); p.paste(im,(1,1)); a=p.load(); w,h=p.size; o=p.copy(); b=o.load()
    for y in range(h):
        for x in range(w):
            if a[x,y][3]==0:
                for dx,dy in((1,0),(-1,0),(0,1),(0,-1)):
                    X,Y=x+dx,y+dy
                    if 0<=X<w and 0<=Y<h and a[X,Y][3]: b[x,y]=OL; break
    return o
def mk(w,h,fn):
    im=Image.new('RGBA',(w,h),T); fn(ImageDraw.Draw(im)); return outline(im)
def lanterna(d): d.line([(2,11),(7,6)],fill=STEELD,width=3); d.line([(7,6),(10,3)],fill=STEELL,width=4); d.rectangle([10,1,12,3],fill=YEL); d.point((4,9),fill=RED)
def cartao(c1,c2,dg):
    def f(d):
        d.rectangle([1,3,12,10],fill=c1); d.rectangle([1,3,12,4],fill=c2); d.rectangle([2,6,4,8],fill=GOLD)
        pts={'1':[(9,5),(9,6),(9,7),(9,8),(9,9),(8,6),(8,9),(10,9)],'2':[(8,5),(9,5),(10,5),(10,6),(8,7),(9,7),(10,7),(8,8),(8,9),(9,9),(10,9)]}[dg]
        for p in pts: d.point(p,fill=C(250,250,250))
    return f
def fusivel(d): d.rectangle([1,4,3,9],fill=STEEL); d.rectangle([10,4,12,9],fill=STEEL); d.rectangle([4,5,9,8],fill=GLASS); d.line([(4,6),(9,7)],fill=GOLD)
def ferramenta(d): d.line([(3,11),(9,5)],fill=STEEL,width=3); d.ellipse([8,1,12,5],fill=STEEL); d.rectangle([10,1,12,2],fill=T)
def taco(d): d.line([(2,12),(7,7)],fill=GRIP,width=2); d.line([(7,7),(11,3)],fill=WOOD,width=4); d.point((12,2),fill=WOOD)
def faca(d): d.polygon([(5,8),(11,2),(12,3),(7,9)],fill=STEELL); d.line([(2,12),(5,9)],fill=GRIP,width=3); d.line([(4,7),(7,10)],fill=STEEL)
def barra(d): d.line([(2,12),(10,4)],fill=STEEL,width=2); d.line([(10,4),(12,3)],fill=STEEL,width=2); d.line([(11,5),(12,6)],fill=STEEL,width=1)
def frigideira(d): d.ellipse([5,1,12,8],fill=DARK); d.ellipse([6,2,11,7],fill=STEELD); d.line([(5,8),(1,12)],fill=GRIP,width=2)
def punho(d):
    d.rounded_rectangle([3,4,11,11],2,fill=SKIN); d.rectangle([2,8,4,10],fill=SKIN)
    for x in (5,7,9): d.line([(x,5),(x,7)],fill=WOODD)
ICONS=[('lanterna','Lanterna','equipamento',lanterna),('cartao_nivel_1','Cartão nível 1','chave',cartao(C(70,130,210),C(36,76,150),'1')),('cartao_nivel_2','Cartão nível 2','chave',cartao(C(226,130,60),C(160,78,28),'2')),
 ('fusivel','Fusível','chave',fusivel),('ferramenta','Ferramenta','chave',ferramenta),('taco','Taco','arma',taco),('faca','Faca','arma',faca),('barra_ferro','Barra de ferro','arma',barra),('frigideira','Frigideira','arma',frigideira),('punho','Punho','arma',punho)]
cols=5; ia=Image.new('RGBA',(cols*16,2*16),T); meta={}
for i,(id_,nm,cat,fn) in enumerate(ICONS):
    im=mk(14,14,fn); x,y=(i%cols)*16,(i//cols)*16; ia.alpha_composite(im,(x,y)); meta[id_]={'nome':nm,'categoria':cat,'icone':{'x':x,'y':y,'w':16,'h':16}}
ia.save('itens-icones.png')
def h_taco(d): d.rectangle([0,1,5,2],fill=GRIP); d.rectangle([4,1,6,2],fill=WOOD); d.polygon([(6,1),(10,0),(15,0),(15,4),(10,4),(6,2)],fill=WOOD); d.line([(10,1),(14,1)],fill=C(226,180,116))
def h_faca(d): d.rectangle([0,1,3,2],fill=GRIP); d.rectangle([4,0,4,3],fill=STEEL); d.rectangle([5,1,9,2],fill=STEELL)
def h_barra(d): d.rectangle([0,1,13,2],fill=STEEL); d.rectangle([14,0,16,1],fill=STEEL); d.point((16,2),fill=STEEL)
def h_frig(d): d.rectangle([0,3,6,4],fill=GRIP); d.ellipse([6,0,14,7],fill=DARK); d.ellipse([7,1,13,6],fill=STEELD)
def h_ferr(d): d.rectangle([0,2,7,3],fill=STEEL); d.ellipse([7,0,11,5],fill=STEEL); d.rectangle([9,1,11,2],fill=T)
def h_lant(on):
    def f(d): d.rectangle([0,1,5,3],fill=STEELD); d.rectangle([5,0,8,4],fill=STEELL); d.rectangle([8,1,8,3],fill=YEL if on else C(140,130,92))
    return f
HELD=[('taco',16,5,h_taco),('faca',10,3,h_faca),('barra_ferro',17,3,h_barra),('frigideira',15,8,h_frig),('ferramenta',12,6,h_ferr),('lanterna_apagada',9,5,h_lant(False)),('lanterna_ligada',12,5,h_lant(True))]
GRIPS={'taco':(2,3),'faca':(2,2),'barra_ferro':(2,2),'frigideira':(2,5),'ferramenta':(2,4),'lanterna_apagada':(2,3),'lanterna_ligada':(2,3)}
ha=Image.new('RGBA',(22,sum(h+4+2 for _,_,h,_ in HELD)),T); y=0; held={}
for id_,w,h,fn in HELD:
    im=mk(w,h,fn)
    if id_=='lanterna_ligada':
        for gx in (10,11,12):
            for gy in (2,3,4): im.putpixel((gx,gy),(255,240,170,150 if gx<12 else 80))
    ha.alpha_composite(im,(0,y)); held[id_]={'x':0,'y':y,'w':im.width,'h':im.height,'empunhadura':{'x':GRIPS[id_][0],'y':GRIPS[id_][1]},'comprimento':w}; y+=im.height+2
ha=ha.crop((0,0,22,y)); ha.save('itens-empunhados.png')
for k,v in meta.items():
    if k in held: v['empunhado']=held[k]
meta['lanterna']['empunhado']={'apagada':held['lanterna_apagada'],'ligada':held['lanterna_ligada']}
json.dump({'versao':1,'densidade':'mesma do sprite do jogador (32x40)','iconePx':16,'itens':meta},open('itens.json','w'),indent=1,ensure_ascii=False)
Z=6; bg=Image.new('RGBA',(760,580),(24,32,48,255)); d=ImageDraw.Draw(bg); f=ImageFont.load_default()
d.text((16,10),'ICONES DE INVENTARIO (16x16 nativos, ampliados 6x)',fill=(200,215,235),font=f)
for i,(id_,nm,cat,_) in enumerate(ICONS):
    x,y=16+(i%5)*146,30+(i//5)*130; cell=ia.crop(((i%5)*16,(i//5)*16,(i%5)*16+16,(i//5)*16+16)).resize((16*Z,16*Z),Image.NEAREST)
    d.rectangle([x-4,y-4,x+16*Z+4,y+16*Z+4],fill=(14,20,32,255),outline=(60,80,110,255)); bg.alpha_composite(cell,(x,y)); d.text((x,y+16*Z+8),unicodedata.normalize('NFKD',nm).encode('ascii','ignore').decode(),fill=(200,215,235),font=f)
d.text((16,300),'ITENS EMPUNHADOS (apontando para a direita; ponto vermelho = empunhadura)',fill=(200,215,235),font=f)
x=16; row=0
for id_,w,h,_ in HELD:
    hh=held[id_]; im=ha.crop((hh['x'],hh['y'],hh['x']+hh['w'],hh['y']+hh['h'])).resize((hh['w']*8,hh['h']*8),Image.NEAREST)
    if x+im.width>740: x=16; row+=1
    yy=330+row*110; d.rectangle([x-4,yy-4,x+im.width+4,yy+80],fill=(14,20,32,255),outline=(60,80,110,255)); bg.alpha_composite(im,(x,yy))
    gx,gy=hh['empunhadura']['x'],hh['empunhadura']['y']; d.rectangle([x+gx*8+2,yy+gy*8+2,x+gx*8+5,yy+gy*8+5],fill=(255,60,60,255)); d.text((x,yy+88),id_,fill=(200,215,235),font=f)
    x+=max(im.width,70)+14
bg.save('previa-itens.png'); print('ok',ia.size,ha.size)
