// 永続化: サーバ（/api）があれば REST、なければ localStorage。インターフェースは同じ（async）。
import * as WF from './workflow.js';
const LS = 'anglex.v1';
function readLS() { try { return JSON.parse(localStorage.getItem(LS) || '{}'); } catch { return {}; } }
// 保存に失敗したら false（例外は lastWriteError に残す）。容量いっぱい（QuotaExceededError）でも黙って成功扱いにしない
let lastWriteError = null;
function writeLS(raw) { try { localStorage.setItem(LS, raw); lastWriteError = null; return true; } catch (e) { lastWriteError = e; console.warn('localStorage 保存失敗', e); return false; } }
export const STORAGE_FULL_MSG = '保存できませんでした。ブラウザの保存領域がいっぱいです。「書出し」の「JSON」でプロジェクトをファイルに残し、使わない古い案件を消してから、もう一度保存してください';
export const STORAGE_FAIL_MSG = '保存できませんでした。ブラウザの保存領域に書き込めません。「書出し」の「JSON」でプロジェクトをファイルに残してください';
function saveError() { const e = lastWriteError; const full = !!e && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22 || e.code === 1014 || /quota/i.test(String(e.message || e.name || ''))); const err = new Error(full ? STORAGE_FULL_MSG : STORAGE_FAIL_MSG); err.code = full ? 'storage_full' : 'storage_failed'; err.cause = e; return err; }

