# JEV 外観検査プロトタイプ

工場ラインを想定したリアルタイム AI 外観検査の Web プロトタイプです。
映像認識層が物体（ボトル / 小包 / 基板）を検出し、**Jev 判断エンジン** が構造化された状態から
「合格 / 再検査 / 不良 / 要確認」を決め、さらにライン全体の判断（正常 / 注視 / 減速 / 停止）を行い、
工場向けの監視ダッシュボードに表示します。

9つの **検査プロファイル** を同梱しています（画面左の一覧で切替）:

| プロファイル | 映像 | 物体検出 | 検査属性 | 判定トリガー |
| --- | --- | --- | --- | --- |
| ボトルキャップ検査 | ビール瓶の充填ライン | YOLO11（COCO の bottle） | キャップ有無（疑似注入） | 縦ゲート、左→右 |
| 小包ラベル検査 | 小包のローラーコンベア | Grounding DINO（文字指定 "cardboard box"） | 配送ラベル有無（疑似注入） | 縦ゲート、右→左 |
| 基板実装検査 | 電子基板の組立ステーション | Grounding DINO（文字指定 "circuit board"） | 部品実装の有無（疑似注入） | ゾーン滞留（作業ステーション） |
| 充填量検査 | 合成映像（充填ライン） | 合成トラック | **充填率を画素解析で実測**（疑似注入ではない） | 縦ゲート、充填後 |
| 転倒検知 | UR Fall Detection Dataset（研究用途） | YOLO11-Pose + BoT-SORT（骨格 17 点） | **5 特徴量の時系列判定**（疑似注入ではない） | 状態遷移（転倒が続いたら判定） |
| 横断歩道 安全監視 | Wikimedia Commons（CC BY-SA 4.0） | YOLO11m + BoT-SORT（人・自転車・車両） | **場面解析**（ゾーン + 車両接近、疑似注入ではない） | 状態遷移（危険が続いたら判定） |
| 路面損傷スキャン | Mixkit（田舎道のポットホール） | 公開ポットホール分割モデル + ByteTrack | **検出枠の面積から重症度**（疑似注入ではない） | 横ゲート（手前に来た時点で判定） |
| トマト収穫判定 | Voice of America（パブリックドメイン） | Grounding DINO（文字指定 "tomato"） | **画素の色から熟度を実測** | ゾーン滞留 |
| ジャガイモ計数・選別 | USDA（パブリックドメイン） | 2 フレームから学習した YOLO11n + BoT-SORT | **枠の大きさから相対サイズを実測** | 計数ライン |

フェーズ1は、**学習済みモデル・有料サービス・専用バックエンドなし** で動く完全なプロトタイプです。
アーキテクチャは本番版を想定し、映像認識層と判断層だけがアダプタで差し替え可能になっています。

> **正直な表示について**
> このプロトタイプは「本当に AI がキャップを検出している」ように偽装しません。
> - 物体の位置（枠）: 同梱の実映像に対して検出器 + ByteTrack を **事前に** 実行した追跡結果を再生
> - 検査属性（キャップ / ラベル / 部品の有無）: 専用モデルが無いため、シナリオに従って **疑似的に注入**（画面に「疑似注入」と明記）
> - 追跡結果が無い映像は使わず、合成映像に切り替える（実映像の上に作り物の枠を出さない）
> - 判断エンジン: `TYPESAFE_API_KEY` が無い間はルールベースの模擬（画面に「判断は模擬エンジン」と明記）

---

## 3 つの画面

| 画面 | できること |
| --- | --- |
| ライブ | 映像の上で追跡・判定を見る。直近の判定は切り抜き画像と根拠つきで読める長さだけ表示する |
| 確認 | Jev が確信できなかった対象を画像で見て決める。1 件ずつ（`A` 合格 / `R` 不良 / `↑↓` 移動 / `Z` 取り消し）と、不良だけに印を付けて残りをまとめて合格にする方法がある |
| 分析 | 判定の正しさ、理由の内訳、検査履歴。**グレード境界を動かした結果を、適用する前に過去の記録で試算** できる。レポート（HTML）・CSV・JSON を保存できる |

ほかの画面を見ている間も検査は続きます。1024px 未満では縦に並び、スマホでも操作できます。

### 正解と試算の考え方

* 見逃し率・過検出率は、正解が分かる記録だけで計算します。正解は「人の判定 → デモで注入・合成した良否」の順に使い、由来を画面に必ず表示します。
  実測だけの検査（トマト・ジャガイモ・路面・転倒・横断歩道）には正解が無いので、人が判定するまで「—」のままです。
