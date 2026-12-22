#!/usr/bin/env python3
"""index.html に埋め込まれたIFC図面(plans)の位置ずれ補正。
旧来の自動フィットは図面が実際の建物から約90mずれていたため、PLATEAUの建物外形と重なるよう求め直した変換
(回転315.486°・移動 17.30, 10.87 m)を適用する。人流・ヒート・周辺建物の座標は正しいので変更しない。
使い方: python3 fix_ifc_alignment.py ../index.html   (適用済みなら何もしない)"""
import sys, json, math, re
p = sys.argv[1]; s = open(p, encoding='utf-8').read()
i = s.index('window.__HIC=') + len('window.__HIC='); d, n = json.JSONDecoder().raw_decode(s[i:])
if d.get('plansAligned'): sys.exit('適用済み')
f = d['fit']; th = math.radians(f['theta']); C, S = math.cos(th), math.sin(th)
a = math.radians(315.48621274); ca, sa = math.cos(a), math.sin(a)
KX = f['mlon'] / 90675.73; KY = f['mlat'] / 110951.35      # 旧座標の縮尺 / 真の縮尺(1度あたりm)
def tf(q):
    x, y = q[0] - 20, q[1] + 25
    e, n_ = ca * x - sa * y + 20 + 17.30248227, sa * x + ca * y - 25 + 10.87407743   # ENU
    e *= KX; n_ *= KY
    return [round(C * e - S * n_ + f['dx'], 2), round(S * e + C * n_ + f['dy'], 2)]
for b in d['plans'].values():
    for st in b['storeys'].values():
        for k in ('slab', 'wall', 'glass', 'stair'):
            if k in st: st[k] = [[tf(q) for q in r] for r in st[k]]
d['plansAligned'] = True
open(p, 'w', encoding='utf-8').write(s[:i] + json.dumps(d, ensure_ascii=False, separators=(',', ':')) + s[i + n:]); print('補正しました')
