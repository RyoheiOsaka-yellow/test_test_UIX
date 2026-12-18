// 役員会用の簡潔版スライドを PowerPoint（編集できる形）で作る。内容・数値は exec_deck_simple.py（PDF版）と同じ。
// 実行: NODE_PATH=$(npm root -g) node tools/exec_deck_pptx.js → docs/TWIN_LABO_役員ご説明資料.pptx
const pptxgen = require('pptxgenjs'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..'), A = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/analytics.json'), 'utf8'));
const IMG = n => path.join(ROOT, 'docs/deck_assets', n);
const WALK_NOW = 1494, WALK_MOVED = 1770, WALK_STORE = 1438, FREED = '約1,390㎡';   // アプリの移設シナリオの表と同じ値
const f = v => Math.round(v).toLocaleString('ja-JP');
const ST = Object.fromEntries(A.staffing.map(s => [s.dept, s])), PO = A.pooled;
const NAVY = '12344D', BLUE = '1F76C8', INK = '1C2430', SUB = '5D6B78', LINE = 'B9C4CE', PALE = 'EAF2FB', GRAY = 'F3F6F9', GREEN = '1E8A4C', ORANGE = 'C4571A', GOLD = 'E6A700', WARM = 'FFF8E6';
const FONT = 'Yu Gothic';
const pres = new pptxgen(); pres.layout = 'LAYOUT_WIDE'; pres.title = 'TWIN LABO 役員会ご説明資料'; pres.theme = { headFontFace: FONT, bodyFontFace: FONT };
const W = 13.333, M = 0.6;
pres.defineSlideMaster({ title: 'CONTENT', background: { color: 'FFFFFF' },
  objects: [
    { rect: { x: 0, y: 0, w: W, h: 0.42, fill: { color: NAVY } } },
    { text: { text: 'Confidential', options: { x: W - 2.6, y: 7.08, w: 1.4, h: 0.28, fontSize: 9, color: '7B8794', align: 'right', charSpacing: 1 } } },
    { placeholder: { options: { name: 'title', type: 'title', x: M, y: 0.6, w: W - 2 * M, h: 0.95, fontSize: 24, bold: true, color: NAVY, valign: 'middle', align: 'left', margin: 0 }, text: '' } },
  ],
  slideNumber: { x: W - 1.1, y: 7.08, w: 0.5, h: 0.28, fontSize: 9, color: '7B8794', align: 'right' } });
pres.defineSlideMaster({ title: 'COVER', background: { color: NAVY }, objects: [] });
function slide(sec, msg, src, notes) {
  const s = pres.addSlide({ masterName: 'CONTENT' });
  s.addText(sec, { x: M, y: 0, w: 9, h: 0.42, fontSize: 12, bold: true, color: 'FFFFFF', valign: 'middle', margin: 0, isTextBox: true, charSpacing: 1 });
  s.addText(msg, { placeholder: 'title' });
  if (src) s.addText(src, { x: M, y: 7.08, w: 9.5, h: 0.28, fontSize: 9, color: '7B8794', margin: 0, isTextBox: true });
  if (notes) s.addNotes(notes);
  return s;
}
const T = (s, text, o) => s.addText(text, Object.assign({ isTextBox: true, margin: 0, color: INK, fontSize: 14, valign: 'top' }, o));
const R = (s, x, y, w, h, color, line) => s.addShape(pres.ShapeType.rect, { x, y, w, h, fill: { color }, line: line ? { color: line, width: 0.75 } : { color, width: 0 } });