* 試算（`services/analysis.ts`）は、記録に残した構造化状態を同じ規則エンジンに掛け直します。Jev 接続モードの実判断とは一致しないことがあります。
* 「案を探す」は、見逃し・境界品の素通し・過検出を増やさない範囲で人の確認が最も減る境界を探します。良品 10 件・良品以外 5 件の正解が無ければ提案しません。

### 数え漏らさないための仕組み

* 状態機械は描画と切り離し、1/30 秒の固定刻みで進めます。端末が遅くても件数と証拠数は変わりません。
* 判断の返答を待つ間に物体が画面を出ても、映像が周回しても、通過した記録は残します（捨てるのは「最初から」と検査の切替だけ）。
* 計数ラインで直前に数えた物体と枠が大きく重なるトラックは、同じ物体への二重検出として除きます（`duplicateGuard`）。
* 場面をつないだ映像では、切り替わりをまたぐ追跡を分けます（`sceneCuts`）。

---

## アーキテクチャ

```
映像  (HTML5 <video> / 合成映像。本番は RTSP)
  ↓
物体検出  (videoDetectionSimulator.ts。本番は YOLO / RT-DETR + ByteTrack)
  ↓
構造化イベント  (eventBus.ts: 進入 → 検査開始 → … → 退出)
  ↓
JEV 判断エンジン  (decisionEngine.ts のアダプタ → キーがあれば jevDecisionEngine.ts)
  ↓
処置 / 警報 / 分類  (合格 · 再検査 · 不良 · 要確認 / ライン: 正常 · 注視 · 減速 · 停止)
  ↓
ダッシュボード  (inspectionStore.ts → React パネル。枠の描画は requestAnimationFrame の Canvas)
```

| 層 | フェーズ1の実装 | 本番での置き換え |
| --- | --- | --- |
| 映像認識 | `services/videoDetectionSimulator.ts` が `public/demo/<プロファイル>/detections.json`（事前追跡）または合成トラックを再生 | ONNX Runtime / TensorRT / OpenVINO 上の検出モデル + ByteTrack が同じ `FrameDetection` を出力 |
| Jev 判断 | `services/decisionEngine.ts`（計算の規則） | `services/jevDecisionEngine.ts` → `jev-proxy.ts` → TypeSafe API（`TYPESAFE_API_KEY` で有効化） |
| ダッシュボード | React + Tailwind + Recharts | そのまま |

### Jev への聞き方

