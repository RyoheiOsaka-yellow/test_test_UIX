import { createContext, useContext, useEffect, useMemo, useState, type MouseEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  TODAY,
  activities as baseActivities,
  findings as baseFindings,
  propertyById,
  type Activity,
  type Finding,
  type FindingStatus,
  type Part,
  type Severity,
  SEVERITY_LABEL,
  CHECK_NOTE,
  CHECK_SHORT,
  fmtDate,
  fmtYm,
  type CheckKind,
  type CheckItem,
  type CheckPlan,
} from './data';

// ---------- store(ステータス変更などの操作をセッション内で保持) ----------

interface Store {
  findings: Finding[];
  activities: Activity[];
  setStatus: (id: string, status: FindingStatus) => void;
  /** お客様表示中か(画面を移っても保持する) */
  present: boolean;
  setPresent: (v: boolean) => void;
  /** 画面下に短いお知らせを出す(元に戻す操作つきも可) */
  notify: (text: string, undo?: () => void) => void;
  /** 対応を記録する(連絡・催促など)。段階は変えず、最終対応日を今日にする */
  logContact: (id: string, text: string) => void;
  /** 点検・審査の日程調整を済みにする */
  checksDone: Set<string>;
  markCheck: (key: string, label: string) => void;
  /** 画面を移らずに物件・指摘の概要を横に出す */
  peek: Peek | null;
  openPeek: (p: Peek) => void;
  closePeek: () => void;
  /** サインイン中の利用者(未サインインは null) */
  user: User | null;
  login: (u: User) => void;
  logout: () => void;
  /** 画面から指摘を登録する(デモではブラウザ内でのみ保持) */
  addFinding: (f: Finding) => void;
  /** デモの操作内容をすべて初期状態に戻す */
  reset: () => void;
}

export interface Peek {
  pid: string;
  fid?: string;
}

export interface User {
  name: string;
  branch: string;
  title: string;
  role: 'staff' | 'manager';
}
export const DEMO_USERS: User[] = [
  { name: '青木 涼', branch: '東京西支店', title: '担当者', role: 'staff' },
  { name: '佐々木 誠', branch: '東京西支店', title: '支店長(管理職)', role: 'manager' },
];
const USER_KEY = 'aaa-demo-user';
function loadUser(): User | null {
  try {
    const v = sessionStorage.getItem(USER_KEY);
    return v ? (JSON.parse(v) as User) : null;
  } catch {
    return null;
  }
}
function saveUser(u: User | null) {
  try {
    if (u) sessionStorage.setItem(USER_KEY, JSON.stringify(u));
    else sessionStorage.removeItem(USER_KEY);
  } catch {
    /* 保存できない環境では、再読み込みのたびにサインインし直す */
  }
}

