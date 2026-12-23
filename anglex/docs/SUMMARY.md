# ANGLEX 成果物・参照一覧（2026-11-05 時点）

リポジトリ: `RyoheiOsaka-yellow/test_test_UIX` ブランチ `claude/ecstatic-cori-6y9cfp`（作業ディレクトリ `anglex/`、Netlify publish = `anglex`）

## 1. 配布用 HTML（単一ファイル・ブラウザで直接開ける）

| ファイル | 内容 | 備考 |
|---|---|---|
| `anglex/dist/ANGLEX_v1.html` | **v1 UI**（リボン＋プロジェクトブラウザ＋プロパティの BIM ワークスペース型） | 最新の全機能。`dist/ANGLEX.html` と同一 |
| `anglex/dist/ANGLEX_v2.html` | **v2 UI**（サインイン → モード選択 → 案件管理 / チャット見積 / 5 ステップ 3D 詳細。最初に共有いただいたデモの見た目） | 同じエンジンを内包。右上「⇄ UI v1」で相互切替 |
| `anglex/dist/ANGLEX.html` | v1 と同一（Netlify では `/dist/ANGLEX.html`） | |
| `anglex/dist/ANGLEX_v1_offline.html` / `ANGLEX_v2_offline.html` | オフライン版（約 60 MB） | Three.js・PDF・OCR（Tesseract 英語＋日本語）・IFC 読込・STEP／IGES 読込・TIFF 読込・スタジオ HDRI を同梱。ネット接続なしで起動・PDF・XLSX・OCR まで動く |

通常版（約 5.5 MB）は 3D ライブラリ（Three.js）・PDF ライブラリ・HDRI/テクスチャを CDN から読むため、ネット接続が必要です。フォント（JIS サブセット TrueType）は両方とも埋込済み。

## 2. ソース HTML / MD

| ファイル | 役割 |
|---|---|
| `anglex/index.html` | v1 UI のシェル（リボン / ブラウザ / 3D / プロパティ / ステータスバー） |
| `anglex/v2.html` + `anglex/css/app_v2.css` | v2 UI のシェル（入口・ステッパー・ディテールカード） |
| `anglex/css/app.css` | v1 のスタイル（共通コンポーネント含む） |
| `anglex/README.md` | 機能・構成・Revit 対応表・リスク行列・溶接記号・帳票・3D 品質・v1/v2・ショールーム・コンテキストバー・3D の基本操作（回す・掴んで中央へ・寄る・見どころ送り・視点ブックマーク・断面ゲージ）等の説明 |
| `anglex/docs/ASTRA_BRIEF.md` | 3D を別エンジン（Astra）で作る場合の依頼書（parts JSON の契約とサンプル） |
| `anglex/docs/SUMMARY.md` | 本書 |
| `anglex/fonts/README.md` | 埋込フォント（Noto Sans JP → JIS X 0208 サブセット TrueType）の作り方 |
| `anglex/dev/geo-test.html` / `geo-close.html` / `fam-test.html` | 形鋼・締結・溶接・ファミリの描画テストページ |
| `anglex/dev/app-shot.mjs` / `shot.mjs` / `dev/flows/*.js` | Playwright（swiftshader）での自動テスト・スクショ用ハーネスと 30 本超のフロー |
| `netlify.toml`（リポジトリ直下） | 静的公開設定 |
| `promo/index.html` / `promo/CLAUDE.md` / `promo/AGENTS.md` | 別件（ANGLEX とは無関係の既存ファイル） |

## 3. JavaScript モジュール（`anglex/js/`）

