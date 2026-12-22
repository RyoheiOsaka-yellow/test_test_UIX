# Download one 1/500 map sheet of the Tokyo ward-area airborne LiDAR (CC BY 4.0), crop it to the site and
# convert it to viewer metres.  usage: 1_fetch_lidar.py <mesh>
import sys,os,json,zipfile,struct,subprocess,numpy as np
S=os.environ['SURVEY_WORK'];ROOT=os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..'));m=sys.argv[1];out=f'{S}/lp/crop/{m}.npz'
if os.path.exists(out):sys.exit()
z=f'{S}/lp/zip/{m}.zip';os.makedirs(f'{S}/lp/zip',exist_ok=True);os.makedirs(f'{S}/lp/crop',exist_ok=True)
subprocess.run(['curl','-sS','-f','--retry','4','-m','280','-o',z,f'https://gic-tokyo.s3.ap-northeast-1.amazonaws.com/2024/dig/lp/{m}.zip'],check=True)
zf=zipfile.ZipFile(z);b=zf.read([n for n in zf.namelist() if n.lower().endswith('.las')][0]);zf.close();os.remove(z)
off=struct.unpack('<I',b[96:100])[0];rl=struct.unpack('<H',b[105:107])[0];n=struct.unpack('<I',b[107:111])[0];sc=struct.unpack('<3d',b[131:155]);of=struct.unpack('<3d',b[155:179])
a=np.frombuffer(b,np.uint8,n*rl,off).reshape(n,rl);g=lambda o,t,k:a[:,o:o+k].copy().view(t).ravel()
E,N,Z=[g(4*i,'<i4',4)*sc[i]+of[i] for i in range(3)]
A=json.load(open(f'{S}/lp/affine.json'));site='ohashi' if m[4:] >='2600' else 'hakozaki';A=A[site];hx,hz=(750,650) if site=='hakozaki' else (650,600)
dE=E-A['E0'];dN=N-A['N0'];i=A['inv'];x=i[0]*dE+i[1]*dN;zz=i[2]*dE+i[3]*dN
k=(abs(x)<hx+20)&(abs(zz)<hz+20)&(Z>-8)&(Z<330)
rgb=np.stack([g(28+2*c,'<u2',2)[k]>>8 for c in range(3)],1).astype(np.uint8)
np.savez(out,p=np.stack([x[k],Z[k],zz[k]],1).astype(np.float32),i=g(12,'<u2',2)[k],r=a[k,14],c=a[k,15],rgb=rgb,site=site);print(m,site,n,int(k.sum()),flush=True)