// 1 表紙
{ const s = pres.addSlide({ masterName: 'COVER' });
  s.addImage({ path: IMG('s_site.jpg'), x: 0, y: 0, w: W, h: 7.5 });
  s.addShape(pres.ShapeType.rect, { x: 0, y: 0, w: 7.4, h: 7.5, fill: { color: '0B2F5C', transparency: 8 }, line: { color: '0B2F5C', width: 0 } });
  s.addText('役員会ご説明資料', { x: 0.75, y: 2.15, w: 2.6, h: 0.4, fontSize: 13, color: 'FFFFFF', align: 'center', valign: 'middle', line: { color: 'FFFFFF', width: 1 }, isTextBox: true, charSpacing: 2 });
  s.addText('加須工場 設備移設の検討', { x: 0.75, y: 2.8, w: 6.4, h: 1.0, fontSize: 38, bold: true, color: 'FFFFFF', valign: 'middle', margin: 0, isTextBox: true });
  s.addText('デジタルツイン「TWIN LABO」で分かったこと、これから分かること', { x: 0.75, y: 4.0, w: 6.3, h: 0.9, fontSize: 18, color: 'FFFFFF', valign: 'top', margin: 0, isTextBox: true });
  s.addText('2027年1月4日', { x: 0.75, y: 5.1, w: 4, h: 0.4, fontSize: 14, color: 'FFFFFF', margin: 0, isTextBox: true });
  s.addNotes('加須工場の設備移設について、デジタルツイン TWIN LABO で現時点までに分かったことと、今後のお願いをご説明します。'); }

