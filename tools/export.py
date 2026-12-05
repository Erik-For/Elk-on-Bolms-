import numpy as np, cv2, json, base64, random
random.seed(7); np.random.seed(7)
S=0.3; Y0=380; PX,PY=433,938-Y0   # pin in crop px
c=cv2.imread('clean.png'); H,W=c.shape[:2]
d=np.load('cls2.npz'); water=d['water']; tree=d['tree']
def w(p): return [round((p[0]-PX)*S,1), round((p[1]-Y0-PY)*S,1)]
roads_abs={
 'loop':(5.5,[(250,1190),(262,1110),(280,1050),(310,1005),(360,977),(410,968),(480,985),(560,1022),(640,1078),(690,1105),(790,1112),(850,1132),(900,1182),(950,1245),(990,1312),(1022,1372),(1055,1428)]),
 'main':(6.5,[(290,2452),(360,2390),(380,2310),(400,2240),(430,2200),(480,2130),(560,2050),(620,1970),(680,1860),(705,1800),(720,1740),(760,1690),(820,1640),(880,1580),(910,1530),(940,1480),(980,1440),(1055,1428),(1150,1410),(1280,1335)]),
 'west':(5,[(0,1760),(50,1712),(130,1700),(180,1720),(240,1770),(300,1825),(350,1828),(450,1812),(560,1797),(640,1790),(690,1772),(712,1770)]),
 'spur':(3.5,[(95,1652),(130,1665),(135,1700)]),
 'bollstad':(4.5,[(120,1298),(200,1243),(250,1190),(300,1230),(350,1270),(400,1312),(430,1352),(455,1385)]),
 'yngve':(4.5,[(0,2055),(60,2025),(160,1985),(250,1960),(300,1940),(350,1925),(375,1935),(400,1970),(420,2030),(445,2080),(480,2127)]),
 'small':(3.5,[(240,2230),(300,2265),(382,2300)]),
}
roads=[{'n':k,'w':v[0],'p':[w(p) for p in v[1]]} for k,v in roads_abs.items()]
B=[(345,948,30,30),(388,920,18,14),(236,1160,25,25),(300,1155,25,20),(360,1185,55,30),(400,1230,25,25),(430,1275,45,35),
(468,1320,30,30),(490,1342,15,15),(520,1400,40,40),(95,1232,30,25),(78,1240,25,25),(140,1255,30,25),(80,1290,30,20),
(378,1445,18,18),(55,1565,30,20),(60,1635,50,45),(220,1672,25,22),(192,1685,15,20),(982,1488,25,30),(960,1512,15,12),
(1112,1470,55,35),(1235,1290,25,30),(675,1825,20,30),(350,1955,30,25),(288,1975,20,25),(238,2015,35,30),(170,2040,30,30),
(40,2090,25,20),(20,2135,35,35),(680,1935,40,40),(760,1935,30,18),(735,1960,30,20),(600,2050,40,35),(660,2042,20,15),
(652,2090,30,25),(580,2115,25,25),(672,2115,25,15),(240,2262,30,30),(285,2290,20,20),(350,2228,30,30),(210,2320,25,25),
(338,2330,30,35),(275,2340,15,15),(290,2195,20,15),(715,1885,15,15),(30,2440,30,25)]
segs=[]
for r in roads_abs.values():
    for a,b in zip(r[1],r[1][1:]): segs.append((np.array(a,float),np.array(b,float)))
def nearest_dir(p):
    p=np.array(p,float); best=(1e9,0)
    for a,b in segs:
        ab=b-a; t=np.clip(np.dot(p-a,ab)/np.dot(ab,ab),0,1); dd=np.linalg.norm(a+t*ab-p)
        if dd<best[0]: best=(dd,np.arctan2(ab[1],ab[0]))
    return best[1]
