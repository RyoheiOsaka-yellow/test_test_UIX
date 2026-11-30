"""台帳xlsxの「写真確認一覧」T〜Y列(AI診断・5分類)を整え、判定結果を書き込む。
usage: python3 write_ledger.py <台帳.xlsx> <out.xlsx> [判定結果フォルダ]
判定結果フォルダ省略時は列だけ整えた空欄のシートを出力する。写真・他シート・書式は元のまま。
結果ファイルは 1行 = No|fade|crack|lift|joint|jointcut|status|note
"""
import sys, zipfile, re, glob, os
from xml.sax.saxutils import escape

SRC, OUT = sys.argv[1:3]
RES = sys.argv[3] if len(sys.argv) > 3 else None
SHEET = 'xl/worksheets/sheet4.xml'   # 写真確認一覧
COLS = 'UVWXY'                       # 退色・変色 / ヒビ・ひび・割れ / 浮き・反り・膨れ / 目地劣化 / 目地切れ・変形
MARK = '●'

res = {}
if RES:
    for f in sorted(glob.glob(os.path.join(RES, '*.txt'))):
        for line in open(f, encoding='utf-8'):
            p = line.rstrip('\n').split('|')
            if len(p) < 7 or not p[0].strip().isdigit(): continue
            res[int(p[0])] = ([v.strip() == '1' for v in p[1:6]], p[6].strip(), '|'.join(p[7:]).strip())

zin = zipfile.ZipFile(SRC)
styles = zin.read('xl/styles.xml').decode('utf-8')
m = re.search(r'<cellXfs count="(\d+)">', styles); n = int(m.group(1))
S_TEXT, S_MARK = n, n + 1
new_xf = ('<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>'
          '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>')
i = styles.index('</cellXfs>')
styles = styles[:i] + new_xf + styles[i:]
styles = styles.replace(m.group(0), f'<cellXfs count="{n + 2}">', 1)

x = zin.read(SHEET).decode('utf-8')
def row_sub(mo):
    head, r, body = mo.group(1), int(mo.group(2)), mo.group(3)
    if r == 1: return mo.group(0)
    assert not re.search(r'<c r="[S-Y]\d+"', body), r
    no = int(re.search(rf'<c r="A{r}"[^>]*><v>(\d+)</v>', body).group(1))
    marks, status, note = res.get(no, ([False] * 5, '', ''))
    text = status + ('：' + note if note else '')
    cells = (f'<c r="T{r}" s="{S_TEXT}" t="inlineStr"><is><t>{escape(text)}</t></is></c>' if text else f'<c r="T{r}" s="{S_TEXT}"/>')
    for c, on in zip(COLS, marks):
        cells += f'<c r="{c}{r}" s="{S_MARK}" t="inlineStr"><is><t>{MARK}</t></is></c>' if on else f'<c r="{c}{r}" s="{S_MARK}"/>'
    head = re.sub(r'spans="1:\d+"', 'spans="1:25"', head)
    return head + body + cells + '</row>'
x, k = re.subn(r'(<row r="(\d+)"[^>]*>)(.*?)</row>', row_sub, x, flags=re.S)
x = x.replace('</cols>', '<col min="19" max="19" width="3" customWidth="1"/><col min="20" max="20" width="38" customWidth="1"/><col min="21" max="25" width="15.5" customWidth="1"/></cols>', 1)
x = x.replace('<autoFilter ref="A1:R1930"', '<autoFilter ref="A1:Y1930"', 1)
wbx = zin.read('xl/workbook.xml').decode('utf-8').replace('写真確認一覧!$A$1:$R$1930', '写真確認一覧!$A$1:$Y$1930')

with zipfile.ZipFile(OUT, 'w') as zout:
    for info in zin.infolist():
        data = {'xl/styles.xml': styles, SHEET: x, 'xl/workbook.xml': wbx}.get(info.filename)
        data = data.encode('utf-8') if data is not None else zin.read(info.filename)
        zout.writestr(info, data, compress_type=info.compress_type, compresslevel=6)
print(OUT, 'rows', k - 1, 'results', len(res), 'missing', k - 1 - len(res) if RES else '-')
