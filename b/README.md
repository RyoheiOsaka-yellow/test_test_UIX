# B案（王道のコーポレートサイト）

A（`yellow_spacex_v8.html`）と同じ文章・事例・お知らせを、白地と黄色、アーチ橋の形で見せる別デザインです。

    node build-demos.js     # A を直したとき（事例・お知らせ・文章を A に反映）
    node b/build.js         # B を作り直す → yellow_b.html

- `build.js` … ページの骨組みと、B だけの短い言葉（`B_JA` / `B_EN`）。文章は A から読むので、A を直せば B も変わる
- `style.css` 見た目 / `app.js` 動き / `scene.js` 冒頭の「研究と社会をつなぐ橋」の絵（すべて図形で描いている）
- 動くデモは軽い3つだけ（インク・魚・軌跡）。ほかの場面は静止画
- 書体は Zen Kaku Gothic New（SIL OFL）。新しい漢字を足したら `b/fonts.py` で作り直す（無い字は端末の書体で出る）
- `yellow_b.html` は確認用の1枚HTML。公開には次の `dist-b/` を使う

## 公開版

    node build-demos.js && node build-static.js   # A の公開版（B は URL・検索向け情報・記事の中身をここから引き継ぐ）
    node b/build.js && node b/build-static.js     # → dist-b/

- `dist-b/` の**中身**を、サーバーの公開フォルダの一番上に置く（`.htaccess` も忘れずに）。A と URL が同じなので、A と B を同じ場所に両方は置けない
- PHP などのサーバー側の処理は使わない。フォームは、入力内容を入れた下書きを相手のメールアプリで開く
- 共有画像とアイコンは `b/static/`。作り直すときは `node b/shots.js`
