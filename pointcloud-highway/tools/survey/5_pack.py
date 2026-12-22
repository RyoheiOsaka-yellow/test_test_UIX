# Write data/<site>.json (measured roads, terrain, PLATEAU buildings, bridge parts) or data/<site>.lpc.
# usage: 5_pack.py <site> json|lpc
# site json (measured roads / terrain / PLATEAU buildings / bridge parts) and packed survey cloud
import os,sys,json,glob,zlib,struct,numpy as np
S=os.environ['SURVEY_WORK'];ROOT=os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..'));site=sys.argv[1];what=sys.argv[2];hx,hz=(750,650) if site=='hakozaki' else (650,600);P=f'{ROOT}/data'
src=f'{S}/lp/{site}_osm.json'
if not os.path.exists(src): open(src,'w').write(open(f'{P}/{site}.json').read())
d=json.load(open(src));r=np.load(f'{S}/lp/{site}_r.npz');dem,dsm=r['dem'],r['dsm']
def ter(x,z):
    x=np.asarray(x,float);z=np.asarray(z,float);u=np.clip((x+hx)/5,0,dem.shape[1]-1.001);v=np.clip((z+hz)/5,0,dem.shape[0]-1.001);i,j=u.astype(int),v.astype(int);a,b=u-i,v-j
    return (dem[j,i]*(1-a)+dem[j,i+1]*a)*(1-b)+(dem[j+1,i]*(1-a)+dem[j+1,i+1]*a)*b
