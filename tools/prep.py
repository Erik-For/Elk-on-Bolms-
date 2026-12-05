import numpy as np, cv2, json
im=cv2.imread('/mnt/user-data/uploads/4f8152b7-image.png')  # BGR
Y0,Y1=380,2452
mask=np.zeros(im.shape[:2],np.uint8)
for (x0,y0,x1,y1) in [(1110,436,1245,570),(388,820,480,945),(1080,2260,1240,2420),(45,2360,365,2425)]:
    mask[y0:y1,x0:x1]=255
b,g,r=[im[:,:,i].astype(int) for i in range(3)]
white=(r>215)&(g>215)&(b>215)
# road labels areas only
lab=np.zeros_like(mask)
for (x0,y0,x1,y1) in [(120,1190,270,1320),(0,1960,230,2070),(360,1920,490,2130)]:
    lab[y0:y1,x0:x1]=255
wm=(white.astype(np.uint8)*255)&lab
wm=cv2.dilate(wm,np.ones((9,9),np.uint8))
mask=mask|wm
clean=cv2.inpaint(im,mask,9,cv2.INPAINT_TELEA)
crop=clean[Y0:Y1]
cv2.imwrite('clean.png',crop)
H,W=crop.shape[:2]; print(W,H)
cv2.imwrite('ground.jpg',cv2.resize(crop,(1024,int(H*1024/W)),interpolation=cv2.INTER_AREA),[cv2.IMWRITE_JPEG_QUALITY,82])
# classification
f=crop.astype(np.float32)
B,G,R=f[:,:,0],f[:,:,1],f[:,:,2]
bl=lambda a,k: cv2.GaussianBlur(a,(0,0),k)
lum=(R+G+B)/3
greenness=bl(G-np.maximum(R,B),4)
lm=bl(lum,4); lstd=np.sqrt(np.maximum(bl(lum*lum,4)-lm*lm,0))
water=(greenness<6)&(bl(lum,3)<110)
water=water.astype(np.uint8)
water=cv2.morphologyEx(water,cv2.MORPH_OPEN,np.ones((9,9),np.uint8))
n,lbl,st,_=cv2.connectedComponentsWithStats(water)
keep=np.zeros_like(water)
for i in range(1,n):
    if st[i,0]==0 and st[i,4]>5000: keep[lbl==i]=1
keep=cv2.morphologyEx(keep,cv2.MORPH_CLOSE,np.ones((25,25),np.uint8))
water=keep
# road mask (map overlay grey)
road=((abs(R-G)<10)&(abs(G-B)<12)&(lum>120)&(lum<200)).astype(np.uint8)
# forest: dark & textured green; field: brighter, smooth
forest=((lm<85)&(greenness>8)&(water==0)).astype(np.float32)
field=((lm>=85)&(lstd<14)&(greenness>15)).astype(np.float32)
dec=(bl(G,3)-bl(B,3)>45)  # yellower green -> deciduous
vis=crop.copy()
vis[water==1]=(255,0,0); vis[forest==1]=vis[forest==1]//2+np.array([0,60,0],np.uint8)
vis[field==1]=(0,255,255)
cv2.imwrite('class.png',cv2.resize(vis,(W//2,H//2)))
np.savez('cls.npz',water=water,forest=forest,field=field,dec=dec,lum=lm,road=road)