interface Toast {
  id: number;
  text: string;
  undo?: () => void;
}
const StoreCtx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [overrides, setOverrides] = useState<Record<string, FindingStatus>>({});
  const [extra, setExtra] = useState<Activity[]>([]);
  const [present, setPresent] = useState(false);
  const [added, setAdded] = useState<Finding[]>([]);
  const [user, setUser] = useState<User | null>(loadUser);
  const [touched, setTouched] = useState<Record<string, true>>({});
  const [checksDone, setChecksDone] = useState<Set<string>>(new Set());
  const [peek, setPeek] = useState<Peek | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), toast.undo ? 6000 : 3000);
    return () => window.clearTimeout(t);
  }, [toast]);

  const value = useMemo<Store>(() => {
    const findings = [...added, ...baseFindings].map((f) =>
      overrides[f.id] ? { ...f, status: overrides[f.id], statusDate: TODAY } : touched[f.id] ? { ...f, statusDate: TODAY } : f,
    );
    return {
      findings,
      activities: [...extra, ...baseActivities],
      present,
      setPresent,
      checksDone,
      peek,
      openPeek: setPeek,
      closePeek: () => setPeek(null),
      logContact: (id, text) => {
        const f = [...added, ...baseFindings].find((x) => x.id === id);
        if (!f) return;
        const p = propertyById.get(f.propertyId)!;
        const actId = `A-new-${Date.now()}`;
        setTouched((t) => ({ ...t, [id]: true }));
        setExtra((e) => [
          { id: actId, propertyId: f.propertyId, date: TODAY, type: 'オーナー連絡', actor: user?.name ?? p.staff, text: `${f.part}|${f.location}: ${text}`, ownerVisible: false },
          ...e,
        ]);
        setToast({
          id: Date.now(),
          text: `${p.name}「${text}」を記録しました`,
          undo: () => {
            setTouched((t) => {
              const n = { ...t };
              delete n[id];
              return n;
            });
            setExtra((e) => e.filter((a) => a.id !== actId));
            setToast({ id: Date.now(), text: '記録を取り消しました' });
          },
        });
      },
      markCheck: (key, label) => {
        setChecksDone((s) => new Set(s).add(key));
        setToast({
          id: Date.now(),
          text: `${label} を「日程調整済み」にしました`,
          undo: () => {
            setChecksDone((s) => {
              const n = new Set(s);
              n.delete(key);
              return n;
            });
            setToast({ id: Date.now(), text: '取り消しました' });
          },
        });
      },
      user,
      login: (u) => {
        saveUser(u);
        setUser(u);
      },
      logout: () => {
        saveUser(null);
        setUser(null);
        setPresent(false);
      },
      notify: (text, undo) => setToast({ id: Date.now(), text, undo }),
      addFinding: (f) => {
        const p = propertyById.get(f.propertyId)!;
        setAdded((a) => [f, ...a]);
        setExtra((e) => [
          { id: `A-new-${Date.now()}`, propertyId: f.propertyId, date: TODAY, type: '指摘登録', actor: p.staff, text: `${f.part}|${f.location}「${f.title}」を登録(${f.id})`, ownerVisible: false },
          ...e,
        ]);
      },
      reset: () => {
        setOverrides({});
        setExtra([]);
        setAdded([]);
        setTouched({});
        setChecksDone(new Set());
        setPeek(null);
        setPresent(false);
        setToast({ id: Date.now(), text: 'デモの状態を初期化しました' });
      },
      setStatus: (id, status) => {
        const f = [...added, ...baseFindings].find((x) => x.id === id);
        if (!f) return;
        const p = propertyById.get(f.propertyId)!;
        const prev = overrides[id] ?? f.status;
        if (prev === status) return;
        const actId = `A-new-${Date.now()}`;
        setOverrides((o) => ({ ...o, [id]: status }));
        setToast({
          id: Date.now(),
          text: `${f.part}|${f.location} を「${status}」に変更しました`,
          undo: () => {
            setOverrides((o) => {
              const n = { ...o };
              if (prev === f.status) delete n[id];
              else n[id] = prev;
              return n;
            });
            setExtra((e) => e.filter((a) => a.id !== actId));
            setToast({ id: Date.now(), text: `「${prev}」に戻しました` });
          },
        });
        setExtra((e) => [
          {
            id: actId,
            propertyId: f.propertyId,
            date: TODAY,
            type: status === '提案済' ? '提案' : status === '承認済' ? '承認' : status === '見積中' ? '見積' : '工事',
            actor: p.staff,
            text: `${f.part}|${f.location}(${f.id})のステータスを「${status}」に更新`,
            ownerVisible: status !== '見積中' && status !== '未対応',
          },
          ...e,
        ]);
      },
    };
  }, [overrides, extra, present, added, user, touched, checksDone, peek]);

  return (
    <StoreCtx.Provider value={value}>
      {children}
      {toast && (
        <div className="toast no-print" role="status" key={toast.id}>
          <span>{toast.text}</span>
          {toast.undo && (
            <button onClick={toast.undo}>元に戻す</button>
          )}
        </div>
      )}
    </StoreCtx.Provider>
  );
}

export function useStore(): Store {
  const s = useContext(StoreCtx);
  if (!s) throw new Error('StoreProvider is missing');
  return s;
}

