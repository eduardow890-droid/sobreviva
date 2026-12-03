from PIL import Image, ImageDraw
import json, random, collections, zipfile, os
random.seed(11); S=2; T=16; TS=T*S
OUT='/mnt/user-data/outputs/orion-mapas/'
os.makedirs(OUT,exist_ok=True)
C=lambda r,g,b:(r,g,b,255)
sh=lambda c,a:tuple(max(0,min(255,v+a)) for v in c[:3])+(255,)
OL=C(16,19,26); METAL=C(92,98,112); DM=C(54,60,74); LM=C(146,152,166)
GR=C(90,200,120); RD=C(220,70,70); YL=C(226,184,70); CY=C(90,200,196)
def blk(d,x,y,w,h,c,b=14):
    d.rectangle([x,y,x+w-1,y+h-1],fill=c); d.line([x,y,x+w-1,y],fill=sh(c,b)); d.line([x,y+h-1,x+w-1,y+h-1],fill=sh(c,-b))
def led(d,x,y,c): d.rectangle([x,y,x+1,y+1],fill=c)
def scr(d,x,y,w,h,c=CY):
    blk(d,x,y,w,h,C(14,22,30),6)
    for i in range(y+2,y+h-1,3): d.line([x+2,i,x+w-3-(i%4),i],fill=c)
def edge(im):
    a=im.load(); w,h=im.size; o=im.copy(); b=o.load()
    for y in range(h):
        for x in range(w):
            if a[x,y][3]:
                for dx,dy in((1,0),(-1,0),(0,1),(0,-1)):
                    X,Y=x+dx,y+dy
                    if X<0 or Y<0 or X>=w or Y>=h or not a[X,Y][3]: b[x,y]=OL; break
    return o