if what=='json':
    from matplotlib.path import Path
    from scipy.spatial import cKDTree
    H=json.load(open(f'{S}/lp/{site}_h.json'));C=np.load(f'{S}/lp/{site}_cor.npy');K=cKDTree(C[:,[0,2]]);stat=[0,0]
    for q in d['roads']:
        if not q['elevated']:
            for p in q['pts']: p[1]=round(float(ter(p[0],p[2])),2)
            continue
        X=np.array([[p[0],H[f'{round(p[0],1)},{round(p[2],1)}'][0],p[2]] for p in q['pts']]);meas=np.mean([H[f'{round(p[0],1)},{round(p[2],1)}'][1]!='X' for p in q['pts']])
        q['pts']=[[p[0],round(float(h),2),p[2]] for p,h in zip(q['pts'],X[:,1])];q['meas']=round(float(meas),2)
        s=np.r_[0,np.cumsum(np.hypot(*np.diff(X[:,[0,2]],axis=0).T))];
        if s[-1]<6: continue
        # parapets: first lateral bin whose returns stand 0.5–1.8 m above the deck, searched outwards per side
        u=np.arange(2,s[-1]-1,3.);Q=np.c_[[np.interp(u,s,X[:,j]) for j in range(3)]].T;t=np.gradient(Q[:,[0,2]],axis=0) if len(Q)>1 else np.array([[X[-1,0]-X[0,0],X[-1,2]-X[0,2]]]);t/=np.linalg.norm(t,axis=1,keepdims=True)+1e-9;w=q['width']/2;E=[[],[]]
        for a,tt in zip(Q,t):
            i=K.query_ball_point([a[0],a[2]],w+3.2)
            if len(i)<40: continue
            c=C[i];al=(c[:,0]-a[0])*tt[0]+(c[:,2]-a[2])*tt[1];v=(c[:,0]-a[0])*-tt[1]+(c[:,2]-a[2])*tt[0];dy=c[:,1]-a[1];k=(abs(al)<1.6)&(dy>.55)&(dy<1.9)
            for sd in(0,1):
                vv=v[k]*(1 if sd else -1);h,e=np.histogram(vv,np.arange(max(1.2,w-1.8),w+3,.3));b=np.where(h>=5)[0];E[sd].append(e[b[0]]+.15 if len(b) else np.nan)
        if len(E[0]):
            q['edge']=[round(float(np.nanmedian(e)),2) if np.mean(~np.isnan(e))>.45 else 0 for e in map(np.array,E)];stat[0]+=2;stat[1]+=sum(x>0 for x in q['edge'])
    # keep only the surveyed part of every road
    kept=[]
    for q in d['roads']:
        P3=np.array(q['pts'],float);runs=[];cur=[]
        for a,b in zip(P3[:-1],P3[1:]):
            t=np.linspace(0,1,max(2,int(np.hypot(*(b-a)[[0,2]])/2)+1));X=a+(b-a)*t[:,None];ins=(abs(X[:,0])<=hx)&(abs(X[:,2])<=hz)
            if ins.all():
                if not cur: cur=[a]
                cur.append(b)
            elif ins.any():
                i=np.where(ins)[0]
                if ins[0]:
                    if not cur: cur=[a]
                    if i[-1]>0: cur.append(X[i[-1]])
                    runs.append(cur);cur=[]
                else: cur=[X[i[0]]]+([b] if ins[-1] and i[0]<len(X)-1 else [])
            elif cur: runs.append(cur);cur=[]
        if cur: runs.append(cur)
        runs=[r for r in runs if len(r)>1]
        if runs:
            L=lambda r:sum(np.hypot(*(np.array(b)-np.array(a))[[0,2]]) for a,b in zip(r[:-1],r[1:]))
            q['pts']=[[round(float(v),2 if k==1 else 1) for k,v in enumerate(p)] for p in max(runs,key=L)];kept.append(q)
    print(site,'roads',len(d['roads']),'->',len(kept));d['roads']=kept
    names=[(b['name'],np.mean(b['pts'],axis=0)) for b in d['buildings'] if b['name']]
    B=json.load(open(f'{S}/plateau/{site}_b.json'));out=[];U=sorted({b['use'] for b in B}|{''});T=sorted({b['st'] for b in B}|{''});dh=[]
    for b in B:
        p=np.array(b['pts']);nm=b['name'];pa=Path(p)
        for n,c in names:
            if abs(c[0]-p[:,0].mean())<60 and pa.contains_point(c): nm=n;break
        a=.5*np.sum(p[:,0]*np.roll(p[:,1],-1)-np.roll(p[:,0],-1)*p[:,1]);g=float(ter(p[:,0],p[:,1]).min());eh=[]
        for i in range(len(p)):
            x,y=p[i],p[(i+1)%len(p)];e=y-x;L=np.hypot(*e)+1e-9;n=np.array([-e[1],e[0]])/L*(1 if a>0 else -1);m=x+e*np.linspace(.15,.85,max(2,min(12,int(L/1.0))))[:,None]
            hh=[]
            for o in(.9,1.5):
                q=m+n*o;iu=((q[:,0]+hx)/.5).astype(int);iv=((q[:,1]+hz)/.5).astype(int);k=(iu>=0)&(iv>=0)&(iu<dsm.shape[1])&(iv<dsm.shape[0]);v=dsm[iv[k],iu[k]];hh.append(v[v>-50])
            hh=np.concatenate(hh);h=float(np.median(hh))-g if len(hh)>2 else b['h'];eh.append(int(round(min(max(h,2.),b['h']*1.15+2)*10)))
        dh.append(np.max(eh)/10-b['h'])
        out.append(dict(id=b['id'],h=round(b['h'],1),levels=b['lv'] or max(1,round(b['h']/3.5)),lvEst=0 if b['lv'] else 1,name=nm,use=b['use'],st=b['st'],y=round(g,2),eh=eh,pts=[[round(x,1),round(z,1)] for x,z in b['pts']]))
    d['buildings']=out
    d['terrain']=dict(g=5,w=dem.shape[1],h=dem.shape[0],x0=-hx,z0=-hz,v=[int(round(x*100)) for x in dem.ravel()])
    M=json.load(open(f'{S}/plateau/{site}_m.json'));BM=[]
    for m in M:
        b=m['b'];w=max(b[3]-b[0],b[5]-b[2]);h=b[4]-b[1];g=float(ter((b[0]+b[3])/2,(b[2]+b[5])/2));t=np.array(m['t']).reshape(-1,3)
        if m['nt']>2000 or w>250: k=None  # viaduct slabs: represented by the measured alignments
        elif m['fn']!='道路橋': k='foot' if h<12 and w<120 else None
        elif b[1]<g+2.6 and h>2.4 and w<50: k='pier'
        elif w>=80 and h<9: k='bdeck'
        elif w>=80: k='tower' if h>12 else None
        elif b[1]>g+5 and h>5: k='gantry'
        else: k=None
        if k is None: continue
        V,I=np.unique((t*100).round().astype(int),axis=0,return_inverse=True);BM.append(dict(k=k,v=V.ravel().tolist(),i=I.ravel().tolist()))
    d['bridge']=BM;c={}
    for m in BM:c[m['k']]=c.get(m['k'],0)+1
    d['site']['groundY']=round(float(np.median(dem)),1);d['site']['survey']=True;j=json.dumps(d,ensure_ascii=False,separators=(',',':'));open(f'{P}/{site}.json','w').write(j)
    print(site,'json KB',len(j.encode())//1024,'bridge',c,'edges found',stat,'wall-top minus measuredHeight',np.percentile(dh,[5,50,95]).round(1),'named',sum(1 for b in out if b['name']))
else:
    A=[np.load(f) for f in sorted(glob.glob(f'{S}/lp/thin/*.npz')) if ('ohashi' if os.path.basename(f)[4:]>='2600' else 'hakozaki')==site]
    p=np.concatenate([a['p'] for a in A]);it=np.concatenate([a['i'] for a in A]);c=np.concatenate([a['c'] for a in A]);n=np.concatenate([a['n'] for a in A]);rgb=np.concatenate([a['rgb'] for a in A]);print(site,'thin total',len(p),dict(zip(*[x.tolist() for x in np.unique(c,return_counts=True)])))
    # ---- pack: Morton-ordered 4 cm grid, byte-plane split, raw deflate per stream
    rng=np.random.default_rng(1);road=np.concatenate([a['road'] for a in A]);RD=d['roads'];exw=np.array([x['kind'] in('expressway','ramp') and x['elevated'] for x in RD]+[False]);ex=exw[road]&(road>=0)
    from scipy.spatial import cKDTree
    pts=np.array([[q[0],q[2]] for x in RD if x['elevated'] for q in x['pts']]);dd,_=cKDTree(pts).query(p[:,[0,2]],distance_upper_bound=60);near=dd<34
    hvy=p[:,1]-ter(p[:,0],p[:,2])
    # second thinning to the size budget; zone index = nominal spacing after thinning
    Z=np.array([.2,.3,.45,.5,.85,1.2,1.8,3.2] if site=='ohashi' else [.2,.3,.45,.5,.9,1.2,2.05,3.4]);z=np.full(len(p),6)
    z[near]=4;z[(c==20)]=3;z[ex&np.isin(c,[17,24])]=2;z[ex&np.isin(c,[20])]=1;z[(road>=0)&(c==21)]=1;z[(road>=0)&np.isin(c,[25,29])]=0;z[(road>=0)&~ex]=2;z[c==9]=7;z[(c==11)&near]=4;z[(c==11)&~near]=5;z[(c==5)&~near]=6
    keep=np.zeros(len(p),bool)
    for k in range(8):
        i=np.where(z==k)[0]
        if not len(i):continue
        q=p[i]/Z[k];f=np.floor(q);e=((q-f-.5)**2).sum(1);key=((f[:,0].astype(np.int64)+20000)*40000+(f[:,2].astype(np.int64)+20000))*4096+(f[:,1].astype(np.int64)+300);o=np.lexsort((e,key));kk=key[o];keep[i[o[np.r_[True,kk[1:]!=kk[:-1]]]]]=True
    p,it,c,n,rgb,z=[a[keep] for a in(p,it,c,n,rgb,z)];N=len(p)
    G=.04;X=np.clip(np.round((p[:,0]+hx)/G),0,65535).astype(np.uint64);Y=np.clip(np.round((p[:,2]+hz)/G),0,65535).astype(np.uint64);h=np.clip(np.round((p[:,1]+10)/.03),0,65535).astype(np.int64)
    def sp(v):
        v=(v|(v<<np.uint64(8)))&np.uint64(0x00FF00FF);v=(v|(v<<np.uint64(4)))&np.uint64(0x0F0F0F0F);v=(v|(v<<np.uint64(2)))&np.uint64(0x33333333);return (v|(v<<np.uint64(1)))&np.uint64(0x55555555)
    m=sp(X)|(sp(Y)<<np.uint64(1));o=np.argsort(m,kind='stable');m=m[o];h=h[o]
    dm=np.diff(m.astype(np.int64),prepend=0).astype(np.uint32);dy=np.diff(h,prepend=0);zz=((dy<<1)^(dy>>63)).astype(np.uint32)
    I=np.clip((np.clip(it[o]/4200,0,1)**.62*31).round(),0,31).astype(np.uint8);cz=(c[o]|(z[o]<<5)).astype(np.uint8)
    # normals: 48 hemisphere directions + 0 = none
    J=127;gi=np.arange(J)+.5;ph=np.arccos(1-gi/J);th=np.pi*(1+5**.5)*gi;ND=np.c_[np.cos(th)*np.sin(ph),np.cos(ph),np.sin(th)*np.sin(ph)];nn=n[o];none=(nn**2).sum(1)<.5;ni=np.empty(N,np.uint8)
    for a in range(0,N,500000): ni[a:a+500000]=(np.abs(nn[a:a+500000]@ND.T)).argmax(1)+1
    ni[nn[:,1]>.988]=128;ni[none]=0
    from PIL import Image
    im=Image.fromarray(rgb[o].reshape(1,-1,3)[:, :]);smp=Image.fromarray(rgb[rng.choice(N,250000)].reshape(500,500,3)).quantize(64,method=Image.Quantize.MEDIANCUT);pal=np.array(smp.getpalette()[:192]).reshape(-1,3);T=cKDTree(pal);ci=T.query(rgb[o].astype(float))[1].astype(np.uint8)
    streams={};
    for name,a,k in(('m',dm,4),('y',zz,2)):
        for b in range(k): streams[f'{name}{b}']=((a>>(8*b))&255).astype(np.uint8)
    streams.update(i=I,c=cz,n=ni,k=ci);blob=[];hd=[]
    for k,a in streams.items():
        co=zlib.compressobj(9,zlib.DEFLATED,-15,9);b=co.compress(a.tobytes())+co.flush();blob.append(b);hd.append([k,len(b)])
    head=json.dumps(dict(v=1,n=N,x0=-hx,z0=-hz,y0=-10,g=G,gy=.03,sp=Z.tolist(),pal=pal.ravel().tolist(),nd=J,streams=hd,source='東京都デジタルツイン実現プロジェクト 区部点群データ（CC BY 4.0）を加工')).encode()
    out=b'LPC1'+struct.pack('<I',len(head))+head+b''.join(blob);open(f'{P}/{site}.lpc','wb').write(out)
    print(site,'points',N,'MB',round(len(out)/1e6,2),'B/pt',round(len(out)/N,2),{k:round(l/N,2) for k,l in hd},'zones',np.bincount(z,minlength=8).tolist());print(dict(zip(*[x.tolist() for x in np.unique(c,return_counts=True)])))