/** 部位の識別色(色覚多様性に配慮した順序で検証済み)。緊急度の赤・黄・緑とは別系統 */
export const PART_COLOR: Record<Part, string> = {
  外壁: '#2a78d6',
  屋根: '#eb6834',
  防水: '#1baf7a',
  構造: '#eda100',
  設備: '#e87ba4',
};

// ---------- small components ----------

export function SeverityBadge({ severity, short }: { severity: Severity; short?: boolean }) {
  const text = short ? { urgent: '早急', watch: '経過観察', ok: '問題なし' }[severity] : SEVERITY_LABEL[severity];
  return (
    <span className={`badge sev-${severity}`}>
      <i className="dot" />
      {text}
    </span>
  );
}

export function StatusBadge({ status }: { status: FindingStatus }) {
  return <span className={`badge st st-${status}`}>{status}</span>;
}

export function ScoreBar({ score }: { score: number }) {
  const tone = score >= 7 ? 'good' : score >= 6 ? 'mid' : 'bad';
  return (
    <span className="scorebar">
      <b className="num">{score.toFixed(1)}</b>
      <span className="track">
        <span className={`fill ${tone}`} style={{ width: `${score * 10}%` }} />
      </span>
    </span>
  );
}

export function Stars({ score }: { score: number }) {
  const n = Math.round(score / 2);
  return (
    <span className="stars" aria-label={`5段階中${n}`}>
      {'★'.repeat(n)}
      <span className="off">{'★'.repeat(5 - n)}</span>
    </span>
  );
}

const PHOTO_TONE: Record<Part, [string, string]> = {
  外壁: ['#c9c4bb', '#a9a299'],
  屋根: ['#7f8a96', '#5d6874'],
  防水: ['#9fb0a6', '#7d8f85'],
  構造: ['#b7b2ad', '#8f8a85'],
  設備: ['#a8b3c2', '#8693a3'],
};

