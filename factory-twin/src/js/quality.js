// ================= 高画質描画: 接地の陰影(AO)＋4xMSAA＋空の映り込み =================
// 表示だけの処理で、配置・分析には影響しない。端末が重いときは自動で通常描画に戻す（「ツール」の「高画質」で切替）。
const hq={on:true,forced:false,composer:null,ao:null,w:0,h:0,pr:0,ms:0,n:0,skip:12,env:null};
function hqBuild(){
  const s=renderer.getSize(new THREE.Vector2()), pr=Math.min(renderer.getPixelRatio(),1.5);
  if(!hq.composer){
    const rt=new THREE.WebGLRenderTarget(s.x*pr,s.y*pr,{type:THREE.HalfFloatType,samples:4});
    hq.composer=new EffectComposer(renderer,rt);
    hq.composer.addPass(new RenderPass(scene,camera));
    hq.ao=new GTAOPass(scene,camera,s.x*pr,s.y*pr);
    // ラベル・半透明・発光線はAOの計算から外す（文字のまわりが黒ずむのを防ぐ）
    const cache=[]; const over=hq.ao._overrideVisibility, rest=hq.ao._restoreVisibility;
    if(over&&rest){
      hq.ao._overrideVisibility=function(){ over.call(this); cache.length=0; scene.traverseVisible(o=>{ const m=Array.isArray(o.material)?o.material[0]:o.material; if(o.isSprite||o===sky||(o.isMesh&&m&&(m.isMeshBasicMaterial||m.userData.noAo||(m.transparent&&m.opacity<.95)))) cache.push(o); }); for(const o of cache) o.visible=false; };
      hq.ao._restoreVisibility=function(){ for(const o of cache) o.visible=true; rest.call(this); };
    }
    hq.composer.addPass(hq.ao); hq.composer.addPass(new OutputPass());
  }
  hq.composer.setPixelRatio(pr); hq.composer.setSize(s.x,s.y); hq.w=s.x; hq.h=s.y; hq.pr=pr;
}
function hqAoParams(site){
  hq.ao.updateGtaoMaterial(site?{radius:5,distanceExponent:1.2,thickness:6,distanceFallOff:1,scale:1.15,samples:16}:{radius:.9,distanceExponent:1.2,thickness:1.2,distanceFallOff:1,scale:1.1,samples:16});
  hq.ao.updatePdMaterial({lumaPhi:10,depthPhi:2,normalPhi:3,radius:site?5:6,radiusExponent:1.5,rings:2,samples:16});
  hq.ao.blendIntensity=site?.85:.8; hq.site=site;
}
function hqRender(){
  if(!hq.on||drawMode||bimMode||simActiveSafe()){ renderer.render(scene,camera); return; }
  const s=renderer.getSize(new THREE.Vector2());
  if(!hq.composer||s.x!==hq.w||s.y!==hq.h) hqBuild();
  const site=ctx.kind==='site'; if(hq.site!==site) hqAoParams(site);
  hq.composer.render();
}
function simActiveSafe(){ try{ return !!window.__simActive; }catch(e){ return false; } }
function hqSet(on,forced){ hq.on=on; if(forced!==undefined) hq.forced=forced; hq.n=0; hq.ms=0; hq.skip=12; const b=document.getElementById('hqBtn'); if(b) b.classList.toggle('on',on); }
// 約3秒ぶんの平均が 45ms を超えたら（約22fps未満）通常描画へ。読み込み直後の数フレームは数えない
function hqWatch(rawMs){
  if(!hq.on||hq.forced) return;
  if(document.hidden){ hq.skip=5; hq.n=0; hq.ms=0; return; }
  if(hq.skip>0){ hq.skip--; return; }
  hq.ms+=Math.min(rawMs,1500); hq.n++; if(hq.ms<3000||hq.n<3) return;
  const avg=hq.ms/hq.n; hq.n=0; hq.ms=0;
  if(avg>45) hqSet(false);
}
// 空の映り込み（窓・屋根・車・タンク）。敷地は空のグラデーション、内部は暗いまま弱く
function hqEnv(site,p){
  if(!site){ if(!twinEnv){ const pm=new THREE.PMREMGenerator(renderer); twinEnv=pm.fromScene(new RoomEnvironment(),.04).texture; pm.dispose(); } scene.environment=twinEnv; scene.environmentIntensity=.10; return; }
  const key=exterior.light; hq.env=hq.env||{};
  if(!hq.env[key]){
    const sc=new THREE.Scene(), top=new THREE.Color(p.top), mid=new THREE.Color(p.mid), bot=new THREE.Color(p.ground), geo=new THREE.SphereGeometry(50,32,24), col=[], pos=geo.attributes.position, c=new THREE.Color();
    for(let i=0;i<pos.count;i++){ const h=pos.getY(i)/50; h>0?c.copy(mid).lerp(top,Math.pow(h,.6)):c.copy(mid).lerp(bot,Math.min(1,-h*6)); col.push(c.r,c.g,c.b); }
    geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
    sc.add(new THREE.Mesh(geo,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.BackSide})));
    const sun=new THREE.Mesh(new THREE.SphereGeometry(3.5,16,12),new THREE.MeshBasicMaterial({color:new THREE.Color(p.sun).multiplyScalar(18)})); sun.position.set(...p.position).normalize().multiplyScalar(44); sc.add(sun);
    const pm=new THREE.PMREMGenerator(renderer); hq.env[key]=pm.fromScene(sc,.01,.1,120).texture; pm.dispose(); geo.dispose();
  }
  scene.environment=hq.env[key]; scene.environmentIntensity=key==='dusk'?.42:.42;
}
