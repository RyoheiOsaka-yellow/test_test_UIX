#!/usr/bin/env python3
"""src/ を1枚のHTMLにまとめる。版ごとに index.html（エコ・テック様向け）と generic/index.html（汎用版）を作る。research/*.json（公式出典の調査結果）があれば法令・条例レジストリに埋め込む。
使い方: python3 build.py"""
import json, pathlib, re

root = pathlib.Path(__file__).resolve().parent
src = root / 'src'
reg = root / 'registry'


def load(name):
    p = reg / name
    return json.loads(p.read_text(encoding='utf-8')) if p.exists() else None


# 版（edition）：同じ画面・計算のコードから、顧客ごとの版と汎用版を作る。
#   eco     … エコ・テック様向け。既往報告書から作ったサンプルと、既往報告書での対象物質の選定実績を含む。
#   generic … 汎用版（他社向けのデモ・提案用）。顧客固有の内容を含まない。サンプルは架空の案件。
EDITIONS = {
    'eco': {'out': 'index.html', 'files': ['edition.eco.js', 'data.js', 'samples.js']},
    'generic': {'out': 'generic/index.html', 'files': ['edition.generic.js', 'data.js']},
}
COMMON = ['engine.js', 'gw.js', 'report.js', 'ai.js', 'demo.js']
# 汎用版に入ってはいけない語（顧客名、既往報告書の案件名・人名・連絡先など）。1つでも入っていれば、ビルドを失敗させる。
DENY = ['エコ・テック', 'エコテック', 'eco-tec', 'Eco-Tec', 'ECO-TEC', '2016-3-1006', '5781-5433', '南大井', '菅原町', '品川グランド',
        '金町六丁目', '貝塚一丁目', '駒川一丁目', '西原二丁目', '赤川一丁目', '月島二丁目', '多摩川二丁目', '1702番', '3番9', '108番1', '和田1547', '中島モーター', '中嶋', '二葉', '水代', '村田医院', 'ジオプランニング', '仁宇', '沢井',
        's-kanamachi', 's-kawasaki', 's-komagawa', 's-nishihara', '既往報告書の「', '既往報告書は、']
OWN = re.compile(r'エコ・テック|既往報告書|地歴調査報告書（|報告書 2\.|報告書で引用|の引用と一致')


def scrub(o):
    """汎用版：レジストリの注記から、特定の会社の既往報告書に触れた文だけを取り除く（公式出典の内容は残す）"""
    if isinstance(o, dict):
        return {k: scrub(v) for k, v in o.items()}
    if isinstance(o, list):
        return [x for x in (scrub(v) for v in o) if x != '']
    if isinstance(o, str) and OWN.search(o):
        keep = [s for s in re.split(r'(?<=。)', o) if s and not OWN.search(s)]
        return ''.join(keep).strip()
    return o


def registry_js(edition, with_zones=False):
    gen = edition == 'generic'
    out = []
    laws = load('laws.json')
    if laws:
        out.append('LAWS=' + json.dumps(scrub(laws) if gen else laws, ensure_ascii=False) + ';')
    ords = load('ordinances.json')
    if ords:
        out.append('ORD=' + json.dumps(scrub(ords) if gen else ords, ensure_ascii=False) + ';')
    zones = load('zones.json') if with_zones else None
    if zones:
        out.append('ZONES=' + json.dumps(zones, ensure_ascii=False, separators=(',', ':')) + ';')
    ind = load('industry.json')
    if ind and gen:      # 汎用版：特定の会社の選定実績（src.type = eco）は入れない
        ind = scrub([a for a in ind if (a.get('src') or {}).get('type') != 'eco'])
    if ind:
        out.append('(function(){const add=' + json.dumps(ind, ensure_ascii=False) +
                   ';add.forEach(a=>{const i=INDBY[a.id];if(i)Object.keys(a).forEach(k=>{if(k!=="id"&&a[k]!=null)i[k]=a[k];});});})();')
    return '\n'.join(out)


def build(edition, name=None, with_zones=False):
    ed = EDITIONS[edition]
    name = name or ed['out']
    js = '\n'.join((src / f).read_text(encoding='utf-8') for f in ed['files'] + COMMON)
    js += '\n/* ── registry（公式出典の調査結果） ── */\n' + registry_js(edition, with_zones) + '\n'
    js += (src / 'ui.js').read_text(encoding='utf-8')
    html = (src / 'index.tpl.html').read_text(encoding='utf-8')
    html = html.replace('/*{{CSS}}*/', (src / 'styles.css').read_text(encoding='utf-8')).replace('/*{{JS}}*/', js)
    if edition == 'generic':
        hit = [w for w in DENY if w in html]
        if hit:
            raise SystemExit('汎用版に顧客固有の語が入っています（ビルド中止）: ' + '、'.join(hit))
    (root / name).parent.mkdir(parents=True, exist_ok=True)
    (root / name).write_text(html, encoding='utf-8')
    print('built', name, len(html), 'bytes')


# index.html には、指定区域の公表台帳の写し（registry/zones.json）を入れない（自治体サイトの利用条件のため、リポジトリに含めない）。
# 手元に zones.json があるときは、台帳を埋め込んだ index.local.html / generic/index.local.html を別に作る（.gitignore 済み）。
for _ed in EDITIONS:
    build(_ed)
    if (reg / 'zones.json').exists():
        build(_ed, EDITIONS[_ed]['out'].replace('index.html', 'index.local.html'), True)


def patch_screening():
    """以前の試作（screening.html）の条例表も、公式出典で確認したレジストリに差し替える。"""
    f = root / 'screening.html'
    ords = load('ordinances.json')
    if not f.exists() or not ords:
        return
    out = []
    for o in ords:
        rules = [{'art': r['art'], 'trigger': 'ledger' if r['trigger'] == 'zone' else r['trigger'], 'th': r.get('threshold'),
                  'title': (f"{int(r['threshold']):,}m²以上の" if r['trigger'] == 'area' and r.get('threshold') else '') + (r.get('heading') or ''),
                  'duty': r.get('duty') or r.get('summary') or '', 'conf': 'high' if r.get('verified') and r.get('url') else 'low'}
                 for r in o['rules'] if r.get('judge')]
        out.append({'pref': o['pref'], **({'city': o['city']} if o.get('city') else {}), 'name': o['name'], 'desk': o.get('desk') or '', 'rules': rules})
    t = f.read_text(encoding='utf-8')
    a, b = t.index('let ORD=['), t.index('const CONF_LABEL=')
    t = t[:a] + 'let ORD=' + json.dumps(out, ensure_ascii=False) + ';\n' + t[b:]
    t = t.replace("function ordFor(pref,city){return ORD.filter(o=>o.pref===pref&&(!o.city||(city&&city.startsWith(o.city))));}",
                  "function ordFor(pref,city){return ORD.filter(o=>o.pref===pref&&(!o.city||(city&&city.indexOf(o.city)>=0)));}")
    f.write_text(t, encoding='utf-8')
    print('patched screening.html ORD', len(out))


patch_screening()
