// 「製作の資料」: 鋼材の段取りと加工の前に使う画面を 1 か所にまとめる（部材一覧表・定尺の拾い・単品図・つなぎ目の処理・耐震から鋼材を選ぶ）
import { h, modal } from './common.js';
import { openPartsList } from './partsList.js';
import { openStock } from './stock.js';
import { openPieceDrawings } from './pieceDrawing.js';
import { openJointPrep } from './jointPrep.js';

export const MAKE_ITEMS = [
  { id: 'partslist', icon: '≣', label: '部材一覧表（金額なし）', sub: '商品名・サイズ・数量・重量。金額を載せない表。PDF・Excel・CSV', run: app => openPartsList(app) },
  { id: 'stock', icon: '▤', label: '定尺の拾い（鋼材の段取り）', sub: '鋼材ごとに、定尺が何本要るかと切り方。カット幅を込みで数える', run: app => openStock(app) },
  { id: 'piece', icon: '▭', label: '単品図（部材ごとの図面）', sub: '鋼材 1 本・板 1 枚ごとに、面の図・寸法・穴・切り口を 1 枚に。PDF・DXF', run: app => openPieceDrawings(app) },
  { id: 'joint', icon: '◰', label: 'つなぎ目の処理（切り込み・食い込み）', sub: '鋼材どうしが当たる所の食い込み・すき間を見つけて、突き付け・切欠き・留めを選ぶ', run: app => openJointPrep(app, { instId: app.selection || null }) },
  { id: 'workinst', icon: '✎', label: '加工指示（部材ごと・ミリ単位）', sub: '鋼材 1 本ごとに、切断・穴・切欠きを 1 つずつ数字で直して、確認を付ける。公差・加工の方法も。見積にそのまま入る', run: app => import('./workInst.js').then(x => x.openWorkInst(app, { instId: app.selection || null })) },
  { id: 'seismic', icon: '≋', label: '耐震クラスから鋼材を選ぶ', sub: '耐震クラス S・A・B と設置階ごとに、強度計算が通る鋼材を表にする。選定表を PDF・CSV に', run: app => import('./seismicPick.js').then(x => x.openSeismicPick(app)) },
];
let cssDone = false;
function ensureCss() { if (cssDone) return; cssDone = true; const st = document.createElement('style'); st.textContent = `
.mk-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:10px}
.mk-card{display:flex;gap:10px;align-items:flex-start;text-align:left;padding:12px;border:1px solid var(--line,#cfccc0);border-radius:8px;background:#fff;cursor:pointer;font:inherit}
.mk-card:hover,.mk-card:focus-visible{border-color:#1f2937;box-shadow:0 1px 6px rgba(0,0,0,.12);outline:none} .mk-card:focus-visible{outline:2px solid var(--accent,#b34a2a);outline-offset:2px}
.mk-card .ic{font-size:22px;line-height:1;width:28px;text-align:center;flex:none}
.mk-card b{display:block;font-size:13.5px;margin-bottom:3px}.mk-card span.s{font-size:12px;color:var(--mute,#6b6a63);line-height:1.5}
`; document.head.appendChild(st); }
export function openMakeHub(app) { ensureCss(); if (document.querySelector('.modal.makehub')) return null; let m; const body = h('div', { class: 'mk-grid' }, ...MAKE_ITEMS.map(it => h('button', { class: 'mk-card', 'data-make': it.id, onClick: () => { m.close(); it.run(app); } }, h('span', { class: 'ic' }, it.icon), h('span', {}, h('b', {}, it.label), h('span', { class: 's' }, it.sub))))); m = modal({ title: '製作の資料', wide: true, body, cls: 'makehub' }); return m; }
export function runMake(app, id) { const it = MAKE_ITEMS.find(x => x.id === id); return it ? it.run(app) : null; }
// ボタンがあれば、つなぐ（v1 のリボン・v2 の上の列・v3）
export function initMake(app) { document.getElementById('btnMake')?.addEventListener('click', () => openMakeHub(app)); for (const it of MAKE_ITEMS) document.querySelector(`[data-make-btn="${it.id}"]`)?.addEventListener('click', () => it.run(app)); app.openMakeHub = () => openMakeHub(app); app.runMake = id => runMake(app, id); }
