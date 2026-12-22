// ================= 設備の作り込み（現地写真の特徴を形にする。全建屋） =================
// 位置・占有寸法(w,d,h)・ラベルは変えず、形だけを差し替える。「ツール」の「設備の作り込み」で従来の形と切替。
// 参照写真: ディスパー06078/06195/06197、ミル06207、タンク06084、KVタンク06085/06087、充填06088/06091、缶06158/06163、フレコン06223、ドラム06066
let fineEquip=true;
const fnOn=()=>fineEquip&&!drawMode&&!bimMode&&twinLook!=='photo';
const fnTex=new Map();
function fnCanvas(key,w,h,draw){ if(fnTex.has(key)) return fnTex.get(key); const c=document.createElement('canvas'); c.width=w; c.height=h; draw(c.getContext('2d'),w,h,sRand('fine-'+key)); const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; t.wrapS=t.wrapT=THREE.RepeatWrapping; t.anisotropy=8; fnTex.set(key,t); return t; }
function fnWear(d,w,h,r,n,cols,a=.18,maxL=60){ for(let i=0;i<n;i++){ d.fillStyle=cols[Math.floor(r()*cols.length)]; d.globalAlpha=r()*a; d.fillRect(r()*w,r()*h,1+r()*4,1+r()*maxL); } d.globalAlpha=1; }
const FN_TEX={
  steel:()=>fnCanvas('steel',512,512,(d,w,h,r)=>{ d.fillStyle='#c3c8ca'; d.fillRect(0,0,w,h); for(let i=0;i<500;i++){ d.fillStyle=r()<.5?'#ffffff':'#7f868a'; d.globalAlpha=r()*.10; d.fillRect(0,r()*h,w,1+r()*2); } d.globalAlpha=1; fnWear(d,w,h,r,160,['#6d7376','#e9ecec','#8d7f6a'],.25,50); }),
  lid:()=>fnCanvas('lid',512,512,(d,w,h,r)=>{ d.fillStyle='#a9aba6'; d.fillRect(0,0,w,h); fnWear(d,w,h,r,900,['#5d6058','#d9d9d0','#b99a3a','#7a7f7a'],.35,14); }),
  oldtank:()=>fnCanvas('oldtank',1024,256,(d,w,h,r)=>{ d.fillStyle='#8b8371'; d.fillRect(0,0,w,h); for(let i=0;i<120;i++){ const x=r()*w,y=r()*h*.8,q=20+r()*70,g=d.createRadialGradient(x,y,0,x,y,q); g.addColorStop(0,`rgba(${r()<.6?'104,78,46':'168,166,156'},${.10+r()*.22})`); g.addColorStop(1,'rgba(104,78,46,0)'); d.fillStyle=g; d.fillRect(x-q,y-q,2*q,2*q); } fnWear(d,w,h,r,260,['#4a3d2c','#b5a377','#c9c9c0'],.22,36); d.fillStyle='#596460'; d.fillRect(0,h*.84,w,h*.16); d.fillStyle='rgba(30,26,20,.45)'; d.fillRect(0,h*.83,w,3); }),
  green:()=>fnCanvas('green',512,512,(d,w,h,r)=>{ d.fillStyle='#8fae93'; d.fillRect(0,0,w,h); fnWear(d,w,h,r,420,['#5f7a63','#b9cdb8','#4c4f48','#c7b25a'],.28,46); }),
  greenDk:()=>fnCanvas('greendk',512,512,(d,w,h,r)=>{ d.fillStyle='#3c8a63'; d.fillRect(0,0,w,h); fnWear(d,w,h,r,420,['#22553c','#6db18d','#3a3d38','#8f8a62'],.32,50); }),
  mesh:x=>fnCanvas('mesh'+(x?'x':''),512,512,(d,w,h,r)=>{ d.fillStyle='#358059'; d.fillRect(0,0,w,h); d.fillStyle='#12291e'; for(let y=6;y<h;y+=12)for(let x=(y/12|0)%2?6:12;x<w;x+=12){ d.beginPath(); d.arc(x,y,3.4,0,6.3); d.fill(); } d.fillStyle='#e6eee8'; d.font='italic 700 84px sans-serif'; d.textAlign='center'; if(x) d.fillText("ATOM'X",w/2,h*.34); fnWear(d,w,h,r,200,['#22553c','#6db18d'],.3,40); }),
  duct:()=>fnCanvas('duct',64,256,(d,w,h)=>{ for(let y=0;y<h;y+=16){ const g=d.createLinearGradient(0,y,0,y+16); g.addColorStop(0,'#6f7678'); g.addColorStop(.5,'#cdd2d2'); g.addColorStop(1,'#6f7678'); d.fillStyle=g; d.fillRect(0,y,w,16); } }),
  bag:()=>fnCanvas('bag',512,512,(d,w,h,r)=>{ d.fillStyle='#c9964f'; d.fillRect(0,0,w,h); for(let i=0;i<512;i+=4){ d.fillStyle='rgba(90,60,25,.07)'; d.fillRect(i,0,2,h); d.fillRect(0,i,w,2); } d.fillStyle='#2b241c'; d.font='700 74px sans-serif'; d.textAlign='center'; d.fillText('備北粉化',w/2,h*.52); fnWear(d,w,h,r,160,['#8d6630','#e2bb7b'],.25,60); }),
  bagW:()=>fnCanvas('bagw',512,512,(d,w,h,r)=>{ d.fillStyle='#d9d7cc'; d.fillRect(0,0,w,h); for(let i=0;i<512;i+=4){ d.fillStyle='rgba(90,90,80,.06)'; d.fillRect(i,0,2,h); d.fillRect(0,i,w,2); } fnWear(d,w,h,r,160,['#a8a698','#ffffff'],.3,60); }),
  can:v=>fnCanvas('can-'+v,1024,1024,(d,w,h,r)=>{ const nx=4,ny=4,cw=w/nx,ch=h/ny; const pat={silver:null,tiger:['#e8a01c','#1d1d1c'],orangeStripe:['#f0ede4','#e0731f'],blueCheck:['#eef2f4','#2f8fce'],greenCheck:['#f0f3ee','#43a539'],gray:null}[v];
    for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){ const X=x*cw,Y=y*ch; d.save(); d.beginPath(); d.rect(X+5,Y+5,cw-10,ch-10); d.clip(); d.fillStyle=pat?pat[0]:v==='gray'?'#59605f':v==='grayGreen'?'#6f8274':'#8d9496'; d.fillRect(X,Y,cw,ch);
      if(pat&&/Check/.test(v)){ d.fillStyle=pat[1]; const q=cw/6; for(let j=0;j<8;j++)for(let i=0;i<6;i++) if((i+j)%2&&(j<2||j>4)) d.fillRect(X+i*q,Y+j*q,q,q); }
      else if(pat){ d.strokeStyle=pat[1]; d.lineWidth=cw*.17; for(let k=-2;k<6;k++){ d.beginPath(); d.moveTo(X+k*cw*.36,Y+ch); d.lineTo(X+k*cw*.36+cw*.8,Y); d.stroke(); } }
      if(!pat||!/tiger/.test(v)){ d.fillStyle='#f5f5ef'; d.fillRect(X+cw*.24,Y+ch*.34,cw*.52,ch*.26); d.fillStyle='#4b5254'; d.fillRect(X+cw*.30,Y+ch*.41,cw*.40,5); d.fillRect(X+cw*.30,Y+ch*.49,cw*.30,4); }
      else { d.fillStyle='#f3efe2'; d.fillRect(X+cw*.12,Y+ch*.38,cw*.76,ch*.22); d.fillStyle='#1d1d1c'; d.font=`700 ${cw*.15}px sans-serif`; d.textAlign='center'; d.fillText('ハードライン',X+cw/2,Y+ch*.54); }
      const g=d.createLinearGradient(X,0,X+cw,0); g.addColorStop(0,'rgba(0,0,0,.28)'); g.addColorStop(.2,'rgba(255,255,255,.12)'); g.addColorStop(.8,'rgba(255,255,255,0)'); g.addColorStop(1,'rgba(0,0,0,.30)'); d.fillStyle=g; d.fillRect(X,Y,cw,ch); d.restore(); d.fillStyle='#14181a'; d.fillRect(X,Y,cw,5); d.fillRect(X,Y,5,ch); } }),
  canTop:()=>fnCanvas('cantop',512,512,(d,w,h)=>{ const n=4,q=w/n; for(let y=0;y<n;y++)for(let x=0;x<n;x++){ d.fillStyle='#14181a'; d.fillRect(x*q,y*q,q,q); d.fillStyle='#8f9698'; d.fillRect(x*q+4,y*q+4,q-8,q-8); d.strokeStyle='#b9bfc0'; d.lineWidth=3; d.strokeRect(x*q+12,y*q+12,q-24,q-24); d.fillStyle='#d5d9d8'; d.beginPath(); d.arc(x*q+q*.3,y*q+q*.3,q*.13,0,6.3); d.fill(); d.fillStyle='#3a4042'; d.fillRect(x*q+q*.52,y*q+q*.62,q*.32,5); } }),
  liquid:c=>fnCanvas('liq-'+c,512,512,(d,w,h)=>{ d.fillStyle=c; d.fillRect(0,0,w,h); d.translate(w/2,h/2); for(let k=0;k<5;k++){ d.rotate(1.257); d.beginPath(); for(let t=0;t<60;t++){ const a=t*.13,R=8+t*4.1; d.lineTo(Math.cos(a)*R,Math.sin(a)*R); } d.strokeStyle=k%2?'rgba(255,255,255,.30)':'rgba(40,20,0,.22)'; d.lineWidth=9; d.stroke(); } }),
};
// 小さい設備（図面どおりの実寸）と大きい設備（図面なし建屋の仮配置）で形を選ぶ
function fnPick(it){ const m=Math.min(it.bw??it.w,it.bd??it.d);
  switch(it.proc){ case 'DSP': return it.noOcc?fnDeckDisper:m<2?fnPostDisper:fnDisper; case 'TNK': return m<1.7?fnOpenTank:fnTank; case 'FIL': return /小口/.test(it.name)?(K=>fnScaleFill({...K,w:1.9,d:1.2,h:1.9})):Math.max(it.bw??it.w,it.bd??it.d)<3?fnScaleFill:fnFill;
    case 'MILL': return fnMill; case 'KVT': return fnKV; case 'FRC': return fnFlexBag; case 'DRM': return fnDrums; case 'CAN': return fnCans; case 'PTK': return fnPortTank; case 'BAG': return fnBags; case 'IBC': return fnIBC; case 'RCK': return fnRack; case 'NST': return fnNest; case 'SHL': return fnShelf; } return null; }
