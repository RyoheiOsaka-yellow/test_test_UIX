#!/usr/bin/env python3
"""サイトで使う文字だけを抜き出したフォントを assets/font/ に作る。

    pip install fonttools brotli
    npm pack @expo-google-fonts/noto-sans-jp && tar xzf expo-google-fonts-noto-sans-jp-*.tgz   # 元の TTF
    npm pack @expo-google-fonts/raleway      && ...
    （D-DIN は https://fonts.cdnfonts.com/css/d-din の D-DIN.woff / D-DIN-Bold.woff）
    python3 build-fonts.py <元フォントを置いたフォルダ>

・すべて SIL Open Font License。D-DIN は予約名つきなので、間引いた版は別名（YL DIN）で配る
・文字は yellow_spacex_v8.html / cases*.json / news.json / faq.json / 404.html から集める。
  文章を直して新しい漢字が出たら作り直す（作り直さなくても、足りない字は端末の日本語フォントで出る）。
  足りない字があると build-static.js が知らせる"""
import sys, re, json, glob, os
from fontTools import subset
from fontTools.ttLib import TTFont
R = os.path.dirname(os.path.abspath(__file__)) + '/'
SRC, OUT = sys.argv[1].rstrip('/') + '/', R + 'assets/font/'
os.makedirs(OUT, exist_ok=True)
find = lambda n: next(iter(glob.glob(SRC + '**/' + n, recursive=True)))
text = ''
h = open(R + 'yellow_spacex_v8.html', encoding='utf-8').read()
h = re.sub(r'<script type="application/gzip"[\s\S]*?</script>', '', h); h = re.sub(r'[A-Za-z0-9+/=]{200,}', '', h)
h = re.sub(r'/\*[\s\S]*?\*/|<!--[\s\S]*?-->|^\s*//.*$', '', h, flags=re.M)      # 注釈の漢字は数えない
text += h
for f in ['cases.json', 'cases.en.json', 'news.json', 'faq.json', '404.html']:
    text += open(R + f, encoding='utf-8').read()
used = {ord(c) for c in text if ord(c) >= 0x20}
kana = set(range(0x3001, 0x3003)) | set(range(0x300C, 0x3012)) | set(range(0x3041, 0x3097)) | set(range(0x30A1, 0x30FD)) | {0xFF01, 0xFF08, 0xFF09, 0xFF0F, 0xFF1A, 0xFF1F, 0xFF5E, 0x301C}
latin = {c for c in range(0x20, 0x7F)} | {c for c in used if c < 0x3000}
jp = {c for c in used if c >= 0x3000} | kana
def cut(src, out, cps, rename=None, hint=False):
    o = subset.Options(); o.flavor = 'woff2'; o.layout_features = ['kern', 'liga', 'palt', 'locl', 'ccmp', 'mark']; o.hinting = hint; o.desubroutinize = True; o.name_IDs = [0, 1, 2, 4, 6, 13, 14]; o.notdef_outline = True
    f = subset.load_font(src, o); s = subset.Subsetter(o); s.populate(unicodes=cps); s.subset(f)
    if rename:
        for n in f['name'].names:
            if n.nameID in (1, 4, 6): n.string = rename.replace(' ', '') if n.nameID == 6 else rename
    subset.save_font(f, OUT + out, o); have = set(f.getBestCmap()); print('%-24s %4d字 %6.1fKB' % (out, len(have), os.path.getsize(OUT + out) / 1024)); return have
cut(find('D-DIN.woff'), 'yl-din-400.woff2', latin, 'YL DIN', True); cut(find('D-DIN-Bold.woff'), 'yl-din-700.woff2', latin, 'YL DIN', True)
cut(find('Raleway_300Light.ttf'), 'raleway-300-logo.woff2', {ord(c) for c in 'YELOW '})
# 日本語は Light(300) と Bold(700) を両端にした可変フォント1本にする（4つの太さを別々に持つと 490KB、1本なら半分以下）。
# Noto Sans JP の太さは2つの元データの直線補間なので、400 / 500 も本来の形と一致する
from fontTools.designspaceLib import DesignSpaceDocument, SourceDescriptor, AxisDescriptor
from fontTools import varLib
import tempfile
def var(out, cps):
    tmp = tempfile.mkdtemp() + '/'
    doc = DesignSpaceDocument(); ax = AxisDescriptor(); ax.name = 'Weight'; ax.tag = 'wght'; ax.minimum, ax.default, ax.maximum = 300, 300, 700; doc.addAxis(ax)
    for w, n in [(300, '300Light'), (700, '700Bold')]:
        o = subset.Options(); o.hinting = False; o.notdef_outline = True; o.glyph_names = True; o.name_IDs = [1, 2, 4, 6, 13, 14]
        o.layout_features = ['palt', 'kern', 'halt', 'chws']   # 文字詰め（サイトの CSS が palt を使う）と、約物が続くときの詰め
        f = subset.load_font(find('NotoSansJP_%s.ttf' % n), o); g = subset.Subsetter(o); g.populate(unicodes=cps); g.subset(f)
        if w == 300 and 'GPOS' in f: f.save(tmp + 'gpos.ttf')   # 詰めの表は太さで構造が違い統合できないので、Light のものを全体に使う（幅の差は 0.3% 未満）
        for t in ('GPOS', 'GSUB', 'GDEF', 'BASE', 'vhea', 'vmtx', 'VORG', 'STAT', 'DSIG'):
            if t in f: del f[t]
        f.save(tmp + '%d.ttf' % w); d = SourceDescriptor(); d.path = tmp + '%d.ttf' % w; d.location = {'Weight': w}; d.familyName = 'Noto Sans JP'; d.styleName = n; doc.addSource(d)
    vf, _, _ = varLib.build(doc)
    if os.path.exists(tmp + 'gpos.ttf'): g = TTFont(tmp + 'gpos.ttf'); g['GPOS'].ensureDecompiled(True); assert g.getGlyphOrder() == vf.getGlyphOrder(); vf['GPOS'] = g['GPOS']
    have = set(vf.getBestCmap()); vf.flavor = 'woff2'; vf.save(OUT + out)
    print('%-24s %4d字 %6.1fKB' % (out, len(have), os.path.getsize(OUT + out) / 1024)); return have
have = var('noto-jp-var.woff2', jp)
# D-DIN に無い記号（→ ↗ など）。英語のページでも使うので、日本語とは別の小さなファイルにする
din = set(TTFont(find('D-DIN.woff')).getBestCmap())
var('noto-sym-var.woff2', {c for c in latin if c not in din})
json.dump({'jp': ''.join(chr(c) for c in sorted(have))}, open(OUT + 'chars.json', 'w', encoding='utf-8'), ensure_ascii=False)