| 層 | ファイル | 内容 |
|---|---|---|
| データ | `data/catalog.js`, `data/sections.js` | 日栄インテック カタログ 151 製品 / 700 SKU（Drive 2 シートから生成）、JIS 形鋼・管・ボルト寸法表 |
| 幾何 | `geo/profiles.js`, `geo/fasteners.js`, `geo/welds.js`, `geo/materials.js` | 形鋼の板構成＋実穴、面取り六角ボルト／螺旋ねじ、隅肉・突合せビード、PBR 材質（スパングル亜鉛、ヘアライン SUS、汚れムラ、Poly Haven テクスチャ、HDRI） |
| BIM | `bim/families.js`, `bim/model.js`, `bim/params.js`, `bim/build.js`, `bim/weight.js`, `bim/cost.js`, `bim/joints.js`, `bim/risk.js`, `bim/review.js` | 34 ファミリ（parts(p) が単一ソース）、タイプ/インスタンス/レベル/Undo、式パラメータ、JIS 質量・めっき付着、原価、接合・日本語指示、Case B リスク行列、確認事項・ズレ検出 |
| 取込 | `import/dxf.js`, `import/svg.js`, `import/pdf.js`, `import/raster.js`, `import/ocr.js`, `import/table.js`, `import/ifc.js`, `import/mesh.js`, `import/nc1.js`, `import/recognize.js`, `import/convert.js` | DXF 実パース、SVG、PDF.js、画像・TIFF のベクタ化と限定 OCR、部材リスト（CSV・Excel）、web-ifc、glTF/OBJ/STL/FBX/PLY/3MF/DAE/3DS、STEP/IGES/BREP（OpenCASCADE）、DSTV NC、部材認識、DWG/JWW 変換（サーバ） |
| 立体 → 部材 | `import/solid.js` | STEP・IGES・BREP・STL などの立体から断面・長さ・穴を読み、単材へ変換（外形と穴位置を元の立体と照合） |
| ライセンス | `ui/licenses.js`, `data/licenses.js`, `tools/build_licenses.py`, `licenses/`, `THIRD_PARTY_NOTICES.md` | 第三者ソフトウェアの一覧と全文、LGPL ライブラリの差し替え |
| 外部検証 | `dev/verify-external.mjs`, `dev/external/ifc_check.py`, `dev/external/dstvcheck/` | IfcOpenShell と Rust の dstv パーサーで、書き出した IFC・DSTV NC を独立に検証 |
| 書出し | `ui/exports.js`, `ui/exportsMore.js`, `ui/simready.js`, `ui/formats.js` | IFC4、DXF 3D・加工図 DXF／SVG、glTF・OBJ・STL・PLY・USD／USDZ、DSTV NC、穴座標 CSV、部品 JSON、PNG。対応形式の一覧（`formats.js`）をダイアログ・テスト・資料で共用 |
| ビューワ | `viewer/scene.js` | Three.js（r180）: GTAO/SMAA、HDRI、表示スタイル（リアル／陰影＋エッジ／隠線／ワイヤ／半透明／CAD 図面色）、断面ボックス、分解（部材／部品）、ピッキング、CSS2D ラベル、スクショ。操作: 左ドラッグ＝回す（既定）・右ドラッグ＝掴む、部材クリックで中央へ／ダブルクリックで寄る、慣性・境界・回転中心の十字、視点の履歴（Alt+← / →）、自動回り込み、直接ドラッグ、タッチ長押し |
| 3D 操作 UI | `ui/focuspill.js`, `ui/spotTour.js`, `ui/viewmarks.js`, `ui/sectionGauge.js`, `ui/minimap.js`, `ui/guide.js` | 掴んだ部材のピル（見どころの数・履歴・自動回り）、見どころの「次へ」送り（✓ で確認記録）、視点ブックマーク（📷 PDF の撮影角度・ツアー再生・WebM 録画）、断面ゲージ（穴のホバー表示・ドラッグで位置／ダブルクリックで径）、ミニマップ、初回操作ガイド |
| シミュレータ | `bim/solver.js`, `ui/simulator.js` | v3: 部品ボタン・ライブゲージ（応力比・たわみ・ボルト・アンカー）・X 線・荷重倍率・限界探索・ストーリー動画 |
| ユニット架台・単価・表記（12/9） | `bim/pump_unit.js`, `import/unitframe.js`, `ui/unitframeCard.js`, `core/ratesets.js`, `ui/ratesets.js`, `core/naming.js`, `ui/naming.js`, `ui/miniDrawing.js`, `ui/touchguard.js` | ポンプユニット架台の型、PDF からユニット架台を 1 台として読む（読んだ値・仮の値の印）、自社工場・外注工場の 2 つの単価表、鋼材の書き方の決まり（読み替え表）、正面・平面・側面の小さな図（SVG）、ページ全体の拡大を止める |
| UI | `ui/*.js` | 共通部品、プロパティ、ブラウザ、カタログ、ショールーム、集計表、見積（A→B→C 受け渡し・ゲート）、読込ウィザード、ファミリ編集、書出し（glTF/DXF/IFC-JSON/SimReady USD・USDZ）、帳票（CSV/XLSX/PDF）、確認事項・ズレ補正・作業保存、分解図、コンテキストバー、v2 シェル |
| 本体 | `main.js` | App: モデル⇄ビューワ同期、選択（部材→部品）、ギズモ（軸ロック・自動密着）、スナップショット、分解（個別部材化）、CAD 凡例、UI 切替 |
| サーバ | `server/server.js` | 依存なし Node: 認証・プロジェクト・見積 REST（ローカル保存と同じロジック） |
| ツール | `tools/build_catalog.py`, `tools/build_single.py`, `tools/otf2ttf_subset.py` | カタログ生成、単一 HTML ビルド（`python3 tools/build_single.py [html] [css] [out]`）、フォント変換 |

## 4. 参照した URL

### ユーザー提供（要件・デザインの根拠）
- Google Drive カタログ: https://drive.google.com/drive/folders/1OKj8tDxlgBX570npsTSsj5Et0MjP_UNK
  - 製品層: https://drive.google.com/drive/folders/1jySkcVRLq62mt38jFPI6ADznIfEJ49-x （読めるのは「14章のみOK：master_01_products_全27章統合_part4_ch13-14」）
  - 明細層: https://drive.google.com/drive/folders/1v33sdDtR5H1gIPKxyTKU2alscBBiycJ4 （読めるのは「master_03_dimensions_ch01」）
- BIM ビジョン資料（質感の目標）: https://docs.google.com/presentation/d/1iHAUqwibJcGXtv5mPDVO1DRiBOY7kZKG/edit
- 3D 品質の目標: https://huggingface.co/datasets/nvidia/simready-assets （SimReady パッケージ出力の仕様に反映）
- 冒頭に共有された 3 ファイル（アップロード）: 工場内部 Three.js デモ HTML（品質基準）、ANGLEX デモ HTML（v2 の見た目の元）、ANGLEX プロジェクト総括 MD（要件・用語）
- 総括 MD に記載の公開デモ: https://anglex-world-kasei.netlify.app/ ・ https://anglex-syousai.netlify.app/ ・ https://xad-yellow.netlify.app（演出の参考）