const fnLabel=it=>(it.name.match(/(?:[A-Z]+\d?-?\d+(?:-\d+)?|\d+-\d+)/)||[''])[0];
function fineShape(it,ic){
  const FN=fnPick(it); if(!FN) return null;
  const w=it.bw??it.w,d=it.bd??it.d,h=it.h, pool=new Map(), g=new THREE.Group();
  const M=(key,o)=>{ if(!pool.has(key)) pool.set(key,new THREE.MeshStandardMaterial(o)); return pool.get(key); };
  const K={ g,w,d,h,it,ic,M, rnd:sRand('fn'+it.assetId),
    steel:()=>M('steel',{map:FN_TEX.steel(),color:0xffffff,metalness:.72,roughness:.34,side:THREE.DoubleSide}), pipe:()=>M('pipe',{color:0xb3babc,metalness:.75,roughness:.35}),
    dark:()=>M('dark',{color:0x2b3034,metalness:.35,roughness:.6}), frame:()=>M('frame',{color:0x7c868a,metalness:.45,roughness:.5}), rubber:()=>M('rubber',{color:0x17191b,roughness:.8}),
    green:()=>M('green',{map:FN_TEX.green(),metalness:.12,roughness:.55}), greenDk:()=>M('greenDk',{map:FN_TEX.greenDk(),metalness:.12,roughness:.55}), motor:()=>M('motor',{color:0x9aa3a6,metalness:.3,roughness:.5}),
    col:(c,r=.5,m=.12)=>M('c'+c+r+m,{color:c,roughness:r,metalness:m}),
    add:(geo,mat,x=0,y=0,z=0,p=g)=>{ const m=new THREE.Mesh(geo,mat); m.position.set(x,y,z); p.add(m); return m; },
    box:(a,b,c,mat,x,y,z,p)=>K.add(new THREE.BoxGeometry(a,b,c),mat,x,y,z,p), cyl:(r1,r2,L,mat,x,y,z,n=24,p,open)=>K.add(new THREE.CylinderGeometry(r1,r2,L,n,1,!!open),mat,x,y,z,p),
    tube:(pts,r,mat,p)=>K.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(q=>new THREE.Vector3(...q)),false,'catmullrom',.35),Math.max(10,pts.length*7),r,10,false),mat,0,0,0,p),
    ring:(r,t,mat,x,y,z,p)=>{ const m=K.add(new THREE.TorusGeometry(r,t,8,48),mat,x,y,z,p); m.rotation.x=Math.PI/2; return m; },
    stencil:(text,W,H,R,y,ang,color='#1c1f20',p=g)=>{ // 円筒の胴に型吹き文字
      const c=document.createElement('canvas'); c.width=512; c.height=Math.round(512*H/W); const q=c.getContext('2d'); q.fillStyle=color; q.font=`700 ${Math.round(c.height*.78)}px 'Arial Narrow',Arial,sans-serif`; q.textAlign='center'; q.textBaseline='middle'; q.fillText(text,256,c.height/2,500);
      const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; t.anisotropy=8; const th=W/R, m=new THREE.Mesh(new THREE.CylinderGeometry(R*1.004,R*1.004,H,16,1,true,ang-th/2,th),new THREE.MeshStandardMaterial({map:t,transparent:true,roughness:.6,depthWrite:false})); m.position.y=y; p.add(m); return m; },
  };
  FN(K); fnBake(g); if(['CAN','DRM','FRC','BAG','IBC'].includes(it.proc)){ const b=new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3()), k=Math.min(1,w*1.02/b.x,d*1.02/b.z); if(k<1) g.scale.set(k,Math.min(1,k*1.12),k); } const root=new THREE.Group(); root.add(g); root.userData.v3Base=g; return root;
}
// 材質ごとに1つの形へまとめる（描画負荷を抑える）。回るもの・文字は残す
function fnBake(g){
  g.updateMatrixWorld(true); const by=new Map();
  g.traverse(o=>{ if(!o.isMesh||o.userData.spin||o.material.transparent) return; (by.get(o.material)||by.set(o.material,[]).get(o.material)).push(o); });
  for(const [mat,list] of by){ if(list.length<2) continue; const geos=list.map(o=>{ const q=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone(); q.applyMatrix4(o.matrixWorld); return q; }), m=mergeGeometries(geos); geos.forEach(q=>q.dispose()); if(!m) continue; for(const o of list){ o.parent.remove(o); o.geometry.dispose(); } g.add(new THREE.Mesh(m,mat)); }
}
function fnMotor(K,x,y,z,r,H,p){ // 縦型モーター: 冷却フィン・ファンカバー・端子箱・上から垂れるケーブル（06181）
  K.cyl(r*1.25,r*1.25,.05,K.motor(),x,y+.025,z,24,p); K.cyl(r*.92,r*.92,H*.72,K.motor(),x,y+H*.38,z,24,p);
  for(let i=0;i<22;i++){ const a=i*Math.PI/11,f=K.box(.012,H*.60,r*.16,K.motor(),x+Math.sin(a)*r*.97,y+H*.38,z+Math.cos(a)*r*.97,p); f.rotation.y=a; }
  K.cyl(r*.98,r*1.02,H*.24,K.motor(),x,y+H*.86,z,24,p); K.cyl(r*.80,r*.96,.04,K.dark(),x,y+H*.99,z,24,p); K.box(r*.8,H*.34,r*.45,K.motor(),x,y+H*.42,z+r*1.12,p);
}
function fnFeet(K,r,hh,n=4,mat){ for(let i=0;i<n;i++){ const a=i*2*Math.PI/n+Math.PI/4,x=Math.cos(a)*r,z=Math.sin(a)*r,l=K.box(.11,hh,.11,mat||K.frame(),x,hh/2,z); l.rotation.y=-a; const b=K.box(.26,.03,.26,K.dark(),x,.015,z); b.rotation.y=-a; } }
// ディスパー槽: 低く広い槽（分割フタ・取っ手・中央の切り欠き）＋旋回アーム＋モーター（06078/06195/06197）
function fnDisper(K){
  const {w,d,h,it}=K, R=Math.min(w,d)*.385, th=Math.min(1.15,h*.28), cz=d/2-R-.10, zc=-d/2+.42, lab=fnLabel(it), liq={41:'#d9a11a',43:'#dfe2e2',47:'#c9971f',48:'#9c3b31'}[it.num]||['#3f78b5','#d9a11a','#b5563f','#dfe2e2'][Math.floor(K.rnd()*4)];
  K.cyl(R,R,th,K.M('old',{map:FN_TEX.oldtank(),metalness:.5,roughness:.5,side:THREE.DoubleSide}),0,th/2,cz,56,undefined,true); K.cyl(R*1.05,R*1.09,.09,K.dark(),0,.045,cz,48); K.ring(R,.035,K.steel(),0,th,cz); K.ring(R+.01,.02,K.frame(),0,th*.55,cz);
  const L=K.add(new THREE.CircleGeometry(R*.985,48),K.M('liq',{map:FN_TEX.liquid(liq),roughness:.18,metalness:.02}),0,th*.72,cz); L.rotation.x=-Math.PI/2; const spin=new THREE.Group(); spin.position.set(0,th*.72,cz); K.g.add(spin); K.g.remove(L); L.position.set(0,0,0); L.userData.spin=true; spin.add(L); spinDiscs.push(spin);
  // フタ: 奥の半分は閉、手前は1/4だけ閉（中が見える）
  const lid=(a0,a1)=>{ const s=new THREE.Shape(); s.moveTo(Math.cos(a0)*.16,Math.sin(a0)*.16); s.absarc(0,0,R*1.02,a0,a1,false); s.lineTo(Math.cos(a1)*.16,Math.sin(a1)*.16); s.absarc(0,0,.16,a1,a0,true); const q=new THREE.ExtrudeGeometry(s,{depth:.03,bevelEnabled:false,curveSegments:28}); q.rotateX(-Math.PI/2); const m=K.add(q,K.M('lid',{map:FN_TEX.lid(),metalness:.45,roughness:.55}),0,th+.02,cz); FNuv(q,R); return m; };
  lid(.02,Math.PI-.02); lid(Math.PI+.02,Math.PI*1.45);
  const hd=(a,rr)=>{ const x=Math.cos(a)*rr,z=cz-Math.sin(a)*rr,b=K.box(.30,.025,.03,K.dark(),x,th+.13,z); b.rotation.y=a+Math.PI/2; for(const s of [-1,1]) K.box(.025,.10,.025,K.dark(),x+Math.sin(a)*s*.14,th+.08,z+Math.cos(a)*s*.14); };
  hd(.6,R*.66); hd(1.57,R*.7); hd(2.5,R*.66); hd(3.7,R*.66); if(lab) for(const a of [0,1.7,-1.7]) K.stencil(lab,.95,.30,R,th*.56,a,'#100e0a').position.z=cz;
  // 支柱・アーム・モーター
  const ay=Math.min(h*.60,2.35), top=h-ay-.30;
  K.cyl(.34,.40,.10,K.green(),0,.05,zc,28); K.cyl(.23,.27,ay*.55,K.green(),0,ay*.275,zc,28); K.cyl(.29,.29,.08,K.green(),0,ay*.55,zc,28); K.cyl(.15,.15,ay*.45,K.pipe(),0,ay*.77,zc,24); K.cyl(.045,.045,ay*.5,K.pipe(),.27,ay*.68,zc,12);
  const len=cz-zc, s=new THREE.Shape(), hw=.30; s.moveTo(-hw*1.15,-.42); s.lineTo(hw*1.15,-.42); s.lineTo(hw,len); s.absarc(0,len,hw,0,Math.PI,false); s.lineTo(-hw*1.15,-.42); const ag=new THREE.ExtrudeGeometry(s,{depth:.34,bevelEnabled:true,bevelSize:.03,bevelThickness:.03,bevelSegments:2,curveSegments:16}); ag.rotateX(Math.PI/2); FNuv(ag,1.4); K.add(ag,K.green(),0,ay+.32,zc);
  fnMotor(K,0,ay+.35,zc-.02,.26,Math.max(.55,Math.min(1.0,top)),undefined); K.box(.34,.22,.012,K.col(0xf0c419,.6),0,ay+.17,cz+hw+.035).rotation.x=0; 
  K.cyl(.10,.13,.22,K.motor(),0,ay-.10,cz,20); K.cyl(.036,.036,ay-th*.5,K.pipe(),0,(ay+th*.5)/2,cz,14);
  K.tube([[.10,ay+1.15,zc],[.42,ay+1.45,zc-.05],[.72,ay+.9,zc-.05],[.66,.9,zc],[.62,.1,zc]],.035,K.rubber());
  // 配管マニホールド（槽の脇）
  for(let i=0;i<4;i++){ const x=-.62-i*.17,z=zc+.05; K.cyl(.035,.035,.75,K.pipe(),x,.40,z,10); K.cyl(.055,.055,.06,K.pipe(),x,.62,z,10); K.box(.02,.02,.16,i%2?K.col(0x2f6db3):K.col(0xb5352c),x,.67,z+.05); } K.box(.80,.05,.05,K.frame(),-.87,.32,zc);
}
function FNuv(geo,s){ geo.computeBoundingBox(); const p=geo.attributes.position,u=geo.attributes.uv; for(let i=0;i<p.count;i++) u.setXY(i,(p.getX(i)+p.getY(i)*.4)/(2*s)+.5,(p.getZ(i)+p.getY(i)*.6)/(2*s)+.5); }
// ATOM'X 分散ミル: 濃緑の下箱（パンチングパネル）＋若草色の上箱＋メッキ円筒＋受けポット＋蛇腹ダクト（06207）
function fnMill(K0){
  const k0=Math.min(1,Math.max(.36,K0.w/3.0)), inner=new THREE.Group(); inner.scale.setScalar(k0); K0.g.add(inner);
  const K={...K0,w:K0.w/k0,d:Math.max(K0.d/k0,1.9),h:K0.h/k0}; const re=(f)=>(...a)=>{ const m=f(...a); if(m.parent===K0.g) inner.add(m); return m; }; for(const q of ['add','box','cyl','tube','ring']) K[q]=re(K0[q]);
  const {w,d,h}=K, atomx=/ATOM/.test(K0.it.name), bw=w*.62,bd=d*.72,x0=-w*.14,h1=h*.40,h2=h*.32,f=bd/2;
  K.box(bw*1.05,.10,bd*1.05,K.dark(),x0,.05,0); K.box(bw,h1,bd,K.greenDk(),x0,.10+h1/2,0); K.box(bw*1.04,.09,bd*1.04,K.green(),x0,.10+h1+.045,0); K.box(bw*.94,h2,bd*.9,K.green(),x0,.19+h1+h2/2,0);
  const pn=K.add(new THREE.PlaneGeometry(bw*.80,h1*.78),K.M('mesh',{map:FN_TEX.mesh(atomx),roughness:.6}),x0,.10+h1*.5,f+.012);
  K.box(.018,h2*.94,.012,K.dark(),x0,.19+h1+h2/2,bd*.45+.006); K.box(.22,.12,.012,K.pipe(),x0-bw*.28,.19+h1+h2*.22,bd*.45+.008); K.cyl(.035,.035,.02,K.dark(),x0-bw*.32,.19+h1+h2*.62,bd*.45+.01,14).rotation.x=Math.PI/2;
  const ty=.19+h1+h2; K.box(bw*.94,.06,bd*.9,K.greenDk(),x0,ty+.03,0);
  // 円筒ベッセル
  const vx=x0+bw*.34,vz=f+.22; K.cyl(.16,.16,h2*1.05,K.steel(),vx,.24+h1+h2*.52,vz,28); K.cyl(.20,.20,.05,K.pipe(),vx,.24+h1,vz,28); K.cyl(.19,.19,.05,K.pipe(),vx,.24+h1+h2*1.05,vz,28); K.cyl(.05,.05,.22,K.pipe(),vx,.24+h1+h2*1.18,vz,14); K.box(.10,.06,.24,K.frame(),vx,.24+h1+h2*.5,f+.05);
  // 受けポット＋立ち上がり配管
  const px=x0+bw*.62,pz=f+.02,py=h1*1.02; K.cyl(.30,.27,.46,K.steel(),px,py,pz,36,undefined,true); K.ring(.30,.022,K.pipe(),px,py+.23,pz); const lq=K.add(new THREE.CircleGeometry(.285,32),K.col(0x6b7f3a,.2,.02),px,py+.12,pz); lq.rotation.x=-Math.PI/2; K.cyl(.27,.08,.14,K.steel(),px,py-.30,pz,28); K.cyl(.045,.045,py-.30,K.pipe(),px,(py-.30)/2+.02,pz,12); K.cyl(.075,.075,.08,K.pipe(),px,py*.45,pz,14); K.box(.22,.025,.03,K.col(0xb5352c),px+.08,py*.45+.06,pz);
  K.cyl(.04,.04,h2*1.2,K.pipe(),px,py+.10+h2*.6,pz,12); K.tube([[px,py+.1+h2*1.18,pz],[px-.02,ty+.12,pz-.10],[vx+.05,ty+.14,vz-.05],[vx,ty+.05,vz]],.04,K.pipe());
  // 横置きモーター・操作盤・蛇腹ダクト
  const mx=x0+bw*.5+.34; const m=K.cyl(.20,.20,.56,K.motor(),mx,.19+h1+h2*.45,-bd*.12,24); m.rotation.z=Math.PI/2; const mb=K.cyl(.21,.21,.10,K.dark(),mx+.32,.19+h1+h2*.45,-bd*.12,24); mb.rotation.z=Math.PI/2;
  K.box(.10,1.15,.10,K.frame(),x0-bw*.5-.18,.58,f*.7); K.box(.32,.42,.16,K.M('panel',{color:0xc9ccc4,roughness:.5,metalness:.2}),x0-bw*.5-.18,1.30,f*.7); K.box(.18,.09,.01,K.M('scr',{color:0x123126,emissive:0x35d07f,emissiveIntensity:.6}),x0-bw*.5-.18,1.38,f*.7+.085); for(let i=0;i<3;i++) K.cyl(.02,.02,.02,K.col([0xb5352c,0x3fae5a,0xe2c23a][i],.4),x0-bw*.5-.25+i*.07,1.20,f*.7+.09,12).rotation.x=Math.PI/2;
  K.tube([[x0-bw*.18,ty,-bd*.1],[x0-bw*.18,ty+(h-ty)*.55,-bd*.1],[x0-bw*.30,h-.18,-bd*.16],[x0-bw*.52,h-.14,-bd*.34],[x0-bw*.60,h-.16,-d*.5]],.15,K.M('duct',{map:FN_TEX.duct(),metalness:.5,roughness:.45})).material.map.repeat.set(1,1);
  K.tube([[x0-bw*.4,h1*.9,f+.02],[x0-bw*.2,h1*.45,f+.16],[x0+bw*.1,h1*.25,f+.2],[x0+bw*.3,.06,f+.3]],.03,K.col(0x2b5f86,.6));
}
// 調合槽: 鏡板のステンレスタンクを4本のアングル脚で支える（06084 T-203）
function fnTank(K){
  const {w,d,h,it}=K, R=Math.min(w,d)*.36, y0=h*.34, H=h*.86-y0;
  K.cyl(R,R,H,K.steel(),0,y0+H/2,0,64,undefined,true); const dish=K.add(new THREE.SphereGeometry(R,48,12,0,Math.PI*2,Math.PI/2,Math.PI/2),K.steel(),0,y0,0); dish.scale.y=.34; const cap=K.add(new THREE.SphereGeometry(R*.985,48,10,0,Math.PI*2,0,Math.PI/2),K.steel(),0,y0+H,0); cap.scale.y=.14;
  K.ring(R+.03,.045,K.pipe(),0,y0+H,0); K.ring(R+.004,.012,K.pipe(),0,y0+.06,0); K.ring(R+.004,.010,K.pipe(),0,y0+H*.52,0);
  for(let i=0;i<4;i++){ const a=i*Math.PI/2+Math.PI/4,x=Math.sin(a)*(R+.05),z=Math.cos(a)*(R+.05),L=y0+H*.36,q=new THREE.Group(); q.position.set(x,0,z); q.rotation.y=a; K.g.add(q); K.box(.16,L,.025,K.frame(),0,L/2,0,q); K.box(.025,L,.10,K.frame(),.07,L/2,-.04,q); K.box(.30,.03,.26,K.dark(),0,.015,0,q); }
  if(fnLabel(it)) for(const a of [0,2.1,4.2]) K.stencil(fnLabel(it),.92,.27,R,y0+H*.60,a); for(const [yy,L] of [[.30,.5],[.36,.34],[.18,.44]]) K.stencil('▬▬▬',L,.05,R,y0+H*yy,.72,'#8a5a3a');
  const lb=K.add(new THREE.CylinderGeometry(R*1.005,R*1.005,.16,6,1,true,-.62,.15),K.col(0xc65a7c,.6),0,y0+H*.82,0);
  // 底弁・配管・ストレーナ、上部の攪拌機とマンホール
  K.cyl(.055,.055,.24,K.pipe(),0,y0-R*.34-.10,0,14); K.cyl(.09,.09,.07,K.pipe(),0,y0-R*.34-.20,0,16); const py=Math.max(.22,y0-R*.34-.26); const p1=K.cyl(.045,.045,R*1.7,K.pipe(),R*.55,py,0,12); p1.rotation.z=Math.PI/2; K.cyl(.09,.07,Math.min(.4,py*.9),K.steel(),R*.62,py-Math.min(.2,py*.45),0,18); K.box(.20,.02,.03,K.col(0xb5352c),R*1.0,py+.09,0); K.cyl(.045,.045,py,K.pipe(),R*1.40,py/2,0,12);
  const ty=y0+H+R*.13; K.cyl(.20,.20,.05,K.pipe(),0,ty,0,24); fnMotor(K,0,ty+.03,0,.17,Math.max(.32,h-ty-.05)); K.cyl(.22,.22,.09,K.pipe(),R*.55,ty-.04,R*.2,24); K.box(.30,.025,.03,K.dark(),R*.55,ty+.04,R*.2); K.cyl(.05,.05,.30,K.pipe(),-R*.5,ty+.08,-R*.2,12);
  K.tube([[-R*.5,ty+.22,-R*.2],[-R*.75,ty+.34,-R*.4],[-R*1.12,ty+.1,-R*.5],[-R*1.14,y0+H*.4,-R*.5],[-R*1.14,.1,-R*.5]],.04,K.pipe());
}
// KVタンク: 塗装の大径タンク（鏡板底・型吹き番号・黄色の頭上注意札）を鉄骨の架台で受ける（06085/06087）
function fnKV(K){
  const {w,d,h,it}=K, R=Math.min(w,d)*.40, y0=h*.36, H=h*.80-y0, C={green:0x2f9e68,pink:0xb8485c,red:0xa3312b}[it.kv]||0x2f9e68, body=K.M('kv',{color:C,roughness:.38,metalness:.12}), beam=K.M('beam',{color:0xb9ad8c,roughness:.6,metalness:.2});
  K.cyl(R,R,H,body,0,y0+H/2,0,64); const b=K.add(new THREE.SphereGeometry(R,48,14,0,Math.PI*2,Math.PI/2,Math.PI/2),body,0,y0,0); b.scale.y=.42; const c=K.add(new THREE.SphereGeometry(R,48,12,0,Math.PI*2,0,Math.PI/2),body,0,y0+H,0); c.scale.y=.24;
  K.ring(R+.012,.022,body,0,y0+.04,0); K.ring(R+.012,.022,body,0,y0+H-.02,0);
  const fy=y0+H*.30,S=R+.12; for(const sx of [-1,1])for(const sz of [-1,1]){ K.box(.16,fy+.1,.05,beam,sx*S,(fy+.1)/2,sz*S+.055); K.box(.16,fy+.1,.05,beam,sx*S,(fy+.1)/2,sz*S-.055); K.box(.04,fy+.1,.10,beam,sx*S,(fy+.1)/2,sz*S); K.box(.32,.03,.32,K.dark(),sx*S,.015,sz*S); }
  for(const s of [-1,1]){ K.box(S*2+.16,.20,.06,beam,0,fy,s*S); K.box(.06,.20,S*2+.16,beam,s*S,fy,0); }
  K.stencil((it.name.match(/KV-\d+/)||['KV'])[0],1.05,.36,R,y0+H*.66,0,'#141a16'); K.stencil((it.name.match(/KV-\d+/)||['KV'])[0],1.05,.36,R,y0+H*.66,Math.PI,'#141a16');
  for(const a of [-.35,.5,2.7]){ const q=fnCanvas('zujo',256,96,(p,W,HH)=>{ p.fillStyle='#f0c419'; p.fillRect(0,0,W,HH); p.strokeStyle='#1a1a1a'; p.lineWidth=5; p.strokeRect(4,4,W-8,HH-8); p.fillStyle='#1a1a1a'; p.font='700 52px sans-serif'; p.textAlign='center'; p.textBaseline='middle'; p.fillText('頭上注意',W/2,HH/2+2); }); K.add(new THREE.CylinderGeometry(R*1.006,R*1.006,.15,8,1,true,a-.2/R,.4/R),K.M('zujo',{map:q,roughness:.6}),0,y0+.18,0); }
  // 底弁→充填ホース、上部攪拌機、ダクト、はしご
  const by=y0-R*.42; K.cyl(.09,.12,.12,K.pipe(),0,by-.04,0,18); K.cyl(.06,.06,.26,K.pipe(),0,by-.20,0,14); K.box(.26,.025,.035,K.col(0x2f6db3),.10,by-.18,.06); K.tube([[0,by-.32,0],[.04,by-.52,.06],[.30,by*.45,.24],[.42,.30,.40],[.44,.06,.55]],.05,K.col(0x8b9395,.6));
  const ty=y0+H+R*.23; K.cyl(.26,.30,.10,K.motor(),0,ty,0,28); fnMotor(K,0,ty+.05,0,.21,Math.max(.4,h-ty-.08)); K.cyl(.24,.24,.10,K.pipe(),R*.52,ty-.06,-R*.1,24); K.box(.34,.03,.03,K.dark(),R*.52,ty+.03,-R*.1);
  K.tube([[-R*.45,ty-.1,-R*.1],[-R*.45,ty+.22,-R*.1],[-R*.75,ty+.40,-R*.3],[-R*1.15,ty+.38,-R*.7]],.13,K.M('duct',{map:FN_TEX.duct(),metalness:.5,roughness:.45}));
  const lx=S+.10; for(const s of [-.18,.18]) K.box(.035,ty-.1,.035,K.col(0xd8b01e,.55),lx,(ty-.1)/2+.05,s); for(let y=.3;y<ty-.1;y+=.30) K.box(.025,.025,.36,K.col(0xd8b01e,.55),lx,y,0);
}
// 充填ライン: ホイールコンベヤ＋充填ヘッドの門＋制御盤＋流れる缶。KOYOは桃・紫の筐体（06088/06091）
function fnFill(K){
  const {w,d,h,it}=K, along=d>w, L=(along?d:w)*.94, W=Math.min(along?w:d,2.3), koyo=it.variant==='koyo', g=new THREE.Group(); if(along) g.rotation.y=Math.PI/2; K.g.add(g);
  const B=(a,b,c,m,x,y,z)=>K.box(a,b,c,m,x,y,z,g), y=.80, cw=W*.36, al=K.M('al',{color:0xc4cacb,metalness:.6,roughness:.4}), base=koyo?K.col(0x7a4fa0,.45):K.green(), base2=koyo?K.col(0xc84a86,.45):K.greenDk();
  for(const s of [-1,1]){ B(L,.12,.05,al,0,y,s*cw/2); for(let i=0;i<=6;i++) B(.05,y-.06,.05,K.frame(),-L/2+.1+i*(L-.2)/6,(y-.06)/2,s*(cw/2-.02)); }
  for(let i=0;i<=6;i++) B(.04,.04,cw,K.frame(),-L/2+.1+i*(L-.2)/6,.25,0); const n=Math.floor(L/.115); for(let i=0;i<n;i++){ const r=K.cyl(.036,.036,cw-.05,K.pipe(),-L/2+.06+i*.115,y+.035,0,10,g); r.rotation.x=Math.PI/2; }
  // 充填機本体
  const mx=-L*.06; B(1.15,.74,W*.42,base2,mx,.37,-W*.28); B(1.05,h*.40,W*.34,base,mx,.74+h*.20,-W*.30); B(1.25,.16,W*.62,base,mx,h*.83,-W*.12); for(const s of [-.5,.5]){ const p=K.cyl(.035,.035,h*.80-y,K.pipe(),mx+s,y+(h*.80-y)/2,W*.14,12,g); }
  for(let i=0;i<4;i++){ const x=mx-.39+i*.26; K.cyl(.05,.05,.34,K.steel(),x,h*.83-.24,.0,16,g); K.cyl(.028,.014,.20,K.pipe(),x,h*.83-.50,0,12,g); K.tube([[x,h*.83+.08,0],[x,h*.93,-.02],[x+.04,h*.95,-W*.12],[x+.04,h*.86,-W*.24]],.024,K.col(0xdfe3e2,.4),g); }
  if(koyo){ const cv=K.M('cover',{color:0xbfd9e2,transparent:true,opacity:.22,roughness:.1,metalness:.1,depthWrite:false}); B(1.30,.66,W*.44,cv,mx,y+.38,W*.02); for(const sx of [-1,1])for(const sz of [-1,1]) B(.035,.68,.035,al,mx+sx*.65,y+.38,W*.02+sz*W*.22); }
  else { B(.70,.30,.02,K.M('bd',{color:0xe9ebe4,roughness:.6}),mx,.74+h*.27,-W*.30+W*.171); }
  // 制御盤・表示灯・缶
  const bx=mx+1.25; B(.62,1.55,.40,K.M('cab',{color:0xd3cfc0,roughness:.5,metalness:.15}),bx,.80,-W*.34); B(.26,.17,.012,K.M('scr',{color:0x10261f,emissive:0x39c98b,emissiveIntensity:.65}),bx-.10,1.30,-W*.34+.207); for(let i=0;i<4;i++){ const q=K.cyl(.022,.022,.02,K.col([0xb5352c,0x3fae5a,0xe2c23a,0xe9ebe4][i],.4),bx-.18+i*.10,1.08,-W*.34+.21,12,g); q.rotation.x=Math.PI/2; } for(let i=0;i<3;i++) K.cyl(.04,.04,.09,K.M('lt'+i,{color:[0xc8372d,0xe2a21e,0x3fae5a][i],emissive:[0xc8372d,0xe2a21e,0x3fae5a][i],emissiveIntensity:i===2?.7:.12}),bx+.2,1.80-i*.09,-W*.34,14,g);
  const cs=koyo?.17:.24,ch=koyo?.18:.35; for(let i=0;i<Math.floor(L/.34);i++){ const x=-L/2+.25+i*.34; if(Math.abs(x-mx)>.62||i%2===0){ if(koyo){ K.cyl(.08,.08,ch,K.steel(),x,y+.075+ch/2,0,20,g); K.ring(.08,.008,K.pipe(),x,y+.075+ch,0,g); } else { B(cs,ch,cs,K.M('can1',{map:FN_TEX.steel(),color:0xffffff,metalness:.6,roughness:.4}),x,y+.075+ch/2,0); B(cs*.94,.012,cs*.94,K.dark(),x,y+.075+ch,0); K.cyl(.032,.032,.03,K.col(0xe6e8e4,.4),x-.05,y+.09+ch,.05,12,g); } } }
  // 梱包の作業台
  B(.9,.05,W*.34,K.col(0xa98a5c,.8),L*.36,.86,W*.36); for(const sx of [-1,1])for(const sz of [-1,1]) B(.05,.84,.05,K.frame(),L*.36+sx*.40,.42,W*.36+sz*W*.14); B(.36,.26,.30,K.col(0xb98f55,.85),L*.36-.16,1.02,W*.36); B(.36,.26,.30,K.col(0xb98f55,.85),L*.36+.22,1.02,W*.36);
}
function fnPallet(K,x,y,z,s=1.1,plastic){ const m=plastic?K.col(0x33383b,.7):K.col(0xa27f4e,.85); for(let i=0;i<5;i++){ K.box(s*.16,.022,s,m,x-s*.42+i*s*.21,y+.128,z); } for(const q of [-1,0,1]){ K.box(s,.085,.09,m,x,y+.072,z+q*s*.44); } for(const q of [-1,0,1]) K.box(s*.12,.022,s,m,x+q*s*.44,y+.018,z); return y+.14; }
function fnGrid(K,cell){ const nx=Math.max(1,Math.floor(K.w*.98/cell)),nz=Math.max(1,Math.floor(K.d*.98/cell)),px=Math.min(cell*1.06,K.w/nx),pz=Math.min(cell*1.06,K.d/nz),o=[]; for(let i=0;i<nx;i++)for(let k=0;k<nz;k++) o.push([(i-(nx-1)/2)*px,(k-(nz-1)/2)*pz,i,k]); return o; }
// 一斗缶のパレット積み: 1.1m角パレット×段。缶は実寸相当（約27cm角×35cm）
function fnCans(K){
  const v=K.it.variant||'silver', side=K.M('can',{map:FN_TEX.can(FN_CANV[v]||'silver'),roughness:.45,metalness:v==='silver'||v==='gray'?.45:.15}), top=K.M('ctop',{map:FN_TEX.canTop(),roughness:.45,metalness:.45});
  for(const [x,z,i,k] of fnGrid(K,1.16)){ let y=0; const tiers=K.h<2.4?1:((i*3+k*5)%4===3)?1:2; for(let t=0;t<tiers;t++){ y=fnPallet(K,x,y,z); const H=Math.min(1.40,Math.max(1.05,K.h-.14)); for(const [ry,dx,dz] of [[0,0,1],[Math.PI,0,-1],[Math.PI/2,1,0],[-Math.PI/2,-1,0]]){ const m=K.add(new THREE.PlaneGeometry(1.08,H),side,x+dx*.54,y+H/2,z+dz*.54); m.rotation.y=ry; } const c=K.add(new THREE.PlaneGeometry(1.08,1.08),top,x,y+H,z); c.rotation.x=-Math.PI/2; y+=H+.004; } }
}
const FN_CANV={silver:'silver',gray:'gray',tiger:'tiger',orangeStripe:'orangeStripe',blueCheck:'blueCheck',greenCheck:'greenCheck',grayGreen:'grayGreen'};
// フレコン: 布目の四角い袋＋吊りベルト（06223）
function fnFlexBag(K){
  const br=/備北/.test(K.it.name), mat=K.M('fb',{map:br?FN_TEX.bag():FN_TEX.bagW(),roughness:.95}), st=K.col(br?0x3a2c1a:0x3d5f86,.9);
  for(const [x,z,i,k] of fnGrid(K,1.14)){ let y=0; const tiers=K.h<2.2?1:(i+k)%2?1:2; for(let t=0;t<tiers;t++){ y=fnPallet(K,x,y,z); const H=1.12,q=new THREE.BoxGeometry(1.0,H,1.0,10,10,10),p=q.attributes.position; for(let n=0;n<p.count;n++){ const X=p.getX(n),Y=p.getY(n)/H,Z=p.getZ(n),b=1+.07*Math.cos(Y*3.0)-.02, rr=Math.max(Math.abs(X),Math.abs(Z)), c=Math.min(Math.abs(X),Math.abs(Z)), f=b*(1-.10*Math.pow(c/.5,4)*(rr>.45?1:0)); p.setXYZ(n,X*f,p.getY(n)+(Y>.45?.05*Math.cos(X*3)*Math.cos(Z*3)-.02:0),Z*f); } q.computeVertexNormals(); K.add(q,mat,x,y+H/2,z);
      for(const sx of [-1,1])for(const sz of [-1,1]){ K.tube([[x+sx*.45,y+H*.55,z+sz*.50],[x+sx*.45,y+H*1.02,z+sz*.47],[x+sx*.36,y+H+.14,z+sz*.38],[x+sx*.47,y+H*1.02,z+sz*.42]],.022,st); } y+=H+.02; } }
}
// ドラム: 200L（直径58cm・高さ88cm）を4本ずつパレットに（06066）
function fnDrums(K){
  const cols=/溶剤/.test(K.it.name)?[0x1f4f93,0x1f4f93,0x23703f,0x23703f]:[0x1d3557,0x8c9497,0x23703f,0x1d3557];
  for(const [x,z,i,k] of fnGrid(K,1.22)){ let y=0; const tiers=K.h<1.7?1:(i+k)%3===2?1:2; for(let t=0;t<tiers;t++){ y=fnPallet(K,x,y,z,1.18,true); for(let n=0;n<4;n++){ const X=x+(n%2?.295:-.295),Z=z+(n>1?.295:-.295),m=K.col(cols[(n+i+k+t)%4],.36,.35); K.cyl(.285,.285,.86,m,X,y+.43,Z,28); for(const yy of [.015,.30,.57,.85]) K.ring(.288,.012,m,X,y+yy,Z); K.cyl(.262,.262,.012,K.motor(),X,y+.855,Z,24); K.cyl(.035,.035,.02,K.pipe(),X+.16,y+.868,Z,12); const lb=K.add(new THREE.CylinderGeometry(.2875,.2875,.24,6,1,true,(n>1?0:Math.PI)-.42,.84),K.M('lbl',{color:0xe9e8df,roughness:.8}),X,y+.44,Z); } y+=.89; } }
}

