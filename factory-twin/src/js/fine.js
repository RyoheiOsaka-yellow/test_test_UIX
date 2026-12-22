// ================= 設備の作り込み（現地写真の特徴を形にする。第一ペイント工場で試行） =================
// 位置・占有寸法(w,d,h)・ラベルは変えず、形だけを差し替える。「ツール」の「設備の作り込み」で従来の形と切替。
// 参照写真: ディスパー06078/06195/06197、ミル06207、タンク06084、KVタンク06085/06087、充填06088/06091、缶06158/06163、フレコン06223、ドラム06066
let fineEquip=true; const FINE_BLD=new Set(['paint1']);
const fnTex=new Map();
function fnCanvas(key,w,h,draw){ if(fnTex.has(key)) return fnTex.get(key); const c=document.createElement('canvas'); c.width=w; c.height=h; draw(c.getContext('2d'),w,h,sRand('fine-'+key)); const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; t.wrapS=t.wrapT=THREE.RepeatWrapping; t.anisotropy=8; fnTex.set(key,t); return t; }
function fnWear(d,w,h,r,n,cols,a=.18,maxL=60){ for(let i=0;i<n;i++){ d.fillStyle=cols[Math.floor(r()*cols.length)]; d.globalAlpha=r()*a; d.fillRect(r()*w,r()*h,1+r()*4,1+r()*maxL); } d.globalAlpha=1; }
const FN_TEX={
  steel:()=>fnCanvas('steel',512,512,(d,w,h,r)=>{ d.fillStyle='#c3c8ca'; d.fillRect(0,0,w,h); for(let i=0;i<500;i++){ d.fillStyle=r()<.5?'#ffffff':'#7f868a'; d.globalAlpha=r()*.10; d.fillRect(0,r()*h,w,1+r()*2); } d.globalAlpha=1; fnWear(d,w,h,r,160,['#6d7376','#e9ecec','#8d7f6a'],.25,50); }),
  lid:()=>fnCanvas('lid',512,512,(d,w,h,r)=>{ d.fillStyle='#a9aba6'; d.fillRect(0,0,w,h); fnWear(d,w,h,r,900,['#5d6058','#d9d9d0','#b99a3a','#7a7f7a'],.35,14); }),
  oldtank:()=>fnCanvas('oldtank',1024,256,(d,w,h,r)=>{ d.fillStyle='#8b8371'; d.fillRect(0,0,w,h); for(let i=0;i<120;i++){ const x=r()*w,y=r()*h*.8,q=20+r()*70,g=d.createRadialGradient(x,y,0,x,y,q); g.addColorStop(0,`rgba(${r()<.6?'104,78,46':'168,166,156'},${.10+r()*.22})`); g.addColorStop(1,'rgba(104,78,46,0)'); d.fillStyle=g; d.fillRect(x-q,y-q,2*q,2*q); } fnWear(d,w,h,r,260,['#4a3d2c','#b5a377','#c9c9c0'],.22,36); d.fillStyle='#596460'; d.fillRect(0,h*.84,w,h*.16); d.fillStyle='rgba(30,26,20,.45)'; d.fillRect(0,h*.83,w,3); }),
  green:()=>fnCanvas('green',512,512,(d,w,h,r)=>{ d.fillStyle='#8fae93'; d.fillRect(0,0,w,h); fnWear(d,w,h,r,420,['#5f7a63','#b9cdb8','#4c4f48','#c7b25a'],.28,46); }),
  greenDk:()=>fnCanvas('greendk',512,512,(d,w,h,r)=>{ d.fillStyle='#3c8a63'; d.fillRect(0,0,w,h); fnWear(d,w,h,r,420,['#22553c','#6db18d','#3a3d38','#8f8a62'],.32,50); }),
  mesh:()=>fnCanvas('mesh',512,512,(d,w,h,r)=>{ d.fillStyle='#358059'; d.fillRect(0,0,w,h); d.fillStyle='#12291e'; for(let y=6;y<h;y+=12)for(let x=(y/12|0)%2?6:12;x<w;x+=12){ d.beginPath(); d.arc(x,y,3.4,0,6.3); d.fill(); } d.fillStyle='#e6eee8'; d.font='italic 700 84px sans-serif'; d.textAlign='center'; d.fillText("ATOM'X",w/2,h*.34); fnWear(d,w,h,r,200,['#22553c','#6db18d'],.3,40); }),
  duct:()=>fnCanvas('duct',64,256,(d,w,h)=>{ for(let y=0;y<h;y+=16){ const g=d.createLinearGradient(0,y,0,y+16); g.addColorStop(0,'#6f7678'); g.addColorStop(.5,'#cdd2d2'); g.addColorStop(1,'#6f7678'); d.fillStyle=g; d.fillRect(0,y,w,16); } }),
  bag:()=>fnCanvas('bag',512,512,(d,w,h,r)=>{ d.fillStyle='#c9964f'; d.fillRect(0,0,w,h); for(let i=0;i<512;i+=4){ d.fillStyle='rgba(90,60,25,.07)'; d.fillRect(i,0,2,h); d.fillRect(0,i,w,2); } d.fillStyle='#2b241c'; d.font='700 74px sans-serif'; d.textAlign='center'; d.fillText('備北粉化',w/2,h*.52); fnWear(d,w,h,r,160,['#8d6630','#e2bb7b'],.25,60); }),
  bagW:()=>fnCanvas('bagw',512,512,(d,w,h,r)=>{ d.fillStyle='#d9d7cc'; d.fillRect(0,0,w,h); for(let i=0;i<512;i+=4){ d.fillStyle='rgba(90,90,80,.06)'; d.fillRect(i,0,2,h); d.fillRect(0,i,w,2); } fnWear(d,w,h,r,160,['#a8a698','#ffffff'],.3,60); }),
  can:v=>fnCanvas('can-'+v,1024,1024,(d,w,h,r)=>{ const nx=4,ny=4,cw=w/nx,ch=h/ny; const pat={silver:null,tiger:['#e8a01c','#1d1d1c'],orangeStripe:['#f0ede4','#e0731f'],blueCheck:['#eef2f4','#2f8fce'],greenCheck:['#f0f3ee','#43a539'],gray:null}[v];
    for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){ const X=x*cw,Y=y*ch; d.save(); d.beginPath(); d.rect(X+5,Y+5,cw-10,ch-10); d.clip(); d.fillStyle=pat?pat[0]:v==='gray'?'#59605f':'#8d9496'; d.fillRect(X,Y,cw,ch);
      if(pat&&/Check/.test(v)){ d.fillStyle=pat[1]; const q=cw/6; for(let j=0;j<8;j++)for(let i=0;i<6;i++) if((i+j)%2&&(j<2||j>4)) d.fillRect(X+i*q,Y+j*q,q,q); }
      else if(pat){ d.strokeStyle=pat[1]; d.lineWidth=cw*.17; for(let k=-2;k<6;k++){ d.beginPath(); d.moveTo(X+k*cw*.36,Y+ch); d.lineTo(X+k*cw*.36+cw*.8,Y); d.stroke(); } }
      if(!pat||!/tiger/.test(v)){ d.fillStyle='#f5f5ef'; d.fillRect(X+cw*.24,Y+ch*.34,cw*.52,ch*.26); d.fillStyle='#4b5254'; d.fillRect(X+cw*.30,Y+ch*.41,cw*.40,5); d.fillRect(X+cw*.30,Y+ch*.49,cw*.30,4); }
      else { d.fillStyle='#f3efe2'; d.fillRect(X+cw*.12,Y+ch*.38,cw*.76,ch*.22); d.fillStyle='#1d1d1c'; d.font=`700 ${cw*.15}px sans-serif`; d.textAlign='center'; d.fillText('ハードライン',X+cw/2,Y+ch*.54); }
      const g=d.createLinearGradient(X,0,X+cw,0); g.addColorStop(0,'rgba(0,0,0,.28)'); g.addColorStop(.2,'rgba(255,255,255,.12)'); g.addColorStop(.8,'rgba(255,255,255,0)'); g.addColorStop(1,'rgba(0,0,0,.30)'); d.fillStyle=g; d.fillRect(X,Y,cw,ch); d.restore(); d.fillStyle='#14181a'; d.fillRect(X,Y,cw,5); d.fillRect(X,Y,5,ch); } }),
  canTop:()=>fnCanvas('cantop',512,512,(d,w,h)=>{ const n=4,q=w/n; for(let y=0;y<n;y++)for(let x=0;x<n;x++){ d.fillStyle='#14181a'; d.fillRect(x*q,y*q,q,q); d.fillStyle='#8f9698'; d.fillRect(x*q+4,y*q+4,q-8,q-8); d.strokeStyle='#b9bfc0'; d.lineWidth=3; d.strokeRect(x*q+12,y*q+12,q-24,q-24); d.fillStyle='#d5d9d8'; d.beginPath(); d.arc(x*q+q*.3,y*q+q*.3,q*.13,0,6.3); d.fill(); d.fillStyle='#3a4042'; d.fillRect(x*q+q*.52,y*q+q*.62,q*.32,5); } }),
  liquid:c=>fnCanvas('liq-'+c,512,512,(d,w,h)=>{ d.fillStyle=c; d.fillRect(0,0,w,h); d.translate(w/2,h/2); for(let k=0;k<5;k++){ d.rotate(1.257); d.beginPath(); for(let t=0;t<60;t++){ const a=t*.13,R=8+t*4.1; d.lineTo(Math.cos(a)*R,Math.sin(a)*R); } d.strokeStyle=k%2?'rgba(255,255,255,.30)':'rgba(40,20,0,.22)'; d.lineWidth=9; d.stroke(); } }),
};
function fineShape(it){
  const FN={DSP:fnDisper,MILL:fnMill,TNK:fnTank,KVT:fnKV,FIL:fnFill,FRC:fnFlexBag,DRM:fnDrums,CAN:fnCans}[it.proc]; if(!FN) return null;
  const w=it.bw??it.w,d=it.bd??it.d,h=it.h, pool=new Map(), g=new THREE.Group();
  const M=(key,o)=>{ if(!pool.has(key)) pool.set(key,new THREE.MeshStandardMaterial(o)); return pool.get(key); };
  const K={ g,w,d,h,it,M, rnd:sRand('fn'+it.assetId),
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
  FN(K); fnBake(g); const root=new THREE.Group(); root.add(g); root.userData.v3Base=g; return root;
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
  const {w,d,h,it}=K, R=Math.min(w,d)*.385, th=Math.min(1.15,h*.28), cz=d/2-R-.10, zc=-d/2+.42, liq={41:'#d9a11a',43:'#dfe2e2',47:'#c9971f',48:'#9c3b31'}[it.num]||'#d9a11a';
  K.cyl(R,R,th,K.M('old',{map:FN_TEX.oldtank(),metalness:.5,roughness:.5,side:THREE.DoubleSide}),0,th/2,cz,56,undefined,true); K.cyl(R*1.05,R*1.09,.09,K.dark(),0,.045,cz,48); K.ring(R,.035,K.steel(),0,th,cz); K.ring(R+.01,.02,K.frame(),0,th*.55,cz);
  const L=K.add(new THREE.CircleGeometry(R*.985,48),K.M('liq',{map:FN_TEX.liquid(liq),roughness:.18,metalness:.02}),0,th*.72,cz); L.rotation.x=-Math.PI/2; const spin=new THREE.Group(); spin.position.set(0,th*.72,cz); K.g.add(spin); K.g.remove(L); L.position.set(0,0,0); L.userData.spin=true; spin.add(L); spinDiscs.push(spin);
  // フタ: 奥の半分は閉、手前は1/4だけ閉（中が見える）
  const lid=(a0,a1)=>{ const s=new THREE.Shape(); s.moveTo(Math.cos(a0)*.16,Math.sin(a0)*.16); s.absarc(0,0,R*1.02,a0,a1,false); s.lineTo(Math.cos(a1)*.16,Math.sin(a1)*.16); s.absarc(0,0,.16,a1,a0,true); const q=new THREE.ExtrudeGeometry(s,{depth:.03,bevelEnabled:false,curveSegments:28}); q.rotateX(-Math.PI/2); const m=K.add(q,K.M('lid',{map:FN_TEX.lid(),metalness:.45,roughness:.55}),0,th+.02,cz); FNuv(q,R); return m; };
  lid(.02,Math.PI-.02); lid(Math.PI+.02,Math.PI*1.45);
  const hd=(a,rr)=>{ const x=Math.cos(a)*rr,z=cz-Math.sin(a)*rr,b=K.box(.30,.025,.03,K.dark(),x,th+.13,z); b.rotation.y=a+Math.PI/2; for(const s of [-1,1]) K.box(.025,.10,.025,K.dark(),x+Math.sin(a)*s*.14,th+.08,z+Math.cos(a)*s*.14); };
  hd(.6,R*.66); hd(1.57,R*.7); hd(2.5,R*.66); hd(3.7,R*.66); for(const a of [0,1.7,-1.7]) K.stencil('T-'+it.num,.95,.30,R,th*.56,a,'#100e0a').position.z=cz;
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
function fnMill(K){
  const {w,d,h}=K, bw=w*.62,bd=d*.72,x0=-w*.14,h1=h*.40,h2=h*.32,f=bd/2;
  K.box(bw*1.05,.10,bd*1.05,K.dark(),x0,.05,0); K.box(bw,h1,bd,K.greenDk(),x0,.10+h1/2,0); K.box(bw*1.04,.09,bd*1.04,K.green(),x0,.10+h1+.045,0); K.box(bw*.94,h2,bd*.9,K.green(),x0,.19+h1+h2/2,0);
  const pn=K.add(new THREE.PlaneGeometry(bw*.80,h1*.78),K.M('mesh',{map:FN_TEX.mesh(),roughness:.6}),x0,.10+h1*.5,f+.012);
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
  for(const a of [0,2.1,4.2]) K.stencil('T-'+it.num,.92,.27,R,y0+H*.60,a); for(const [yy,L] of [[.30,.5],[.36,.34],[.18,.44]]) K.stencil('▬▬▬',L,.05,R,y0+H*yy,.72,'#8a5a3a');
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
  for(const [x,z,i,k] of fnGrid(K,1.16)){ let y=0; const tiers=((i*3+k*5)%4===3)?1:2; for(let t=0;t<tiers;t++){ y=fnPallet(K,x,y,z); const H=1.40; for(const [ry,dx,dz] of [[0,0,1],[Math.PI,0,-1],[Math.PI/2,1,0],[-Math.PI/2,-1,0]]){ const m=K.add(new THREE.PlaneGeometry(1.08,H),side,x+dx*.54,y+H/2,z+dz*.54); m.rotation.y=ry; } const c=K.add(new THREE.PlaneGeometry(1.08,1.08),top,x,y+H,z); c.rotation.x=-Math.PI/2; y+=H+.004; } }
}
const FN_CANV={silver:'silver',gray:'gray',tiger:'tiger',orangeStripe:'orangeStripe',blueCheck:'blueCheck',greenCheck:'greenCheck'};
// フレコン: 布目の四角い袋＋吊りベルト（06223）
function fnFlexBag(K){
  const br=/備北/.test(K.it.name), mat=K.M('fb',{map:br?FN_TEX.bag():FN_TEX.bagW(),roughness:.95}), st=K.col(br?0x3a2c1a:0x3d5f86,.9);
  for(const [x,z,i,k] of fnGrid(K,1.14)){ let y=0; const tiers=(i+k)%2?1:2; for(let t=0;t<tiers;t++){ y=fnPallet(K,x,y,z); const H=1.12,q=new THREE.BoxGeometry(1.0,H,1.0,10,10,10),p=q.attributes.position; for(let n=0;n<p.count;n++){ const X=p.getX(n),Y=p.getY(n)/H,Z=p.getZ(n),b=1+.07*Math.cos(Y*3.0)-.02, rr=Math.max(Math.abs(X),Math.abs(Z)), c=Math.min(Math.abs(X),Math.abs(Z)), f=b*(1-.10*Math.pow(c/.5,4)*(rr>.45?1:0)); p.setXYZ(n,X*f,p.getY(n)+(Y>.45?.05*Math.cos(X*3)*Math.cos(Z*3)-.02:0),Z*f); } q.computeVertexNormals(); K.add(q,mat,x,y+H/2,z);
      for(const sx of [-1,1])for(const sz of [-1,1]){ K.tube([[x+sx*.45,y+H*.55,z+sz*.50],[x+sx*.45,y+H*1.02,z+sz*.47],[x+sx*.36,y+H+.14,z+sz*.38],[x+sx*.47,y+H*1.02,z+sz*.42]],.022,st); } y+=H+.02; } }
}
// ドラム: 200L（直径58cm・高さ88cm）を4本ずつパレットに（06066）
function fnDrums(K){
  const cols=/溶剤/.test(K.it.name)?[0x1f4f93,0x1f4f93,0x23703f,0x23703f]:[0x1d3557,0x8c9497,0x23703f,0x1d3557];
  for(const [x,z,i,k] of fnGrid(K,1.22)){ let y=0; const tiers=(i+k)%3===2?1:2; for(let t=0;t<tiers;t++){ y=fnPallet(K,x,y,z,1.18,true); for(let n=0;n<4;n++){ const X=x+(n%2?.295:-.295),Z=z+(n>1?.295:-.295),m=K.col(cols[(n+i+k+t)%4],.36,.35); K.cyl(.285,.285,.86,m,X,y+.43,Z,28); for(const yy of [.015,.30,.57,.85]) K.ring(.288,.012,m,X,y+yy,Z); K.cyl(.262,.262,.012,K.motor(),X,y+.855,Z,24); K.cyl(.035,.035,.02,K.pipe(),X+.16,y+.868,Z,12); const lb=K.add(new THREE.CylinderGeometry(.2875,.2875,.24,6,1,true,(n>1?0:Math.PI)-.42,.84),K.M('lbl',{color:0xe9e8df,roughness:.8}),X,y+.44,Z); } y+=.89; } }
}
