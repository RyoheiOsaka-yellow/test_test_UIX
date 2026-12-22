#!/usr/bin/env bash
# まとめて確認: 画面テスト（読込・書出し・立体変換・IFC 往復）、外部ツールでの検証、オフライン版の確認を順に走らせ、結果を 1 つの表にする。
# 使い方: [JOBS=3] ANGLEX_PY=<venv>/bin/python bash dev/check-all.sh [ログの出力先フォルダ]   （JOBS = 画面テストを同時に流す本数）
#   ONLY=正規表現 を付けると、名前が合う画面テストだけを流します（例: ONLY='^(pump-unit|smooth)'）
#   ANGLEX_PY を省くと、外部ツール（IfcOpenShell・dstv）での検証は飛ばします。オフライン版は dist/ にあるものを確認します（先にビルドしてください）
cd "$(dirname "$0")/.." || exit 1
OUT="${1:-dev/external/check-logs}"; mkdir -p "$OUT"; fail=0
row() { printf '%-28s %-6s %s\n' "$1" "$2" "$3"; }
# 画面テストは JOBS 本ずつ並べて流す（既定 1）。並べたために時間が足りず落ちたのか、本当の不具合かを分けるため、NG は最後に 1 本ずつ流し直して、その結果を採る
JOBS="${JOBS:-1}"; NAMES=(); FLOWS=(); PAGES=()
flow() { if [ -n "$ONLY" ] && ! [[ "$1" =~ $ONLY ]]; then return; fi; NAMES+=("$1"); FLOWS+=("$2"); PAGES+=("${3:-/index.html}"); }
run1() { # 番号 → ログに書く
  local n="${NAMES[$1]}"; PORT=$((8300 + $1 * 3 + RANDOM % 3)) PAGE="${PAGES[$1]}" timeout 600 node dev/app-shot.mjs "$OUT/$n.png" "dev/flows/${FLOWS[$1]}" > "$OUT/$n.log" 2>&1; }
ngof() { local log="$OUT/$1.log"; ok=$(grep -c '"ok":true' "$log"); bad=$(grep -c '"ok":false' "$log"); err=$(grep -c -E '\[pageerror\]|triggerUncaughtException|FAILED' "$log"); [ "$bad" -gt 0 ] || [ "$err" -gt 0 ] || ! grep -q '^saved ' "$log"; }
flows() { local i again=""; for i in "${!NAMES[@]}"; do while [ "$(jobs -rp | wc -l)" -ge "$JOBS" ]; do wait -n; done; run1 "$i" & done; wait
  for i in "${!NAMES[@]}"; do again=""; if [ "$JOBS" -gt 1 ] && ngof "${NAMES[$i]}"; then cp "$OUT/${NAMES[$i]}.log" "$OUT/${NAMES[$i]}.par.log"; run1 "$i"; again="（並べて流したときは NG。単独で流し直した結果）"; fi
    if ngof "${NAMES[$i]}"; then fail=1; row "${NAMES[$i]}" NG "一致 $ok / 不一致 $bad / エラー $err → $OUT/${NAMES[$i]}.log$again"; else row "${NAMES[$i]}" OK "一致 $ok 項目$again"; fi; done; }