// 2 要点
{ const s = slide('本日お伝えしたいこと', '移設は画面上で試せるようになりました。効果と条件が見え始めています', '',
    '要点は3つです。画面上で移設を試せること、効果と条件がここまで分かっていること、追加データで移設案を固められることです。');
  const rows = [['1', '工場を3Dで再現し、移設を画面上で試せます', 'ワニス工場・調色工場の設備を第二工場へ移し、その場で効果を確認できます'],
    ['2', 'いまのデータで、効果と条件はここまで分かります', '移設は「人の融通」に効きます。条件は、資材置場も一緒に移すこと、工程をまたいで担当できる人を増やすこと'],
    ['3', '位置データ2週間と図面があれば、移設案を固められます', '追加でお願いしたいのは、全員の位置データの計測と、3建屋の図面のご提供です']];
  rows.forEach(([n, b, t], i) => { const y = 1.95 + i * 1.55;
    R(s, M, y, W - 2 * M, 1.3, GRAY);
    s.addShape(pres.ShapeType.ellipse, { x: M + 0.3, y: y + 0.3, w: 0.7, h: 0.7, fill: { color: BLUE }, line: { color: BLUE, width: 0 } });
    T(s, n, { x: M + 0.3, y: y + 0.3, w: 0.7, h: 0.7, fontSize: 24, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle' });
    T(s, b, { x: M + 1.3, y: y + 0.18, w: 10.5, h: 0.5, fontSize: 20, bold: true, color: NAVY, valign: 'middle' });
    T(s, t, { x: M + 1.3, y: y + 0.7, w: 10.5, h: 0.45, fontSize: 14, color: SUB, valign: 'middle' }); }); }

// 3 TWIN LABO とは
{ const s = slide('TWIN LABO とは', '工場全体から設備1台まで、3Dと実績データを一つの画面で確認できます',
    `生産データ ${f(A.counts.batches)}バッチ・日報 ${f(A.counts.labor_days)}日分・設備台帳 ${f(A.counts.equipment)}件・位置データ・第二工場の図面を取り込み済み`,
    '工場の全景から建屋の内部、設備1台まで掘り下げられます。右側の分析基盤が、見ている場所に合わせて切り替わります。');
  const iw = 3.85, ih = iw * 9 / 16, gap = (W - 2 * M - 3 * iw) / 2;
  [['s_site.jpg', '工場の全景', '建屋の配置、人とフォークリフトの動き'], ['s_paint1.jpg', '建屋の内部', '設備の配置と作業者、ラインの生産実績'], ['s_equip.jpg', '設備1台', '仕様、7か月の使用回数、人の動き']]
    .forEach(([im, b, t], i) => { const x = M + i * (iw + gap);
      s.addImage({ path: IMG(im), x, y: 2.1, w: iw, h: ih, altText: b });
      T(s, b, { x, y: 2.1 + ih + 0.18, w: iw, h: 0.4, fontSize: 18, bold: true, color: NAVY });
      T(s, t, { x, y: 2.1 + ih + 0.62, w: iw, h: 0.6, fontSize: 14, color: SUB }); }); }

// 4 移設を試す
{ const s = slide('移設を画面上で試す', 'ワニス・調色の設備を第二工場へ移し、移設前後をその場で比べられます',
    '画面上部の「▶ 移設シミュレーション」で、この流れを自動で説明。ワニス・調色工場は図面が未入手のため、移す設備の数と大きさは仮定',
    'チェックを入れると設備が第二工場へ移り、効果の表がその場で更新されます。実際の画面でご覧いただけます。');
  const iw = 5.6, ih = iw * 9 / 16, x0 = (W - 2 * iw - 0.5) / 2;
  [['s_reloc_site.jpg', '全景', '移した建屋と移設先を矢印で表示'], ['s_reloc_in.jpg', '第二工場の内部', '受け入れた設備。置き場所はドラッグで変更可能']]
    .forEach(([im, b, t], i) => { const x = x0 + i * (iw + 0.5);
      s.addImage({ path: IMG(im), x, y: 1.85, w: iw, h: ih, altText: b });
      T(s, b, { x, y: 1.85 + ih + 0.15, w: iw, h: 0.4, fontSize: 18, bold: true, color: NAVY });
      T(s, t, { x, y: 1.85 + ih + 0.58, w: iw, h: 0.4, fontSize: 14, color: SUB }); }); }

// 5 数字
{ const s = slide('いま把握できていること', '移設は「人の融通」に効きます。ただし資材置場も一緒に移すことが条件です',
    '日報・生産データ（2025年9月〜2026年3月）、位置データ（2026年7〜8月）による現段階の試算',
    `4工程で人を融通できれば、2名減らしても不足は${f(PO[2].short_minus2)}%の日にとどまります。歩く時間は設備だけ移すと増えますが、資材置場も移せば現状より短くなります。`);
  const cw = 3.85, gap = (W - 2 * M - 3 * cw) / 2;
  [['人員', `${f(PO[2].short_minus2)}%`, GREEN, '2名減らしたとき、人が足りなくなる日', `4工程で人を融通できる場合。工程ごとに減らすと ${f(ST['ワニス'].over_p90_minus1)}〜${f(ST['2B'].over_p90_minus1)}% の日で不足`],
    ['歩く時間', `＋${f(WALK_MOVED - WALK_NOW)}分/日`, ORANGE, '設備だけを移した場合の、建屋間の歩行', `調色の資材置場も移せば、現状より ${f(WALK_NOW - WALK_STORE)}分 短くなる`],
    ['第二工場の床', '10% → 19%', NAVY, '床の使用率。受け入れる余地がある', `空く建屋の床は${FREED}（配置図の外形より）`]]
    .forEach(([h, n, c, l, p], i) => { const x = M + i * (cw + gap), y = 1.85;
      R(s, x, y, cw, 3.55, 'FFFFFF', LINE); R(s, x, y, cw, 0.45, NAVY);
      T(s, h, { x, y, w: cw, h: 0.45, fontSize: 15, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle' });
      T(s, n, { x: x + 0.1, y: y + 0.6, w: cw - 0.2, h: 1.0, fontSize: 40, bold: true, color: c, align: 'center', valign: 'middle' });
      T(s, l, { x: x + 0.1, y: y + 1.7, w: cw - 0.2, h: 0.6, fontSize: 13, bold: true, color: NAVY, align: 'center', valign: 'middle' });
      s.addShape(pres.ShapeType.line, { x: x + 0.3, y: y + 2.4, w: cw - 0.6, h: 0, line: { color: 'D5DDE4', width: 0.75 } });
      T(s, p, { x: x + 0.3, y: y + 2.5, w: cw - 0.6, h: 0.9, fontSize: 13, color: SUB, align: 'center', valign: 'middle' }); });
  R(s, M, 5.7, W - 2 * M, 0.75, WARM, 'E6B84D'); R(s, M + 0.2, 5.87, 0.9, 0.42, GOLD);
  T(s, '条件', { x: M + 0.2, y: 5.87, w: 0.9, h: 0.42, fontSize: 14, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle' });
  T(s, '① 調色の資材置場を同時に移す　　② 工程をまたいで担当できる人を増やす', { x: M + 1.35, y: 5.7, w: 10.6, h: 0.75, fontSize: 18, bold: true, color: NAVY, valign: 'middle' }); }

// 6 できている / まだ
{ const s = slide('把握できていること・まだ把握できていないこと', '生産と人員は把握できています。全員の動きと他建屋の内部は、まだ見えていません', '',
    '生産と人員は7か月分のデータで把握できています。位置データは各工程2名分のみで、第二工場以外は図面がありません。');
  const cw = 4.2, y = 1.85, h = 4.75;
  [['いま把握できていること', GREEN, '✓', [['生産量と生産性', '7か月・ライン別'], ['日ごとの人員の過不足', '4工程'], ['第二工場の設備配置と動線', '図面どおり'], ['建屋間の人の行き来', '各工程2名分']]],
    ['まだ把握できていないこと', ORANGE, '？', [['全員の動き', '位置データは各工程2名のみ'], ['第一ペイント・ワニス・調色の内部', '図面なし'], ['調色の作業量', '日別の記録なし'], ['誰がどの工程を担当できるか', '一覧なし']]]]
    .forEach(([hd, c, mk, items], i) => { const x = M + i * (cw + 0.3);
      R(s, x, y, cw, h, 'FFFFFF', LINE); R(s, x, y, cw, 0.5, c);
      T(s, hd, { x: x + 0.2, y, w: cw - 0.4, h: 0.5, fontSize: 16, bold: true, color: 'FFFFFF', valign: 'middle' });
      items.forEach(([b, t], k) => { const yy = y + 0.7 + k * 1.0;
        T(s, mk, { x: x + 0.2, y: yy, w: 0.4, h: 0.45, fontSize: 18, bold: true, color: c, valign: 'middle' });
        T(s, b, { x: x + 0.65, y: yy, w: cw - 0.85, h: 0.45, fontSize: 15, bold: true, color: NAVY, valign: 'middle' });
        T(s, t, { x: x + 0.65, y: yy + 0.45, w: cw - 0.85, h: 0.35, fontSize: 12, color: SUB, valign: 'middle' }); }); });
  const ix = M + 2 * (cw + 0.3), iw = W - M - ix;
  s.addImage({ path: IMG('s_data.jpg'), x: ix, y, w: iw, h: iw * 9 / 16, altText: 'データ診断の画面' });
  R(s, ix, y + iw * 9 / 16 + 0.25, iw, 1.5, PALE);
  T(s, '分析基盤の「データ診断」で、分かること・足りないデータ・取得期間の目安を一覧できます', { x: ix + 0.2, y: y + iw * 9 / 16 + 0.25, w: iw - 0.4, h: 1.5, fontSize: 13, color: NAVY, valign: 'middle' }); }

// 7 何をすれば
{ const s = slide('何をすれば、さらに把握できるか', '位置データ2週間と3建屋の図面で、移設案を固められる精度になります', '日報・生産記録は7か月分あり、追加のお願いはありません',
    '最もお願いしたいのは、全員の位置データ2週間と、第一ペイント・ワニス・調色の図面です。');
  const hd = t => ({ text: t, options: { bold: true, color: 'FFFFFF', fill: { color: NAVY }, fontSize: 14, valign: 'middle' } });
  const c1 = (b, t) => ({ text: [{ text: b, options: { bold: true, color: NAVY, fontSize: 16, breakLine: true } }, { text: t, options: { color: SUB, fontSize: 12 } }], options: { fill: { color: GRAY }, valign: 'middle' } });
  const c3 = (b, t) => ({ text: [{ text: b, options: { bold: true, color: NAVY, fontSize: 16, breakLine: true } }, { text: t, options: { color: SUB, fontSize: 12 } }], options: { fill: { color: 'EEF7F1' }, valign: 'middle' } });
  const pd = t => ({ text: t, options: { bold: true, color: BLUE, fontSize: 16, align: 'center', valign: 'middle' } });
  const ar = { text: '▶', options: { color: BLUE, fontSize: 14, align: 'center', valign: 'middle' } };
  s.addTable([[hd('お願いしたいこと'), Object.assign(hd('期間'), {}), hd(''), hd('把握できるようになること')],
    [c1('位置データの計測', '生産人員の全員'), pd('2週間'), ar, c3('移設後の歩く時間と動線', '全工程を実測にもとづいて試算')],
    [c1('図面と設備一覧のご提供', '第一ペイント・ワニス・調色'), pd('1回'), ar, c3('移す設備が収まるか、通路が確保できるか', '実物の数と大きさで配置')],
    [c1('調色の作業記録', '製品・数量・作業時間'), pd('1か月'), ar, c3('調色を含めた人員の過不足', '現在は4工程のみ')],
    [c1('担当できる工程の一覧', '誰がどの工程に入れるか'), pd('1回'), ar, c3('2名削減が実際に成り立つ人員配置', '融通の前提を確認')]],
    { x: M, y: 1.85, w: W - 2 * M, colW: [4.3, 1.3, 0.6, 5.93], rowH: [0.45, 1.05, 1.05, 1.05, 1.05], border: { type: 'solid', color: LINE, pt: 0.75 }, margin: [0.05, 0.15, 0.05, 0.15], fontFace: FONT }); }

// 8 進め方
{ const s = slide('今後の進め方', 'まずデータを集め、移設案を比べて固め、移設後に効果を確かめます', '',
    '本日は、ステップ1のデータ取得に進んでよいかをご判断いただきたいと考えています。');
  const sw = (W - 2 * M - 0.3) / 4, y = 2.0, h = 2.6;
  [['現在', '移設を試せる状態', '全景・内部の3D、現段階の情報による効果の試算', true], ['ステップ1', 'データを集める', '位置データ2週間、3建屋の図面、調色の記録'],
    ['ステップ2', '移設案を固める', '複数の案を比べ、推奨案と人員配置案をご提示'], ['ステップ3', '効果を確かめる', '移設後3か月のデータで前後を比較']]
    .forEach(([em, b, t, now], i) => { const x = M + i * (sw + 0.1), fg = now ? 'FFFFFF' : NAVY;
      s.addShape(i ? pres.ShapeType.chevron : pres.ShapeType.homePlate, { x, y, w: sw, h, fill: { color: now ? NAVY : 'DCEBF8' }, line: { color: now ? NAVY : 'DCEBF8', width: 0 }, adjust: 0.18 });
      const tx = x + (i ? 0.62 : 0.3), tw = sw - (i ? 1.05 : 0.75);
      T(s, em, { x: tx, y: y + 0.3, w: tw, h: 0.35, fontSize: 12, bold: true, color: now ? 'FFFFFF' : BLUE });
      T(s, b, { x: tx, y: y + 0.7, w: tw, h: 0.5, fontSize: 17, bold: true, color: fg });
      T(s, t, { x: tx, y: y + 1.3, w: tw, h: 1.1, fontSize: 12, color: now ? 'FFFFFF' : INK }); });
  R(s, M, 5.2, W - 2 * M, 0.85, NAVY);
  T(s, '本日ご判断いただきたいこと', { x: M + 0.3, y: 5.2, w: 3.3, h: 0.85, fontSize: 15, bold: true, color: 'FFD76A', valign: 'middle' });
  T(s, 'ステップ1（位置データの計測と図面のご提供）に進んでよいか', { x: M + 3.8, y: 5.2, w: 8.1, h: 0.85, fontSize: 18, color: 'FFFFFF', valign: 'middle' }); }

const out = path.join(ROOT, 'docs', 'TWIN_LABO_役員ご説明資料.pptx');
pres.writeFile({ fileName: out }).then(() => { try { require('child_process').execFileSync('zip', ['-dq', out, '*/']); } catch (e) {} console.log('wrote', out); });
