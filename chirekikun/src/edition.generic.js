/* ══════════ 版：汎用版（他社向けのデモ・提案用） ══════════
   特定の会社の報告書・社名・選定実績を含まない。サンプル案件はすべて架空で、人名・社名・地番は実在しない。
   所在は地図を出すために実在の町丁目を使っているが、記載した利用履歴は架空であり、実在の土地の履歴ではない。
   対象物質の自動選定は、環境省の公表資料で裏づけのある業種だけ（registry/industry.json）。 */
const EDITION={
 id:'generic',label:'汎用版',store:'chirekig.',
 org:{name:'株式会社サンプル環境調査',no:'0000-0-0000',addr:'東京都千代田区（デモ用の架空の所在地）',tel:'03-0000-0000'},
 sampleNote:'サンプル（架空の案件）',
 sampleHelp:'サンプルの2件は、デモ用の架空の案件です。人名・社名・地番は実在しません。所在は地図を表示するために実在の町丁目を使っていますが、記載した利用履歴は架空で、実在の土地の履歴ではありません。',
 words:{style:'一般的な地歴調査報告書の体裁',styleShort:'一般的な地歴調査報告書と同じ'},
 manual:{intro:'一般的な体裁の',samples:'デモ用の架空のサンプルが2件入っています（人名・社名・地番は実在しません）。',style:'体裁と章立ては、一般的な地歴調査報告書に沿っています'},
 demo:{sample:'g-mekki',purpose:'develop',changeArea:'2400',
  note:'めっき工場の跡地と聞いている。再開発にあたり、土壌汚染のおそれと、必要な届出を確認したい。',
  verdictCap:'めっき工場の履歴から「否定できない」と判定しました。'},
 ind:[],
};
const G_NATURAL='調査対象地及びその周辺では、自然由来又は公有水面埋立てに係る区域の指定は確認されなかった。対象地において、自然由来で汚染された地層や、埋立てに用いられた土砂に関する記録も確認されなかった。';
const SAMPLES=[
/* ───────── 架空①：めっき工場の跡地（横浜市・否定できない・2筆・開発） ───────── */
{id:'g-mekki',sample:true,needsFinalize:true,status:'review',updated:'2026-12-01',
 title:'神奈川県横浜市鶴見区駒岡四丁目地内（架空）',reportDate:'令和8年12月',period:'令和8年11月2日～令和8年11月20日',
 request:{purpose:'develop',note:'めっき工場の跡地と聞いている。再開発にあたり、土壌汚染のおそれと、必要な届出を確認したい。',formChange:true,changeArea:2400},
 site:{pref:'神奈川県',city:'横浜市鶴見区',town:'駒岡四丁目',jusho:'',chibanLabel:'神奈川県横浜市鶴見区駒岡四丁目 仮100番1 他',area:2400,areaNote:'公簿面積による推定',lat:35.535015,lng:139.657349,pinned:false,
  parcels:[{shozai:'横浜市鶴見区駒岡四丁目',chiban:'仮100番1',chimoku:'宅地',chiseki:1500,owner:'甲野不動産株式会社'},{shozai:'横浜市鶴見区駒岡四丁目',chiban:'仮100番2',chimoku:'宅地',chiseki:900,owner:'甲野不動産株式会社'}],
  geoText:'（サンプルの記載）調査対象地は、河川沿いの低地に位置する。地形分類は氾濫平野に区分され、表層の地質は沖積層の砂及びシルトからなると考えられる。',
  gwText:'（サンプルの記載）調査対象地の周辺は概ね平坦であり、地形からは地下水の流向を特定できない。周辺の河川の位置関係と、地下水位の測定結果から判断する必要がある。',
  gwDir:'',mapSrc:'地理院地図(電子国土web)'},
 gw:{soil:'sand',i:0.005,iText:'1/200'},
 regs:{suidaku:{v:'なし',src:'横浜市 みどり環境局 環境保全部 水・土壌環境課',date:'令和8年11月5日'},gesui:{v:'なし',src:'同上'},
  zoneSrc:'横浜市ホームページ（土壌汚染対策法に基づく区域の指定状況）',radius:'半径1.0km圏内',art6:'なし',art11jin:'なし',art11shizen:'なし',art11umetate:'なし',haiki:'なし',ord:[],natural:G_NATURAL},
 land:[
  {chiban:'横浜市鶴見区駒岡四丁目 仮100番 → 仮100番1',chimoku:'田 → 宅地',rows:[
   {date:'明治32年3月10日',cause:'―',holder:'甲野 太郎',chiseki:'2400㎡',chimoku:'田'},
   {date:'昭和12年6月1日',cause:'家督相続',holder:'甲野 次郎'},
   {date:'昭和34年4月20日',cause:'売買',holder:'丙山鍍金株式会社'},
   {date:'昭和35年2月15日',cause:'地目変更',holder:'同上',chimoku:'宅地'},
   {date:'昭和58年9月5日',cause:'仮100番→仮100番1、仮100番2に分筆',holder:'',chiseki:'1500.00㎡'},
   {date:'平成10年3月30日',cause:'売買',holder:'丁田運輸倉庫株式会社'},
   {date:'令和6年7月1日',cause:'売買',holder:'甲野不動産株式会社'}]},
  {chiban:'横浜市鶴見区駒岡四丁目 仮100番2',chimoku:'宅地',note:'仮100番から分筆',rows:[
   {date:'昭和58年9月5日',cause:'分筆',holder:'丙山鍍金株式会社',chiseki:'900.00㎡',chimoku:'宅地'},
   {date:'平成10年3月30日',cause:'売買',holder:'丁田運輸倉庫株式会社'},
   {date:'令和6年7月1日',cause:'売買',holder:'甲野不動産株式会社'}]}],
 lineage:[{date:'昭和58年9月5日',type:'分筆',from:['仮100番'],to:['仮100番1','仮100番2']}],
 buildings:[{kaoku:'横浜市鶴見区駒岡四丁目 仮100番',kind:'工場・事務所',structure:'鉄骨造スレート葺2階建',rows:[
   {date:'昭和35年3月1日',cause:'新築',holder:'丙山鍍金株式会社'},{date:'平成10年3月30日',cause:'売買',holder:'丁田運輸倉庫株式会社'},{date:'令和6年9月30日',cause:'取壊し',holder:'―'}]}],
 corps:[
  {name:'丙山鍍金株式会社',addr:'神奈川県横浜市鶴見区（架空）',est:'昭和33年10月1日',purpose:['めっき加工','表面処理加工','前各号に附帯する一切の業務'],closed:'平成8年12月20日 解散',got:true},
  {name:'丁田運輸倉庫株式会社',addr:'神奈川県横浜市（架空）',est:'昭和60年4月1日',purpose:['一般貨物運送事業','倉庫業','前各号に附帯する一切の業務'],got:true}],
 maps:[
  {y:1906,w:'明治39年',use:'田',around:'田・畑',src:'地形図①'},
  {y:1932,w:'昭和7年',use:'同上',around:'田・集落',src:'地形図②'},
  {y:1947,w:'昭和22年',use:'同上',around:'田・住宅',src:'空中写真①'},
  {y:1958,w:'昭和33年',use:'空地',around:'住宅・田',src:'住宅地図①'},
  {y:1963,w:'昭和38年',use:'丙山鍍金㈱',around:'住宅・道路',src:'住宅地図②'},
  {y:1975,w:'昭和50年',use:'同上',around:'同上',src:'空中写真②'},
  {y:1985,w:'昭和60年',use:'同上',around:'住宅・店舗',src:'住宅地図③'},
  {y:1999,w:'平成11年',use:'丁田運輸倉庫㈱（倉庫・駐車場）',around:'同上',src:'住宅地図④'},
  {y:2010,w:'平成22年',use:'同上',around:'同上',src:'空中写真③'},
  {y:2024,w:'令和6年',use:'同上',around:'同上',src:'住宅地図⑤'}],
 mapNotes:[],
 hearing:[{date:'令和8年11月12日（木）',by:'株式会社サンプル環境調査 調査担当',target:'甲野不動産株式会社 ご担当者',text:'前所有者からの引継ぎによれば、昭和35年頃から平成8年頃まで、めっき工場として使用されていた。当時使用していた薬品の種類、排水処理の方法、めっき槽の位置を示す資料は残っていないとのことであった。'}],
 siteVisit:{date:'令和8年11月12日（木）',by:'株式会社サンプル環境調査 調査担当',text:'建物は解体済みで、更地となっている。地表面の変色、臭気、漏洩の痕跡は確認されなかった。'},
 concerns:[],substances:[],extraSubstances:[],classification:{none:[],low:[],high:[]},
 docs:[{id:'A',kind:'登記簿謄本',name:'登記簿謄本（土地・建物・閉鎖）.pdf',cls:'一般公表資料',pages:''},{id:'B',kind:'公図',name:'公図.pdf',cls:'一般公表資料',pages:''},{id:'C',kind:'地形図・住宅地図',name:'地形図・住宅地図.pdf',cls:'一般公表資料',pages:''},{id:'D',kind:'空中写真',name:'空中写真.pdf',cls:'一般公表資料',pages:''},
  {id:'KA',kind:'行政回答',name:'行政回答.pdf',cls:'公的資料',pages:''},{id:'PA',kind:'聴取調査票',name:'聴取調査票.pdf',cls:'私的資料',pages:''},{id:'PB',kind:'現地踏査写真',name:'現地踏査写真.pdf',cls:'私的資料',pages:''}],
 diffs:[]},

/* ───────── 架空②：住宅地（さいたま市・低い・1筆・売買） ───────── */
{id:'g-jutaku',sample:true,needsFinalize:true,status:'done',updated:'2026-12-01',
 title:'埼玉県さいたま市浦和区常盤九丁目地内（架空）',reportDate:'令和8年12月',period:'令和8年11月9日～令和8年11月24日',
 request:{purpose:'sale',note:'住宅用地として販売する前の確認。',formChange:false,changeArea:0},
 site:{pref:'埼玉県',city:'さいたま市浦和区',town:'常盤九丁目',jusho:'',chibanLabel:'埼玉県さいたま市浦和区常盤九丁目 仮25番3',area:330.57,areaNote:'公簿面積による推定',lat:35.869499,lng:139.644913,pinned:false,
  parcels:[{shozai:'さいたま市浦和区常盤九丁目',chiban:'仮25番3',chimoku:'宅地',chiseki:330.57,owner:'庚田ホーム株式会社'}],
  geoText:'（サンプルの記載）調査対象地は、台地上の平坦な住宅地に位置する。表層の地質は、ローム層及びその下位の砂・粘性土からなると考えられる。',
  gwText:'（サンプルの記載）調査対象地の周辺は概ね平坦であり、地形からは地下水の流向を特定できない。',gwDir:'',mapSrc:'地理院地図(電子国土web)'},
 regs:{suidaku:{v:'なし',src:'さいたま市 環境局 環境共生部 環境対策課',date:'令和8年11月10日'},gesui:{v:'なし',src:'同上'},
  zoneSrc:'さいたま市ホームページ（土壌汚染対策法に基づく区域の指定状況）',radius:'半径1.0km圏内',art6:'なし',art11jin:'なし',art11shizen:'なし',art11umetate:'なし',haiki:'なし',ord:[],natural:G_NATURAL},
 land:[{chiban:'さいたま市浦和区常盤九丁目 仮25番3',chimoku:'畑 → 宅地',rows:[
   {date:'明治35年5月20日',cause:'―',holder:'戊村 一郎',chiseki:'330.57㎡',chimoku:'畑'},
   {date:'昭和28年4月8日',cause:'相続',holder:'戊村 二郎'},
   {date:'昭和41年10月3日',cause:'地目変更',holder:'同上',chimoku:'宅地'},
   {date:'平成14年2月12日',cause:'相続',holder:'己山 春子'},
   {date:'令和8年8月25日',cause:'売買',holder:'庚田ホーム株式会社'}]}],
 lineage:[],
 buildings:[{kaoku:'さいたま市浦和区常盤九丁目 仮25番3',kind:'居宅',structure:'木造瓦葺2階建',rows:[{date:'昭和41年9月20日',cause:'新築',holder:'戊村 二郎'},{date:'令和8年10月15日',cause:'取壊し',holder:'―'}]}],
 corps:[],
 maps:[
  {y:1909,w:'明治42年',use:'畑',around:'畑・集落',src:'地形図①'},
  {y:1947,w:'昭和22年',use:'同上',around:'畑・住宅',src:'空中写真①'},
  {y:1960,w:'昭和35年',use:'同上',around:'住宅',src:'住宅地図①'},
  {y:1970,w:'昭和45年',use:'住宅（戊村）',around:'同上',src:'住宅地図②'},
  {y:1989,w:'平成元年',use:'同上',around:'同上',src:'空中写真②'},
  {y:2008,w:'平成20年',use:'住宅（己山）',around:'同上',src:'住宅地図③'},
  {y:2025,w:'令和7年',use:'同上',around:'同上',src:'住宅地図④'}],
 mapNotes:[],
 hearing:[{date:'令和8年11月17日（火）',by:'株式会社サンプル環境調査 調査担当',target:'前所有者のご親族',text:'昭和41年に住宅を建ててから、住宅以外の用途で使用したことはないとのことであった。敷地内での薬品や燃料の保管、焼却、埋設についても記憶はないとのことであった。'}],
 siteVisit:{date:'令和8年11月17日（火）',by:'株式会社サンプル環境調査 調査担当',text:'建物は解体済みで、更地となっている。地表面の変色、臭気、漏洩の痕跡は確認されなかった。'},
 concerns:[],substances:[],extraSubstances:[],classification:{none:[],low:[],high:[]},
 docs:[{id:'A',kind:'登記簿謄本',name:'登記簿謄本（土地・建物）.pdf',cls:'一般公表資料',pages:''},{id:'B',kind:'公図',name:'公図.pdf',cls:'一般公表資料',pages:''},{id:'C',kind:'地形図・住宅地図',name:'地形図・住宅地図.pdf',cls:'一般公表資料',pages:''},{id:'D',kind:'空中写真',name:'空中写真.pdf',cls:'一般公表資料',pages:''},
  {id:'KA',kind:'行政回答',name:'行政回答.pdf',cls:'公的資料',pages:''},{id:'PA',kind:'聴取調査票',name:'聴取調査票.pdf',cls:'私的資料',pages:''},{id:'PB',kind:'現地踏査写真',name:'現地踏査写真.pdf',cls:'私的資料',pages:''}],
 diffs:[]},
];
const SAMPLES_VERSION=1;
