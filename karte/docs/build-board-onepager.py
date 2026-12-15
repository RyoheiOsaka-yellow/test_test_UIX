from pptx import Presentation
from pptx.util import Mm, Pt
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.oxml.ns import qn
import copy, sys
IMG='/home/user/test_test_UIX/karte/docs/board-img/'
NAVY=RGBColor(0x1b,0x25,0x40); GOLD=RGBColor(0xb0,0x8d,0x57); FILL=RGBColor(0xee,0xf0,0xf4); INK=RGBColor(0x1c,0x1c,0x1c); MUTED=RGBColor(0x55,0x55,0x55); WHITE=RGBColor(255,255,255); LINE=RGBColor(0x8a,0x8a,0x8a)
FONT='Yu Gothic'; SERIF='Yu Mincho'
prs=Presentation(); prs.slide_width=Mm(420); prs.slide_height=Mm(297)
s=prs.slides.add_slide(prs.slide_layouts[6])
def setfont(run,size,bold=False,color=INK,font=FONT):
    f=run.font; f.size=Pt(size); f.bold=bold; f.color.rgb=color; f.name=font
    rPr=run._r.get_or_add_rPr()
    for tag in ('a:ea','a:cs'):
        el=rPr.find(qn(tag))
        if el is None:
            el=rPr.makeelement(qn(tag),{}); rPr.append(el)
        el.set('typeface',font)
def noshadow(sh):
    spPr=sh._element.spPr
    st=sh._element.find(qn('p:style'))
    if st is not None: sh._element.remove(st)

def noshadow(sh):
    spPr=sh._element.spPr
    st=sh._element.find(qn('p:style'))
    if st is not None: sh._element.remove(st)

def rect(x,y,w,h,fill=None,line=None,lw=0.75,dash=False,shape=MSO_SHAPE.RECTANGLE):
    sh=s.shapes.add_shape(shape,Mm(x),Mm(y),Mm(w),Mm(h)); noshadow(sh)
    if fill is None: sh.fill.background()
    else: sh.fill.solid(); sh.fill.fore_color.rgb=fill
    if line is None: sh.line.fill.background()
    else:
        sh.line.color.rgb=line; sh.line.width=Pt(lw)
        if dash:
            from pptx.enum.dml import MSO_LINE
            sh.line.dash_style=MSO_LINE.DASH
    return sh
def text(x,y,w,h,paras,size=10.5,color=INK,anchor=MSO_ANCHOR.TOP,align=PP_ALIGN.LEFT,sp=1.18,inset=(0,0,0,0),font=FONT,box=None):
    """paras: list of items; item = str | list of (text,bold[,color]) runs | dict(runs=..., size=..., after=...)"""
    tb=box or s.shapes.add_textbox(Mm(x),Mm(y),Mm(w),Mm(h)); tf=tb.text_frame; tf.word_wrap=True; tf.vertical_anchor=anchor
    tf.margin_left,tf.margin_top,tf.margin_right,tf.margin_bottom=[Mm(v) for v in inset]
    first=True
    for it in paras:
        p=tf.paragraphs[0] if first else tf.add_paragraph(); first=False
        d=it if isinstance(it,dict) else {'runs':it}
        runs=d['runs']; runs=[(runs,False)] if isinstance(runs,str) else runs
        p.alignment=d.get('align',align); p.line_spacing=d.get('sp',sp); p.space_after=Pt(d.get('after',2))
        for r in runs:
            run=p.add_run(); run.text=r[0]; setfont(run,d.get('size',size),r[1],r[2] if len(r)>2 else d.get('color',color),d.get('font',font))
    return tb
def heading(x,y,w,label,dark=False):
    rect(x,y,w,6.4,fill=NAVY if dark else FILL)
    rect(x,y,1.4,6.4,fill=GOLD if dark else NAVY)
    text(x+3,y,w-3,6.4,[[(label,True,WHITE if dark else INK)]],size=12,anchor=MSO_ANCHOR.MIDDLE)
def bullets(x,y,w,h,items,size=10.5,numbered=False):
    paras=[]
    for i,it in enumerate(items):
        mark=f'{i+1}. ' if numbered else '・'
        runs=[(mark,numbered)]+([(it,False)] if isinstance(it,str) else list(it))
        paras.append({'runs':runs,'after':3})
    tb=text(x,y,w,h,paras,size=size)
    for p in tb.text_frame.paragraphs:
        pPr=p._p.get_or_add_pPr(); pPr.set('marL',str(Mm(4.2))); pPr.set('indent',str(-Mm(4.2)))
    return tb

