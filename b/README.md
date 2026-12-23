# B案（王道のコーポレートサイト）

A（`yellow_spacex_v8.html`）と同じ文章・事例・お知らせを、白地と黄色、アーチ橋の形で見せる別デザインです。

    node build-demos.js     # A を直したとき（事例・お知らせ・文章を A に反映）
    node b/build.js         # B を作り直す → yellow_b.html

- `build.js` … ページの骨組みと、B だけの短い言葉（`B_JA` / `B_EN`）。文章は A から読むので、A を直せば B も変わる
- `style.css` 見た目 / `app.js` 動き / `scene.js` 冒頭の「研究と社会をつなぐ橋」の絵（すべて図形で描いている）
- 動くデモは軽い3つだけ（インク・魚・軌跡）。ほかの場面は静止画
- 書体は Zen Kaku Gothic New（SIL OFL）。新しい漢字を足したら `b/fonts.py` で作り直す（無い字は端末の書体で出る）
- いまは1枚HTMLだけ。公開用にページを分ける処理（A の `build-static.js` にあたるもの）は、B に決まってから作る