# ---------- desenhistas de objetos (d,w,h,cor) ----------
def lock(d,w,h,c):
    blk(d,0,0,w,h,c)
    for i in range(w//16):
        x=i*16; d.line([x+8,3,x+8,h-4],fill=sh(c,-45)); blk(d,x+2,3,5,max(4,h//2-2),sh(c,12),8); blk(d,x+9,3,5,max(4,h//2-2),sh(c,12),8); led(d,x+6,h-7,YL)
def tbl(d,w,h,c):
    blk(d,0,0,w,h-4,c); blk(d,1,h-4,w-2,4,DM)
    for i in range(max(1,w//24)): blk(d,4+i*20,4,6,4,sh(c,-30)); led(d,14+i*20,5,CY)
def bed(d,w,h,c):
    blk(d,0,0,w,h,DM); blk(d,3,3,w-6,10,C(222,228,236)); blk(d,3,13,w-6,h-16,c); d.line([3,22,w-4,22],fill=sh(c,30)); led(d,w-6,h-6,GR)
def maca(d,w,h,c):
    blk(d,0,0,w,h,C(190,200,214)); blk(d,2,6,w-4,h-10,c); blk(d,3,2,w-6,5,C(236,240,244)); d.rectangle([w//2-1,h//2-4,w//2,h//2+3],fill=RD); d.rectangle([w//2-4,h//2-1,w//2+3,h//2],fill=RD)
def cons(d,w,h,c):
    blk(d,0,0,w,h,DM)
    for i in range(max(1,w//15)): scr(d,2+i*15,2,min(13,w-4),max(5,h//2-3),c)
    blk(d,2,h//2+2,w-4,max(3,h//2-4),METAL)
    for i in range(max(1,(w-8)//5)): led(d,5+i*5,h//2+4,[RD,GR,YL][i%3])
def holo(d,w,h,c):
    blk(d,0,0,w,h,DM); d.ellipse([6,4,w-7,h-5],fill=C(14,28,40),outline=c); d.ellipse([w//2-14,h//2-9,w//2+14,h//2+9],outline=c); d.line([w//2,6,w//2,h-7],fill=c); d.line([8,h//2,w-9,h//2],fill=c)
def tank(d,w,h,c):
    blk(d,0,0,w,h,METAL); blk(d,3,4,w-6,h-14,c,20)
    for y in range(10,h-12,6): d.point((6,y),fill=C(230,250,250)); d.point((w-8,y+2),fill=C(230,250,250))
    blk(d,3,h-8,w-6,5,DM); led(d,w//2-1,1,GR)
def crate(d,w,h,c):
    blk(d,0,0,w,h,c); d.rectangle([2,2,w-3,h-3],outline=sh(c,-35)); d.line([2,2,w-3,h-3],fill=sh(c,-35)); d.line([w-3,2,2,h-3],fill=sh(c,-35))
    if w>=48:
        for x in range(0,w,6): d.line([x,h-6,x+4,h-2],fill=OL)
def pod(d,w,h,c):
    blk(d,0,0,w,h,DM); blk(d,3,3,w-6,h-16,C(80,140,132),20); d.ellipse([w//2-5,8,w//2+5,20],fill=C(36,64,62)); d.rectangle([w//2-4,20,w//2+4,h-22],fill=C(36,64,62))
    for x in range(3,w-5,6): d.line([x,h-11,x+3,h-6],fill=YL)
    d.ellipse([w//2-4,h-12,w//2+4,h-4],outline=YL); led(d,w-6,h-4,RD)
def eng(d,w,h,c):
    blk(d,0,0,w,h,DM)
    for i in range(max(1,w//24)):
        cx=12+i*24; d.ellipse([cx-9,5,cx+9,23],fill=C(38,44,58),outline=c); d.ellipse([cx-3,11,cx+3,17],fill=sh(c,40)); d.line([cx-9,14,cx+9,14],fill=c); d.line([cx,5,cx,23],fill=c)
    blk(d,2,h-9,w-4,5,sh(c,-50))
    for x in range(3,w-5,6): d.line([x,h-9,x+3,h-5],fill=YL)
def reac(d,w,h,c):
    blk(d,0,0,w,h,DM); cx,cy=w//2,h//2; d.ellipse([4,4,w-5,h-5],fill=C(28,32,42),outline=METAL)
    for r,col in ((w//2-10,C(120,60,24)),(w//2-18,C(214,120,34)),(w//2-26,C(250,196,84)),(w//2-34,C(255,244,190))):
        if r>3: d.ellipse([cx-r,cy-r,cx+r,cy+r],fill=col)
    for x,y in ((4,4),(w-8,4),(4,h-8),(w-8,h-8)): led(d,x,y,RD)
def plant(d,w,h,c):
    blk(d,0,0,w,h,DM); blk(d,2,2,w-4,h-6,C(34,48,42),6)
    for x in range(3,w-7,7): d.ellipse([x,3,x+8,h-6],fill=c); d.ellipse([x+2,5,x+5,h-9],fill=sh(c,40))
    led(d,2,h-3,CY)
def dish(d,w,h,c):
    blk(d,0,h-12,w,12,DM); d.ellipse([4,2,w-5,h-10],fill=C(170,176,190),outline=OL); d.ellipse([w//2-10,h//2-8,w//2+10,h//2+6],fill=C(118,126,142)); d.line([w//2,h//2-2,w//2+10,6],fill=OL,width=2); led(d,w//2+8,4,RD)
def scope(d,w,h,c):
    blk(d,0,h-10,w,10,DM); d.line([w//2-8,h-10,w//2+8,6],fill=METAL,width=9); d.line([w//2-8,h-10,w//2+8,6],fill=LM,width=3); d.ellipse([w//2+4,2,w//2+14,12],fill=CY)
def ship(d,w,h,c):
    m=w//2; d.polygon([(m,2),(m+8,18),(m+10,h-18),(w-4,h-10),(w-4,h-6),(m+8,h-8),(m,h-2),(m-8,h-8),(4,h-6),(4,h-10),(m-10,h-18),(m-8,18)],fill=C(176,182,196))
    d.polygon([(m,8),(m+5,24),(m-5,24)],fill=C(40,70,110)); d.rectangle([m-3,h//2,m+2,h-16],fill=C(128,136,152)); blk(d,m-8,h-8,5,5,YL); blk(d,m+3,h-8,5,5,YL)
def sofa(d,w,h,c):
    blk(d,0,0,w,8,sh(c,-25)); blk(d,0,4,5,h-4,c); blk(d,w-5,4,5,h-4,c); n=max(1,(w-10)//19); cw=(w-10)//n
    for i in range(n): blk(d,5+i*cw,7,cw,h-8,sh(c,14),8)
def chair(d,w,h,c): blk(d,2,0,12,4,DM); d.ellipse([1,3,14,14],fill=c)
def scanner(d,w,h,c):
    blk(d,0,0,w,h,DM); d.ellipse([4,4,w-5,h-5],outline=c,width=3); d.ellipse([w//2-6,h//2-6,w//2+6,h//2+6],fill=C(20,30,40)); led(d,w-6,3,GR)
def centr(d,w,h,c):
    blk(d,0,0,w,h,DM); d.ellipse([3,3,w-4,h-4],fill=METAL,outline=OL); d.ellipse([w//2-7,h//2-7,w//2+7,h//2+7],fill=LM); d.line([w//2-7,h//2,w//2+7,h//2],fill=DM); led(d,3,3,RD)
def cafe(d,w,h,c): blk(d,0,2,w,h-2,DM); blk(d,3,4,10,5,C(20,30,40)); d.rectangle([5,10,9,13],fill=C(230,230,240)); led(d,11,11,GR)
def snack(d,w,h,c):
    blk(d,0,0,w,h,C(150,64,64)); blk(d,2,3,12,14,C(20,30,40))
    for i,col in enumerate((YL,CY,RD,GR)): d.rectangle([3+(i%2)*5,4+(i//2)*6,5+(i%2)*5,7+(i//2)*6],fill=col)
    blk(d,4,22,8,5,DM)
def filtro(d,w,h,c):
    blk(d,0,0,w,h,DM); d.ellipse([3,3,w-4,h-4],fill=C(30,36,48),outline=METAL); m=w//2
    d.line([m,6,m,h-7],fill=LM); d.line([6,m,w-7,m],fill=LM); d.line([9,9,w-10,h-10],fill=LM); d.line([w-10,9,9,h-10],fill=LM); led(d,3,h-5,GR)
def tela(d,w,h,c): blk(d,0,0,w,h,DM); scr(d,2,2,w-4,h-5,c); blk(d,w//2-6,h-3,12,3,METAL)
def pf(d,w,h,c):
    blk(d,0,0,w//2,h,METAL); blk(d,w//2,0,w//2,h,METAL); d.line([w//2,0,w//2,h-1],fill=OL)
    for x in (0,w//2):
        for k in range(x+2,x+w//2-2,4): d.line([k,2,k+2,5],fill=YL)
    led(d,w//2-4,8,RD); led(d,w//2+2,8,RD)
def pa(d,w,h,c): blk(d,0,0,4,h,DM); blk(d,w-4,0,4,h,DM); led(d,0,6,GR)
def btn(c):
    def f(d,w,h,_): blk(d,0,0,16,16,DM); d.ellipse([4,4,11,11],fill=c,outline=OL)
    return f
def col(d,w,h,c):
    blk(d,0,0,w,h,DM); d.ellipse([1,1,w-2,h-2],fill=METAL,outline=OL); d.ellipse([4,4,w-5,h-5],fill=LM); d.ellipse([6,6,w-7,h-7],fill=DM)
G=lambda r,g,b:C(r,g,b)
CAT=[('locker',1,2,lock,G(84,98,124),'open',0,0),('armario-medico',1,2,lock,G(200,214,220),'open',0,0),('geladeira',1,2,lock,G(196,204,216),'open',0,0),('estante',2,1,lock,G(110,92,72),'open',0,0),
('mesa',3,2,tbl,G(150,158,174),None,0,0),('mesa-lab',3,1,tbl,G(176,190,196),None,0,0),('bancada',3,1,tbl,G(120,128,140),None,0,0),('mesa-jogo',2,2,tbl,G(70,110,90),None,0,0),
('cama',2,3,bed,G(70,100,150),None,0,0),('maca',1,2,maca,G(112,176,196),None,0,0),
('cons-4',4,2,cons,CY,'use',0,0),('cons-6',6,2,cons,CY,'use',0,0),('terminal',1,1,cons,CY,'use',0,0),('painel',2,1,cons,YL,'use',0,0),('holo',4,3,holo,CY,'use',0,0),
('tanque-lab',1,2,tank,G(90,200,120),None,0,0),('tanque-o2',1,2,tank,G(130,210,230),None,0,0),('tanque-agua',1,2,tank,G(80,140,220),None,0,0),('tanque-grande',2,3,tank,G(90,200,120),None,0,0),
('caixa',1,1,crate,G(140,112,70),'push',1,1),('caixa-grande',2,2,crate,G(140,112,70),'push',1,3),('container',3,2,crate,G(190,110,50),'push',1,5),
('camara-quarentena',2,3,pod,None,'use',0,0),('motor',3,2,eng,G(230,150,60),'use',0,0),('bomba',2,2,eng,G(220,140,60),'use',0,0),('nucleo-reator',6,6,reac,None,'use',0,0),
('hidroponia',3,1,plant,G(80,170,90),'use',0,0),('antena',3,3,dish,None,'use',0,0),('telescopio',2,3,scope,None,'use',0,0),('nave-shuttle',9,6,ship,None,'use',0,0),
('sofa',3,1,sofa,G(70,92,130),None,0,0),('poltrona',1,1,sofa,G(70,92,130),None,0,0),('scanner',2,2,scanner,CY,'use',0,0),('centrifuga',2,2,centr,None,'use',0,0),
('cafeteira',1,1,cafe,None,'use',0,0),('maquina-snack',1,2,snack,None,'use',0,0),('filtro-ar',2,2,filtro,None,'use',0,0),('cadeira',1,1,chair,G(70,92,132),'push',1,1),('tela',4,1,tela,CY,None,0,0),
('coluna',1,1,col,None,None,0,0),('porta-fechada',2,1,pf,None,'door',0,0),('porta-aberta',2,1,pa,None,None,0,0),('botao-vermelho',1,1,btn(RD),None,'button',0,0),('botao-verde',1,1,btn(GR),None,None,0,0)]
IM={}; AW=400; atlas=Image.new('RGBA',(AW,AW),(0,0,0,0)); x=y=1; rh=0; items={}
for n,cw,ch,fn,col,it,mv,wt in sorted(CAT,key=lambda s:-s[2]):
    im=Image.new('RGBA',(cw*T,ch*T),(0,0,0,0)); fn(ImageDraw.Draw(im),cw*T,ch*T,col); im=edge(im); IM[n]=im
    if x+im.width+1>AW: x=1; y+=rh+2; rh=0
    atlas.alpha_composite(im,(x,y)); rh=max(rh,im.height)
    e={'x':x*S,'y':y*S,'w':cw*TS,'h':ch*TS,'cells':[cw,ch],'solid':n!='porta-aberta','movable':bool(mv)}
    if it: e['interaction']=it
    if wt: e['weight']=wt
    if n=='porta-fechada': e['spriteOpen']='porta-aberta'
    if n=='botao-vermelho': e['spriteOn']='botao-verde'
    items[n]=e; x+=im.width+2
assert y+rh<AW
atlas.resize((AW*S,AW*S),Image.NEAREST).save(OUT+'orion-objetos.png')
json.dump({'image':'orion-objetos.png','width':AW*S,'height':AW*S,'tileSize':TS,'items':items},open(OUT+'orion-objetos.json','w'),indent=1)

# ---------- mapas (v2: estrutura diversa) ----------
BLUE=((54,66,96),(80,140,210)); GREEN=((44,76,70),(80,200,130)); ORNG=((86,70,58),(230,150,60))
def row(sp,x,y,n,dx=0,dy=0): return [(sp,x+i*dx,y+i*dy) for i in range(n)]
WTOP={'panel':(36,42,54),'tech':(28,34,54),'glass':(34,46,62),'clean':(96,104,116),'hazard':(48,44,36),'pipes':(50,42,38)}
def face(d,st,x0,y0,acc):
    y=y0+T-8
    if st=='tech':
        d.rectangle([x0,y,x0+T-1,y0+T-1],fill=C(36,46,76)); d.line([x0,y+3,x0+T-1,y+3],fill=acc); d.line([x0,y+4,x0+T-1,y+4],fill=sh(acc,-90)); d.line([x0+7,y,x0+7,y0+T-1],fill=C(24,30,50))
    elif st=='glass':
        d.rectangle([x0,y,x0+T-1,y0+T-1],fill=C(44,78,104)); d.line([x0+3,y+1,x0+8,y+6],fill=C(120,170,200)); d.line([x0+10,y+1,x0+12,y+3],fill=C(120,170,200)); d.line([x0,y,x0,y0+T-1],fill=METAL); d.line([x0,y0+T-1,x0+T-1,y0+T-1],fill=METAL)
    elif st=='clean':
        d.rectangle([x0,y,x0+T-1,y0+T-1],fill=C(168,176,186)); d.line([x0,y+2,x0+T-1,y+2],fill=sh(acc,40)); d.line([x0,y0+T-1,x0+T-1,y0+T-1],fill=C(120,128,140))
    elif st=='hazard':
        for px in range(x0,x0+T):
            for py in range(y,y0+T): d.point((px,py),fill=C(214,176,60) if ((px+py)//4)%2 else C(30,28,26))
    elif st=='pipes':
        d.rectangle([x0,y,x0+T-1,y0+T-1],fill=C(58,48,44)); d.rectangle([x0,y+1,x0+T-1,y+3],fill=C(196,120,50)); d.line([x0,y+1,x0+T-1,y+1],fill=C(240,170,90)); d.rectangle([x0,y+5,x0+T-1,y+6],fill=C(120,128,140)); d.line([x0+4,y,x0+4,y0+T-1],fill=C(30,28,26)); d.line([x0+12,y,x0+12,y0+T-1],fill=C(30,28,26))
    else:
        d.rectangle([x0,y,x0+T-1,y0+T-1],fill=C(62,70,88)); d.line([x0+1,y+3,x0+T-2,y+3],fill=sh(acc,-60)); d.line([x0,y0+T-1,x0+T-1,y0+T-1],fill=C(30,36,50))
def ftile(d,st,base,x0,y0,cx,cy,acc):
    d.rectangle([x0,y0,x0+T-1,y0+T-1],fill=base)
    if st=='grate':
        d.rectangle([x0,y0,x0+T-1,y0+T-1],fill=sh(base,-14))
        for k in (0,8): d.line([x0,y0+k,x0+T-1,y0+k],fill=sh(base,16)); d.line([x0+k,y0,x0+k,y0+T-1],fill=sh(base,16))
        for k in (3,11):
            for m in (3,11): d.rectangle([x0+k,y0+m,x0+k+1,y0+m+1],fill=sh(base,-34))
    elif st=='carpet':
        for _ in range(16): d.point((x0+random.randint(0,15),y0+random.randint(0,15)),fill=sh(base,random.choice((-12,-7,8,12))))
    elif st=='tile':
        d.rectangle([x0,y0,x0+T-1,y0+T-1],outline=sh(base,-20)); d.line([x0+1,y0+1,x0+T-3,y0+1],fill=sh(base,22)); d.point((x0+random.randint(3,12),y0+random.randint(3,12)),fill=sh(base,-10))
    elif st=='wood':
        for k in (0,4,8,12): d.line([x0,y0+k,x0+T-1,y0+k],fill=sh(base,-24))
        for k in (0,4,8,12): d.line([x0+(cx*5+k*3)%T,y0+k,x0+(cx*5+k*3)%T,y0+k+3],fill=sh(base,-30))
    elif st=='glow':
        d.rectangle([x0,y0,x0+T-1,y0+T-1],outline=sh(base,10))
        if cx%2==0: d.line([x0,y0,x0,y0+T-1],fill=sh(acc,-80))
        if cy%2==0: d.line([x0,y0,x0+T-1,y0],fill=sh(acc,-80))
    else:
        d.line([x0,y0+T-1,x0+T-1,y0+T-1],fill=sh(base,-22)); d.line([x0+T-1,y0,x0+T-1,y0+T-1],fill=sh(base,-22)); d.line([x0,y0,x0+T-2,y0],fill=sh(base,8))
        for px,py in((2,2),(T-4,2),(2,T-4),(T-4,T-4)): d.point((x0+px,y0+py),fill=sh(base,20))
        if random.random()<.3: d.point((x0+random.randint(3,12),y0+random.randint(3,12)),fill=sh(base,-12))
ROOMS=[
 dict(id='ponte',nome='Sala de Comando (Ponte)',sec=BLUE,W=22,R=16,ch=(4,4,4,4),floor='glow',fcol=(30,40,68),wall='tech',win=[(3,18)],plat=[(4,0,14,5)],deco=[('ring',11,8,6),('ring',11,8,3)],
  obj=[('cons-4',4,0),('cons-6',8,0),('cons-4',14,0),('cadeira',5,3),('cadeira',9,3),('cadeira',12,3),('cadeira',15,3),('holo',9,6),('locker',0,7),('locker',21,7),('terminal',2,12),('terminal',19,12),('sofa',2,9),('sofa',17,9),('coluna',3,6),('coluna',18,6)]),
 dict(id='alojamentos',nome='Alojamentos',sec=BLUE,W=30,R=14,floor='carpet',wall='panel',win=[(3,5),(13,16),(24,26)],zones=[(0,6,30,8,'tile',(70,84,108))],
  walls=[(5*i+4,0,1,5) for i in range(6)]+[(5*i,5,1,1) for i in range(6)]+[(5*i+3,5,2,1) for i in range(6)],
  obj=[o for i in range(6) for o in (('cama',5*i,0),('locker',5*i+3,0),('terminal',5*i+2,3))]+[('mesa',5,8),('mesa',13,8),('mesa',21,8),('maquina-snack',0,6),('maquina-snack',29,6),('coluna',10,7),('coluna',19,7),('caixa',1,12),('cadeira',5,10),('cadeira',7,10)]),
 dict(id='convivencia',nome='Área de Convivência',sec=BLUE,W=24,R=16,floor='wood',fcol=(88,74,70),wall='panel',win=[(11,15)],zones=[(0,0,8,5,'tile',(72,86,108))],walls=[(8,0,1,5),(0,5,6,1)],deco=[('rect',9,2,8,5)],
  obj=[('geladeira',0,0),('bancada',1,0),('cafeteira',4,0),('maquina-snack',6,0),('mesa',2,2),('tela',11,0),('sofa',11,3),('poltrona',9,3),('poltrona',14,3),('mesa-jogo',16,8),('mesa-jogo',3,8),('mesa',18,2),('coluna',7,8),('coluna',16,12),('mesa',4,11)]),
 dict(id='observatorio',nome='Observatório e Comunicações',sec=BLUE,W=30,R=18,ch=(6,6,0,0),floor='grate',fcol=(44,54,76),wall='glass',win=[(2,27)],plat=[(10,1,10,6)],deco=[('ring',15,5,6)],
  glass=[(22,6,1,4),(22,12,1,2),(22,5,8,1),(22,14,8,1)],zones=[(23,6,7,8,'carpet',(52,62,90))],
  obj=[('telescopio',14,2),('antena',2,5),('antena',7,6),('cons-6',23,6),('cadeira',25,8),('cons-4',24,12),('terminal',28,9),('locker',29,10),('cons-4',11,10),('cons-4',16,10),('cadeira',12,12),('cadeira',17,12),('locker',0,13),('locker',0,15),('estante',2,15),('estante',6,15)]),
 dict(id='ala-medica',nome='Ala Médica',sec=GREEN,W=28,R=16,floor='tile',fcol=(76,112,104),wall='clean',win=[(3,6),(20,23)],deco=[('rect',13,5,2,5),('rect',11,7,6,1)],
  walls=[(4*i+3,0,1,5) for i in range(4)],glass=[(17,0,1,4),(17,6,1,2),(17,8,11,1)],
  obj=[o for i in range(4) for o in (('maca',4*i+1,0),('cadeira',4*i+2,3))]+[('maca',21,2),('scanner',19,1),('cons-4',23,5),('armario-medico',26,0),('armario-medico',27,0),('terminal',19,6),('maca',2,10),('maca',5,10),('maca',8,10),('geladeira',0,9),('bancada',18,11),('bancada',22,11),('estante',24,14),('terminal',11,10)]),
 dict(id='quarentena',nome='Quarentena',sec=GREEN,W=24,R=16,floor='grate',fcol=(38,68,62),wall='hazard',win=[],deco=[('haz',6,0,12,1),('haz',6,15,4,1)],
  glass=[(5,0,1,1),(5,3,1,3),(5,8,1,3),(5,13,1,1),(0,4,5,1),(0,9,5,1),(0,14,6,1),(18,0,1,1),(18,3,1,3),(18,8,1,3),(18,13,1,1),(19,4,5,1),(19,9,5,1),(18,14,6,1)],
  obj=[o for i in range(3) for o in (('maca',1,5*i+1),('cadeira',3,5*i+1),('maca',22,5*i+1),('cadeira',20,5*i+1))]+[('cons-4',10,3),('cadeira',11,5),('camara-quarentena',8,8),('camara-quarentena',14,8)]),
 dict(id='laboratorio',nome='Laboratório de Pesquisa',sec=GREEN,W=30,R=18,floor='tile',fcol=(60,100,96),wall='glass',win=[(3,10),(22,27)],deco=[('rect',1,5,12,8)],
  glass=[(19,0,1,4),(19,6,1,4),(19,10,11,1)],zones=[(20,0,10,10,'grate',(42,72,68))],
  obj=row('tanque-lab',1,0,4,2)+[('cons-4',11,0),('cons-4',13,3),('tanque-grande',21,1),('tanque-grande',25,1),('centrifuga',22,6),('cons-4',26,6),('mesa-lab',2,6),('mesa-lab',7,6),('mesa-lab',2,9),('mesa-lab',7,9),('scanner',13,7),('estante',24,12),('estante',26,12),('geladeira',28,12)]),
 dict(id='hangar',nome='Hangar e Docas de Carga',sec=ORNG,W=40,R=22,floor='grate',fcol=(80,66,56),wall='hazard',win=[(8,14),(18,24),(31,38)],deco=[('haz',0,0,40,1)],
  zones=[(13,4,14,10,'plate',(104,84,64))],glass=[(29,0,1,3),(29,5,11,1)],
  obj=row('container',1,1,3,4)+[('nave-shuttle',15,6),('cons-4',31,0),('cons-4',35,0),('cadeira',32,2),('cadeira',36,2),('locker',39,3),('caixa-grande',1,14),('caixa-grande',3,14),('caixa-grande',1,16),('caixa',30,12),('caixa',31,12),('caixa',30,13),('estante',36,10),('terminal',33,8),('coluna',6,10),('coluna',12,10),('coluna',28,10),('coluna',34,10),('coluna',6,18),('coluna',34,18)]),
 dict(id='engenharia',nome='Engenharia',sec=ORNG,W=32,R=18,floor='grate',fcol=(76,62,52),wall='pipes',win=[(4,8)],deco=[('haz',0,0,32,1)],pits=[(0,8,14,2),(18,8,14,2)],zones=[(0,10,32,8,'plate',(90,74,62))],
  obj=row('motor',2,0,3,5)+[('bomba',18,0),('bomba',22,0),('painel',27,0),('painel',29,0),('cons-4',3,4),('cons-4',24,4),('caixa',16,5),('bancada',2,12),('bancada',7,12),('cons-4',21,12),('caixa-grande',26,12),('caixa',24,14),('motor',24,15),('terminal',1,16)]),
 dict(id='reator',nome='Reator',sec=ORNG,W=26,R=24,ch=(5,5,5,5),floor='grate',fcol=(80,64,54),wall='hazard',win=[],deco=[('ring',13,9,9),('ring',13,9,7)],
  pits=[(7,3,12,2),(7,13,5,2),(14,13,5,2),(7,5,2,8),(17,5,2,8)],zones=[(9,5,8,8,'plate',(100,80,60))],
  obj=[('nucleo-reator',10,6),('cons-4',3,4),('cons-4',19,4),('painel',4,13),('painel',20,13),('tanque-grande',2,15),('tanque-grande',22,15),('motor',6,18),('motor',17,18)]),
 dict(id='suporte-vida',nome='Sistema de Suporte de Vida',sec=ORNG,W=30,R=18,floor='plate',wall='pipes',win=[(12,18)],
  zones=[(0,0,10,12,'tile',(60,100,76)),(11,0,8,12,'grate',(52,62,60)),(20,0,10,12,'plate',(58,80,96))],
  walls=[(10,0,1,5),(10,7,1,5),(19,0,1,5),(19,7,1,5),(0,12,4,1),(6,12,8,1),(16,12,8,1),(26,12,4,1)],
  obj=[('hidroponia',1,1),('hidroponia',5,1),('hidroponia',1,4),('hidroponia',5,4),('hidroponia',1,8),('hidroponia',5,8),('filtro-ar',11,0),('filtro-ar',13,0),('filtro-ar',15,0),('tanque-o2',12,3),('tanque-o2',14,3),('tanque-o2',16,3)]
   +row('tanque-agua',21,0,4,2)+[('tanque-grande',21,3),('tanque-grande',26,3),('cons-4',22,8),('cons-4',6,14),('cons-4',20,14),('terminal',1,14),('cadeira',8,16),('locker',0,16),('locker',29,14),('coluna',12,9),('coluna',17,9)])]
prev=[]
R_=lambda lst:{(1+x+i,1+y+j) for x,y,w,h in lst for i in range(w) for j in range(h)}
for rm in ROOMS:
    (fcol,acc),Wi,R=rm['sec'],rm['W'],rm['R']; W=Wi+2; H=R+7; exr=Wi//2-1; ex=1+exr
    fcol=rm.get('fcol',fcol); st=rm.get('floor','plate'); ws=rm.get('wall','panel'); acc=C(*acc)
    swall,glass,pit=R_(rm.get('walls',[])),R_(rm.get('glass',[])),R_(rm.get('pits',[]))
    zmap={}
    for x,y,w,h,zs,zc in rm.get('zones',[]):
        for i in range(w):
            for j in range(h): zmap[(1+x+i,1+y+j)]=(zs,zc)
    cT,cR,cL,cB=rm.get('ch',(0,0,0,0)); fl=set()
    for ry in range(R):
        for rx in range(Wi):
            if rx+ry<cT or (Wi-1-rx)+ry<cR or rx+(R-1-ry)<cL or (Wi-1-rx)+(R-1-ry)<cB: continue
            c=(1+rx,1+ry)
            if c in swall or c in glass or c in pit: continue
            fl.add(c)
    interior=set(fl); door={(ex,R+1),(ex+1,R+1)}; stub={(cx,cy) for cx in range(ex-1,ex+3) for cy in range(R+2,R+6)}
    fl|=door|stub
    bg=Image.new('RGBA',(W*T,H*T),OL); d=ImageDraw.Draw(bg)
    for cy in range(H):
        for cx in range(W):
            x0,y0=cx*T,cy*T; c=(cx,cy)
            if c in fl:
                if c in interior: s_,b_=zmap.get(c,(st,fcol)); ftile(d,s_,C(*b_),x0,y0,cx,cy,acc)
                else: ftile(d,'plate',C(74,80,92),x0,y0,cx,cy,acc)
                if c in door: d.rectangle([x0,y0,x0+T-1,y0+T-1],outline=sh(acc,-70))
            elif c in pit:
                d.rectangle([x0,y0,x0+T-1,y0+T-1],fill=C(8,10,16)); d.rectangle([x0+3,y0+3,x0+T-4,y0+T-4],fill=sh(acc,-175)); d.rectangle([x0+6,y0+6,x0+T-7,y0+T-7],fill=sh(acc,-120))
                for dx,dy,ln in ((0,-1,[x0,y0,x0+T-1,y0]),(0,1,[x0,y0+T-1,x0+T-1,y0+T-1]),(-1,0,[x0,y0,x0,y0+T-1]),(1,0,[x0+T-1,y0,x0+T-1,y0+T-1])):
                    if (cx+dx,cy+dy) in fl: d.line(ln,fill=LM,width=2)
            elif c in glass:
                d.rectangle([x0,y0,x0+T-1,y0+T-1],fill=C(52,92,106),outline=C(96,150,164)); d.line([x0+3,y0+12,x0+12,y0+3],fill=C(150,205,215)); d.line([x0+7,y0+13,x0+13,y0+7],fill=C(120,180,192))
                if (cx,cy+1) in fl: d.rectangle([x0,y0+T-6,x0+T-1,y0+T-1],fill=C(70,116,130)); d.line([x0,y0+T-1,x0+T-1,y0+T-1],fill=C(150,205,215))
            else:
                d.rectangle([x0,y0,x0+T-1,y0+T-1],fill=C(*WTOP[ws]),outline=sh(C(*WTOP[ws]),-14)); d.line([x0+1,y0+1,x0+T-2,y0+1],fill=sh(C(*WTOP[ws]),18))
                if (cx,cy+1) in fl: face(d,ws,x0,y0,acc)
    dl=Image.new('RGBA',bg.size,(0,0,0,0)); dd=ImageDraw.Draw(dl)
    for k in rm.get('deco',[]):
        if k[0]=='ring': _,cx,cy,r=k; dd.ellipse([(1+cx-r)*T,(1+cy-r)*T,(1+cx+r)*T,(1+cy+r)*T],outline=sh(acc,-30)[:3]+(120,),width=3)
        if k[0]=='rect': _,a,b,w,h=k; dd.rectangle([(1+a)*T,(1+b)*T,(1+a+w)*T-1,(1+b+h)*T-1],fill=acc[:3]+(34,),outline=acc[:3]+(90,))
        if k[0]=='haz':
            _,a,b,w,h=k
            for px in range((1+a)*T,(1+a+w)*T):
                for py in range((1+b)*T,(1+b+h)*T): dd.point((px,py),fill=(226,184,70,110) if ((px+py)//4)%2 else (16,19,26,110))
    for a,b,w,h in rm.get('plat',[]):
        x0,y0,x1,y1=(1+a)*T,(1+b)*T,(1+a+w)*T-1,(1+b+h)*T-1
        dd.rectangle([x0,y0,x1,y1],fill=(255,255,255,20)); dd.line([x0,y0,x1,y0],fill=(255,255,255,70)); dd.line([x0,y0,x0,y1],fill=(255,255,255,50))
        for k in range(3): dd.line([x0,y1-k*2,x1,y1-k*2],fill=(0,0,0,70-k*20))
    bg.alpha_composite(dl); d=ImageDraw.Draw(bg)
    for a,b in rm.get('win',[]):
        vx=(1+a)*T+2; vw=(b-a)*T-4
        d.rectangle([vx,2,vx+vw,T-3],fill=METAL); d.rectangle([vx+2,4,vx+vw-2,T-5],fill=C(10,14,34))
        for _ in range(max(4,vw//6)): d.point((random.randint(vx+4,vx+vw-4),random.randint(5,T-6)),fill=C(230,236,255))
    for cx in range(ex-1,ex+3):
        for py in range(T):
            for px in range(T): d.point((cx*T+px,(R+6)*T+py),fill=C(214,176,60) if ((px+py)//4)%2 else OL)
    runs={}; rects=[]
    for cy in range(H+1):
        cur=set(); cx=0
        while cy<H and cx<W:
            if (cx,cy) not in fl:
                k=cx
                while k<W and (k,cy) not in fl: k+=1
                cur.add((cx,k)); cx=k
            else: cx+=1
        for rr in list(runs):
            if rr not in cur: rects.append((rr[0],runs[rr],rr[1]-rr[0],cy-runs[rr])); del runs[rr]
        for rr in cur: runs.setdefault(rr,cy)
    col=[{'x':a*TS,'y':b*TS,'w':c*TS,'h':e*TS} for a,b,c,e in rects]
    pv=bg.copy(); objs=[]; blocked={}; warn=[]
    def put(sid,sp,cx,cy,extra=None):
        it=items[sp]; cw,ch=it['cells']
        o={'id':sid,'sprite':sp,'x':cx*TS,'y':cy*TS,'w':cw*TS,'h':ch*TS,'cell':[cx,cy],'solid':it['solid'],'movable':it['movable']}
        for k in ('interaction','weight','spriteOpen','spriteOn'):
            if k in it: o[k]=it[k]
        if extra: o.update(extra)
        objs.append(o); pv.alpha_composite(IM[sp],(cx*T,cy*T))
        if sp not in ('botao-vermelho','porta-fechada') and it['solid']:
            for i in range(cw):
                for j in range(ch):
                    c=(cx+i,cy+j)
                    if c not in interior: warn.append(f'{sid} fora do piso {c}')
                    if c in blocked: warn.append(f'{sid} sobrepõe {blocked[c]} {c}')
                    blocked[c]=sid
    for k,(sp,rx,ry) in enumerate(rm['obj']): put(f"{rm['id']}-{sp}-{k}",sp,1+rx,1+ry)
    did=rm['id']+'-porta'
    put(did,'porta-fechada',ex,R+1,{'type':'door','state':'closed','locked':False})
    put(did+'-btn-fora','botao-vermelho',ex-1,R+1,{'type':'button','target':did,'side':'corredor'})
    put(did+'-btn-dentro','botao-vermelho',ex+2,R+1,{'type':'button','target':did,'side':'sala'})
    for cx in range(ex-1,ex+3):
        for cy in range(R-2,R+1):
            if (cx,cy) in blocked: warn.append(f'bloqueia a porta: {blocked[(cx,cy)]}')
    sp0=(ex,R+4); seen={sp0}; q=collections.deque([sp0])
    while q:
        a,b=q.popleft()
        for n in((a+1,b),(a-1,b),(a,b+1),(a,b-1)):
            if n in fl and n not in blocked and n not in seen: seen.add(n); q.append(n)
    iso=[c for c in fl if c not in blocked and c not in seen]
    print(rm['id'],f'{W}x{H}',len(objs),'obj',('AVISOS: '+'; '.join(warn[:5])) if warn else 'ok',f'| isoladas: {len(iso)}',sorted(iso)[:4])
    bg.resize((W*TS,H*TS),Image.NEAREST).save(OUT+f"mapa-{rm['id']}.png"); pv.resize((W*TS,H*TS),Image.NEAREST).save(OUT+f"mapa-{rm['id']}-preview.png"); prev.append((rm['id'],pv))
    zone=[{'id':did+'-barricada','door':did,'x':ex*TS,'y':(R-1)*TS,'w':2*TS,'h':2*TS},{'id':'conector-corredor','type':'connector','x':(ex-1)*TS,'y':(R+6)*TS,'w':4*TS,'h':TS}]
    json.dump({'id':rm['id'],'name':rm['nome'],'image':f"mapa-{rm['id']}.png",'atlas':'orion-objetos.json','tileSize':TS,'cols':W,'rows':H,'width':W*TS,'height':H*TS,'pixelScale':S,
      'coordinateSystem':'pixels','collisions':col,'spawn':{'player':{'x':ex*TS+TS,'y':(R+4)*TS+TS//2}},'objects':objs,'barricadeZones':zone},open(OUT+f"mapa-{rm['id']}.json",'w'),indent=1)
def sheet(ids,fn):
    ims=[dict(prev)[i] for i in ids]; Wt=sum(i.width for i in ims)+6*len(ims); Ht=max(i.height for i in ims)
    s=Image.new('RGBA',(Wt,Ht),(0,0,0,255)); x=0
    for i in ims: s.paste(i,(x,0)); x+=i.width+6
    s.save(fn)
sheet(['ponte','alojamentos','convivencia'],'s1.png'); sheet(['observatorio','ala-medica','quarentena'],'s2.png'); sheet(['laboratorio','hangar'],'s3.png'); sheet(['engenharia','reator','suporte-vida'],'s4.png')