walls=[[0.55,0.13,0.1]]*11+[[0.93,0.92,0.88]]*4+[[0.92,0.8,0.45]]*3+[[0.6,0.62,0.6]]*2
bld=[]
for (x,y,bw,bh) in B:
    patch=c[y-Y0-4:y-Y0+4,x-4:x+4].reshape(-1,3); roof=np.median(patch,0)[::-1]/255
    roof=np.clip(roof*1.15,0,1)
    ang=nearest_dir((x,y)); big=max(bw,bh)
    wc=random.choice(walls) if big<50 else [0.55,0.13,0.1]
    sw,sd=(max(bw,bh),min(bw,bh)) 
    bld.append({'p':w((x,y)),'w':round(sw*S,1),'d':round(sd*S,1),'r':round(float(ang),2),'roof':[round(v,2) for v in roof],'wall':wc,'h':round(2.6 if big<25 else (3.2 if big<45 else 4.5),1)})
# height grid 3m
cell=3.0; gw=int(W*S/cell)+1; gh=int(H*S/cell)+1
wsm=cv2.resize(water.astype(np.float32),(gw,gh),interpolation=cv2.INTER_AREA)
wb=(wsm>0.5).astype(np.uint8)
dl=cv2.distanceTransform(1-wb,cv2.DIST_L2,5)*cell
dw=cv2.distanceTransform(wb,cv2.DIST_L2,5)*cell
yy,xx=np.mgrid[0:gh,0:gw]*cell
noise=(np.sin(xx*0.021+1.3)*np.cos(yy*0.017)*1.6+np.sin(xx*0.06+yy*0.045)*0.5+np.sin(yy*0.011+xx*0.004)*1.2)
hgt=np.where(wb==1, -np.minimum(dw,40)/40*3.5-0.25, 0.35+np.minimum(dl,60)/60*2.5+np.clip(noise+1.5,0,4)*np.minimum(dl,30)/30)
hgt=cv2.GaussianBlur(hgt.astype(np.float32),(0,0),1.0)
hq=np.clip(np.round(hgt*20),-127,127).astype(np.int8)
# trees
trees=[]; step=3.6
tb=cv2.GaussianBlur(tree,(0,0),3)
roadm=np.zeros((H,W),np.uint8)
for r in roads_abs.values():
    pts=np.array([(x,y-Y0) for x,y in r[1]],np.int32); cv2.polylines(roadm,[pts],False,255,int(r[0]/S+14))
for (x,y,bw,bh) in B: cv2.circle(roadm,(x,y-Y0),int(max(bw,bh)*0.75+14),255,-1)
lum=d['lum']; gb=d['gb']
for gy in np.arange(2,H*S-2,step):
    for gx in np.arange(2,W*S-2,step):
        x=gx+random.uniform(-1.4,1.4); y=gy+random.uniform(-1.4,1.4)
        px,py=int(x/S),int(y/S)
        if not(0<=px<W and 0<=py<H) or water[py,px] or roadm[py,px]: continue
        dens=tb[py,px]
        if random.random()>dens*0.8: continue
        sp = 1 if (gb[py,px]>9 or lum[py,px]<44) else 0
        if random.random()<0.25: sp=1-sp
        s=random.uniform(0.75,1.3)*(1.0 if dens>0.6 else 0.8)
        trees.append([round(x-PX*S,1),round(y-PY*S,1),sp,round(s,2)])
# open land spots for apples
apples=[]
while len(apples)<25:
    px=random.randrange(20,W-20); py=random.randrange(20,H-20)
    if water[py,px] or roadm[py,px] or tb[py,px]>0.45: continue
    if any((a[0]-(px-PX)*S)**2+(a[1]-(py-PY)*S)**2<900 for a in apples): continue
    apples.append([round((px-PX)*S,1),round((py-PY)*S,1)])
jetty={'p':w((120,1035)),'r':3.14}
img=base64.b64encode(open('ground.jpg','rb').read()).decode()
data={'S':S,'W':round(W*S,1),'H':round(H*S,1),'ox':round(-PX*S,1),'oz':round(-PY*S,1),'cell':cell,'gw':gw,'gh':gh,
 'hgt':base64.b64encode(hq.tobytes()).decode(),'roads':roads,'bld':bld,'trees':trees,'apples':apples,'jetty':jetty}
open('world.js','w').write('const WORLD='+json.dumps(data,separators=(',',':'))+';\nconst GROUND_IMG="data:image/jpeg;base64,'+img+'";\n')
print(len(trees),'trees',gw,gh,len(bld),'bld', round(len(open('world.js').read())/1024),'KB')
