import { useState, type FormEvent } from 'react';
import { Building2, KeyRound, LogIn, ShieldCheck } from 'lucide-react';
import { DEMO_USERS, useStore, type User } from '../ui';

// サインイン画面(仮)。本番では社内の認証基盤(シングルサインオン)に置き換える想定。
// デモでは入力内容を確認せず、選んだ利用者としてそのまま入る。

export default function Login({ signedOut }: { signedOut: boolean }) {
  const store = useStore();
  const [user, setUser] = useState<User>(DEMO_USERS[0]);
  const [id, setId] = useState('');
  const [pw, setPw] = useState('');
  const [help, setHelp] = useState(false);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    store.login(user);
  };

  return (
    <div className="login">
      <div className="login-brand">
        <div className="login-logo">
          <Building2 size={26} />
          <b>AAA</b>
        </div>
        <h1>
          修繕データを一つに。
          <br />
          必要な時期を、確かな根拠で。
        </h1>
        <ul>
          <li>点検・審査、指摘、修繕の記録を物件ごとに一元管理</li>
          <li>修繕が必要な時期と費用の見通しを可視化</li>
          <li>オーナー様への説明と報告書の作成を支援</li>
        </ul>
        <p className="login-note">本画面はデモ版です。表示されるデータはすべて架空のものです。</p>
      </div>

      <div className="login-panel">
        <form className="login-card" onSubmit={submit}>
          <h2>サインイン</h2>
          {signedOut && (
            <p className="login-msg" role="status">
              サインアウトしました。
            </p>
          )}

          <button type="button" className="login-sso" onClick={() => store.login(user)}>
            <ShieldCheck size={18} /> 社内アカウントでサインイン
          </button>
          <p className="login-sub">社内の認証(シングルサインオン)を利用します</p>

          <div className="login-or">
            <span>または</span>
          </div>

          <label className="login-field">
            <span>社員番号 または メールアドレス</span>
            <input type="text" autoComplete="username" value={id} onChange={(e) => setId(e.target.value)} placeholder="例: 012345" />
          </label>
          <label className="login-field">
            <span>パスワード</span>
            <input type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} />
          </label>
          <button type="submit" className="login-submit">
            <LogIn size={17} /> サインイン
          </button>
          <button type="button" className="login-link" onClick={() => setHelp(!help)} aria-expanded={help}>
            <KeyRound size={14} /> パスワードをお忘れの方
          </button>
          {help && <p className="login-help">本番では、社内の認証基盤の手続きに従って再設定します。デモ版では入力なしでサインインできます。</p>}

          <fieldset className="login-demo">
            <legend>デモ用: 利用者を選ぶ</legend>
            {DEMO_USERS.map((u) => (
              <label key={u.name} className={user.name === u.name ? 'on' : ''}>
                <input type="radio" name="demo-user" checked={user.name === u.name} onChange={() => setUser(u)} />
                <span>
                  <b>{u.name}</b>
                  <small>
                    {u.branch} ／ {u.title}
                  </small>
                </span>
              </label>
            ))}
            <p>入力内容は確認しません。選んだ利用者としてサインインします。</p>
          </fieldset>
        </form>
        <p className="login-foot">(管理会社名) ／ 社外秘</p>
      </div>
    </div>
  );
}
