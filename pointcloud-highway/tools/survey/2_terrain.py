# Terrain grid (class 2), surface model and height candidates for every elevated road station.  usage: <site>
# stage 1: DEM grid + corridor points; stage 2: heights of road stations
import os,sys,glob,json,numpy as np
from scipy import ndimage as nd
from scipy.spatial import cKDTree
S=os.environ['SURVEY_WORK'];ROOT=os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..'));site=sys.argv[1];hx,hz=(750,650) if site=='hakozaki' else (650,600)
d=json.load(open(f'{ROOT}/data/{site}.json'))
fs=[f for f in sorted(glob.glob(f'{S}/lp/crop/*.npz')) if ('ohashi' if os.path.basename(f)[4:]>='2600' else 'hakozaki')==site]
g=5.;W,H=int(2*hx/g)+1,int(2*hz/g)+1;s=np.zeros(W*H);n=np.zeros(W*H)
st=[]  # stations of elevated roads
for ri,r in enumerate(d['roads']):
    if r['elevated']:
        for k,p in enumerate(r['pts']): st.append((ri,k,p[0],p[1],p[2]))
st=np.array(st);T=cKDTree(st[:,[2,4]])
r05=.5;W5,H5=int(2*hx/r05),int(2*hz/r05);dsm=np.full(W5*H5,-99.,np.float32)
C=[]
for f in fs:
    z=np.load(f);p=z['p'];c=z['c'];ok=(abs(p[:,0])<hx)&(abs(p[:,2])<hz);p=p[ok];c=c[ok];it=z['i'][ok]
    q=p[c==2];ix=np.clip(((q[:,0]+hx)/g+.5).astype(int),0,W-1)+W*np.clip(((q[:,2]+hz)/g+.5).astype(int),0,H-1)
    s+=np.bincount(ix,q[:,1],W*H);n+=np.bincount(ix,None,W*H)
    ix=((p[:,0]+hx)/r05).astype(int).clip(0,W5-1)+W5*((p[:,2]+hz)/r05).astype(int).clip(0,H5-1);np.maximum.at(dsm,ix,p[:,1])
    # corridor: coarse prefilter on 8 m grid of stations
    dd,_=T.query(p[:,[0,2]][::1],distance_upper_bound=16,workers=2);k=np.isfinite(dd);C.append(np.c_[p[k],it[k],c[k]].astype(np.float32))
C=np.concatenate(C);np.save(f'{S}/lp/{site}_cor.npy',C)
dem=np.where(n>3,s/np.maximum(n,1),np.nan).reshape(H,W)
i=nd.distance_transform_edt(np.isnan(dem),return_distances=False,return_indices=True);dem=dem[tuple(i)];dem=nd.median_filter(dem,3);dem=nd.gaussian_filter(dem,.7)
np.savez(f'{S}/lp/{site}_r.npz',dem=dem,dsm=dsm.reshape(H5,W5));print(site,'corridor',len(C),'dem',np.percentile(dem,[0,5,50,95,100]).round(1),'gap',float((n<=3).mean().round(3)))
# height candidates per station: peaks of the near-horizontal surface histogram within 2 m
K=cKDTree(C[:,[0,2]]);out={}
for a in st:
    idx=K.query_ball_point([a[2],a[4]],2.0)
    if len(idx)<30: continue
    y=np.sort(C[idx,1]);h,e=np.histogram(y,np.arange(-3,70,.2));hh=h[:-1]+h[1:];pk=[]
    for b in np.argsort(-hh)[:6]:
        if hh[b]<max(25,.06*len(idx)):break
        yy=float(np.median(y[(y>=e[b])&(y<e[b+2])]))
        if all(abs(yy-q[0])>1.2 for q in pk): pk.append((round(yy,2),int(hh[b])))
    out[f'{int(a[0])},{int(a[1])}']=pk
json.dump(out,open(f'{S}/lp/{site}_cand.json','w'));print(site,'stations',len(st),'with cand',len(out),'multi',sum(len(v)>1 for v in out.values()))
