/* 動かない部品をまとめて描く（three.js のデモ用。build-demos.js が demos.json の batch に挙げたデモへ差し込む）
   3D のデモは部品を1個ずつ描いていて、1コマに数百〜千回以上の描画命令が出る。そのたびに JS と GPU ドライバが
   働くので、画素数を減らしても軽くならない。止まっている部品を1つの形に焼き込むと、絵を変えずに命令だけ減る。
     flat  … 場面全体を対象に、色以外の見え方が同じ材質どうしをまとめる（色は頂点に焼く）。カメラしか動かないデモ用
     local … 親と材質が同じ部品だけをまとめ、材質はそのまま使う。材質の色や、親ごとの表示・移動が変わるデモでも崩れない。
             same: true なら「別物だが見え方が同じ材質」もまとめる（あとから1個ずつ色を変える部品は skip に形の名前を書くと、
             その形を含む親ごと対象から外れる）
   どちらも、数コマ見ているあいだに自分で動いた部品・骨や変形を持つ部品・独自シェーダーの部品は触らない */
(function () {
  var C = window.__YBATCH; if (!C) return;
  var T = window.__THREE_DEVTOOLS__ || new EventTarget(), scenes = [], done = false;
  if (!window.__THREE_DEVTOOLS__) window.__THREE_DEVTOOLS__ = T;   // three.js は作った Scene と Renderer をここへ知らせてくる
  T.addEventListener('observe', function (e) {
    var o = e.detail; if (!o) return;
    if (o.isScene) scenes.push(o);
    else if (o.render && o.info && !window.__YR) { window.__YR = o; }
  });
  var MAPS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap', 'aoMap', 'bumpMap', 'envMap', 'lightMap', 'displacementMap', 'specularMap', 'gradientMap'];
  var PROPS = ['type', 'roughness', 'metalness', 'transparent', 'opacity', 'side', 'depthWrite', 'depthTest', 'depthFunc', 'blending', 'alphaTest', 'flatShading', 'wireframe', 'fog', 'toneMapped', 'emissiveIntensity', 'shininess', 'reflectivity', 'envMapIntensity', 'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits', 'clearcoat', 'clearcoatRoughness', 'transmission', 'visible', 'colorWrite', 'dithering', 'linewidth'];
  function key(m) {
    var k = PROPS.map(function (p) { return m[p]; }).join('|');
    MAPS.forEach(function (p) { k += '|' + (m[p] ? m[p].uuid : ''); });
    if (m.emissive) k += '|' + m.emissive.getHex(); if (m.specular) k += '|' + m.specular.getHex();
    return k;
  }
  var plain = null;   // 何も差し替えていない onBeforeCompile（独自シェーダーの見分け用）
  function custom(m) {
    if (m.isShaderMaterial || m.isRawShaderMaterial) return true;
    if (plain === null) plain = Object.getPrototypeOf(m).onBeforeCompile || (Object.getPrototypeOf(Object.getPrototypeOf(m)) || {}).onBeforeCompile || false;
    var f = m.onBeforeCompile; return !!f && f !== plain && String(f).replace(/[^{]*\{/, '').replace(/[\s}]/g, '') !== '';
  }
  // 基本クラス（BufferGeometry / BufferAttribute）を継承の段数で見つける。派生（BoxGeometry や Float32BufferAttribute）の
  // コンストラクターを使うと、頂点番号が小数の配列に化けたりして面が消える。版によって目印の置き場所が違うので名前や目印には頼らない
  function base(x, depth) { var c = Object.getPrototypeOf(x), up = [c]; while ((c = Object.getPrototypeOf(c)) && c !== Object.prototype) up.push(c); return up[up.length - 1 - depth].constructor; }
  function geoCtor(g) { return base(g, 1); }    // Object < EventDispatcher < BufferGeometry
  function attrCtor(a) { return base(a, 0); }   // Object < BufferAttribute
  function sizeOf(o) { var p = o.geometry.attributes.position; return p ? p.count : 0; }
  function shown(o) { for (var p = o; p; p = p.parent) if (!p.visible) return false; return true; }

  function run(scene, moved) {
    var flat = C.mode === 'flat', groups = new Map(), used = 0, skipP = new Set();
    if (C.skip) scene.traverse(function (o) { if (o.geometry && C.skip.indexOf(o.geometry.type) !== -1) skipP.add(o.parent); });
    scene.updateMatrixWorld(true);
    scene.traverse(function (o) {
      if (!(o.isMesh || (o.isLineSegments && !flat)) || o.isInstancedMesh || o.isSkinnedMesh || o.isBatchedMesh || moved.has(o)) return;
      var g = o.geometry, m = o.material; if (!g || !g.attributes || !m || Array.isArray(m) || custom(m)) return;
      if (o.children.length || o.frustumCulled === false || !o.layers || o.layers.mask !== 1) return;
      if (g.morphAttributes && Object.keys(g.morphAttributes).length) return;
      var p = g.attributes.position; if (!p || p.isInterleavedBufferAttribute || !p.count) return;
      if (g.drawRange && (g.drawRange.start !== 0 || g.drawRange.count !== Infinity)) return;
      if (o.isMesh && !g.attributes.normal && m.type !== 'MeshBasicMaterial') return;
      if (flat) { if (!shown(o) || (m.clippingPlanes && m.clippingPlanes.length)) return; }
      else if (!o.visible || !o.parent) return;
      var k = flat ? key(m) + (m.vertexColors ? 'v' + m.uuid : '') : o.parent.uuid + (C.same && !skipP.has(o.parent) ? key(m) + (m.color ? m.color.getHex() : '') + (m.vertexColors ? 'v' : '') : m.uuid);
      k += (o.isMesh ? 'M' : 'L') + (o.castShadow ? 'c' : '') + (o.receiveShadow ? 'r' : '') + o.renderOrder;
      if (C.cell && flat) { var e = o.matrixWorld.elements; if (!g.boundingSphere) g.computeBoundingSphere(); var c = g.boundingSphere.center;
        var x = e[0] * c.x + e[4] * c.y + e[8] * c.z + e[12], z = e[2] * c.x + e[6] * c.y + e[10] * c.z + e[14];
        // 大きい部品（床や壁）は升目に分けない
        var s = Math.max(Math.abs(e[0]) + Math.abs(e[1]) + Math.abs(e[2]), Math.abs(e[8]) + Math.abs(e[9]) + Math.abs(e[10])) * g.boundingSphere.radius;
        k += s > C.cell ? 'big' : Math.floor(x / C.cell) + ',' + Math.floor(z / C.cell); }
      (groups.get(k) || groups.set(k, []).get(k)).push(o);
    });
    var made = 0;
    groups.forEach(function (list) {
      if (list.length < 2) return;
      var o0 = list[0], m0 = o0.material, line = !o0.isMesh, nv = 0, ni = 0, uvN = 0;
      var needUv = !line && MAPS.some(function (p) { return m0[p]; }) && list.every(function (o) { return o.geometry.attributes.uv; });
      if (!line && MAPS.some(function (p) { return p !== 'envMap' && m0[p]; }) && !needUv) return;
      var vcol = m0.vertexColors && list.every(function (o) { return o.geometry.attributes.color; }); if (m0.vertexColors && !vcol) return;
      var dash = line && list.some(function (o) { return o.geometry.attributes.lineDistance; }); if (dash) return;
      list.forEach(function (o) { nv += sizeOf(o); ni += o.geometry.index ? o.geometry.index.count : sizeOf(o); });
      var P = new Float32Array(nv * 3), N = line || !o0.geometry.attributes.normal ? null : new Float32Array(nv * 3), U = needUv ? new Float32Array(nv * 2) : null;
      var cs = vcol ? o0.geometry.attributes.color.itemSize : 3, K = (flat && !line && !vcol && m0.color) || vcol ? new Float32Array(nv * cs) : null, I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
      if (N && !list.every(function (o) { return o.geometry.attributes.normal; })) return;
      var v = 0, w = 0, cx = 0, cy = 0, cz = 0, bad = false;
      list.forEach(function (o) {
        var g = o.geometry, a = g.attributes, p = a.position, e; if (flat) e = o.matrixWorld.elements; else { if (o.matrixAutoUpdate) o.updateMatrix(); e = o.matrix.elements; }
        // 法線は逆転置行列で回す（拡大縮小が軸ごとに違う部品のため）
        var a00 = e[0], a01 = e[1], a02 = e[2], a10 = e[4], a11 = e[5], a12 = e[6], a20 = e[8], a21 = e[9], a22 = e[10];
        var c00 = a11 * a22 - a12 * a21, c10 = a12 * a20 - a10 * a22, c20 = a10 * a21 - a11 * a20;   // 余因子行列（= 逆転置行列 × det）
        var c01 = a02 * a21 - a01 * a22, c11 = a00 * a22 - a02 * a20, c21 = a01 * a20 - a00 * a21;
        var c02 = a01 * a12 - a02 * a11, c12 = a02 * a10 - a00 * a12, c22 = a00 * a11 - a01 * a10;
        var det = a00 * c00 + a01 * c10 + a02 * c20, sg = det < 0 ? -1 : 1;
        for (var i = 0; i < p.count; i++) {
          var x = p.getX(i), y = p.getY(i), z = p.getZ(i), q = (v + i) * 3;
          var X = P[q] = e[0] * x + e[4] * y + e[8] * z + e[12], Y = P[q + 1] = e[1] * x + e[5] * y + e[9] * z + e[13], Z = P[q + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
          if (X !== X) bad = true; cx += X; cy += Y; cz += Z;
          if (N) { var n = a.normal, nx = n.getX(i), ny = n.getY(i), nz = n.getZ(i), A = (c00 * nx + c01 * ny + c02 * nz) * sg, B = (c10 * nx + c11 * ny + c12 * nz) * sg, D = (c20 * nx + c21 * ny + c22 * nz) * sg; var L = Math.sqrt(A * A + B * B + D * D) || 1; N[q] = A / L; N[q + 1] = B / L; N[q + 2] = D / L; }
          if (U) { U[(v + i) * 2] = a.uv.getX(i); U[(v + i) * 2 + 1] = a.uv.getY(i); }
          if (K) { if (vcol) { var cc = a.color, r = (v + i) * cs; K[r] = cc.getX(i); K[r + 1] = cc.getY(i); K[r + 2] = cc.getZ(i); if (cs === 4) K[r + 3] = cc.getW(i); } else { K[q] = o.material.color.r; K[q + 1] = o.material.color.g; K[q + 2] = o.material.color.b; } }
        }
        var ix = g.index, cnt = ix ? ix.count : p.count, flip = det < 0 && !line;
        for (var j = 0; j < cnt; j++) { var jj = flip ? (j % 3 === 1 ? j + 1 : j % 3 === 2 ? j - 1 : j) : j; I[w + j] = v + (ix ? ix.getX(jj) : jj); }
        v += p.count; w += cnt;
      });
      if (bad) return;
      cx /= nv; cy /= nv; cz /= nv; for (var t = 0; t < nv; t++) { P[t * 3] -= cx; P[t * 3 + 1] -= cy; P[t * 3 + 2] -= cz; }
      var BG = geoCtor(o0.geometry), BA = attrCtor(o0.geometry.attributes.position), g2 = new BG();
      g2.setAttribute('position', new BA(P, 3)); if (N) g2.setAttribute('normal', new BA(N, 3)); if (U) g2.setAttribute('uv', new BA(U, 2)); if (K) g2.setAttribute('color', new BA(K, cs)); g2.setIndex(new BA(I, 1));
      var mat = m0; if (flat && !vcol && m0.color) { mat = m0.clone(); mat.color.setRGB(1, 1, 1); mat.vertexColors = true; }
      var q2 = new o0.constructor(g2, mat); q2.position.set(cx, cy, cz); q2.castShadow = o0.castShadow; q2.receiveShadow = o0.receiveShadow; q2.renderOrder = o0.renderOrder;
      (flat ? scene : o0.parent).add(q2); q2.updateMatrixWorld(true);
      list.forEach(function (o) { if (o.parent) o.parent.remove(o); });
      made++; used += list.length;
    });
    // flat: 何も見えていない枝は場面から外す（見えない部品の位置計算も毎コマ走っているため）
    if (flat) scene.children.slice().forEach(function (c) { if (c.isLight || c.isCamera || c.target) return; var any = false; c.traverse(function (o) { if ((o.isMesh || o.isLine || o.isPoints || o.isSprite) && shown(o)) any = true; }); if (!any && (c.isGroup || c.type === 'Group')) scene.remove(c); });
    if (window.__YR && window.__YR.shadowMap) window.__YR.shadowMap.needsUpdate = true;
    window.__YBATCHED = { parts: used, meshes: made };
  }
  // 数コマ見て、自分で動いている部品を除いてからまとめる。wait: true のデモは window.__ybatch() を自分で呼ぶ
  function watch(n, cb) { var first = new Map(), moved = new Set(); (function f() {
    scenes.forEach(function (s) { s.traverse(function (o) { if (!o.isMesh && !o.isLineSegments) return; var k = o.matrix.elements.join() + o.visible, p = first.get(o); if (p === undefined) first.set(o, k); else if (p !== k) moved.add(o); }); });
    if (--n > 0) requestAnimationFrame(f); else cb(moved); })(); }
  window.__ybatch = function (cb) { if (done) { cb && cb(); return; } done = true;
    watch(C.watch || 4, function (moved) { try { scenes.forEach(function (s) { run(s, moved); }); } catch (e) { console.error('ybatch', e); } cb && cb(); }); };
  if (!C.wait) { window.__YREADY = false; (function f() { if (window.__YR && window.__YR.info.render.frame >= (C.after || 2)) window.__ybatch(function () { window.__YREADY = true; }); else requestAnimationFrame(f); })(); }
})();
