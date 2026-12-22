# Assign each elevated road node to one of the measured surfaces: min-sum belief propagation over the road
# graph with grade and layer priors.  usage: <site>
import os,sys,json,numpy as np
S=os.environ['SURVEY_WORK'];ROOT=os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..'));site=sys.argv[1];hx,hz=(750,650) if site=='hakozaki' else (650,600)
d=json.load(open(f'{ROOT}/data/{site}.json'));cand={k:v for k,v in json.load(open(f'{S}/lp/{site}_cand.json')).items()}
dem=np.load(f'{S}/lp/{site}_r.npz')['dem']
def ter(x,z):
    u=np.clip((x+hx)/5,0,dem.shape[1]-1.001);v=np.clip((z+hz)/5,0,dem.shape[0]-1.001);i,j=int(u),int(v);a,b=u-i,v-j
    return (dem[j,i]*(1-a)+dem[j,i+1]*a)*(1-b)+(dem[j+1,i]*(1-a)+dem[j+1,i+1]*a)*b
M=json.load(open(f'{S}/plateau/{site}_m.json'));tri=np.array([v for m in M for v in m['t']],float).reshape(-1,3,3) if M else np.zeros((0,3,3))
nn=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]);nn/=np.linalg.norm(nn,axis=1,keepdims=True)+1e-9;up=tri[abs(nn[:,1])>.9]
def mesh(x,z):
    a,b,c=up[:,0],up[:,1],up[:,2];D=(b[:,2]-c[:,2])*(a[:,0]-c[:,0])+(c[:,0]-b[:,0])*(a[:,2]-c[:,2]);D=np.where(abs(D)<1e-9,1e-9,D)
    l=((b[:,2]-c[:,2])*(x-c[:,0])+(c[:,0]-b[:,0])*(z-c[:,2]))/D;m=((c[:,2]-a[:,2])*(x-c[:,0])+(a[:,0]-c[:,0])*(z-c[:,2]))/D
    k=(l>=0)&(m>=0)&(l+m<=1);return sorted((l*a[:,1]+m*b[:,1]+(1-l-m)*c[:,1])[k])
N={};E=[];gnd=set();own={}
for ri,r in enumerate(d['roads']):
    pv=None
    for k,p in enumerate(r['pts']):
        key=(round(p[0],1),round(p[2],1))
        if not r['elevated']: gnd.add(key);continue
        n=N.setdefault(key,dict(p=[],c={}));n['p'].append(p[1]);
        for h,w in cand.get(f'{ri},{k}',[]): n['c'].setdefault(h,'L')
        if pv: E.append((pv,key,max(1,np.hypot(pv[0]-key[0],pv[1]-key[1]))))
        pv=key
K=list(N);ix={k:i for i,k in enumerate(K)};lab=[];cost=[];src=[];dm=[]
for k in K:
    n=N[k];g=ter(*k);pr=np.mean(n['p']);L=[(h,'L') for h in n['c']]
    for h in mesh(*k):
        near=[a for a,_ in L if abs(a-h)<1.3]
        if near: dm.append(near[0]-h)
        else: L.append((h,'M'))
    # an occluded slab bottom of the mesh is not a road: drop mesh labels closer than 3 m under another
    L=[(h,s) for h,s in L if s=='L' or not any(0<a-h<3.2 for a,_ in L)]
    if k in gnd: L.append((g,'L'))
    c=[(0 if s=='L' else .5)+.12*abs(h-g-pr)+(6 if (h-g<1.8 and k not in gnd and pr>3) else 0) for h,s in L]
    if k in gnd: c=[x+4*abs(l[0]-g) for x,l in zip(c,L)]
    for q in np.arange(0,32,1.): L.append((g+q,'X'));c.append(3+.12*abs(q-pr))
    lab.append(np.array([a for a,_ in L]));src.append([s for _,s in L]);cost.append(np.array(c,float))
nb=[[] for _ in K]
for a,b,l in E: a,b=ix[a],ix[b];nb[a].append((b,l));nb[b].append((a,l))
pair={(a,b):None for a in range(len(K)) for b,_ in nb[a]}
def pw(a,b,l): D=abs(lab[a][:,None]-lab[b][None]);return .25*D+4*np.maximum(0,D-.075*l)
msg={(a,b):np.zeros(len(lab[b])) for a in range(len(K)) for b,_ in nb[a]};pws={(a,b):pw(a,b,l) for a in range(len(K)) for b,l in nb[a]}
for it in range(60):
    new={}
    for a in range(len(K)):
        tot=cost[a]+sum((msg[(b,a)] for b,_ in nb[a]),np.zeros(len(lab[a])))
        for b,_ in nb[a]:
            m=((tot-msg[(b,a)])[:,None]+pws[(a,b)]).min(0);new[(a,b)]=.5*msg[(a,b)]+.5*(m-m.min())
    msg=new
sel=[int(np.argmin(cost[a]+sum((msg[(b,a)] for b,_ in nb[a]),np.zeros(len(lab[a]))))) for a in range(len(K))]
h=np.array([lab[a][s] for a,s in enumerate(sel)]);kn=np.array([src[a][s] for a,s in enumerate(sel)])
f=kn=='X'
for it in range(600):
    for a in np.where(f)[0]:
        if nb[a]: w=np.array([1/l for _,l in nb[a]]);h[a]=np.dot(w,[h[b] for b,_ in nb[a]])/w.sum()
inn=np.array([abs(k[0])<hx and abs(k[1])<hz for k in K])
g=[(abs(h[ix[a]]-h[ix[b]])/l) for a,b,l in E if l>8]
print(site,'nodes',len(K),{s:int(((kn==s)&inn).sum()) for s in 'LMX'},'outside',int((~inn).sum()),'grade p50/95/max',np.percentile(g,[50,95,99,100]).round(3),'lidar-mesh offset',(np.median(dm).round(2),np.std(dm).round(2),len(dm)) if dm else None)
json.dump({f'{k[0]},{k[1]}':[round(float(v),2),s] for k,v,s in zip(K,h,kn)},open(f'{S}/lp/{site}_h.json','w'))
