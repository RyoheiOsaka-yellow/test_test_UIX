# Classify, thin and orient the returns of one sheet; with "pave" only export the pavement returns.
# usage: 4_classify.py <mesh> [pave]
# classify + thin + normals for one sheet → S/lp/thin/<mesh>.npz
import os,sys,json,numpy as np
from PIL import Image,ImageDraw
from scipy.spatial import cKDTree
S=os.environ['SURVEY_WORK'];ROOT=os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..'));m=sys.argv[1];site='ohashi' if m[4:]>='2600' else 'hakozaki';hx,hz=(750,650) if site=='hakozaki' else (650,600)
rng=np.random.default_rng(int(m[4:]));A=f'{S}/lp/{site}_osm.json';d=json.load(open(A));Hh=json.load(open(f'{S}/lp/{site}_h.json'))
z=np.load(f'{S}/lp/crop/{m}.npz');p=z['p'];k=(abs(p[:,0])<hx)&(abs(p[:,2])<hz);p=p[k].astype(np.float64);it=z['i'][k].astype(np.float32);c=z['c'][k];rt=z['r'][k];rgb=z['rgb'][k]
if len(p)<100: sys.exit()
dem=np.load(f'{S}/lp/{site}_r.npz')['dem']
def ter(x,y):
    u=np.clip((x+hx)/5,0,dem.shape[1]-1.001);v=np.clip((y+hz)/5,0,dem.shape[0]-1.001);i,j=u.astype(int),v.astype(int);a,b=u-i,v-j
    return (dem[j,i]*(1-a)+dem[j,i+1]*a)*(1-b)+(dem[j+1,i]*(1-a)+dem[j+1,i+1]*a)*b
x0,z0,x1,z1=p[:,0].min()-2,p[:,2].min()-2,p[:,0].max()+2,p[:,2].max()+2
def mask(fn,r=.5):
    im=Image.new('L',(int((x1-x0)/r)+1,int((z1-z0)/r)+1));fn(ImageDraw.Draw(im),lambda q:[((a-x0)/r,(b-z0)/r) for a,b in q]);a=np.asarray(im);return a[((p[:,2]-z0)/r).astype(int),((p[:,0]-x0)/r).astype(int)]>0
B=json.load(open(f'{S}/plateau/{site}_b.json'))
def fb(D,f):
    for b in B:
        if min(q[0] for q in b['pts'])<x1 and max(q[0] for q in b['pts'])>x0 and min(q[1] for q in b['pts'])<z1 and max(q[1] for q in b['pts'])>z0: D.polygon(f(b['pts']),fill=1,outline=1)
def fr(D,f):
    for r in d['roads']:
        if not r['elevated']: D.line(f([(q[0],q[2]) for q in r['pts']]),fill=1,width=int(r['width']/.5),joint='curve')
def fw(D,f):
    for w in d['water']: D.polygon(f(w),fill=1)
inb=mask(fb);inr=mask(fr);inw=mask(fw);h=p[:,1]-ter(p[:,0],p[:,2])
# elevated stations every 1 m
SX=[];
for ri,r in enumerate(d['roads']):
    if not r['elevated']: continue
    P=np.array([[q[0],Hh[f'{round(q[0],1)},{round(q[2],1)}'][0],q[2]] for q in r['pts']]);s=np.r_[0,np.cumsum(np.hypot(*np.diff(P[:,[0,2]],axis=0).T))]
    if s[-1]<2: continue
    u=np.arange(0,s[-1],1.);Q=np.c_[[np.interp(u,s,P[:,j]) for j in range(3)]].T;t=np.gradient(Q[:,[0,2]],axis=0);t/=np.linalg.norm(t,axis=1,keepdims=True)+1e-9
    SX.append(np.c_[Q,t,np.full(len(u),r['width']),np.full(len(u),ri),np.full(len(u),r['kind'] in('expressway','ramp'))])
SX=np.concatenate(SX);sk=(SX[:,0]>x0-45)&(SX[:,0]<x1+45)&(SX[:,2]>z0-45)&(SX[:,2]<z1+45);SX=SX[sk]
cl=np.full(len(p),1,np.uint8);road=np.full(len(p),-1,np.int16);dist=np.full(len(p),99.,np.float32);ex=np.zeros(len(p),bool)
if len(SX):
    T=cKDTree(SX[:,[0,2]]);dd,_=T.query(p[:,[0,2]],distance_upper_bound=45);dist=np.where(np.isfinite(dd),dd,99)
    c0=np.where(dist<13)[0]
    if len(c0):
        q=p[c0];D,I=T.query(q[:,[0,2]],k=24,distance_upper_bound=14);bad=~np.isfinite(D);I=np.where(bad,0,I);st=SX[I]
        v=(q[:,None,0]-st[...,0])*-st[...,4]+(q[:,None,2]-st[...,2])*st[...,3];dy=q[:,None,1]-st[...,1]
        good=~bad&(abs(v)<st[...,5]/2+1.8)&(dy>-.75)&(dy<12);cst=np.where(good,np.where(dy<.6,abs(dy)*.3,dy)+.05*np.maximum(0,abs(v)-st[...,5]/2)+.01*D,1e9);b=cst.argmin(1);r=np.arange(len(q));g=cst[r,b]<1e8
        v,dy,st=v[r,b],dy[r,b],st[r,b];w=st[:,5]/2;L=np.full(len(q),0,np.uint8)
        L[g&(dy<=.5)]=17;L[g&(dy>.5)&(dy<=4.3)]=24;L[g&(dy>.5)&(dy<=3.2)&(abs(v)>w-1.1)]=21;L[g&(dy>4.3)]=29;L[g&(dy>3.2)&(abs(v)>w-1.1)]=25
        L[L==0]=1;gi=g;cl[c0[gi]]=L[gi];road[c0[gi]]=st[gi,6];ex[c0[gi]]=st[gi,7]>0