// ---------------- ここから全建屋への展開で追加 ----------------
Object.assign(FN_TEX,{
  drum:()=>fnCanvas('potside',1024,256,(d,w,h,r)=>{ d.fillStyle='#8f9390'; d.fillRect(0,0,w,h); for(let i=0;i<260;i++){ const x=r()*w,L=20+r()*150; d.fillStyle=['#e8e6da','#c9a02e','#2c2e2c','#6d8f6b','#a9463c','#3f6fa3','#b7bab6'][Math.floor(r()*7)]; d.globalAlpha=.10+r()*.38; d.fillRect(x,r()*60,1+r()*5,L); } d.globalAlpha=1; fnWear(d,w,h,r,300,['#4c504e','#cfd2cf'],.3,40); }),
  paperbag:c=>fnCanvas('pbag'+c,512,256,(d,w,h,r)=>{ d.fillStyle={kraft:'#b98d57',white:'#dcdcd4',ochre:'#b08a2c'}[c]; d.fillRect(0,0,w,h); for(let i=0;i<70;i++){ d.strokeStyle=r()<.5?'rgba(60,40,15,.16)':'rgba(255,245,220,.18)'; d.lineWidth=1+r()*2; d.beginPath(); const x=r()*w,y=r()*h; d.moveTo(x,y); d.lineTo(x+(r()-.5)*90,y+(r()-.5)*40); d.stroke(); } d.fillStyle=c==='white'?'#b83a36':'#3a2c1c'; d.font='700 44px sans-serif'; d.textAlign='center'; d.fillText({kraft:'PIGMENT',white:'酸化チタン',ochre:'ソフトン'}[c],w/2,h*.56); }),
  bagside:c=>fnCanvas('bside'+c,512,512,(d,w,h,r)=>{ const base={kraft:'#b98d57',white:'#dcdcd4',ochre:'#b08a2c'}[c], n=7, q=h/n; d.fillStyle='#1d1a14'; d.fillRect(0,0,w,h); for(let y=0;y<n;y++){ const m=y%2?2:3; for(let x=0;x<m;x++){ const X=x*w/m+3,Y=y*q+3,W=w/m-6,H=q-6,g=d.createLinearGradient(0,Y,0,Y+H); d.fillStyle=base; d.beginPath(); d.roundRect(X,Y,W,H,16); d.fill(); g.addColorStop(0,'rgba(255,255,255,.22)'); g.addColorStop(.5,'rgba(0,0,0,0)'); g.addColorStop(1,'rgba(0,0,0,.38)'); d.fillStyle=g; d.fill(); d.strokeStyle='rgba(0,0,0,.12)'; for(let k=0;k<4;k++){ const a=X+r()*W; d.beginPath(); d.moveTo(a,Y+4); d.lineTo(a+(r()-.5)*30,Y+H-4); d.stroke(); } } } }),
  carton:()=>fnCanvas('carton',512,512,(d,w,h,r)=>{ const n=4,m=3; for(let y=0;y<n;y++)for(let x=0;x<m;x++){ const X=x*w/m,Y=y*h/n,W=w/m,H=h/n; d.fillStyle='#2a2116'; d.fillRect(X,Y,W,H); d.fillStyle=r()<.5?'#c29a63':'#bb925a'; d.fillRect(X+2,Y+2,W-4,H-4); d.fillStyle='#b3262b'; d.fillRect(X+8,Y+H*.44,W-16,H*.30); d.fillStyle='#fff'; d.font='700 21px sans-serif'; d.textAlign='center'; d.fillText('アトムペイント',X+W/2,Y+H*.64,W-26); d.fillStyle='rgba(255,240,205,.5)'; d.fillRect(X+2,Y+H*.10,W-4,6); } }),
  cage:()=>fnCanvas('cage',512,512,(d,w,h)=>{ d.clearRect(0,0,w,h); d.strokeStyle='#b9c0c2'; d.lineWidth=11; for(let k=0;k<=6;k++){ d.beginPath(); d.moveTo(k*w/6,0); d.lineTo(k*w/6,h); d.stroke(); } for(let k=0;k<=5;k++){ d.beginPath(); d.moveTo(0,k*h/5); d.lineTo(w,k*h/5); d.stroke(); } }),
});
// 長手方向を x にそろえた作業用グループ
function fnAlong(K){ const g=new THREE.Group(), t=K.d>K.w; if(t) g.rotation.y=Math.PI/2; K.g.add(g); return {g,L:t?K.d:K.w,W:t?K.w:K.d,B:(a,b,c,m,x,y,z)=>K.box(a,b,c,m,x,y,z,g)}; }
// パレット上の荷（缶・段ボール・紙袋）。w×dの底面に高さHで積む
function fnLoad(K,p,x,y,z,w,d,H,kind){
  const [side,top]=kind.startsWith('can:')?[K.M(kind,{map:FN_TEX.can(kind.slice(4)),roughness:.45,metalness:.3}),K.M('ctop',{map:FN_TEX.canTop(),roughness:.45,metalness:.45})]:kind==='carton'?[K.M('carton',{map:FN_TEX.carton(),roughness:.85}),K.col(0xbd955f,.9)]:[K.M('bs'+kind,{map:FN_TEX.bagside(kind),roughness:.95}),K.M('pb'+kind,{map:FN_TEX.paperbag(kind),roughness:.95})];
  for(let i=0;i<5;i++) K.box(w*.17,.022,d,K.col(0xb27c3e,.85),x-w*.41+i*w*.205,y+.118,z,p); for(const q of [-1,0,1]) K.box(w,.085,.08,K.col(0xb27c3e,.85),x,y+.062,z+q*d*.43,p);
  y+=.13; for(const [ry,dx,dz,a] of [[0,0,1,w],[Math.PI,0,-1,w],[Math.PI/2,1,0,d],[-Math.PI/2,-1,0,d]]){ const m=K.add(new THREE.PlaneGeometry(a*.97,H),side,x+dx*w*.485,y+H/2,z+dz*d*.485,p); m.rotation.y=ry; } const t=K.add(new THREE.PlaneGeometry(w*.97,d*.97),top,x,y+H,z,p); t.rotation.x=-Math.PI/2;
}
const FN_LOADS=['can:silver','can:greenCheck','carton','can:blueCheck','kraft','can:gray','white','can:tiger'];
// パレットラック: 薄緑の支柱（穴あき）と梁、段ごとに荷（06042/06214）
function fnRack(K){
  const {g,L,W,B}=fnAlong(K), h=K.h, n=Math.max(1,Math.round(L/2.6)), bw=(L-.12)/n, lv=Math.max(2,Math.round(h/1.65)), lh=(h-.15)/lv, raw=/原料/.test(K.it.name), up=K.M('up',{color:raw?0xc9c6b4:0xa9b795,roughness:.55,metalness:.25}), bm=K.M('bm',{color:raw?0x2f7fc0:0xb7c69a,roughness:.5,metalness:.2});
  for(let i=0;i<=n;i++){ const x=-L/2+.06+i*bw; for(const s of [-1,1]){ B(.09,h,.07,up,x,h/2,s*(W/2-.06)); B(.16,.02,.14,K.dark(),x,.01,s*(W/2-.06)); } for(let y=.3;y<h-.5;y+=.95){ const q=B(.03,Math.hypot(W-.12,.9),.03,up,x,y+.45,0); q.rotation.x=Math.atan2(W-.12,.9)*((Math.round(y/.95))%2?1:-1); } }
  const pn=Math.max(1,Math.floor(bw/1.15)), pw=Math.min(1.12,(bw-.16)/pn-.05), dn=Math.max(1,Math.floor(W/1.12)), pd=Math.min(1.1,(W-.06)/dn);
  for(let l=0;l<lv;l++){ const y=l?.05+l*lh:0; if(l) for(let i=0;i<n;i++) for(const s of [-1,1]) B(bw-.08,.13,.05,bm,-L/2+.06+(i+.5)*bw,y-.07,s*(W/2-.05));
    for(let i=0;i<n;i++) for(let q=0;q<pn;q++) for(let k=0;k<dn;k++){ if(K.rnd()<.08) continue; const kind=raw?['kraft','white','ochre'][Math.floor(K.rnd()*3)]:FN_LOADS[Math.floor(K.rnd()*FN_LOADS.length)], H=Math.min(lh-.42,1.15)*(.72+K.rnd()*.28); fnLoad(K,g,-L/2+.06+i*bw+(q+.5)*bw/pn,y,(k-(dn-1)/2)*pd,pw,pd*.96,Math.max(.35,H),kind); } }
}
// ネステナー: 赤い鉄枠に缶のパレット（06141）
function fnNest(K){
  const {g,L,W,B}=fnAlong(K), h=K.h, n=Math.max(1,Math.floor(L/1.4)), cw=Math.min(1.35,L/n), dn=Math.max(1,Math.floor(W/1.2)), cd=Math.min(1.2,W/dn), T=Math.max(1,Math.round(h/1.75)), th=h/T*.93, red=K.M('red',{color:0xa22a3a,roughness:.5,metalness:.2});
  for(let i=0;i<n;i++)for(let k=0;k<dn;k++)for(let t=0;t<T;t++){ const x=(i-(n-1)/2)*cw*1.02,z=(k-(dn-1)/2)*cd,y=t*th; for(const sx of [-1,1]){ for(const sz of [-1,1]) B(.07,th,.07,red,x+sx*(cw/2-.05),y+th/2,z+sz*(cd/2-.05)); B(.06,.09,cd-.1,red,x+sx*(cw/2-.05),y+.05,z); B(.06,.09,cd-.1,red,x+sx*(cw/2-.05),y+th-.05,z); } B(cw-.1,.09,.06,red,x,y+.05,z-cd/2+.05); B(cw-.1,.12,.06,red,x,y+th-.06,z-cd/2+.05); B(cw-.1,.05,.06,red,x,y+.05,z+cd/2-.05);
    fnLoad(K,g,x,y+.09,z,cw-.22,cd-.16,Math.min(1.05,th-.45),['can:gray','can:silver','carton'][(i+k+t)%3]); }
}
// 紙袋パレット: 膨らんだ袋を互い違いに積む（06217）
function fnBags(K){
  const c=/チタン|KC|炭カル|タルク/.test(K.it.name)?'white':/ソフトン|体質/.test(K.it.name)?'ochre':'kraft', mat=K.M('bg',{map:FN_TEX.paperbag(c),roughness:.92});
  for(const [x,z,i,k] of fnGrid(K,1.18)){ let y=0; const tiers=K.h<2?1:(i+k)%3===2?1:2, rows=K.h<2?Math.max(4,Math.floor((K.h-.15)/.15)):7; for(let t=0;t<tiers;t++){ y=fnPallet(K,x,y,z,1.12); for(let r=0;r<rows;r++){ const turn=r%2; for(let a=0;a<2;a++)for(let b=0;b<2;b++){ const q=new THREE.BoxGeometry(.54,.155,.54,5,2,5),p=q.attributes.position; for(let n=0;n<p.count;n++){ const X=p.getX(n)/.27,Z=p.getZ(n)/.27,e=(1-Math.pow(Math.abs(X),4))*(1-Math.pow(Math.abs(Z),4)); p.setY(n,p.getY(n)*(.62+.42*e)); p.setX(n,p.getX(n)*(1-.05*Z*Z)); p.setZ(n,p.getZ(n)*(1-.05*X*X)); } q.computeVertexNormals(); const m=K.add(q,mat,x+(a-.5)*.555+(K.rnd()-.5)*.03,y+.075+r*.148,z+(b-.5)*.555+(K.rnd()-.5)*.03); m.rotation.y=(turn?Math.PI/2:0)+(K.rnd()-.5)*.06; } } y+=rows*.148+.02; } }
}
// IBC: 白い樹脂タンク＋鋼製かご（06096）
function fnIBC(K){
  const body=K.M('ibc',{color:0xdfe6e2,roughness:.35,metalness:.02}), cage=K.M('cage',{map:FN_TEX.cage(),transparent:false,alphaTest:.4,metalness:.5,roughness:.4,side:THREE.DoubleSide});
  for(const [x,z] of fnGrid(K,1.24)){ let y=0; for(let t=0;t<(K.h<2.1?1:2);t++){ y=fnPallet(K,x,y,z,1.14,true); const H=.98; K.box(1.02,H,1.02,body,x,y+H/2,z); K.box(1.02,.02,1.02,K.col(0xc9d0cc,.4),x,y+H+.01,z); K.cyl(.12,.12,.07,K.col(0x2f6db3,.5),x,y+H+.05,z,20); for(const [ry,dx,dz] of [[0,0,1],[Math.PI,0,-1],[Math.PI/2,1,0],[-Math.PI/2,-1,0]]){ const m=K.add(new THREE.PlaneGeometry(1.10,H+.03),cage,x+dx*.55,y+H/2,z+dz*.55); m.rotation.y=ry; } K.box(.30,.20,.012,K.col(0xeeeeea,.7),x,y+H*.62,z+.56); const v=K.cyl(.05,.05,.12,K.col(0xb5352c,.5),x,y+.10,z+.58,14); v.rotation.x=Math.PI/2; y+=H+.04; } }
}
// 顔料棚: 穴あきアングルの棚に紙袋・小箱・ペール缶（06118）
function fnShelf(K){
  const {g,L,W,B}=fnAlong(K), h=K.h, n=Math.max(1,Math.round(L/1.25)), bw=(L-.06)/n, lv=Math.max(3,Math.round(h/.62)), lh=(h-.12)/lv, an=K.M('ang',{color:0xb9b6a4,roughness:.6,metalness:.3}), nm=K.it.name;
  const fam=/赤/.test(nm)?[0xb5352c,0xc8564a,0x8e2a28]:/黄/.test(nm)?[0xe2b01e,0xd99a1a,0xf0cf52]:/弁柄/.test(nm)?[0x8a3b26,0xa4512f,0x6d2e22]:/チタン/.test(nm)?[0xe9e9e4,0xd5d8d6,0xf4f4f0]:[0x2f6db3,0xb5352c,0xe2b01e,0x3f8a5a,0xd5d8d6];
  for(let i=0;i<=n;i++) for(const s of [-1,1]) B(.05,h,.05,an,-L/2+.03+i*bw,h/2,s*(W/2-.03));
  const kraft=K.M('kb',{map:FN_TEX.paperbag('kraft'),roughness:.95}), wh=K.M('wb',{map:FN_TEX.paperbag('white'),roughness:.95});
  for(let l=0;l<=lv;l++){ const y=.08+l*lh; B(L-.04,.035,W-.04,an,0,Math.min(y,h-.02),0); if(l===lv) break; for(let i=0;i<n;i++){ const x0=-L/2+.03+i*bw, t=K.rnd();
      if(t<.42){ let x=x0+.10; while(x<x0+bw-.34){ const w=.26+K.rnd()*.10,H=lh*(.55+K.rnd()*.28),m=B(w,H,W*.66,K.rnd()<.7?kraft:wh,x+w/2,y+.02+H/2,0); m.rotation.z=(K.rnd()-.5)*.10; x+=w+.02; } }
      else if(t<.78){ const c=Math.max(2,Math.floor((bw-.1)/.32)); for(let q=0;q<c;q++){ const col=fam[Math.floor(K.rnd()*fam.length)],r=.13; K.cyl(r,r*.9,lh*.46,K.col(col,.45),x0+.05+(q+.5)*(bw-.1)/c,y+.02+lh*.23,W*.12,18,g); K.cyl(r*1.04,r*1.04,.03,K.col(0xe9e9e4,.5),x0+.05+(q+.5)*(bw-.1)/c,y+.03+lh*.46,W*.12,18,g); if(W>1) K.cyl(r,r*.9,lh*.46,K.col(col,.45),x0+.05+(q+.5)*(bw-.1)/c,y+.02+lh*.23,-W*.24,18,g); } }
      else { for(let q=0;q<3;q++) for(let v=0;v<2;v++){ B((bw-.12)/3-.03,lh*.32,W*.62,K.col(q===1?0xa7352f:0x53595c,.55),x0+.06+(q+.5)*(bw-.12)/3,y+.03+lh*.17+v*lh*.35,0); B((bw-.12)/3*.5,lh*.10,.01,K.col(0xeeeee6,.7),x0+.06+(q+.5)*(bw-.12)/3,y+.03+lh*.17+v*lh*.35,W*.31+.008); } } } }
}
// 可搬槽: 塗料の垂れた胴・割れるフタ・取っ手・黒地に白の番号・キャスター（06118）
function fnPortTank(K){
  const {w,d,h,it}=K, R=Math.min(w,d)*.46, y0=Math.min(.16,h*.12), H=h*.86-y0, lab=fnLabel(it), sc=Math.min(1,R/.45);
  K.cyl(R,R*.97,H,K.M('pot',{map:FN_TEX.drum(),metalness:.45,roughness:.5,side:THREE.DoubleSide}),0,y0+H/2,0,48,undefined,true); K.cyl(R*.97,R*.97,.03,K.dark(),0,y0+.015,0,40); K.ring(R+.004,.014*sc+.004,K.pipe(),0,y0+H,0); K.ring(R+.002,.010,K.frame(),0,y0+H*.10,0);
  const open=/試作|5-1|20-1|T-13|T-16/.test(it.name)||K.rnd()<.3, a1=open?Math.PI:Math.PI*2, lid=new THREE.CylinderGeometry(R*1.03,R*1.03,.022,44,1,false,0,a1); K.add(lid,K.M('lid',{map:FN_TEX.lid(),metalness:.45,roughness:.55}),0,y0+H+.02,0);
  if(open){ const c=['#d9a11a','#dfe2e2','#3f78b5','#9c3b31','#4d8f5b'][Math.floor(K.rnd()*5)], q=K.add(new THREE.CircleGeometry(R*.96,40),K.M('liq',{map:FN_TEX.liquid(c),roughness:.18}),0,y0+H*.80,0); q.rotation.x=-Math.PI/2; }
  for(const s of [-1,1]){ const hy=y0+H+.03; K.box(R*.42,.018,.02,K.dark(),R*.45*(open?1:s),hy+.07*sc,open?s*R*.45:0).rotation.y=open?0:Math.PI/2; const t=new THREE.Mesh(new THREE.TorusGeometry(.055*sc+.02,.010,6,14,Math.PI),K.pipe()); t.position.set(s*(R+.005),y0+H*.80,0); t.rotation.set(0,Math.PI/2,Math.PI); K.g.add(t); }
  if(lab) for(const a of [0,Math.PI*.66,Math.PI*1.33]){ const W=Math.min(R*1.0,.95), m=K.add(new THREE.CylinderGeometry(R*1.003,R*1.003,W*.42,10,1,true,a-W/R/2,W/R),K.col(0x1c1f20,.7),0,y0+H*.55,0); K.stencil(lab,W*.92,W*.34,R*1.003,y0+H*.55,a,'#eceee9'); }
  for(const [sx,sz] of [[-1,-1],[1,-1],[-1,1],[1,1]]){ const x=sx*R*.68,z=sz*R*.68; K.box(.09*sc+.02,y0*.5,.07*sc+.02,K.frame(),x,y0*.78,z); const c=K.cyl(y0*.40,y0*.40,.04,K.rubber(),x,y0*.40,z,16); c.rotation.z=Math.PI/2; }
}
// 開放槽: 架台を貫く実寸の調合タンク。分割フタの半分を開け、上のディスパーが入る（06195/06190）
function fnOpenTank(K){
  const {w,d,h,it}=K, R=Math.min(w,d)*.47, y0=.95, H=h-y0, lab=fnLabel(it), c=['#d9a11a','#dfe2e2','#3f78b5','#9c3b31','#5d9a68','#c7c9c6'][Math.floor(K.rnd()*6)];
  K.cyl(R,R,H,K.steel(),0,y0+H/2,0,48,undefined,true); K.cyl(R,.09,.34,K.steel(),0,y0-.17,0,48,undefined,true); K.ring(R,.022,K.pipe(),0,h,0); for(const f of [.22,.55]) K.ring(R+.004,.010,K.pipe(),0,y0+H*f,0);
  const L=new THREE.Mesh(new THREE.CircleGeometry(R*.97,40),K.M('liq',{map:FN_TEX.liquid(c),roughness:.18})); L.userData.spin=true; L.rotation.x=-Math.PI/2; const sp=new THREE.Group(); sp.position.y=h-.30; sp.add(L); K.g.add(sp); spinDiscs.push(sp);
  K.add(new THREE.CylinderGeometry(R*1.03,R*1.03,.02,36,1,false,Math.PI*.5,Math.PI),K.M('lid',{map:FN_TEX.lid(),metalness:.45,roughness:.55}),0,h+.02,0); K.box(.18,.016,.018,K.dark(),0,h+.08,-R*.55);
  fnFeet(K,R*.86,y0+.10,4); K.cyl(.045,.045,.16,K.pipe(),0,y0-.40,0,12); K.box(.16,.018,.025,K.col(0xb5352c),.06,y0-.44,.03); const q=K.cyl(.035,.035,R*.95,K.pipe(),R*.45,y0-.52,0,10); q.rotation.z=Math.PI/2;
  if(lab) for(const a of [0,2.1,4.2]) K.stencil(lab,Math.min(.62,R*1.15),.17,R,y0+H*.36,a);
}
function fnArm(K,p,y,len,motorR,shaft){ // 旋回アーム＋モーター＋攪拌軸（p: アームの向きを持つグループ）
  const s=new THREE.Shape(),hw=.135; s.moveTo(-hw*1.2,-.22); s.lineTo(hw*1.2,-.22); s.lineTo(hw,len); s.absarc(0,len,hw,0,Math.PI,false); s.lineTo(-hw*1.2,-.22); const q=new THREE.ExtrudeGeometry(s,{depth:.17,bevelEnabled:true,bevelSize:.014,bevelThickness:.014,bevelSegments:1,curveSegments:12}); q.rotateX(Math.PI/2); FNuv(q,.8); K.add(q,K.green(),0,y+.17,0,p);
  fnMotor(K,0,y+.19,-.02,motorR,motorR*3.1,p); K.cyl(.05,.065,.12,K.motor(),0,y-.05,len,16,p); K.cyl(.02,.02,shaft,K.pipe(),0,y-shaft/2,len,10,p); K.cyl(.12,.12,.018,K.pipe(),0,y-shaft,len,20,p); for(let i=0;i<8;i++){ const t=K.box(.03,.045,.010,K.pipe(),Math.cos(i*.785)*.12,y-shaft+(i%2?.02:-.02),len+Math.sin(i*.785)*.12,p); t.rotation.y=-i*.785; }
  K.box(.16,.09,.008,K.col(0xf0c419,.6),0,y+.085,len+hw+.016,p);
}
// 架台上の旋回ディスパー: いちばん近い調合タンクへアームを向ける
function fnDeckDisper(K){
  const {h,it,ic}=K, base=DRAW_DECK_H, near=(ic?.items||[]).filter(o=>o.proc==='TNK').map(o=>[o,Math.hypot(o.x-it.x,o.z-it.z)]).sort((a,b)=>a[1]-b[1])[0], [dx,dz]=near&&near[1]<2.6?[near[0].x-it.x,near[0].z-it.z]:[.6,.5], big=/22kW|37kW/.test(it.name)?1:.84, ay=base+(h-base)*.52;
  K.cyl(.07,.07,base,K.frame(),0,base/2,0,14); K.cyl(.24,.24,.04,K.dark(),0,base+.02,0,24); K.cyl(.13*big,.17*big,(ay-base)*.62,K.green(),0,base+.04+(ay-base)*.31,0,24); K.cyl(.165*big,.165*big,.05,K.green(),0,base+(ay-base)*.64,0,24); K.cyl(.085*big,.085*big,(ay-base)*.40,K.pipe(),0,base+(ay-base)*.82,0,18); K.cyl(.025,.025,(ay-base)*.5,K.pipe(),.15*big,base+(ay-base)*.72,0,10);
  const p=new THREE.Group(); p.rotation.y=Math.atan2(dx,dz); K.g.add(p); fnArm(K,p,ay,Math.max(.4,Math.hypot(dx,dz)),.15*big,ay-base+.12);
  K.box(.05,.85,.05,K.frame(),-.30,base+.42,-.12); K.box(.20,.26,.10,K.M('panel',{color:0xc9ccc4,roughness:.5,metalness:.2}),-.30,base+.95,-.12); for(let i=0;i<3;i++) K.cyl(.014,.014,.014,K.col([0xb5352c,0x3fae5a,0xe2c23a][i],.4),-.355+i*.055,base+.90,-.065,10).rotation.x=Math.PI/2;
}
// 床置きの支柱式ディスパー＋可搬の缶釜（7.5kW級まで）
function fnPostDisper(K){
  const {w,d,h}=K, R=Math.min(w*.44,d*.30,.42), z1=d/2-R-.03, z0=-d/2+Math.min(.24,d*.2), ay=h*.62, ph=Math.min(.78,h*.32), portable=/可搬/.test(K.it.name);
  K.box(Math.min(.5,w*.8),.06,Math.min(.5,d*.4),K.dark(),0,.03,z0); K.cyl(.11,.14,ay*.55,K.green(),0,.06+ay*.275,z0,22); K.cyl(.135,.135,.05,K.green(),0,.06+ay*.55,z0,22); K.cyl(.07,.07,ay*.42,K.pipe(),0,ay*.79,z0,16); K.cyl(.022,.022,ay*.5,K.pipe(),.13,ay*.70,z0,10);
  const p=new THREE.Group(); p.position.z=z0; K.g.add(p); fnArm(K,p,ay,Math.max(.25,z1-z0),Math.min(.14,w*.17),Math.max(.3,ay-ph*.55));
  if(!portable){ const c=['#d9a11a','#dfe2e2','#3f78b5','#9c3b31'][Math.floor(K.rnd()*4)]; K.cyl(R,R*.96,ph,K.M('pot',{map:FN_TEX.drum(),metalness:.45,roughness:.5,side:THREE.DoubleSide}),0,.13+ph/2,z1,36,undefined,true); K.ring(R,.014,K.pipe(),0,.13+ph,z1); const L=new THREE.Mesh(new THREE.CircleGeometry(R*.96,36),K.M('liq',{map:FN_TEX.liquid(c),roughness:.18})); L.userData.spin=true; L.rotation.x=-Math.PI/2; const sp=new THREE.Group(); sp.position.set(0,.13+ph*.76,z1); sp.add(L); K.g.add(sp); spinDiscs.push(sp); for(const [sx,sz] of [[-1,-1],[1,-1],[-1,1],[1,1]]) K.cyl(.05,.05,.03,K.rubber(),sx*R*.66,.05,z1+sz*R*.66,12).rotation.z=Math.PI/2; }
  K.box(.20,.28,.10,K.M('panel',{color:0xc9ccc4,roughness:.5,metalness:.2}),-Math.min(.24,w*.4),ay*.72,z0); for(let i=0;i<3;i++) K.cyl(.013,.013,.014,K.col([0xb5352c,0x3fae5a,0xe2c23a][i],.4),-Math.min(.24,w*.4)-.05+i*.05,ay*.70,z0+.055,10).rotation.x=Math.PI/2;
}
// デジタル充填機: 台秤＋ローラー＋ノズル支柱＋表示器
function fnScaleFill(K){
  const {w,d,h}=K, bw=w*.80, bz=d*.08, py=.42, scr=K.M('scr',{color:0x10261f,emissive:0x39c98b,emissiveIntensity:.65}), cab=K.M('cab',{color:0xd3cfc0,roughness:.5,metalness:.15});
  for(const [sx,sz] of [[-1,-1],[1,-1],[-1,1],[1,1]]) K.box(.05,py-.06,.05,K.frame(),sx*bw*.46,(py-.06)/2,bz+sz*d*.24); K.box(bw,.07,d*.54,K.steel(),0,py-.03,bz); for(const s of [-1,1]) K.box(bw,.07,.03,K.frame(),0,py+.03,bz+s*d*.265); const n=Math.max(5,Math.floor(bw/.085)); for(let i=0;i<n;i++) K.cyl(.024,.024,d*.50,K.pipe(),-bw/2+.05+i*(bw-.1)/(n-1),py+.03,bz,10).rotation.x=Math.PI/2;
  K.box(.13,h*.94,.13,K.green(),-w*.22,h*.47,-d*.38); K.box(.40,.05,.34,K.dark(),-w*.22,.025,-d*.36); K.box(w*.44,.13,.15,K.green(),-w*.04,h*.90,-d*.38); K.box(.12,.11,d*.44,K.green(),w*.08,h*.90,-d*.18); K.cyl(.055,.055,.20,K.steel(),w*.08,h*.90-.13,bz,16); K.cyl(.030,.014,.20,K.pipe(),w*.08,h*.90-.32,bz,12); K.tube([[-w*.22,h*.94,-d*.38],[-w*.20,h*1.04,-d*.30],[w*.05,h*1.04,-d*.05],[w*.08,h*.94,bz]],.026,K.col(0xdfe3e2,.4));
  K.box(.05,1.15,.05,K.frame(),w*.34,.575,-d*.36); K.box(.34,.28,.12,cab,w*.34,1.26,-d*.36); K.box(.24,.12,.01,scr,w*.34,1.30,-d*.36+.066); for(let i=0;i<4;i++) K.cyl(.013,.013,.012,K.col([0xb5352c,0x3fae5a,0xe2c23a,0xe9ebe4][i],.4),w*.34-.10+i*.065,1.175,-d*.36+.066,10).rotation.x=Math.PI/2; K.box(.30,.62,.24,cab,w*.34,.36,-d*.30);
  const cm=K.M('can1',{map:FN_TEX.steel(),color:0xffffff,metalness:.6,roughness:.4}); for(const x of [w*.08,w*.08-.30,w*.08+.30]) if(Math.abs(x)<bw/2-.10){ K.box(.238,.35,.238,cm,x,py+.06+.175,bz); K.box(.225,.01,.225,K.dark(),x,py+.06+.352,bz); K.cyl(.030,.030,.02,K.col(0xe6e8e4,.4),x-.05,py+.06+.365,bz+.05,12); }
}