[Jev](https://docs.typesafe.ai/introduction)（TypeSafe の System One モデル）は、文章を書くのではなく、渡した状態についての質問に
**選択肢ごとの確率** で答えます。「どうしたらいい？」とは聞かず、選べる答えとその条件を明示します。
検査ごとの質問は `src/profiles/jev.ts` にあります。

```jsonc
// POST /v1/systemone（充填量検査の例）
{
  "model": "jev-1.16.0",
  "state": {
    "purpose": "Check that bottles are filled to the target level.",
    "observation": { "fill_level": "slightly outside the allowed range on the high side", "measurement_quality": "clear",
                     "repeated_readings": "steady", "attempt": "first measurement" }
  },
  "questions": {
    "action":   { "type": "choice", "instructions": "What should happen to the bottle, …", "criteria": { "PASS": "…", "RECHECK": "…", "HUMAN_REVIEW": "…", "REJECT": "…" } },
    "severity": { "type": "score",  "instructions": "How bad is what `observation` describes?", "criteria": ["The fill level is on target.", "…"] },
    "enough":   { "type": "noul",   "instructions": "Is `observation` clear enough to decide without a person looking?" }
  }
}
// → { "answers": { "action": { "type": "choice", "choice": "RECHECK", "confidence": 0.73, "probabilities": { … } }, … }, "usage": { … } }
```

| 方針 | 理由 |
| --- | --- |
| 計測・計数・境界の計算はコードで行い、結果を言葉にして渡す | [Jev は計算と数え上げが苦手](https://docs.typesafe.ai/model-jaggedness) |
| 計測できる検査（充填量・トマト・ジャガイモ・路面）は、明らかな合否を計算で決め、迷う対象だけ聞く | 同上。費用と待ち時間も減る |
| ボトル・小包・基板は、対象を枠線で示した切り抜き画像を見せて聞く。注入した良否は渡さない | 疑似注入をやめ、実際の見た目で判断させるため |
| 自動の合格・不良は、選ばれた答えの確率が 0.8 以上のときだけ | 公式の指針は 0.67 未満を人へ。0.8 は仮の値で、自社データでの見直しが前提 |
| 版を `jev-1.16.0` に固定する | 別名 `jev-latest` は更新で確率の出方が変わりうる。この版は 2028-12-16 までの提供が保証されている |
| 計算だけならどう判断したかも記録し、分析画面で一致率を出す | Jev を使う価値を確かめるため |

---

## 使い方

```bash
npm install
npm run dev        # http://localhost:5173
```

ページを開いて **デモ開始** を押してください。数秒でキャップ無しのボトルが検査ゲートに到達し、
Jev が「不良」を返し、排出（模擬）→ KPI・イベントログ・チャート・異常パネルが更新されます。

その他のコマンド:

```bash
npm run build          # 型チェック + 本番ビルド（dist/）
npm run build:single   # JS/CSS/動画/追跡結果を1つの HTML に埋め込む → dist/jev-visual-inspection.html
                       # 公開ページ用に映像を別ファイルにした dist/artifact/ も作る
npm run typecheck
npm test               # 計数・判断・試算・確認・書き出しの単体テスト
npm run test:jev       # Jev 接続モードを、仕様に厳しい偽サーバーで通し確認（キー不要）
npm run test:e2e       # 実ブラウザで全プロファイルと操作を通しで確認（先に npm run build、ffmpeg が必要）
npm run gen:detections # 合成シナリオから detections.json を再生成（実映像を使わない場合）
npm run track:bottle   # ボトル映像に YOLO11 + ByteTrack を掛けて追跡結果を再生成
npm run track:parcel   # 小包映像に Grounding DINO（文字指定）を掛けて再生成
npm run track:pcb      # 基板映像に Grounding DINO（文字指定）を掛けて再生成
npm run track:fall     # 転倒映像に YOLO11-Pose + BoT-SORT を掛けて骨格を再生成
npm run track:crosswalk # 横断歩道映像に YOLO11m + BoT-SORT（人・自転車・車両）を掛けて再生成
npm run track:road      # 路面映像にポットホール分割モデル + ByteTrack を掛けて再生成
```

キーボード: `Space` で再生 / 一時停止。

---

## シミュレーションモード（モード A・既定）

* 外部サービス不要。オフラインで動作。
* 物体の判断ルール（`services/decisionEngine.ts`）。しきい値は検査属性の信頼度に対して掛かる:

  | 属性の信頼度 | 判断 |
  | --- | --- |
  | 0.75 以上 | 合格 |
  | 0.45 〜 0.75 | 再検査（1回だけ再サンプリングし、合格 / 要確認へ） |
  | 0.20 〜 0.45 | 要確認 |
  | 0.20 未満 | 不良 |

* ライン判断: 直近60秒の不良率（標本が少ない間は基準値 5% へ縮約）→ 正常 / 注視 / 減速 / 停止。
  カメラ信頼度 0.7 未満 → 要確認。
* 判断遅延は 40〜110 ミリ秒を模擬し、記録の `latencyMs` に残す。

### デモ動画と追跡データ

`public/demo/<プロファイル>/` に `video.mp4`、`detections.json`、`CREDIT.txt` を置きます。
出典とライセンスは各 `CREDIT.txt` と画面の映像の下にあります。**転倒検知の映像は非商用ライセンス（CC BY-NC-SA 4.0）** なので、商用で使うときは差し替えてください。

* 動画を差し替える場合: `video.mp4` を置き換え、`npm run track:<プロファイル>` で追跡結果を作り直す。
  * COCO の標準クラスにある物体（ボトル、缶、人など）: `scripts/track_video.py --coco <クラス名>`（YOLO11 + ByteTrack。`pip install ultralytics opencv-python-headless`）
  * それ以外の物体: `scripts/track_video_gdino.py --prompt "<英語の物体名>."`（Grounding DINO + 簡易追跡。`pip install torch transformers pillow opencv-python-headless`。
    CPU では 1 フレーム数秒かかるので `--stride` で間引き、間はアプリが補間する）
  * `scripts/track_video.py --world "<英語の物体名>"` で YOLO-World も使えるが、小包・基板ではほとんど検出できなかった。
* 追跡結果が無い動画は使いません（合成映像に切り替わり、イベントログに理由を出します）。
* 動画が無い場合: **合成映像** をキャンバスに描画して同じパイプラインを最後まで動かします（画面に「合成映像」と表示）。

### 充填量検査（液面の実測）

4つ目のプロファイルは、これまでの「属性の有無を疑似注入する」方式ではなく、
**液面を画素から実測** します（`src/services/fillLevelMeter.ts`）。

1. 検出枠の中を小さく切り出し（40 px 幅）、各行の「液体らしさ」を HSV で採点する（彩度が高く明度がやや低い行ほど液体）。
2. 上下の極端な行を捨て、p10 / p90 のパーセンタイルから閾値を決める（明るさの変化に強い）。
3. 下から走査して液面の行を求める。左右の列で別々に求め、その差から液面の傾きを推定し、
   平均高さを充填率にする（傾いた円筒は左右の平均高さが体積相当）。
4. フレーム間は移動平均で平滑化し、ゲート通過時点の値で Jev が判断する
   （目標 80% ±4pt: 許容内 → 合格、2倍以内 → 再計測、それ以上 → 充填不足 / 過充填、液面を特定できない → 要確認）。

無料素材に液体が透けて見える充填ラインの映像が無かったため、映像はキャンバスに合成しています
（半透明ボトル、充填ノズル、傾いた液面、コントラストの低い液体などを含む）。
計測は描画パラメータを一切見ずに画素だけから行うので、画面には真値との誤差（平均絶対誤差）を表示しています。
`public/demo/fill-level/video.mp4` と追跡結果を置けば、同じ計測コードが実映像に対して走ります。
実映像ではボトルの形に合わせて `neckFraction` / `bottomFraction`（胴の上端・下端）を調整してください。

### 転倒検知（骨格 + 時系列判定）

5つ目のプロファイルは人物が対象で、ゲートではなく **状態遷移** で判定します。

1. `scripts/track_pose.py` が YOLO11-Pose + BoT-SORT で人物の骨格（COCO 17 点）を追跡し、`detections.json` に保存
   （転倒の瞬間に追跡が途切れて別 ID になりやすいので、近い位置・短い時間差のトラックは結合）。
2. `src/services/fallDetector.ts` がフレームごとに 5 つの特徴量を計算:
   体の位置（腰の低下量）、角度（胴の傾き）、形状（枠の縦横比）、動き（腰の速度）、姿勢信頼度。
3. 約 1 秒の窓で状態機械を回し、正常 → 転倒中 → 転倒（床上）を判定。1 フレームでは「素早く座る」と区別できないため、
   急な下降を見た後に横たわった姿勢が続くことを確定条件にしています（同梱映像の「座る」動作は警報になりません）。
4. 床上に一定時間とどまったら Jev に構造化状態（状態・転倒スコア・床上時間・5 特徴量）を渡し、
   異常なし / 経過観察 / 転倒 警報 / 要確認 から選ばせます。警報は起き上がりを確認するまで続きます。

参考にした実装では LSTM で 3 状態を分類していますが、この環境には学習データが無いため、同じ 5 特徴量を使った
規則ベースの判定にしています。LSTM を学習したら `fallDetector.ts` の `update()` を差し替えるだけです
（ONNX Runtime Web でブラウザ内推論も可能）。

同梱映像は UR Fall Detection Dataset（CC BY-NC-SA 4.0、**非商用の学術利用向け**）の RGB を連結したものです。
商用のデモに使う場合は自社の映像に差し替えてください（`public/demo/fall-detection/video.mp4` を置いて
`python scripts/track_pose.py ...` を実行）。

### 横断歩道 安全監視（複数クラス + ゾーン + 場面解析）

6つ目のプロファイルは、複数クラスの物体（歩行者・自転車・車両）と場面全体の関係を扱います。

1. `scripts/track_objects.py` が YOLO11m + BoT-SORT で人・自転車・車・バス・トラックを追跡（COCO の標準クラスなので学習不要）。
2. プロファイルに **ゾーンの多角形**（横断歩道 / 待機ゾーン / 横断歩道付近の車道）を持たせ、映像に重ねて描く。
3. `src/services/crosswalkAnalyzer.ts` が毎フレーム、
   * 歩行者: 足元の位置からゾーン状態（歩道 / 待機中 / 横断歩道付近 / 横断中）
   * 車両: 速度、停止 / 走行、横断歩道への到達予測時間（接近車道ゾーン内で横断歩道へ向かう場合）
   を求め、「横断中の歩行者の近くに、走行中の車両が 1.5 秒以内に到達する（または横断歩道上を走行している）」場面を危険として採点します。
4. 危険が一定時間続いたら Jev に構造化状態（ゾーン、危険スコア、接近車両数、最短到達秒）を渡し、
   安全に横断 / 注意 / 危険 警報 / 要確認 から選ばせます。危険なく横断を終えた歩行者は「安全に横断」として確定します。

ゾーンはカメラごとに一度だけ定義します（`src/profiles/index.ts` の `zones`。正規化座標で、映像左上が (0,0)）。
別の交差点に使う場合は動画を差し替え、`npm run track:crosswalk` を実行し、ゾーンを描き直してください。

### 路面損傷スキャン（専用モデル + 面積による重症度）

7つ目のプロファイルは車載カメラの想定です。

1. Hugging Face 公開のポットホール分割モデル（`keremberke/yolov8s-pothole-segmentation`）+ ByteTrack で損傷を追跡
   （`npm run track:road`。重みは同リポジトリから `best.pt` を取得して `pothole-yolov8s.pt` として置く）。
2. 損傷が手前（画面下の計測ライン）に来た時点の検出枠の面積比を重症度にし、
   軽微（記録のみ）/ 中程度（再計測）/ 大きめ（点検要請）/ 大型（要補修を起票）に分けて Jev に選ばせます。
3. 追跡 ID の数を「検出した損傷」、速度仮定（20 km/h）による走査距離から「損傷密度（件/km）」を出します。
   GPS が無いため距離は模擬値です。実車では GPS ログを時刻で結合してください。

参照した RoadScan-AI は YOLO11n を独自データで学習し ByteTrack で追跡する構成です。ここでは公開モデルで代替しているため
見逃しがあります（水たまり状の損傷は拾いやすく、乾いた浅い損傷は拾いにくい）。自社データで学習したモデルの
重みに差し替えるだけで精度を上げられます。

### トマト収穫判定（色の実測 + 固有カウント + 収穫日数）

`tomato-harvest` プロファイル。温室のトマトを検出・追跡し、実ごとに熟度と収穫までの目安日数を出します。

* 映像: Voice of America の取材映像（パブリックドメイン、`public/demo/tomato-harvest/CREDIT.txt`）
* 検出・追跡: Grounding DINO（プロンプト "tomato"、6 フレームごと）+ IoU 追跡の事前追跡結果（`npm run track:tomato`）
* **熟度は実測**: 枠の中央の画素を色相で採点（赤 1.0 / 橙 0.75 / 黄 0.45 / 黄緑 0.2 / 緑 0）し、
  移動平均した値を熟度 0〜1 にする（`src/services/ripenessMeter.ts`）。学習済みの熟度分類モデルは使っていません。
* **収穫までの日数は表引き**（緑 14 日 / 半熟 6 日 / 完熟 0 日を線形補間）。品種・気候で変わる目安であり、生育速度の実測ではありません。
* **固有カウント**: 追跡 ID を 1 個 1 回だけ数え、フレームごとの検出数は数えません（映像左上に「固有ID数（重複計上なし）」）。
  同じ実が画面外に出て戻ると別 ID になる（長期の再同定はしない）のは参照実装と同じ制約です。
* 判定は計測プロファイルと同じ規則: 熟度 ≥ 0.9 A 収穫適期 / 0.8〜0.9 B 収穫可 / 0.68〜0.8 C 色づき中（再確認）/
  0.52〜0.68 D 色づき始め（人の確認）/ < 0.52 E 未熟（収穫見送り）。トリガーはゾーン滞留 0.8 秒。
* 未熟の割合は異常ではないので、このプロファイルではライン判断と異常警報を行いません（`lineMonitoring: false`）。

### ジャガイモ計数・選別（1 フレーム注釈から学習した専用モデル + 計数ライン + サイズ選別）

`potato-count` プロファイル。USDA の種芋選別映像（パブリックドメイン）で、ベルト上のジャガイモを計数ラインで数え、相対サイズで選別します。

* **ゼロショット検出器は効かなかった**: YOLO-World / Grounding DINO は密集した土色のジャガイモを 0〜数個しか検出できませんでした。
* **1〜2 フレームから学習**（参照記事の再現）: `scripts/annotate_sam.py` が SAM 2（tiny）に土色の画素から選んだ点プロンプトを渡して
  1 個ずつマスクにし（2 フレームで 137 枠）、`scripts/train_from_frames.py` がその 2 枚だけで YOLO11n を学習します（CPU で約 40 分）。
  学習に使った映像で動かしているので、精度の評価にはなっていません。学習済みの重みは同梱していません。
  学習したモデル + BoT-SORT で全フレームを追跡した結果が `detections.json` です（`npm run track:potato`）。
* **計数**: 追跡 ID が計数ライン（y = 0.55）を横切った回数を数えます。フレームごとの検出数は数えません。
  1 周 8 秒で 471 本が通過し、二重検出 76 本を除いた 395 個を数えます。人が数えた正解とは照合していません。
* **サイズ選別は実測**: 追跡枠の √面積 を全枠の中央値で割った相対サイズ（基準比 1.00 ± 0.30 が規格内）。重量や実寸ではありません。
  A 基準サイズ / B 規格内 / C 境界（再計測）/ D 逸脱（人の確認）/ E 規格外（小玉・大玉）。

### 別の映像・別の検査項目に対応する

`src/profiles/index.ts` に検査プロファイルを1件追加します。持つ情報は
物体名・検査属性名・合格 / 不良の表示名・理由コードの表示文・不良時の処置・
判定トリガー（ゲート: 軸 / 位置 / 向き、またはゾーン: 矩形 / 滞留秒数）・映像ディレクトリです。
あとは `public/demo/<dir>/video.mp4` を置いて追跡を実行するだけで、画面の語彙、判断、
記録の内容がすべて切り替わります。Jev にも聞くなら、質問を `src/profiles/jev.ts` に足します。

`detections.json` の形式（実際の追跡器が出すものと同じ契約）:

```json
{ "time": 0.8, "id": 1, "bbox": [0.12, 0.31, 0.16, 0.48], "class": "object", "confidence": 0.94 }
```

`bbox` は `[x, y, 幅, 高さ]` を 0〜1 に正規化した値なので、動画サイズが変わっても枠は追従します。
同じ `id` の複数キーフレームが1本のトラックになり、間は補間されます。
`class` が `ok` / `ng` の場合はその信頼度を初期値に使い、`object` の場合はシナリオ側で
検査属性の状態を割り当てます。

### デモシナリオ

| シナリオ | 不良率 | 内容 |
| --- | --- | --- |
| 通常 | 5% | 基準 |
| 不良率上昇 | 25% | 直近60秒の不良率が 15% を超えると異常警報 |
| センサーノイズ | 6% | 枠と信頼度が揺れ、要確認が増える |
| 位置ずれ（名称はプロファイル依存） | 5% | 再検査が増える |
| カメラ信頼度低下 | 5% | 18〜48秒に露出異常。カメラ状態が「劣化」になりライン判断が「要確認」へ |
| ライン渋滞 | 7% | ボトルが詰まり処理速度が上がる |

---

## 5 段階グレードと判断の根拠

判断（処置）とは別に、Jev はすべての対象を **異常度 0〜1** と **5 段階グレード** で評価します。
色は映像オーバーレイ・判断パネル・グラフ・KPI で共通です。

| グレード | 色 | 異常度 | 既定の処置 |
| --- | --- | --- | --- |
| A 良好 | 緑 `#39ff88` | < 0.15 | 合格 |
| B 許容 | 黄緑 `#b6f24a` | 0.15〜0.30 | 合格（余裕小として記録） |
| C 要注意 | 黄 `#ffd52a` | 0.30〜0.55 | 再検査 → 再検査後も C なら人の確認 |
| D 要対処 | 橙 `#ff8c3a` | 0.55〜0.80 | 人の確認 |
| E 不良 | 赤 `#ff5151` | ≥ 0.80 | 不良（排出 / 通報 / 起票） |

異常度はプロファイルの種類ごとに `src/services/grading.ts` で決めます。

* 属性の有無（キャップ・ラベル・部品）: 属性信頼度 0.875 / 0.75 / 0.45 / 0.20 を帯の境界に写像
* 連続量の計測（充填量）: 目標からのずれを許容幅の倍数で 0.5 / 1.0 / 1.6 / 2.4 に写像
* 場面解析（転倒・横断歩道）: 水準（normal / watch / alert）とスコアの組から写像
* 面積重症度（路面損傷）: 基準面積に対する枠面積比をそのまま使用

### 精度を上げるための仕組み

* **複数フレームの証拠**: 検査中（ゲート手前の帯・ステーション滞留・状態の確認中）は毎フレームの読みを蓄え、
  属性プロファイルは **中央値** で判断します（1 フレームの揺れに左右されない）。再検査の読みも証拠に追加されます。
* **安定度**: p10〜p90 の幅から証拠の安定度 0〜1 を出し、ばらつきが大きい対象は中央値がどこにあっても再検査 / 人の確認へ回します（`EVIDENCE_UNSTABLE`）。
* **確信度の合成**: 確信度 = 処置境界（0.30 / 0.55 / 0.80）からの余裕 × 証拠の安定度 × 物体信頼度。
  境界のごく近くでは 0.65 を下回り、自動処置ではなく人の確認になります（枠が破線になり、処置タグに `?` が付きます）。
* **選択肢ごとのスコア**: 提示した 4 つの選択肢それぞれのスコア（合計 1）を返し、パネルに棒で表示します。
  「合格 62% / 再検査 28%」のように、判断がどれだけ僅差だったかが見えます。
* **根拠の一覧**: 判断に使った値（属性信頼度の中央値・フレーム間のばらつき・位置の整合・証拠フレーム数・直近の不良率など）を
  `evidence` として返し、パネルと CSV（`grade` / `severity` 列）に残します。

Jev 接続モードでは、A〜E は Jev の 5 段階評価（score）の確率から、確信度と選択肢の確率は Jev の答えから取ります。

### 運用で精度を上げるための仕組み

* **B 率による先行注視**: 不良率が基準内でも、余裕の小さい合格（B）の割合が **その検査の普段の値**（最初の 40 件）より 20 ポイント以上
  増えたら「注視」に上げます（理由 `MARGINAL_RATE_ELEVATED`）。60 件たまるまでは判断しません。
* **グレード境界の調整**: 分析画面で B / C / D / E の境界（異常度）を試算してから適用します。変更前後の値と理由は履歴・ログ・レポートに残り、
  境界はプロファイルごとにブラウザへ保存されます（`localStorage`）。異常度への写像は固定で、動くのは境界だけです。
* **時系列プロファイルの証拠窓**: 転倒・横断歩道では状態の継続時間に合わせた直近の窓（0.25〜1.5 秒）だけを安定度の材料にします。
* **人の判定のフィードバック**: 人の判定は正解データとして見逃し率・過検出率・境界の提案に使います。

## Jev 接続モード（モード B）

1. [TypeSafe の管理画面](https://console.typesafe.ai/keys) で API キーを発行し、`.env.example` を `.env` にコピーして `TYPESAFE_API_KEY` に入れる。
2. `npm run dev`。右上が「Jev 接続」になります。書き出した HTML と公開ページは中継を持たないので、常に模擬エンジンで動きます。

* **キーはブラウザに渡しません。** 画面は `/api/jev/systemone` に送り、`jev-proxy.ts` がキーを付けて `https://api.typesafe.ai/v1/systemone` に転送します。
  キーがある間、開発サーバーは自分の PC からしか使えません。本番では、利用者の認証と回数制限を付けたサーバーに置き換えてください。
* **画像は Jev の試験提供の機能です**（公式に「本番向けの水準ではない」とされ、仕様が変わることがある）。`JEV_IMAGES=off` で送らないようにすると、注入値のデモに戻ります。
* **うまくいかないとき**: 混雑（429・529）は間隔を空けて 2 回まで再試行します。それでも駄目なら、文字で聞く検査は計算の判断に、画像で聞く検査は人の確認に回します。
  認証エラーのあとは呼ぶのをやめ、理由を画面に出します。画像の検査を注入値で埋め合わせることはしません。
* **送る内容**: 上の観察の文と、画像の検査では切り抜き画像です。TypeSafe は入出力を学習に使わないとしていますが、保存しない設定（ZDR）は個別契約です。実際の製品映像を送る前に社内の規則を確認してください。
* **費用**: 入力 100 万トークンあたり 0.042 ドル、出力は無料（2027-01-01 以降の標準料金）。使った量は分析画面に出ます。

`npm test` は、実データから作る依頼を公式の OpenAPI（`tests/fixtures/typesafe-openapi.json`、2026-12-23 取得）で検証します。
`npm run test:jev` は、仕様に反する依頼を拒否する偽サーバーで、画面から応答までの経路を実ブラウザで確かめます。
どちらも Jev の判断の質を確かめるものではありません。

---

## イベントエンジン

すべての層は `services/eventBus.ts` を通じて通信します。物体ごとのイベント:

```
OBJECT_ENTERED → OBJECT_TRACKED → INSPECTION_STARTED → ATTRIBUTE_CONFIDENCE
  → (RECHECK → ATTRIBUTE_CONFIDENCE)* → PASS | REJECT | HUMAN_REVIEW
  → INSPECTION_COMPLETED → [EJECT_TRIGGERED] → OBJECT_EXITED
```

計数ラインで除いた物体には `DUPLICATE_SKIPPED` を出します。加えて `LINE_DECISION`、`ALERT`、`HUMAN_OVERRIDE`、`SYSTEM`。イベントログはミリ秒付きの時刻で表示され、
JSON / CSV で書き出せます（検査記録は下記の保存形式で同梱）。

```json
{
  "timestamp": "2026-09-19T05:53:15.706Z",
  "objectId": "#010",
  "vision": { "object": 0.96, "attribute": 0.88, "alignment": 0.89 },
  "decision": { "result": "PASS", "confidence": 0.85, "reason": "CAP_OK", "engine": "simulation", "grade": "A", "severity": 0.08 },
  "action": "RELEASE",
  "latencyMs": 45
}
```

---

## 構成

```
src/
  views.ts      画面の切替（URL の #review / #analysis）
  components/   VideoInspection, DetectionOverlay, DetectionLabel, InspectionGate, SyntheticFeed, TransportBar,
                ProfileNav, KpiHeader, DecisionPanel, LineDecisionPanel, AnomalyPanel, InspectionChart, EventLog,
                ReviewView（確認）, AnalysisView（分析）, Grade, SnapshotImage, Panel
  services/     videoDetectionSimulator（状態機械）, decisionEngine（計算の規則）, jevDecisionEngine・jevQuestions・jevClient, grading（境界と異常度）,
                analysis（集計・試算・提案）, inspectionStore, inspectionController, snapshotStore（切り抜き画像）,
                exportLog, report, saveFile, fillLevelMeter, ripenessMeter, fallDetector, crosswalkAnalyzer, playbackClock, eventBus
  profiles/     index.ts（検査プロファイル 9 種）, jev.ts（検査ごとの Jev への質問）
  types/, data/, i18n/
tests/          単体テスト
scripts/        e2e.mjs（実ブラウザの通し確認）, build-single-html.mjs, 追跡・注釈・学習の Python スクリプト
public/demo/    <プロファイル>/video.mp4, detections.json, CREDIT.txt
```

性能: 枠の描画は1本の `requestAnimationFrame` ループでメディア時刻に同期して Canvas に描き、
React の状態は通しません。ダッシュボードのストア（`useSyncExternalStore`）は、変化があったときに描画 1 回につき 1 度だけ通知します。

---

## 今後の映像認識連携

`VideoDetectionSimulator` を、フレームごとに同じ `FrameDetection[]` と同じライフサイクルイベントを出す
モジュールに置き換えます。

* **カメラ**: RTSP → フレーム取得（GStreamer / FFmpeg）→ フレーム時刻を `PlaybackClock` に。
* **推論**: ONNX Runtime / TensorRT / OpenVINO 上の YOLO、RT-DETR、または専用キャップモデル。
* **追跡**: ByteTrack / SORT / DeepSORT が安定した `trackId` を付与（今は JSON の `id`）。
* **クラス**: `DetectionClass` には LOW_CAP、MISALIGNED_CAP、DAMAGED_CAP、NO_LABEL、LABEL_MISALIGNED、
  DEFORMED_BOTTLE、FOREIGN_OBJECT を予約済み。`ENABLED_CLASSES` で有効化。
* **ブラウザ内推論**: OpenCV.js / ONNX Runtime Web で軽量モデルを `<video>` に直接掛け、同じ契約で流すことも可能。

## 工場設備との連携

* **メッセージング**: イベントバスを MQTT トピックへ発行し、ダッシュボードは購読側に。
* **保存**: `InspectionRecord` を PostgreSQL / TimescaleDB に保存（書き出し JSON がその形式）。
* **設備制御**: 「不良」→ PLC（OPC-UA / Modbus）→ 排出ゲート。**フェーズ1では未実装**。
  プロトタイプは PLC に一切触れず、`EJECT_TRIGGERED` には `simulated` を明示しています。
* **ライン制御**: ライン判断の「減速」「停止」も同じ PLC 経路へ。必ず人の確認を挟む前提。

## フェーズ1で扱わないもの

* 実モデルによる推論、PLC 通信、バックエンドでの永続化（記録はページを閉じると消えます。残すときはレポートか CSV を保存）。
* Jev の判断の質の検証。実際の良品・不良品の映像と、人が付けた正解が必要。