export const DEMO_USERS = [
  { id: 'u_a1', name: '山田（A社 設計）', org: 'A', company: 'A社（設計・見積）', email: 'a@example.com', branch: 'TKY' },
  { id: 'u_a2', name: '田中（A社 大阪営業所）', org: 'A', company: 'A社（設計・見積）', email: 'a-osk@example.com', branch: 'OSK' },
  { id: 'u_b1', name: '鈴木（B社 営業）', org: 'B', company: 'B社（商社・販売）', email: 'b@example.com', branch: null, scope: 'all' },
  { id: 'u_c1', name: '佐藤（C社 工場）', org: 'C', company: 'C社（加工工場）', email: 'c@example.com', branch: null, scope: 'all' },
];
export class LocalStore {
  constructor() { this.mode = 'local'; try { addEventListener('storage', e => { if (e.key === LS) this._heal(); }); } catch { } const d = readLS(); this.d = { projects: d.projects || {}, estimates: d.estimates || {}, users: d.users || DEMO_USERS, session: d.session || null, rates: d.rates || null, branches: d.branches || null }; if (!this.d.users.some(u => u.id === 'u_a2')) this.d.users = DEMO_USERS; for (const u of this.d.users) { const def = DEMO_USERS.find(x => x.id === u.id); if (def && u.branch === undefined) { u.branch = def.branch; u.scope = def.scope; } } if (this.d.session?.user && this.d.session.user.branch === undefined) { const def = DEMO_USERS.find(x => x.id === this.d.session.user.id); if (def) this.d.session.user = { ...this.d.session.user, branch: def.branch, scope: def.scope }; } }
  // ほかのタブの書き込みは、少し遅れて届くことがある（ブラウザの都合）。届く前に両方が書くと、先の分が消える。直前（10 秒以内）に自分が保存した分が、ほかのタブの書き込みで消えていたら、書き足して戻す
  _mark(kind, id, v) { const t = Date.now(); this._recent = (this._recent || []).filter(r => t - r.t < 10000 && !(r.kind === kind && r.id === id)); if (v) this._recent.push({ kind, id, v, at: v.updatedAt || '', t }); }
  _heal() { this._pull(); const now = Date.now(); let n = 0; for (const r of this._recent || []) { if (now - r.t > 10000) continue; const cur = this.d[r.kind][r.id]; if (!cur || (cur.updatedAt || '') < r.at) { this.d[r.kind][r.id] = r.v; n++; } } if (n) this.save(); return n; }
  // 戻り値: 保存できたら true。失敗したら onSaveError（画面側が入れる通知）を呼び、false を返す。lastSaveError に理由を残す
  // 別のタブ（v1 と v3 を並べて開くなど）が書いた分を取り込む。各タブは全部の案件をメモリーに持つので、取り込まずに書くと、ほかのタブの案件・見積が消える。
  // 自分の持つ控えと更新日時が同じなら、画面がつかんでいる物（同じオブジェクト）をそのまま使う。ログイン中の人は、タブごとに別
  _pull() { let raw = null; try { raw = localStorage.getItem(LS); } catch { } if (raw == null || raw === this._raw) return; let d; try { d = JSON.parse(raw); } catch { return; } this._raw = raw; this._lsSession = d.session ?? null; for (const k of ['projects', 'estimates']) { const next = {}; for (const [id, v] of Object.entries(d[k] || {})) { const own = this.d[k][id]; next[id] = own && own.updatedAt === v.updatedAt ? own : v; } this.d[k] = next; } if (d.users) this.d.users = d.users; for (const k of ['rates', 'branches']) if (d[k]) this.d[k] = d[k]; }
  // 変えてから保存する。保存できなければ元に戻して知らせる（入り切らない見積を残すと、そのあとの案件の保存まで全部失敗する）
  _put(kind, id, fn) { this._pull(); const had = Object.prototype.hasOwnProperty.call(this.d[kind], id), prev = had ? JSON.stringify(this.d[kind][id]) : null; const r = fn(this.d[kind][id]); if (!this.save()) { if (had) { const cur = this.d[kind][id], old = JSON.parse(prev); if (cur && typeof cur === 'object') { for (const k of Object.keys(cur)) delete cur[k]; Object.assign(cur, old); } else this.d[kind][id] = old; } else delete this.d[kind][id]; throw this.lastSaveError; } this._mark(kind, id, this.d[kind][id]); return r; }
  save({ session = false } = {}) { this._pull(); if (session) this._lsSession = this.d.session; const raw = JSON.stringify({ ...this.d, session: this._lsSession ?? this.d.session }); const ok = writeLS(raw); if (ok) this._raw = raw; this.lastSaveError = ok ? null : saveError(); if (!ok) { try { this.onSaveError?.(this.lastSaveError); this.lastSaveError.notified = !!this.onSaveError; } catch { } } return ok; }
  async health() { return { ok: true, mode: 'local' }; }
  async login(email, password) { const u = this.d.users.find(x => x.email === email) || this.d.users[0]; this.d.session = { user: u, token: 'local' }; this.save({ session: true }); return this.d.session; }
  async logout() { this.d.session = null; this.save({ session: true }); }
  session() { return this.d.session; }
  async listProjects() { this._pull(); return Object.values(this.d.projects).sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '')); }
  async saveProject(p) { this._pull(); p.updatedAt = new Date().toISOString(); const had = Object.prototype.hasOwnProperty.call(this.d.projects, p.id), prev = this.d.projects[p.id]; this.d.projects[p.id] = p; if (!this.save()) { /* 入り切らなかった案件は元へ戻す（残すと、ほかの保存も全部失敗し続ける） */ if (had) this.d.projects[p.id] = prev; else delete this.d.projects[p.id]; throw this.lastSaveError; } this._mark('projects', p.id, p); return p; }
  async getProject(id) { this._pull(); return this.d.projects[id] || null; }
  async deleteProject(id) { this._pull(); this._mark('projects', id, null); delete this.d.projects[id]; this.save(); }
  async listEstimates(projectId) { this._pull(); return Object.values(this.d.estimates).filter(e => !projectId || e.projectId === projectId).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)); }
  async getEstimate(id) { this._pull(); return this.d.estimates[id] || null; }
  async saveEstimate(e) { return this._put('estimates', e.id, () => (this.d.estimates[e.id] = e)); }
  async editEstimate(id, edit) { return this._put('estimates', id, e => { WF.applyEdit(e, edit); return e; }); }
  async handoffEstimate(id, h) { return this._put('estimates', id, e => WF.handoff(e, h)); }
  async finalizeEstimate(id, who) { return this._put('estimates', id, e => { WF.finalize(e, who); return e; }); }
  async rejectEstimate(id, who) { return this._put('estimates', id, e => { WF.reject(e, who); return e; }); }
  async addMeeting(id, m) { return this._put('estimates', id, e => WF.addMeeting(e, m)); }
  async byToken(token) { this._pull(); return Object.values(this.d.estimates).find(e => Object.values(e.tokens).includes(token)) || null; }
  async listBranches() { return this.d.branches || null; }
  async saveBranches(list) { this._pull(); this.d.branches = list; this.save(); return list; }
  async listUsers() { return this.d.users; }
  async saveUsers(list) { this._pull(); this.d.users = list; if (this.d.session?.user) { const u = list.find(x => x.id === this.d.session.user.id); if (u) this.d.session.user = { ...u }; } this.save(); return list; }
  async exportAll() { return JSON.parse(JSON.stringify(this.d)); }
  async importAll(d) { this._pull(); this.d = { ...this.d, ...d }; this.save(); }
}
export class RestStore {
  constructor(base = '') { this.base = base; this.mode = 'server'; this.token = localStorage.getItem('anglex.token') || null; this._session = null; }
  async req(method, path, body) { const r = await fetch(this.base + path, { method, headers: { 'Content-Type': 'application/json', ...(this.token ? { Authorization: 'Bearer ' + this.token } : {}) }, body: body ? JSON.stringify(body) : undefined }); if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || r.statusText); } return r.json(); }
  async health() { return this.req('GET', '/api/health'); }
  async login(email, password) { const s = await this.req('POST', '/api/login', { email, password }); this.token = s.token; localStorage.setItem('anglex.token', s.token); this._session = s; return s; }
  async logout() { this.token = null; localStorage.removeItem('anglex.token'); this._session = null; }
  session() { return this._session; }
  async me() { try { this._session = await this.req('GET', '/api/me'); return this._session; } catch { return null; } }
  async listProjects(opts = {}) { return this.req('GET', '/api/projects' + (opts.all ? '?all=1' : '')); }
  async listBranches() { return this.req('GET', '/api/branches'); }
  async saveBranches(list) { return this.req('POST', '/api/branches', list); }
  async listUsers() { return this.req('GET', '/api/users'); }
  async saveUsers(list) { return this.req('POST', '/api/users/bulk', list); }
  async listPrices() { return this.req('GET', '/api/prices'); }
  async listLearn() { return this.req('GET', '/api/learn'); }
  async addLearn(rows) { return this.req('POST', '/api/learn', rows); }
  async addPrices(rows) { return this.req('POST', '/api/prices', rows); }
  async saveProject(p) { return this.req('PUT', '/api/projects/' + p.id, p); }
  async getProject(id) { return this.req('GET', '/api/projects/' + id); }
  async deleteProject(id) { return this.req('DELETE', '/api/projects/' + id); }
  async listEstimates(projectId) { return this.req('GET', '/api/estimates' + (projectId ? '?project=' + projectId : '')); }
  async getEstimate(id) { return this.req('GET', '/api/estimates/' + id); }
  async saveEstimate(e) { return this.req('PUT', '/api/estimates/' + e.id, e); }
  async editEstimate(id, edit) { return this.req('POST', `/api/estimates/${id}/edit`, edit); }
  async handoffEstimate(id, h) { return this.req('POST', `/api/estimates/${id}/handoff`, h); }
  async finalizeEstimate(id, who) { return this.req('POST', `/api/estimates/${id}/finalize`, who); }
  async rejectEstimate(id, who) { return this.req('POST', `/api/estimates/${id}/reject`, who); }
  async addMeeting(id, m) { return this.req('POST', `/api/estimates/${id}/meeting`, m); }
  async byToken(token) { return this.req('GET', '/api/handoff/' + token); }
  async exportAll() { return this.req('GET', '/api/export'); }
  async importAll(d) { return this.req('POST', '/api/import', d); }
}
export async function createStore() { try { const r = await fetch('/api/health', { cache: 'no-store' }); if (r.ok) { const j = await r.json(); if (j.ok && j.mode === 'server') { const s = new RestStore(''); await s.me(); return s; } } } catch { } return new LocalStore(); }
