import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, FileText, Presentation, X } from 'lucide-react';
import { STATUSES, TODAY, checkPlan, daysBetween, fmtDate, fmtYen, fmtYm, isStale, propertyById, ratingLabel, type FindingStatus } from './data';
import { SeverityBadge, StatusBadge, useStore } from './ui';

/** 物件・指摘の概要を画面の右側に出す。一覧から画面を移らずに確認と対応の記録ができる */
export function PeekDrawer() {
  const store = useStore();
  const loc = useLocation();
  const peek = store.peek;
  useEffect(() => {
    store.closePeek();
    // 画面を移ったら閉じる
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loc.pathname]);
  useEffect(() => {
    if (!peek) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && store.closePeek();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peek]);

  const p = peek ? propertyById.get(peek.pid) : null;
  if (!peek || !p) return null;
  const all = store.findings.filter((f) => f.propertyId === p.id && f.severity !== 'ok');
  const open = all.filter((f) => f.status !== '完了').sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'urgent' ? -1 : 1));
  const f = peek.fid ? all.find((x) => x.id === peek.fid) : undefined;
  const plan = checkPlan(p)
    .filter((c) => c.next)
    .sort((a, b) => (a.next! < b.next! ? -1 : 1));
  const judge = ratingLabel(p.overall);

  return (
    <div className="peek-veil no-print" onClick={store.closePeek}>
      <aside className="peek" role="dialog" aria-label={`${p.name} の概要`} onClick={(e) => e.stopPropagation()}>
        <header>
          <div>
            <h2>{p.name}</h2>
            <p>
              {p.address} ／ 築{p.age}年・{p.structure}・{p.units}戸
            </p>
            <p>
              オーナー: {p.owner} 様 ／ 担当: {p.staff}
            </p>
          </div>
          <button className="iconbtn" onClick={store.closePeek} aria-label="閉じる">
            <X size={20} />
          </button>
        </header>

        <div className="peek-body">
          <div className="peek-stats">
            <div>
              <small>総合評価</small>
              <b>
                {p.overall.toFixed(1)} <em className={`judge-${judge}`}>{judge}</em>
              </b>
            </div>
            <div>
              <small>未完了の指摘</small>
              <b>
                {open.length}
                <em>件</em>
              </b>
            </div>
            <div>
              <small>次の点検・審査</small>
              <b className="sm">{plan[0] ? `${fmtYm(plan[0].next!)}` : '—'}</b>
              <small>{plan[0]?.kind}</small>
            </div>
          </div>

          {f && (
            <section className="peek-focus">
              <h3>選んだ指摘</h3>
              <div className="peek-f-head">
                <b>
                  {f.part}|{f.location}
                </b>
                <SeverityBadge severity={f.severity} />
              </div>
              <p className="peek-f-title">{f.title}</p>
              <dl>
                <dt>推奨時期</dt>
                <dd>{f.dueBy ? `${fmtYm(f.dueBy)}まで` : '—'}</dd>
                <dt>概算費用</dt>
                <dd>{f.estCost ? fmtYen(f.estCost) : '—'}</dd>
                <dt>いまの段階</dt>
                <dd>
                  {f.status}になって{daysBetween(f.statusDate, TODAY)}日
                  {isStale(f) && <em className="danger">(停滞)</em>}
                </dd>
              </dl>
              {f.memo && <p className="peek-memo">社内メモ: {f.memo}</p>}
              {f.status !== '完了' && (
                <div className="peek-act">
                  <label>
                    <span>対応状況を変える</span>
                    <select className={`status-select st-${f.status}`} value={f.status} onChange={(e) => store.setStatus(f.id, e.target.value as FindingStatus)}>
                      {STATUSES.map((st) => (
                        <option key={st}>{st}</option>
                      ))}
                    </select>
                  </label>
                  <button className="btn" onClick={() => store.logContact(f.id, f.status === '提案済' ? 'オーナー様へ再度ご連絡' : '関係者へ連絡・催促')}>
                    連絡したことを記録
                  </button>
                </div>
              )}
            </section>
          )}

          <section>
            <h3>
              未完了の指摘 <small>{open.length}件</small>
            </h3>
            {open.length === 0 ? (
              <p className="muted">未完了の指摘はありません。</p>
            ) : (
              <ul className="peek-list">
                {open.slice(0, 5).map((x) => (
                  <li key={x.id}>
                    <button className={x.id === f?.id ? 'on' : ''} onClick={() => store.openPeek({ pid: p.id, fid: x.id })}>
                      <span>
                        <b>
                          {x.part}|{x.location}
                        </b>
                        <small>
                          {x.title} ／ {x.dueBy ? `${fmtYm(x.dueBy)}まで` : '時期未定'}
                        </small>
                      </span>
                      <StatusBadge status={x.status} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {open.length > 5 && <p className="muted">ほか{open.length - 5}件は物件詳細で確認できます。</p>}
          </section>

          <section>
            <h3>点検・審査の予定</h3>
            <ul className="peek-plan">
              {plan.map((c) => {
                const n = daysBetween(TODAY, c.next!);
                return (
                  <li key={c.kind}>
                    <span>{c.kind}</span>
                    <b>{fmtDate(c.next!)}</b>
                    <em className={n < 0 ? 'danger' : ''}>{n < 0 ? `${-n}日超過` : `あと${n}日`}</em>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>

        <footer>
          <Link className="btn primary" to={`/properties/${p.id}${f ? `?f=${f.id}` : ''}`}>
            物件詳細を開く <ArrowRight size={15} />
          </Link>
          <Link className="btn" to={`/karte/${p.id}`}>
            <Presentation size={15} /> 説明用
          </Link>
          <Link className="btn" to={`/properties/${p.id}/report`}>
            <FileText size={15} /> レポート
          </Link>
        </footer>
      </aside>
    </div>
  );
}
