// 3D の「いまの見せ方」の札: 番号（バルーン）・部品の単独表示・分解の 3 つは、出したままになりやすい。
// どれかが効いている間は、3D の上に札を出し、その場で元に戻せるようにする（どの画面から出したものでも、ここで消せる）。
import { h } from './common.js';
import { clearStrengthLabels } from './strength.js';

const CSS = `
.vs-bar{position:absolute;left:50%;top:46px;transform:translateX(-50%);z-index:13;display:none;gap:6px;flex-wrap:wrap;justify-content:center;max-width:calc(100% - 140px);pointer-events:none}
.vs-bar.on{display:flex}
.vs-bar.v3{position:fixed;top:68px;z-index:61;max-width:calc(100% - 24px)}
body.v3-at-entry .vs-bar{display:none!important}
.vs-chip{pointer-events:auto;display:inline-flex;align-items:center;gap:6px;padding:3px 4px 3px 10px;border:1px solid #c9c3ad;border-radius:999px;background:rgba(255,255,255,.96);box-shadow:0 2px 8px rgba(0,0,0,.15);font:12px/1.3 var(--font,sans-serif);color:#222;white-space:nowrap}
.vs-chip b{font-weight:700}
.vs-chip button{font:11.5px var(--font,sans-serif);padding:3px 10px;min-height:24px;border:1px solid #b5472c;border-radius:999px;background:#b5472c;color:#fff;cursor:pointer}
.vs-chip button:hover{background:#9a3a22}
`;
let cssDone = false;

// いまの状態を読む（札・テストの両方で使う）
export function viewStateOf(app) {
  const m = app.model; const bi = app.balloonInst ? m.getInstance(app.balloonInst) : null; const ii = app.isolated ? m.getInstance(app.isolated.instId) : null;
  return { balloons: bi ? { id: bi.id, mark: bi.mark || '', n: app.instanceParts(bi).filter(x => !x.ref && x.kind !== 'weld').length } : null, isolated: ii ? { id: ii.id, mark: ii.mark || '', index: app.isolated.index } : null, exploded: +(app.viewer?.exploded || 0), strength: !!app.showStrength, section: (app.viewer?.sectionPlanes?.length || 0) > 0 };
}

// 番号のチェック（リボン・分解図の画面・v2 のカード）を、中の状態に合わせる
export function syncBalloonChecks(app) {
  const c = document.getElementById('chkBalloons'); if (c) c.checked = !!app.balloonInst;
  for (const e of document.querySelectorAll('input[data-balloon-chk]')) e.checked = !!app.balloonInst && e.dataset.balloonChk === app.balloonInst;
  if (app.shell) app.shell.balloons = !!app.balloonInst;
}

// 分解を元に戻す（スライダーも 0 に）
export function resetExplode(app) {
  const v = app.viewer; v.setExplode(0, v.explodeTarget || null); for (const r of document.querySelectorAll('#rngExplode, .explode-ctl input[type=range]')) r.value = 0; app.drawLevels();
}

export function initViewState(app) {
  const stage = app.viewer?.container?.parentElement; if (!stage || app._vsBar) return null;
  if (!cssDone) { cssDone = true; const s = document.createElement('style'); s.id = 'viewStateCss'; s.textContent = CSS; document.head.append(s); }
  const v3 = document.body.dataset.ui === 'v3'; /* v3 は道具が body の上に浮くので、札も body に置いて、その上に出す */ const bar = h('div', { class: 'vs-bar' + (v3 ? ' v3' : ''), id: 'vsBar', role: 'status' }); (v3 ? document.body : stage).append(bar); app._vsBar = bar;
  // 分解のスライダーを動かしたときも札を更新する
  const v = app.viewer; const orig = v.setExplode.bind(v); v.setExplode = (k, t) => { const r = orig(k, t); refreshViewState(app); return r; }; const origS = v.setSectionBox.bind(v); v.setSectionBox = b => { const r = origS(b); refreshViewState(app); return r; };
  refreshViewState(app); return bar;
}

export function refreshViewState(app) {
  const bar = app._vsBar; if (!bar) return; let s; try { s = viewStateOf(app); } catch { return; }
  const key = JSON.stringify(s); syncBalloonChecks(app); if (!(s.exploded > 0)) for (const r of document.querySelectorAll('#rngExplode, .explode-ctl input[type=range]')) if (+r.value !== 0) r.value = 0; /* 作り直しなどで分解が戻ったら、つまみも 0 に */ if (bar.dataset.key === key) return; bar.dataset.key = key; bar.innerHTML = '';
  if (s.balloons) bar.append(h('span', { class: 'vs-chip', 'data-vs': 'balloons' }, h('span', {}, '番号を表示中: ', h('b', {}, s.balloons.mark), s.balloons.n > 30 ? `（${s.balloons.n} 部品。重なる番号は、寄ると出ます）` : `（${s.balloons.n} 部品）`), h('button', { id: 'vsBalloonsOff', title: '3D の上の部品番号を消す（Esc でも消せます）', onClick: () => app.setBalloons(null) }, '番号を消す')));
  if (s.isolated) bar.append(h('span', { class: 'vs-chip', 'data-vs': 'isolated' }, h('span', {}, h('b', {}, s.isolated.mark), ' の部品を 1 つだけ表示中'), h('button', { id: 'vsIsolatedOff', title: '隠しているほかの部品を、すべて表示する（Esc でも戻せます）', onClick: () => app.isolatePart(null) }, 'すべて表示')));
  if (s.exploded > 0.001) bar.append(h('span', { class: 'vs-chip', 'data-vs': 'exploded' }, h('span', {}, '分解して表示中'), h('button', { id: 'vsExplodeOff', title: '分解を元に戻す', onClick: () => resetExplode(app) }, '元に戻す')));
  if (s.strength) bar.append(h('span', { class: 'vs-chip', 'data-vs': 'strength' }, h('span', {}, '強度の札と色分けを表示中'), h('button', { id: 'vsStrengthOff', title: '3D の強度の札と色分けを消す', onClick: () => clearStrengthLabels(app) }, '札を消す')));
  if (s.section) bar.append(h('span', { class: 'vs-chip', 'data-vs': 'section' }, h('span', {}, '断面で切って表示中'), h('button', { id: 'vsSectionOff', title: '断面をやめて、全体を表示する', onClick: () => { app.viewer.setSectionBox(null); document.getElementById('btnSection')?.classList.remove('on'); } }, '断面をやめる')));
  bar.classList.toggle('on', bar.childElementCount > 0);
}