fr1=cl==1
R,G,Bb=rgb[:,0].astype(int),rgb[:,1].astype(int),rgb[:,2].astype(int);nr=(rt>>3)&7;green=(2*G-R-Bb)>14
cl[fr1&(c==2)]=2;cl[fr1&(c==2)&inr]=11;cl[fr1&inw&(h<1.2)&(p[:,1]<(1. if site=='hakozaki' else 99))]=9
o=fr1&(c!=2)&(cl!=9);cl[o&inb&(h>1.2)]=6;o&=~(inb&(h>1.2));cl[o&(h<=.35)]=2;cl[o&(h<=.35)&inr]=11
o&=h>.35;veg=o&(green|(nr>=3));cl[veg]=5;cl[veg&(h<1.5)]=3;cl[o&~veg&inr&(h<4)]=24;cl[o&~veg&~(inr&(h<4))]=30
# markings: brighter than the pavement around them (3 m cells, 40th percentile)
pv=np.where(((cl==17)|(cl==11)))[0]
if len(pv):
    cell=((p[pv,0]-x0)/3).astype(np.int64)*100000+((p[pv,2]-z0)/3).astype(np.int64);cell=cell*4+(cl[pv]==17);u,inv=np.unique(cell,return_inverse=True);oo=np.lexsort((it[pv],inv));st0=np.r_[0,np.cumsum(np.bincount(inv))];q40=it[pv][oo][(st0[:-1]+.4*np.diff(st0)).astype(int)][inv]
    mk=(it[pv]>q40*1.9+250)&(it[pv]<9000);cl[pv[mk]]=20
if len(sys.argv)>2: # every pavement return at 10 cm, for the reflectance strips
    i=np.where(np.isin(cl,[17,20])|((cl==11)))[0]
    art=mask(lambda D,f:[D.line(f([(q[0],q[2]) for q in r['pts']]),fill=1,width=int(r['width']/.5)+2,joint='curve') for r in d['roads'] if not r['elevated'] and r['kind']=='arterial'])
    i=i[(road[i]>=0)|art[i]];key=(p[i,0]*10).round().astype(np.int64)*10**6+(p[i,2]*10).round().astype(np.int64)*100+(p[i,1]/2).round().astype(np.int64);_,u=np.unique(key,return_index=True);i=i[u]
    os.makedirs(f'{S}/lp/pave',exist_ok=True);np.c_[p[i],it[i],cl[i]].astype(np.float32).tofile(f'{S}/lp/pave/{site}_{m}.f32');print(m,len(i),flush=True);sys.exit()
# outliers: isolated vertically
near=dist<40;zone=np.where(ex|np.isin(cl,[21,29,25])&(road>=0),.2,np.where(near,.5,.95));zone[(cl==20)&(road<0)]=np.minimum(zone[(cl==20)&(road<0)],.4);zone[cl==9]=2.2;zone[np.isin(cl,[29,25])]=.16;zone[(road>=0)&~ex]=.3;zone[(cl==11)]=np.minimum(zone[cl==11],.7)
keep=[]
for s in np.unique(zone):
    i=np.where(zone==s)[0];q=p[i]/s;f=np.floor(q);e=((q-f-.5)**2).sum(1);key=(f[:,0].astype(np.int64)+20000)*40000*4096+(f[:,2].astype(np.int64)+20000)*4096+(f[:,1].astype(np.int64)+200);oo=np.lexsort((e,key));kk=key[oo];keep.append(i[oo[np.r_[True,kk[1:]!=kk[:-1]]]])
keep=np.concatenate(keep)
T=cKDTree(p);dn,I=T.query(p[keep],k=14,workers=1);ok=dn[:,3]<1.3;Q=p[I]-p[I].mean(1,keepdims=True);w,V=np.linalg.eigh(np.einsum('nki,nkj->nij',Q,Q));n=V[:,:,0];lin=(w[:,0]>.12*w.sum(1))|(w[:,1]<.02*w[:,2]);n[n[:,1]<0]*=-1;n[lin]=0
keep,n=keep[ok],n[ok]
os.makedirs(f'{S}/lp/thin',exist_ok=True);np.savez(f'{S}/lp/thin/{m}.npz',p=p[keep].astype(np.float32),i=it[keep],c=cl[keep],n=n.astype(np.float32),rgb=rgb[keep],road=road[keep]);print(m,site,len(p),len(keep),dict(zip(*[a.tolist() for a in np.unique(cl[keep],return_counts=True)])),flush=True)
