// 撮影スタジオ風の環境光。金属は「何が映るか」で見え方が決まるので、大きな面光源・細長いライト・暗いカードを配置する
import * as THREE from 'three';
export function studioScene() {
  const s = new THREE.Scene();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec3 vD; void main(){ float y = normalize(vD).y; vec3 hor = vec3(0.30, 0.305, 0.32), zen = vec3(0.62, 0.64, 0.67), flo = vec3(0.50, 0.485, 0.46), band = vec3(0.10, 0.105, 0.115); vec3 c = y > 0.0 ? mix(hor, zen, smoothstep(0.1, 0.9, y)) : mix(hor, flo, smoothstep(0.05, 0.6, -y)); c = mix(c, band, exp(-pow((y - 0.02) / 0.13, 2.0)) * 0.85); gl_FragColor = vec4(c, 1.0); }' })); s.add(dome);
  const card = (w, h, dir, dist, col, k, roll = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k), side: THREE.DoubleSide })); m.position.copy(new THREE.Vector3(...dir).normalize().multiplyScalar(dist)); m.lookAt(0, 0, 0); m.rotateZ(roll); s.add(m); };
  card(26, 18, [0.25, 1, 0.15], 24, 0xffffff, 4.2);            // 天井の大型ソフトボックス
  card(9, 26, [1, 0.42, 0.55], 26, 0xfff4e6, 6.5);             // キー（右前・やや暖色）
  card(5, 30, [-0.55, 0.35, 1], 28, 0xf2f6ff, 4.6);            // 左前の縦長ストリップ
  card(7, 24, [-1, 0.4, -0.35], 26, 0xe6efff, 3.4);            // 左奥のリム（やや寒色）
  card(16, 5, [0.3, 0.3, -1], 26, 0xffffff, 3.6);              // 背面の横ストリップ
  card(5, 22, [0.35, 0.3, 1], 23, 0x0a0a0c, 1); card(5, 22, [1, 0.3, -0.25], 23, 0x0a0a0c, 1); card(6, 24, [-1, 0.25, 0.4], 23, 0x101012, 1); // 黒カード（輪郭を締める）
  return s;
}
export function backdrop() { const c = document.createElement('canvas'); c.width = 8; c.height = 512; const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, 0, 512); gr.addColorStop(0, '#e9e7e1'); gr.addColorStop(0.45, '#f4f2ee'); gr.addColorStop(1, '#dedbd3'); g.fillStyle = gr; g.fillRect(0, 0, 8, 512); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