# ---- header
rect(0,0,420,30,fill=NAVY); rect(0,30,420,1.6,fill=GOLD)
text(11,4.5,280,6,[[('役員説明資料',False,RGBColor(0xcf,0xd6,0xe6))]],size=10)
text(11,10,300,19,[[('修繕データの一元化・可視化 「AAA」プロトタイプのご説明',True,WHITE)]],size=24,font=SERIF,anchor=MSO_ANCHOR.MIDDLE)
tbl=s.shapes.add_table(2,2,Mm(337),Mm(8),Mm(72),Mm(14)).table
tbl.columns[0].width=Mm(22); tbl.columns[1].width=Mm(50)
for r,(a,b) in enumerate([('説明日','2026年12月　日'),('説明者','(部署名)　榊原 部長')]):
    for c,v in enumerate((a,b)):
        cell=tbl.cell(r,c); cell.fill.solid(); cell.fill.fore_color.rgb=RGBColor(0x2c,0x38,0x5c) if c==0 else NAVY
        cell.margin_left=Mm(2); cell.margin_top=Mm(.6); cell.margin_bottom=Mm(.6); cell.vertical_anchor=MSO_ANCHOR.MIDDLE
        tf=cell.text_frame; run=tf.paragraphs[0].add_run(); run.text=v; setfont(run,9.5,False,WHITE)
    tbl.rows[r].height=Mm(7)
# ---- lead
rect(11,35.5,398,14,fill=FILL); rect(11,35.5,1.6,14,fill=GOLD)
text(15.5,35.5,392,14,[[('オーナー様の建物に関する点検・修繕の情報を一元化・可視化し、「いつ・どこを・いくらで修繕すべきか」を根拠とともにお示しする仕組みを試作しました。そのねらいと画面、今後の進め方をご説明します。',True)]],size=12.5,anchor=MSO_ANCHOR.MIDDLE,sp=1.25)

LX,LW=11,118
def table(x,y,w,colw,rows,rowh):
    t=s.shapes.add_table(len(rows),len(colw),Mm(x),Mm(y),Mm(w),Mm(6+sum(rowh))).table
    for c,wd in enumerate(colw): t.columns[c].width=Mm(wd)
    for r,row in enumerate(rows):
        t.rows[r].height=Mm(6 if r==0 else rowh[r-1])
        for c,v in enumerate(row):
            cell=t.cell(r,c); cell.fill.solid(); cell.fill.fore_color.rgb=FILL if r==0 else (RGBColor(0xfa,0xfa,0xfa) if c==0 else WHITE)
            cell.margin_left=Mm(1.6); cell.margin_right=Mm(1.2); cell.margin_top=Mm(.5); cell.margin_bottom=Mm(.5); cell.vertical_anchor=MSO_ANCHOR.MIDDLE
            p=cell.text_frame.paragraphs[0]; p.line_spacing=1.1; run=p.add_run(); run.text=v; setfont(run,9.5,r==0 or c==0)
            tcPr=cell._tc.get_or_add_tcPr()
            for side in ('a:lnL','a:lnR','a:lnT','a:lnB'):
                ln=tcPr.makeelement(qn(side),{'w':'6350'}); sf=ln.makeelement(qn('a:solidFill'),{}); clr=sf.makeelement(qn('a:srgbClr'),{'val':'8A8A8A'}); sf.append(clr); ln.append(sf); tcPr.append(ln)

# 1
heading(LX,53,LW,'1. 背景と課題')
bullets(LX,60.5,LW,40,[
 '点検結果、指摘、見積、修繕履歴、オーナー様とのやり取りの記録が複数の場所に分かれており、全体を見渡しにくい。',
 '修繕が必要な時期の把握と、オーナー様への説明準備に手間がかかり、提案が後手に回りやすい。',
 '計画的な修繕を実施している賃貸オーナーは約4割にとどまる(※1)。一方、建設資材価格は5年で約39%上昇しており(※2)、修繕の先送りは費用増につながりやすい。'])
text(LX,101.5,LW,5,[[('※1 国土交通省 賃貸住宅の計画修繕に関する資料　※2 日本建設業連合会 公表資料',False,MUTED)]],size=7.5)
# 2
heading(LX,108,LW,'2. 「AAA」のねらい')
bullets(LX,115.5,LW,24,[
 [('一元化',True),('　記録を物件ごとに一つにまとめる',False)],
 [('可視化',True),('　建物の状態と修繕の時期・箇所・費用を見える形に',False)],
 [('共有',True),('　同じ情報と根拠をもとにオーナー様へご説明',False)]],numbered=True)
# 3
heading(LX,142,LW,'3. 可視化する内容')
table(LX,149.5,LW,(32,86),[('対象','見える内容'),
 ('建物の状態','5項目の評価と総合評価、類似物件との比較'),
 ('要修繕箇所','配置図上の位置、写真、推奨時期、概算費用'),
 ('将来の費用','修繕を先送りした場合の費用の見通し'),
 ('対応の進み具合','提案・承認・工事の段階と、止まっている案件'),
 ('点検・審査の予定','アフターサービス点検・継続審査・定期点検の期限')],[8.5,8.5,8.5,8.5,8.5])
# 4
heading(LX,206,LW,'4. 期待する効果(仮説。実証で検証)')
table(LX,213.5,LW,(20,54,44),[('観点','期待する効果','実証で測るもの'),('業務効率','説明資料の準備時間の短縮','準備時間の前後比較'),('提案力','修繕の必要性・時期が伝わりやすくなる','オーナー様・担当者への聞き取り'),('管理','止まっている案件、期限の見落とし防止','停滞件数、期限超過件数'),('継続性','データを無理なく入れ続けられる','現地での入力時間')],[8.5,11.5,11.5,8.5])