### 実装で読み込んでいる外部リソース（CDN / CC0）
- Three.js r180: https://cdn.jsdelivr.net/npm/three@0.180.0/ （build/three.module.js, examples/jsm/）
- web-ifc 0.0.66: https://cdn.jsdelivr.net/npm/web-ifc@0.0.66/
- PDF.js 4.6.82: https://cdn.jsdelivr.net/npm/pdfjs-dist@4.6.82/
- pdf-lib 1.17.1: https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/ ・ fontkit: https://cdn.jsdelivr.net/npm/@pdf-lib/fontkit@1.1.1/
- HarfBuzz WASM（フォントサブセット）: https://cdn.jsdelivr.net/npm/harfbuzzjs@0.4.6/hb-subset.wasm
- SheetJS 0.18.5: https://cdn.jsdelivr.net/npm/xlsx@0.18.5/
- Poly Haven（CC0）: HDRI https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/studio_small_09_1k.hdr ・ テクスチャ API https://api.polyhaven.com/files/ （metal_plate, metal_plate_02, rusty_metal_04, concrete_floor_02）
- フォント: Google Fonts IBM Plex Sans JP / JetBrains Mono、Noto Sans JP（埋込サブセットの元、フォールバック https://cdn.jsdelivr.net/npm/@expo-google-fonts/noto-sans-jp/）

### 規格（コード内で計算根拠として参照）
建築設備耐震設計・施工指針 2014 年版の設計用標準震度の表と階の区分は、国土交通省の公開資料（https://www.mlit.go.jp/common/001227378.pdf）で照合した（耐震クラスから鋼材を選ぶ）。指針の支持材の選定表は未照合。

鋼構造許容応力度設計規準（日本建築学会。許容引張・圧縮・曲げ・せん断、ボルトの引張とせん断の組合せ）、建築設備耐震設計・施工指針（日本建築センター。設計用標準震度、鉛直震度、あと施工アンカーの許容引抜荷重。初期値は目安で、本文との照合が必要）、JIS G 3192（形鋼の寸法・質量）、JIS G 3452（配管用炭素鋼鋼管）、JIS H 8641（溶融亜鉛めっき付着量）、JIS Z 3021（溶接記号）、JIS B 1180（六角ボルト）

## 5. 3D 部分を別エンジン（Astra）で作る場合の引き継ぎ仕様

ANGLEX は「ファミリ → parts リスト」が単一ソースで、3D・質量・集計・見積・帳票はすべて同じ parts から派生します。3D だけを差し替える場合、**parts リストを入力に受けて描画する層**（現在の `js/bim/build.js` + `js/geo/*` + `js/viewer/scene.js`）を置き換えれば、他は無改修で動きます。

### 5.1 入力契約（parts の JSON）
`app.instanceParts(inst)` が返す配列。各要素は次のいずれか。座標は mm、インスタンス座標系（配置 `pl` で部品を置き、さらにインスタンスの `pos`/`rot`（Euler XYZ）でワールドへ）。

```jsonc
{ "kind": "member" | "plate" | "pipe",          // 形鋼・板・管
  "name": "柱（左）", "spec": "L-50x50x6",       // 仕様文字列（parseSpec で解釈: L-/[-/C-/LC-/FB-/PL-/SGP-nnA/STK/VP/□/H/RB）
  "length": 541,
  "holes": [{ "face": "A", "z": 50, "s": 25, "d": 15, "slot": { "len": 25, "dir": "z" }, "kind": "anchor" }],  // 面: A/B/web/ft/fb/face/…、z=長さ方向、s=幅方向
  "finish": "HDZ" | "EZ" | "BLACK" | "PAINT" | "SUS304" | "ZAM" | "PIPE", "material": "SS400",
  "pl": { "pos": [x, y, z], "basis": [[xx,xy,xz],[yx,yy,yz],[zx,zy,zz]] },   // 右手系。部品の長さ方向 = basis[2]
  "group": "本体", "role": "column", "cadRole": "brace", "site": false, "ref": false }
{ "kind": "bolt"|"nut"|"washer"|"anchor"|"rod",  "M": "M12", "L": 40, "pl": {...}, "site": true }
{ "kind": "ubolt", "od": 60.5, "nominal": "50A", "M": "W3/8", "plateT": 6, "pl": {...} }
{ "kind": "weld", "weldType": "fillet"|"butt", "size": 6, "length": 50, "from": [..], "to": [..], "n1": [..], "n2": [..], "site": false, "symbol": "○▷6", "group": "柱頭溶接" }
{ "kind": "custom", "custom": "band"|"uband"|"ring"|"box"|"cylinder"|"elbow"|"can", "mass": 0.3, "finish": "EZ", ... }
```

参照（配管など、質量に含めない）は `ref: true`。LOD は 200（概略）/300（設計）/400（製作: 面取り・ねじ山・ビード波紋）。

