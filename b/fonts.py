#!/usr/bin/env python3
"""B案の書体（Zen Kaku Gothic New、SIL OFL）を、使う字だけに絞って assets/font/ に作る
   npm pack @expo-google-fonts/zen-kaku-gothic-new && tar xzf …   →   python3 b/fonts.py <展開したフォルダ>"""
import sys, glob, os, re
from fontTools import subset
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))) + '/'
t = ''.join(open(R + f, encoding='utf-8').read() for f in ['cases.json', 'cases.en.json', 'news.json', 'faq.json', 'b/build.js', 'b/scene.js'])
h = open(R + 'yellow_spacex_v8.html', encoding='utf-8').read(); h = re.sub(r'[A-Za-z0-9+/=]{200,}', '', h); t += re.sub(r'/\*[\s\S]*?\*/|<!--[\s\S]*?-->|^\s*//.*$', '', h, flags=re.M)
u = {ord(c) for c in t if ord(c) >= 0x20} | set(range(0x20, 0x7F)) | set(range(0x3041, 0x3097)) | set(range(0x30A1, 0x30FD))
for w, n in [('500', '500Medium'), ('900', '900Black')]:
    o = subset.Options(); o.flavor = 'woff2'; o.layout_features = ['palt', 'kern', 'halt', 'chws']; o.hinting = False; o.notdef_outline = True
    f = subset.load_font(glob.glob(sys.argv[1] + '/**/*_%s.ttf' % n, recursive=True)[0], o); s = subset.Subsetter(o); s.populate(unicodes=u); s.subset(f)
    p = R + 'assets/font/b-zen-%s.woff2' % w; subset.save_font(f, p, o); print(p[len(R):], len(f.getBestCmap()), '字', os.path.getsize(p) // 1024, 'KB')
