// 寸法の入力の検査（1 か所）。プロパティ・タイプ編集・寸法の札・日本語の指示から使う
//   ・全角の数字、桁区切り（1,200）、単位つき（1200mm）を、ふつうの数にそろえる。数として読めないものは受け取らない
//     （以前は「1,200」が 1 mm になり、「１２００」は黙って初期値に戻っていた。どちらも何も知らせず、金額だけがもっともらしく出た）
//   ・マイナスの寸法と、100 m を超える寸法は受け取らない
//   ・その値で部材の長さが 0 以下になる・重さがマイナスになる・形が作れないときも受け取らない（変える前から壊れていた分は問わない）
import { resolveParams } from './params.js';
export const MAX_LEN = 100000, MAX_COUNT = 1000;
const isNum = d => d && ['length', 'int', 'number', 'angle'].includes(d.type);
export function readNumber(v) { if (typeof v === 'number') return v; const t = String(v ?? '').normalize('NFKC').trim().replace(/[−ー―‐]/g, '-').replace(/(\d),(?=\d{3}(\D|$))/g, '$1').replace(/\s*(mm|ミリ|°|度|本|個|枚|段)$/i, '').trim(); return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(t) ? parseFloat(t) : NaN; }
const trouble = (fam, values, model) => { let parts; try { parts = fam.parts(resolveParams(fam.params, values), { model }); } catch (e) { return '形を作れません'; } if (!parts?.length) return '部品がなくなります'; if (parts.length > 6000) return '部品が多すぎます';
  for (const p of parts) { if (['member', 'plate', 'pipe'].includes(p.kind) && !(p.length > 0.05)) return `「${p.name || p.spec || '部材'}」の長さが ${Math.round((p.length || 0) * 10) / 10} mm になります`; if (p.mass < 0) return `「${p.name || '部品'}」の重さがマイナスになります`; } return null; };
// patch の値をそろえて返す。{ patch, problem }。problem があるときは入れない（problem は画面にそのまま出せる文）
export function checkParams(fam, before, patch, { model = null } = {}) {
  const out = {}; for (const [k, v0] of Object.entries(patch)) { const d = fam.params.find(x => x.key === k); if (!isNum(d) || (typeof v0 === 'string' && v0.normalize('NFKC').trim().startsWith('='))) { out[k] = typeof v0 === 'string' && isNum(d) ? v0.normalize('NFKC').trim() : v0; continue; }
    let v = readNumber(v0); const name = `「${d.label}」`; if (!Number.isFinite(v)) return { patch: out, problem: `${name}は数で入れてください（入れた値: ${String(v0).slice(0, 20)}）` }; if (d.type === 'int') v = Math.round(v);
    const lo = typeof d.min === 'number' ? Math.min(d.min, 0) : (typeof d.default === 'number' && d.default < 0) || d.type === 'angle' ? -Infinity : 0; if (v < lo) return { patch: out, problem: `${name}に${lo === 0 ? 'マイナスの値' : ` ${lo} より小さい値`}は入れられません` };
    if (d.type === 'length' && Math.abs(v) > MAX_LEN) return { patch: out, problem: `${name}は ${MAX_LEN.toLocaleString()} mm（100 m）までです` }; if (d.type === 'int' && Math.abs(v) > MAX_COUNT) return { patch: out, problem: `${name}は ${MAX_COUNT.toLocaleString()} までです` }; out[k] = v; }
  const bad = trouble(fam, { ...before, ...out }, model); if (bad && !trouble(fam, before, model)) { const ks = Object.keys(out); const d = fam.params.find(x => x.key === ks[0]); return { patch: out, problem: `この値では${bad.startsWith('「') ? '、' : ''}${bad}${ks.length === 1 && d ? `（${d.label}: ${out[ks[0]]}）` : ''}` }; }
  return { patch: out, problem: null };
}