### 5.2 3D 層に求められる機能（現状の実装が満たしているもの）
1. 形鋼を「板の集合」として生成し、穴・長穴を実際に貫通させる（`profiles.js: decompose / buildMember`）
2. 締結（六角ボルト・ナット・座金・Uボルト・アンカー・吊ボルト）と溶接ビード（`fasteners.js`, `welds.js`）
3. 仕上げ別 PBR 材質（`materials.js`）と表示スタイル（リアル／陰影＋エッジ／隠線／ワイヤ／半透明／**CAD 図面色**＝役割別フラットカラー。役割は `cadRole(pt)`）
4. ピッキング: 部材（インスタンス group）→ 部品（`userData.part`）の 2 段階。選択・ハイライト・コンテキストバー
5. 分解: インスタンス単位／部品単位（`setExplode(k, group)`）、バルーン番号（CSS2D ラベル）、部品の単独表示
6. 視点: 焦点移動アニメーション（`focusOn`）、手のひらパン、断面ボックス、レベル線・符号・溶接記号・確認旗の 2D オーバーレイ
7. スクリーンショット（部材単体・分解図＋バルーン座標の投影）→ PDF 帳票へ
8. 書出し: glTF/GLB、USD（USDA/USDZ、PhysicsMassAPI・コリジョン）— **別エンジンへはこの GLB/USD を渡す経路が最短**

### 5.3 置き換えの進め方（提案）
- A. **描画のみ差し替え**: parts → メッシュ生成を Astra 側で実装し、`Viewer` と同じ API（`add/clear/select/label/fit/focusOn/setExplode/setDisplayStyle/screenshot/pick`）を提供する。`main.js` は Viewer の API 越しにしか触らないので差し替え可能。
- B. **GLB/USD 連携**: ANGLEX で生成した SimReady パッケージ（USD + GLB + テクスチャ + metadata.json のBOM/質量/重心）を Astra に読み込ませ、ANGLEX は編集・積算・帳票に専念する。
- どちらでも、穴・溶接・確認旗などの「意味付け」は parts JSON（`metadata.json` にも同梱）から取れます。

Astra が具体的にどの製品／ライブラリを指すか（URL）を教えていただければ、上記 A/B のどちらが適切か、必要な変換（座標系・単位・材質）まで落とし込みます。