echo "== 画面テスト"
flow formats ux20.js; flow solids ux21.js; flow ifc-roundtrip ux22.js; flow cuts-ifc2x3 ux23.js; flow cuts-family ux24.js; flow wire-frame ux25.js; flow context-pins ux26.js; flow wire-finish ux27.js; flow pins-insp-ui ux28.js; flow parts-order-demo ux29.js; flow v2-picker ux30.js /v2.html; flow v3-air ux31.js /v3.html; flow strength ux32.js; flow strength-more ux33.js; flow fab ux34.js; flow smooth-ng ux35.js; flow fab-more ux36.js; flow bend-rates-tpl ux37.js; flow pump-unit-fb ux38.js /v2.html; flow calc-sheet-read ux39.js /v2.html; flow auto-tour-v1 ux40.js; flow auto-tour-v2 ux40.js /v2.html; flow balloons-v1 ux41.js; flow balloons-v2 ux41.js /v2.html; flow review-v1 ux42.js; flow review-v2 ux42.js /v2.html; flow review-v3 ux42.js /v3.html; flow partslist-stock-v1 ux43.js; flow partslist-stock-v2 ux43.js /v2.html; flow partslist-stock-v3 ux43.js /v3.html; flow piece-dwg-v1 ux44.js; flow piece-dwg-v2 ux44.js /v2.html; flow piece-dwg-v3 ux44.js /v3.html; flow seismic-pick-v1 ux45.js; flow seismic-pick-v2 ux45.js /v2.html; flow seismic-pick-v3 ux45.js /v3.html; flow joint-prep-v1 ux46.js; flow joint-prep-v2 ux46.js /v2.html; flow joint-prep-v3 ux46.js /v3.html; flow work-inst-v1 ux47.js; flow work-inst-v2 ux47.js /v2.html; flow work-inst-v3 ux47.js /v3.html; flow work-inst-review-v1 ux48.js; flow work-inst-review-v2 ux48.js /v2.html; flow work-inst-review-v3 ux48.js /v3.html; flow review-all-ui-v1 ux49.js; flow review-all-ui-v2 ux49.js /v2.html; flow review-all-ui-v3 ux49.js /v3.html; flow review-all-roles-v1 ux50.js; flow review-all-roles-v2 ux50.js /v2.html; flow review-all-roles-v3 ux50.js /v3.html; flow review-all-calc ux51.js; flow review-all-io ux52.js; flow review-all-ops-v1 ux53.js; flow review-all-ops-v2 ux53.js /v2.html; flow review-all-ops-v3 ux53.js /v3.html; flow tour-fixes-v1 ux54.js; flow tour-fixes-v2 ux54.js /v2.html; flow tour-fixes-v3 ux54.js /v3.html; flow tour-pumpfix-v1 ux55.js; flow tour-pumpfix-v2 ux55.js /v2.html; flow tour-pumpfix-v3 ux55.js /v3.html; flow weld-note-v1 ux56.js; flow weld-note-v2 ux56.js /v2.html; flow weld-note-v3 ux56.js /v3.html; flow frame-v1 ux57.js; flow frame-v2 ux57.js /v2.html; flow frame-v3 ux57.js /v3.html; flow look-v1 ux58.js; flow look-v2 ux58.js /v2.html; flow look-v3 ux58.js /v3.html; flow modules modcheck.js; flow v2 v2check.js /v2.html
flow review-data ux59.js; flow solid-check ux61.js; flow review-ui-v1 ux60.js; flow review-ui-v2 ux60.js /v2.html; flow review-ui-v3 ux60.js /v3.html
flows
if [ -n "$ONLY" ]; then [ "$fail" -eq 0 ] && echo "選んだ分はすべて OK" || echo "NG があります"; exit "$fail"; fi
echo "== 旧版（11/26 の内容のまま残すファイル）"; if (cd dist && sha256sum -c --quiet FROZEN.sha256) > "$OUT/frozen.log" 2>&1; then row frozen OK "$(wc -l < dist/FROZEN.sha256) ファイルとも当時のまま"; else fail=1; row frozen NG "→ $OUT/frozen.log"; fi
echo "== サーバー版"; log="$OUT/server.log"; timeout 120 node dev/server-check.mjs > "$log" 2>&1; if grep -q SERVER_OK "$log"; then row server OK "一致 $(grep -c '"ok":true' "$log") 項目"; else fail=1; row server NG "→ $log"; fi
echo "== 外部ツールでの検証（IfcOpenShell・dstv）"
if [ -n "$ANGLEX_PY" ]; then log="$OUT/external.log"; timeout 900 node dev/verify-external.mjs > "$log" 2>&1
  ve=$(grep -o '"validation_errors":[0-9]*' "$log" | grep -c -v ':0$'); mm=$(grep -o '"mismatches":[0-9]*' "$log" | grep -c -v ':0$'); gf=$(grep -o '"geometry_failed":[0-9]*' "$log" | grep -c -v ':0$')
  if [ "$ve" -gt 0 ] || [ "$mm" -gt 0 ] || [ "$gf" -gt 0 ] || ! grep -q NC_ALT "$log" || ! grep -q IFC2X3_COMPARE "$log" || grep -q CHECK_FAILED "$log"; then fail=1; row external NG "→ $log"; else row external OK "IFC4・IFC2x3 ともスキーマ違反 0・形状生成の失敗 0、NC 不一致 0"; fi
else row external "--" "ANGLEX_PY が未設定のため省略"; fi
echo "== オフライン版（外部通信を遮断）"
for f in dist/ANGLEX_v1.1_offline.html dist/ANGLEX_v2.1_offline.html dist/ANGLEX_demo_offline.html; do n=$(basename "$f" .html); log="$OUT/$n.log"; if [ ! -f "$f" ]; then row "$n" "--" "ファイルなし"; continue; fi
  timeout 600 node dev/offline-formats.mjs "$f" > "$log" 2>&1; if grep -q FAILED "$log" || ! grep -q 'BLOCKED \[\]' "$log"; then fail=1; row "$n" NG "→ $log"; else row "$n" OK "全ステップ成功・外部通信 0 件"; fi; done
if [ -f dist/ANGLEX_demo_offline.html ]; then log="$OUT/demo-walk.log"; timeout 600 node dev/offline-demo.mjs dist/ANGLEX_demo_offline.html > "$log" 2>&1; if grep -q DEMO_OK "$log" && grep -q 'BLOCKED \[\]' "$log" && ! grep -q pageerror "$log"; then row demo-walk OK "サインイン → 進め方 → 部材えらび → 3D に置く。既定の画質で外部通信 0 件"; else fail=1; row demo-walk NG "→ $log"; fi; fi
[ "$fail" -eq 0 ] && echo "すべて OK" || echo "NG があります"; exit "$fail"