/** 実写真の代わりに表示するダミー画像(部位ごとに色味と劣化表現を変える) */
export function Photo({ part, seed, after, label }: { part: Part; seed: number; after?: boolean; label?: string }) {
  const [a, b] = PHOTO_TONE[part];
  const s = (seed * 37) % 60;
  return (
    <svg className="photo" viewBox="0 0 120 90" role="img" aria-label={label ?? `${part}の写真(サンプル)`}>
      <defs>
        <linearGradient id={`g${part}${seed}${after ? 'a' : 'b'}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={after ? '#e6e9ee' : a} />
          <stop offset="1" stopColor={after ? '#cfd5dd' : b} />
        </linearGradient>
      </defs>
      <rect width="120" height="90" fill={`url(#g${part}${seed}${after ? 'a' : 'b'})`} />
      {[18, 36, 54, 72].map((y) => (
        <line key={y} x1="0" x2="120" y1={y} y2={y} stroke="#00000014" strokeWidth="1" />
      ))}
      {!after && (
        <path
          d={`M${20 + s} 6 l-6 14 l9 9 l-7 16 l10 10 l-5 18`}
          fill="none"
          stroke="#3b3632"
          strokeWidth="1.4"
          strokeLinecap="round"
          opacity="0.75"
        />
      )}
      {!after && <ellipse cx={86 - s / 2} cy={62} rx="14" ry="8" fill="#00000018" />}
      <text x="6" y="84" fontSize="7" fill="#ffffffcc">
        {label ?? 'サンプル画像'}
      </text>
    </svg>
  );
}

export function downloadCsv(filename: string, header: string[], rows: (string | number)[][]) {
  const esc = (v: string | number) => `"${String(v).replaceAll('"', '""')}"`;
  const body = [header, ...rows].map((r) => r.map(esc).join(',')).join('\r\n');
  const blob = new Blob(['﻿' + body], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

/** グラフ凡例の共通設定: 系列の定義順のまま並べ、文字は本文色にする(色は丸印だけが担う) */
export const LEGEND = {
  itemSorter: null,
  wrapperStyle: { fontSize: 12 },
  formatter: (value: string) => <span style={{ color: '#1c2433' }}>{value}</span>,
} as const;

const CHECK_CLS: Record<CheckKind, string> = { アフターサービス点検: 'k-as', 継続審査: 'k-rv', 建物定期点検: 'k-pi' };

export function CheckBadge({ kind, short }: { kind: CheckKind; short?: boolean }) {
  return <span className={`ck ${CHECK_CLS[kind]}`}>{short ? CHECK_SHORT[kind] : kind}</span>;
}

/** 継続審査の審査箇所ごとの判定 */
export function CheckItems({ items }: { items?: CheckItem[] }) {
  if (!items) return null;
  return (
    <span className="ck-items">
      {items.map((i) => (
        <span key={i.area} className={i.judge === '良好' ? 'j-ok' : i.judge === '要観察' ? 'j-watch' : 'j-bad'}>
          {i.area} <b>{i.judge}</b>
        </span>
      ))}
    </span>
  );
}

/** 3種別(アフターサービス点検・継続審査・建物定期点検)の前回と次回 */
export function CheckPlanTiles({ plan, ownerView }: { plan: CheckPlan[]; ownerView?: boolean }) {
  return (
    <div className="ck-plan">
      {plan.map((c) => (
        <div key={c.kind} className={`ck-tile ${CHECK_CLS[c.kind]}`}>
          <b>{c.kind}</b>
          <small>{CHECK_NOTE[c.kind]}</small>
          <dl>
            <div>
              <dt>前回</dt>
              <dd>{c.last ? `${fmtDate(c.last.date)}　${c.last.result}` : '実施記録なし'}</dd>
            </div>
            <div>
              <dt>次回</dt>
              <dd className="strong">{c.next ? `${fmtYm(c.next)}　${c.nextLabel}` : c.nextLabel}</dd>
            </div>
          </dl>
          {c.alert && <p className="ck-alert">{ownerView ? '次回の審査までに、修繕をおすすめしている箇所があります' : c.alert}</p>}
        </div>
      ))}
    </div>
  );
}

/** 一覧の行全体を押して開けるようにする(行内のリンク・ボタン・入力欄の操作は優先) */
export function useRowOpen() {
  const navigate = useNavigate();
  const store = useStore();
  return (e: MouseEvent, to: string) => {
    if ((e.target as HTMLElement).closest('a, button, select, input, label')) return;
    const m = to.match(PEEK_RE);
    if (m) store.openPeek({ pid: m[1], fid: m[2] });
    else navigate(to);
  };
}

const PEEK_RE = /^\/properties\/(P-\d+)(?:\?f=([\w-]+))?$/;

/** 物件・指摘へのリンク。押すと画面を移らずに概要を横に出す(Ctrl/⌘を押しながらだと通常どおり開く) */
export function PLink({ to, children, className, title, style, ...rest }: { to: string; children?: ReactNode; className?: string; title?: string; style?: React.CSSProperties; 'aria-label'?: string }) {
  const store = useStore();
  return (
    <Link
      to={to}
      className={className}
      title={title}
      style={style}
      {...rest}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        const m = to.match(PEEK_RE);
        if (!m) return;
        e.preventDefault();
        store.openPeek({ pid: m[1], fid: m[2] });
      }}
    >
      {children}
    </Link>
  );
}

/** 一覧を少しずつ出す。画面が狭い端末では最初の件数を絞り、「もっと見る」で追加する */
export function useShown(total: number, max = Infinity) {
  const narrow = typeof window !== 'undefined' && window.innerWidth <= 1100;
  const step = narrow ? 12 : Math.min(max, 20);
  const [n, setN] = useState(step);
  const shown = Math.min(total, n, max);
  return { shown, rest: Math.min(total, max) - shown, more: () => setN((v) => v + step), reset: () => setN(step) };
}

export function MoreButton({ rest, onClick }: { rest: number; onClick: () => void }) {
  if (rest <= 0) return null;
  return (
    <button className="list-more" onClick={onClick}>
      もっと見る(残り{rest.toLocaleString()}件)
    </button>
  );
}