## 6. 開発の流れ（コミット要約・新しい順）
- 全体レビュー（12/12 その 3）: v1・v2・v3 のすべての画面を自動で開いて点検し、コードを 4 分野（操作、文言と見た目、計算と見積の受け渡し、読み込みと書き出し）で読み直した。部品の作り方を 1 つに（`partsOfInstance`、`instanceCost`）、めっきの最低料金は見積 1 回に 1 回、役割ごとに見せる金額と操作（`mayEdit`、`projectForRole`、`rolePrices`）、ダイアログとキーボードの操作（`common.js` の `modal`、`js/ui/a11y.js`）、1 回の操作は 1 回の「元に戻す」（`oneUndo`）、表・DXF・NC1・SVG・STL の読み込み、CSV・Excel・DXF・PDF の書き出し、言葉と文字の大きさ・濃さ（`js/ui/labels.js`）。テストは `dev/flows/ux49.js`〜`ux53.js`
- ブラケットのアンカーの腕を実寸に（12/23）: 40 mm の仮定をやめ、穴から縦材の縁までの近い方の 0.8 倍にした。直し方の候補に、アンカーの径・本数・縦材の幅の案を足した。影響の一覧は作り直し（7,074 件のうち 561 件が OK から NG、560 件は直せる）
- 強度の影響の一覧・旧版の固定・斜めの金具の点検（12/22 その 3）: アンカーの見直しで OK から NG に変わる条件 281 件と直し方を Excel と PDF に。旧版 v1・v2 を 11/26 の内容に戻し、自動処理が触らないようにした。当たり・接触・すき間を、囲む箱ではなく実際の形で測る（`js/bim/solid.js`、`dev/flows/ux61.js`）
- 全体レビュー 2 回目（12/22 その 2）: 計算と形、見積と受け渡し、読み込みと保存、画面と 3D の操作の 4 分野を点検して直した。一直線に並ぶアンカーの引抜（これまで 0 と見ていた向き）、立っていられない骨組みの判定、ポンプユニット架台の桁の長さ（1,770 → 1,864 mm）、全種類 812 通りの形の点検、DXF・鋼材表記・NC の読み、2 つの画面で同時に保存したときの取りこぼし、部品の並びが変わったときの加工の付け直し、断面と平面図の見え方、道具と Esc の順番。テストは `dev/flows/ux59.js`・`ux60.js`・`dev/server-check.mjs`。README の同名の章
- 3D の質（12/22）: 溶接ビードを作り直し（端を丸く絞る・角で隣へ回り込む・三日月の波目）、亜鉛めっきの結晶を実寸の細かさに、「リアル」の床を計算で描くコンクリートに、階調を PBR Neutral に、H 形鋼の付け根に R、陰影と輪郭線を見ている大きさに合わせた。視点が止まると 48 枚を重ねて仕上げる（輪郭がなめらか、影は遠いほどぼける。GPU がなければ自動で切る）。リアル表示では工場溶接に部材と同じ塗装・めっきが乗る。見た目だけの変更で、溶接の長さ・質量・費用・強度は変わらない。高品質の入れ直しで 3D が描けなくなる不具合を直した。選択中の部材は面を染めず、外周を青くなぞる。テストは `dev/flows/ux58.js`（v1・v2・v3 とも 19 項目）。
- 骨組みの図と、部材の端のピン接合（12/17）: 強度計算（支持金具 1 つを立体の骨組みとして解く。直接剛性法）の結果を、3D に重ねて描けるようにした（`js/ui/frameDiagram.js`）。曲げモーメント図（引張側）・軸力図（青 = 引張、赤 = 圧縮）・せん断力図・変形図（倍率つき）・反力。荷重の組合せ・金具・図の大きさを選べる。部材の端ごとに、剛かピンかを選べるようにした（`js/bim/strength.js`。要素の端の曲げを静的縮約で解放。金具ごとに保存、初期値はすべて剛で、これまでの検定比は変わらない）。強度計算の内訳に「端の条件」のタブ。ピンにしすぎると「不安定」と知らせる。教科書の式（両端固定 PL/8、両端ピン PL/4、一端ピン 3PL/16、門型）と合うことを、テスト `dev/flows/ux57.js`（v1・v2・v3 とも 25 項目）で確かめる。
- 図面に溶接の指示がないときの知らせと、マニュアルの更新（12/15 その 4）: 読み込んだ図面（DXF・SVG・PDF・スキャン）から溶接の指示（文字・記号・画層とブロックの名前・溶接記号らしい三角の図形）を探し（`js/import/weldnote.js`）、見つからない・はっきりしない・読めないときは、読込結果のいちばん上の赤い知らせ、注意の通知、ユニット架台のカードの「溶接」の行、置いた部材の確認リストの行と 3D の旗「⚑ 溶接の指示なし」で知らせる。確かめて確認済みにすると消える。指示に脚長が 1 つだけ読めたユニット架台は、その脚長で組む。マニュアルと操作ガイド（v1.1・v2.1・v3.1）に 8 章を足した（溶接の指示の知らせ、製作の資料、つなぎ目の処理と溶接の線、部材一覧表と定尺の拾い、単品図、加工指示、耐震クラスから鋼材、自動説明）。**この知らせは、初めは切ってある**（今回の画面には出さない、というご指示。機能は入っていて、アドレスの末尾に `?weldnote=1` を付けて開くと入る。マニュアルには章を残し、初めは切ってあることと入れ方を書いた）。テストは `dev/flows/ux56.js`（v1・v2・v3 とも 27 項目）。
- 溶接の線の引き直し（12/15 その 3）: つなぎ目の処理（突き付け・切欠き・相手を欠く・留め）を入れると、その端に付いていた溶接の線を、処理のあとの形から引き直す（`js/bim/jointprep.js`）。突き付け・留めは切った端が相手に当たっている所、切欠きは欠いた縁。長さが変わり、見積の溶接の費用と強度計算の溶接の検定に入る。部品の番号は変えない。まとめて入れるときは、溶接できる長さが長く残るほうに入れる。ポンプユニット架台では、8 か所の溶接が 1,600 → 1,104 mm、配管受けの横材が 294 mm になる。テストは `dev/flows/ux46.js`・`ux55.js`。
- 自動説明「今回の修正（ポンプユニット架台）」（12/15 その 2）: ポンプユニット架台 1 台だけで、つなぎ目（溶接する所）の食い込みを直す → 3D・重さ・原価 → 強度計算（溶接の検定）→ 単品図 → 定尺の拾い → 部材一覧表 → 加工指示 → 耐震クラス、の 14 場面を見せる。v1・v2・v3 で同じ。文の数字はその場で計算する。テストは `dev/flows/ux55.js`（v1 29・v2 29・v3 30 項目）。
- 自動説明「今回の修正」（12/15）: 全体レビューで直した点を、画面を自動で動かして見せるコースを足した（v1・v2 は 11 場面、v3 は 7 場面）。v3 でも入口の画面・コマンド検索・「ショートカット」から始められる。役割の切り替えは仮の保存先の中だけで行い、終わると元に戻す。テストは `dev/flows/ux54.js`
- 自動説明（12/9 その 3）: v1・v2 に「▶ 自動説明」（`js/ui/autoTour.js`）。14 場面を、カーソルの動き・橙色の枠・下の札の文で自動で見せる。コース 3 つ、一時停止・前後・速さ・読み上げ・くり返し。説明の間はサンプルの架台と仮の保存先に入れ替え、終わると始める前のモデル・案件・画面に戻す（`freshModel`、保存の停止）。プロパティの行に `data-key`
- 分解図の番号と全体レビュー（12/10）: 番号（バルーン）の層を 3D の枠の中に閉じ、枠で切り取る（`scene.js` のラベル層）。いまの見せ方の札 `js/ui/viewState.js`（番号・単独表示・分解を、その場で戻す）。隠す理由ごとの印 `viewer.hidePart`。モデルの入れ替えの後片付け `resetTransient`、変更の知らせの集約 `onModel`／`_onModelChange`、元に戻すあとの `afterReload`、キーの遮断 `keysBlocked`、サンプルの読み込み `startSample`（すべて `js/main.js`）。テストは `ux41`・`ux42`
- いただいた 5 つの修正事項（12/10 その 2）: 「製作の資料」（`js/ui/makeHub.js`）に 5 つの画面。部材一覧表（金額なし。`js/bim/partlist.js`、`js/ui/partsList.js`）、定尺の拾い（カット幅込みの本数と切り方。`js/bim/stock.js`、`js/ui/stock.js`）、単品図（部品番号・面の図・寸法、PDF・DXF・SVG。`js/bim/piece.js`、`js/ui/pieceDrawing.js`）、耐震クラスから鋼材を選ぶ（`js/bim/seismicPick.js`、`js/ui/seismicPick.js`）、つなぎ目の処理（食い込み・すき間を見つけ、突き付け・切欠き・留め。`js/bim/jointprep.js`、`js/ui/jointPrep.js`。金具の `jointOps` を `instanceParts`・`explodeParts`・見積が読む）。テスト `ux43`〜`ux46`
- 部材ごとの加工指示（12/12）: 「加工指示（部材ごと・ミリ単位）」（`js/bim/workinst.js`、`js/ui/workInst.js`）。部品番号ごとに加工 1 つが 1 行。0.1 mm 刻み、測る基準、個数とピッチ、公差、加工の方法、メモ、追加の金額。元の形の穴と長さの修正（`partEdits`）、確認の記録（`fabCheck`）。見積の切断・穴・加工の詳細は `js/bim/cost.js` の `costOps` の合計。検証は `dev/flows/ux47.js`。レビュー（12/12 その 2）: 画面を 3 列（一覧・図と表・数字の欄）に作り直した。フォーカスとクリックの引き継ぎ、選んだ加工の強調と寸法線、拡大（`zoomWin`）、3D で見る、元に戻す、確認して次へ。長さの調整を先に入れてから加工の詳細を足す（`fabForParts`）。見積は id の付いた加工で計算する。PDF の図は元の比のまま（`svgRatio`）。検証は `dev/flows/ux48.js`。
- 手計算の構造計算書との突き合わせ・図面の読み取りの追加（12/9 その 2）: 計算書の PDF から条件・配管の重さ・検定の行を読む（`js/import/calcsheet.js`）、まとめごとに比べる画面と PDF の章（`js/ui/calcCompare.js`）、強度計算の条件に付属部材の割増・低減なし・接着系アンカー、アンカー板を隅の板（2 辺溶接）として計算。図面の記号表を案件の読み替えに足す（`aliasDiff`・`mergeAlias`）、DXF からユニット架台を読む（`itemsOfDxf`）、1 段の架台（D2 = 0）。テストは `ux39`
- ポンプユニット架台と指摘への対応（12/9）: 型「ポンプユニット架台」（`js/bim/pump_unit.js`）とサンプル、PDF からユニット架台を 1 台として読む（`js/import/unitframe.js`。平面図だけなら高さは仮の値）、チャットで配管を何本か選んで図面に反映（`js/ui/miniDrawing.js`）、単価を自社工場・外注工場の 2 種類に（`js/core/ratesets.js`）、表記の決まり（`js/core/naming.js`）、グレー錆止め塗装、部材えらびのボタンの見切れと画面の拡大の対策（`js/ui/touchguard.js`）。強度計算は配管の重さを U ボルトの位置に分け、連立方程式を速く解く
- 曲げた後の姿・加工の単価・型の共有・マニュアル（11/26）: 曲げ線で区間に分けて回した形を 3D に（`buildBentMember`）、区間の長さと外形の寸法。加工の単価を案件ごとに。型を案件に保存、ファイルで書き出し・読み込み。道具を 4 つの組に。マニュアルと操作ガイドを v1.1・v2.1・v3.1 で作り直し（強度計算・加工の詳細の章）
- v1.1・v2.1・v3.1（11/26）: 版の名前を 1 か所で管理（`js/version.js`）。加工を 22 種類に、型（よく使う組合せ・保存した型）、ほかの部材へ写す。切欠きを NC（DSTV の AK・IK）と IFC（開口）に出し、重さと加工費を見積に入れる。長穴の向きを縦の面でも長さ方向に合わせる修正
- 加工の詳細・3D のなめらかさ・強度の NG の見せ方（11/26）: 部品に寄って展開図の上で 12 種類の加工を足す・直す（`js/bim/fab.js`、`js/ui/fab.js`、板の外形に切欠きを差し込む `plateOutline`）、指示書に書き出す。ホイールのなめらかな拡大（`_stepZoom`）と陰影のフェード。強度の NG を確認リスト・3D の旗・色分け・工場へ送る前の知らせに
- 強度計算の追加分（11/26）: 決めごと 3 つの切り替え、直し方の候補（検定比・重さ・金額の差つき）、コンクリートのコーン状破壊とベースプレートの曲げ、配管のほかの荷重、計算書（Excel）との突き合わせ（ダミーで試せる）
- 強度計算（11/26）: 支持金具を立体の骨組みとして解く（`js/bim/strength.js`。部材の軸線から節点と要素を自動で作り、直接剛性法で解く）。長期（配管 + 自重）と短期（地震の水平・鉛直）で、部材・アンカー・ボルト・U ボルト・溶接を許容応力度で照査。画面は `js/ui/strength.js`（一覧 → 内訳 → 条件 → 3D の札 → 計算書 PDF・Excel）。v1 はリボン、v2 は 3D の道具、v3 は右下の札と K キー
- v3 の画面（11/17）: 画面いっぱいの 3D に、道具箱・数字の札・工場へだけを常に出す。部材の取っ手をつまんで寸法を変える（離したときに 1 回だけ書き込み）。ホバーで青い枠と名前。見積の札（利益のつまみ・内訳の帯）、工場への札（おすすめの工場・送るものを選ぶ・ZIP と送り状・案件の進みに記録）。v1・v2・v3 を行き来できる
- 動作を軽くする（11/17、Web 版）: 待機中の描き直しをやめる、視点だけ動くときは影を描き直さない、動いている間は軽い描画、輪郭線は変わった部材の分だけ、ボルト類の形を使い回す、長い全ねじは法線マップ、捨てた形を GPU から解放、消すときはつながった部材だけ作り直す、写真テクスチャは必要になってから、シェーダーの先読み、PDF フォントの圧縮。寸法の変更 0.26 → 0.04 秒、頂点 81 万 → 34 万、HTML 6.9 → 5.6 MB
- 部材の追加・部材えらび・案件進行・デモ版・質感（11/16）: 3D の型を 35 → 67 種類（総合カタログ 1〜25 章、製品 203・サイズ 1,296）、サインイン後のどの画面からでも部材を選べる「部材を選ぶ」、依頼から納品までの案件進行（9 段階・確認・難易度と期限・工場の選定・変更と履歴・注文書・納品書・検収書）、顧客に渡すデモ版、質感の改善（面取り・滑らかな法線・材質の作り直し）。案件を開き直すとコメントと許容差が消える不具合を修正
- 仕上げと操作性（11/15）: 線から組む（3D で線を引く、山形鋼の向きの自動調整、ベースプレートとアンカー穴、脚の有無を見た突き合わせ）、ピンの連携（受け渡し前の知らせ、PDF への掲載、新着、コメントだけの往復、PDF 図面のピン）、検査記録の読み戻しと許容差の設定、操作性（コマンド検索、ツールチップ、リボンの横送り、ボタンの反応と処理中表示）
- 線から組む・親の情報・検査記録・ピン（11/15）: 骨格の線から架台を組む「基準線フレーム」（端部の突き合わせ・留め・斜め切りと溶接を自動で決める。寸法・図面の線・直接入力）、部品への親情報の転記（NC・IFC・部品 JSON）、検査記録シート（PDF・Excel）、3D と図面のピンとコメント。書出しは 21 種類に。自分の NC を読み戻せない不具合（注文名が英大文字 2 文字）を修正
- 斜め切りの仕上げ（11/15）: ファミリの中の部材への斜め切り（部材メニュー「斜め切り」、`extraCuts`）、ブラケットの斜材を相手の面に沿わせる（`flushEnds`）、端部溶接を切断面に沿わせる、加工図 DXF・確認リスト・重量計算書の自動テスト（`ux24`）。L 型・三角ブラケットの縦材が壁の中に入っていた不具合を修正
- IFC2x3・斜め切り・事前確認票（11/15）: IFC の版を選んで書出し（IFC4 / IFC2x3、IfcOpenShell で検証）、単材の端部の斜め切り（3D・重量・IFC・DSTV NC・加工図に反映、立体からは角度つきで読み取り）、導入先向け「PoC 事前確認票」（PDF と Excel、`tools/build_questionnaire.py`）。書出しダイアログの IFC カードが動かない不具合を修正
- 技術的な詰めと未決事項の整理（11/15）: U ボルト穴のはみ出しを根本修正（ファミリの穴位置）、確認リストに「穴が部材の外」、立体から部材への変換に H 形鋼・リップ溝形鋼・端部と体積の照合・接している部材の切り分け・板厚中央での穴読み取り、IFC を読んで部材へ変換（断面定義との照合、他実装の IFC2x3・IFC4 で検証）、IFC の標準数量セット、LGPL ライブラリを同梱しない版の確認、一括確認スクリプト `dev/check-all.sh`。未決事項と確認先は `docs/OPEN_ITEMS.md`
- 対応形式の詰め（11/14）: IFC4 を鋼材として扱える形（断面押し出し + 開口 + 材質プロファイル）に、IfcOpenShell での独立検証（スキーマ違反 0・全要素の形状生成・面版との外形差 0.5 mm 以内）。GlobalId 生成の不具合を修正。DSTV NC に外形輪郭・規格どおりの長穴・機械基準の切替・照合テストピースと照合シートを追加し、別実装のパーサーで全ファイル一致を確認。STEP などの立体から部材への自動変換（断面・長さ・穴、変換後に外形と穴位置を照合）。ライセンス表示（THIRD_PARTY_NOTICES・アプリ内の全文・LGPL ライブラリの差し替え・同梱しない版）。v2 オフライン版の確認
- 対応形式の拡充（11/14）: 読込 24 種類（SVG・TIFF・GIF／AVIF・部材リスト CSV／TSV／Excel・STEP・IGES・BREP・PLY・3MF・Collada・3DS・DSTV NC・ZIP を追加）、書出し 19 種類（IFC4・DXF 3D・加工図 SVG・OBJ・STL・PLY・USDZ 単体・PNG 4K・DSTV NC・穴座標 CSV・部品 JSON を追加）。対応形式ダイアログ、3D 書出しの詳細度、オフライン版に IFC／STEP／TIFF の読込ライブラリを同梱。導入 PoC 計画書・機能一覧（PDF、提出元 ワールド化成）
- 3D の動かし方を一新（10/31〜11/01）: 左ドラッグ＝空間を回す（既定）・右ドラッグ＝掴む、部材をクリック（掴む）で画面中央へ、空白のダブルクリックで全体へ。慣性と境界、ミニマップ、タッチ長押しで掴む。掴んだ部材のピル、回転中心の十字、部材のダブルクリックで寄る（画面の 6 割）。寄ったときの見どころ表示（他部材のラベルを隠し穴・溶接・確認の数）、視点の履歴、自動回り込み。見どころの「次へ」送り（N / ✓）、視点ブックマーク（📷 PDF で見積・指示書の撮影角度）、断面ゲージ。確認結果を A→B→C の受け渡しに乗せる（見積ヘッダ「A社確認済 ✓ / 未確認」・PDF の確認リスト・ゲートから見どころ送り）、断面ゲージの寸法入力（ドラッグで穴位置・ダブルクリックで径）、ブックマークのツアー再生と録画
- 営業所の仕分け（拠点マスタ・ユーザー所属・案件/見積の branch・一覧フィルタ・サーバー絞込）、学習単価マスタ（C社回答の蓄積・適用・見直し候補）、組立確認（工具スペース・保温厚・組立順・組立図 PDF）、ラスター図面のベクタ化（ノイズ除去・円は生の連結成分から先に判定）と認識の学習ループ。合成スキャンでの実測: きれいな画像は直線・矩形・穴 100%、スキャン相当は直線・矩形 100%・穴 70〜90%、劣化 150 dpi は 88 / 83 / 60%、OCR 仕様注記はきれいな画像で 5/5（回答書・仕様書に転記）。限定 OCR（Tesseract.js 同梱、部材仕様・穴・長さのみ）、スキャン画像の上での修正と学習、実スキャン検証キット（dev/raster-real.mjs）。業務フローに次の一手バナー・受け渡しタイムライン・催促文。期限通知の自動化（バッジ・一覧、サーバー版はメール自動送信）、日本語 OCR（限定語彙）、デスキュー、検証キットの PDF 入力と報告書 PDF 出力、穴・アンカー注記の部材紐づけ、B/C ビューの「残り n 行」モード、穴位置の 3D 反映（図面の円 → 実位置）、C社の前回回答流用、検証結果 CSV の取込、穴からのボルト接合提案、B社の利益率流用、学習の状態タブ（出し入れ・図面様式×営業所の目標管理）、提案接合のウィザード連携、打合せ予約（Google / Outlook・Teams / .ics）、片側穴からのボルト提案、サーバー版の学習統計共有と週次まとめ、v3 シミュレータ（部品ボタン・ライブゲージ・限界探索・ストーリー動画）
- 受け渡しの通知文・回答期限、確定前チェック、案件横断ダッシュボード、オフライン版ビルド（ライブラリ同梱・外部通信遮断テスト）、仕様書／提案書／ハードウェア回答書（docs/pdf）
- B社・C社の役割専用ビュー（一括入力・やること表示・詳細は折りたたみ）、まとめて確認ウィザード（カード送り・3D 自動フォーカス・キー操作）、見積の比較ビュー（Rev 間差分・会社間金額・変更理由）
- 配管上のホットスポット（◎ 呼び径 / ⇣ 支持金具）、等ピッチ配置、業務フロー パネル（6 段階・重量内訳・共有リンク・受け渡し・確定）、サムネイル再生成の GitHub Actions
- 取付プレビュー（半透明ゴースト＋変更ラベル）、Shift+クリックの複数選択と選択バー（整列・まとめて配管へ取付・複製・削除・一括移動）、ショールーム「まとめて選択」、サムネイルの事前生成同梱（dev/gen-thumbs.mjs → js/data/thumbs_pre.js）
- サムネイルの永続キャッシュ（IndexedDB）、配管へ取付の両方向化（口径・U ボルト穴ピッチ同時合わせ）、操作性（カーソル中心ズーム・カメラのイージング・選択アウトライン・ホバー吹き出し・Esc 段階クローズ・矢印移動・? ヘルプ・出現アニメーション）
d8bc662 ショールーム除外 / 578248a 二重 import 修正 / a6f7f39 カタログ ショールーム / e598455 PDF 穴座標丸め / cad628b コンテキストバー・自動密着・汚れムラ・役割色既定・PDF 引出線・切替引継ぎ / a5a7454 CAD 役割上書き・分解図 PDF・Space パン・UI 切替 / 1313b36 v1 分解図・中央へ・CAD 図面色 / d086e3f v1/v2 並置 / d4e27e4 v2 UI 再構成＋分解 / 655c82d 受け渡しゲート・穴位置旗・部材長密着 / 0904d67 確認アラート・指示・ズレ補正・作業保存 / a44c5e9 HarfBuzz サブセット PDF / e22084c JIS サブセットフォント・USDZ / 5744fff USD LOD / fe7183b 単一 HTML / 0d68891 帳票・SimReady 品質・USD・リスク行列・溶接記号 / 6aff96a 認識修正・README / 0d9c1ea 初版（3D カーネル・カタログ・ファミリ・質量/原価・接合・取込・多社見積・サーバ）