# ---- right
RX=135; RW=274
heading(RX,53,RW,'5. プロトタイプの画面(表示データはすべて架空)')
def fig(x,y,w,h,img,no,title,cap,cw=None):
    pic=s.shapes.add_picture(IMG+img,Mm(x),Mm(y),Mm(w),Mm(h)); pic.line.color.rgb=RGBColor(0xc9,0xd0,0xdc); pic.line.width=Pt(.5)
    return pic
def caption(x,y,w,no,title,cap,h=14):
    c=s.shapes.add_shape(MSO_SHAPE.OVAL,Mm(x),Mm(y+.4),Mm(5.2),Mm(5.2)); c.fill.solid(); c.fill.fore_color.rgb=NAVY; c.line.fill.background(); noshadow(c)
    text(0,0,0,0,[[(str(no),True,WHITE)]],size=9,anchor=MSO_ANCHOR.MIDDLE,align=PP_ALIGN.CENTER,box=c)
    text(x+6.6,y,w-6.6,h,[{'runs':[(title,True)],'size':10.5,'after':1},{'runs':[(cap,False,MUTED)],'size':9.3,'sp':1.12}])
IW=109; IH=IW*800/1280
x1=RX; x2=RX+IW+5; x3=RX+2*IW+10; pw=RX+RW-x3; ph=pw*760/390
y1=62
fig(x1,y1,IW,IH,'dash-manager.jpg',1,'','')
caption(x1,y1+IH+1.2,IW,1,'ダッシュボード(社内向け)','対応が必要な案件、止まっている案件、点検・審査の期限を可視化。担当者向け・管理職向けを切り替え。')
fig(x2,y1,IW,IH,'explain.jpg',2,'','')
caption(x2,y1+IH+1.2,IW,2,'オーナー様への説明用画面','建物の状態、要修繕箇所、先送りした場合の費用、履歴の4点を可視化してご説明。社内メモは自動で非表示。')
y2=y1+IH+18
fig(x1,y2,IW,IH,'dash-staff.jpg',3,'','')
caption(x1,y2+IH+1.2,IW,3,'今日やること(担当者向け)','連絡・催促・見積依頼をその場で記録。アフターサービス点検、継続審査、建物定期点検の予定も一覧。')
rw=IH*210/297
fig(x2+(IW-rw)/2,y2,rw,IH,'report.jpg',4,'','')
caption(x2,y2+IH+1.2,IW,4,'お客様向けレポート(A4)','説明用画面と同じ内容を、お渡しできる報告書として出力。')
fig(x3,y1,pw,ph,'phone-explain.jpg',5,'','')
caption(x3,y1+ph+1.5,pw,5,'スマートフォン・iPad','現地やオーナー様宅でも同じ情報を表示。現地での指摘登録・写真撮影にも対応。',h=30)
# 6
fy=y2+IH+19.5
heading(RX,fy,RW,'6. 今後の進め方(案)')
steps=[('2026年12月','モック完成、データ定義の確定、実証の定義・計画',True),('2027年1〜2月','実証(一部物件の実データで、実際のオーナー様説明に使用)',False),('3月','評価、本開発に進むかの判断材料をご報告',False),('以降(判断後)','本開発。社内のMicrosoft環境での運用を想定',False)]
gap=5; bw=(RW-gap*3)/4
for i,(a,b,now) in enumerate(steps):
    bx=RX+i*(bw+gap); by=fy+8.5
    sh=rect(bx,by,bw,25,fill=NAVY if now else WHITE,line=NAVY if now else LINE,lw=.75,dash=not now)
    text(bx,by,bw,25,[{'runs':[(a,True,RGBColor(0xf3,0xd9,0xa4) if now else NAVY)],'size':10.5,'after':1},{'runs':[(b,False,WHITE if now else INK)],'size':10,'sp':1.15}],anchor=MSO_ANCHOR.MIDDLE,inset=(2.4,1,2,1))
    if i<3:
        ar=s.shapes.add_shape(MSO_SHAPE.CHEVRON,Mm(bx+bw+1.3),Mm(by+10.5),Mm(2.4),Mm(4)); ar.fill.solid(); ar.fill.fore_color.rgb=NAVY; ar.line.fill.background(); noshadow(ar)
# footer
ln=rect(11,283.5,398,.2,fill=RGBColor(0xc9,0xd0,0xdc))
text(11,284.5,340,6,[[('本資料の画面は試作段階のものであり、表示している物件名・人名・数値はすべて架空です。効果は仮説であり、実証で検証します。',False,MUTED)]],size=8)
text(369,284.5,40,6,[[('社外秘',False,MUTED)]],size=8,align=PP_ALIGN.RIGHT)
print('flow bottom',fy+8.5+19,'row2 caption bottom',y2+IH+15,'phone bottom',y1+ph)
prs.save(sys.argv[1])
