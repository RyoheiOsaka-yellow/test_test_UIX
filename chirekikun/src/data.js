/* ══════════ 基準データ ══════════ */
/* 特定有害物質26物質と指定基準（土壌汚染対策法施行規則 別表）。表記は、もとにした報告書の「表4 指定基準」に合わせる */
const SUB=[
 {id:'VC',k:1,name:'クロロエチレン',sol:'0.002以下',con:'',gw:'0.002以下',sol2:'0.02以下'},
 {id:'CCl4',k:1,name:'四塩化炭素',sol:'0.002以下',con:'',gw:'0.002以下',sol2:'0.02以下'},
 {id:'12DCA',k:1,name:'1,2-ジクロロエタン',sol:'0.004以下',con:'',gw:'0.004以下',sol2:'0.04以下'},
 {id:'11DCE',k:1,name:'1,1-ジクロロエチレン',sol:'0.1以下',con:'',gw:'0.1以下',sol2:'1以下'},
 {id:'12DCE',k:1,name:'1,2-ジクロロエチレン',sol:'0.04以下',con:'',gw:'0.04以下',sol2:'0.4以下'},
 {id:'13DCP',k:1,name:'1,3-ジクロロプロペン',sol:'0.002以下',con:'',gw:'0.002以下',sol2:'0.02以下'},
 {id:'DCM',k:1,name:'ジクロロメタン',sol:'0.02以下',con:'',gw:'0.02以下',sol2:'0.2以下'},
 {id:'PCE',k:1,name:'テトラクロロエチレン',sol:'0.01以下',con:'',gw:'0.01以下',sol2:'0.1以下'},
 {id:'111TCA',k:1,name:'1,1,1-トリクロロエタン',sol:'1以下',con:'',gw:'1以下',sol2:'3以下'},
 {id:'112TCA',k:1,name:'1,1,2-トリクロロエタン',sol:'0.006以下',con:'',gw:'0.006以下',sol2:'0.06以下'},
 {id:'TCE',k:1,name:'トリクロロエチレン',sol:'0.01以下',con:'',gw:'0.01以下',sol2:'0.1以下'},
 {id:'BZ',k:1,name:'ベンゼン',sol:'0.01以下',con:'',gw:'0.01以下',sol2:'0.1以下'},
 {id:'Cd',k:2,name:'カドミウム及びその化合物',sol:'0.003以下',con:'45以下',gw:'0.003以下',sol2:'0.09以下'},
 {id:'Cr6',k:2,name:'六価クロム化合物',sol:'0.05以下',con:'250以下',gw:'0.05以下',sol2:'1.5以下'},
 {id:'CN',k:2,name:'シアン化合物',sol:'検出されないこと※',con:'50以下',gw:'検出されないこと※',sol2:'1以下'},
 {id:'Hg',k:2,name:'水銀及びその化合物',sol:'0.0005以下、かつアルキル水銀が検出されないこと※',con:'15以下',gw:'0.0005以下、かつアルキル水銀が検出されないこと※',sol2:'0.005以下、かつアルキル水銀が検出されないこと※'},
 {id:'Se',k:2,name:'セレン及びその化合物',sol:'0.01以下',con:'150以下',gw:'0.01以下',sol2:'0.3以下'},
 {id:'Pb',k:2,name:'鉛及びその化合物',sol:'0.01以下',con:'150以下',gw:'0.01以下',sol2:'0.3以下'},
 {id:'As',k:2,name:'砒素及びその化合物',sol:'0.01以下',con:'150以下',gw:'0.01以下',sol2:'0.3以下'},
 {id:'F',k:2,name:'ふっ素及びその化合物',sol:'0.8以下',con:'4000以下',gw:'0.8以下',sol2:'24以下'},
 {id:'B',k:2,name:'ほう素及びその化合物',sol:'1以下',con:'4000以下',gw:'1以下',sol2:'30以下'},
 {id:'SIM',k:3,name:'シマジン',sol:'0.003以下',con:'',gw:'0.003以下',sol2:'0.03以下'},
 {id:'TBC',k:3,name:'チオベンカルブ',sol:'0.02以下',con:'',gw:'0.02以下',sol2:'0.2以下'},
 {id:'THI',k:3,name:'チウラム',sol:'0.006以下',con:'',gw:'0.006以下',sol2:'0.06以下'},
 {id:'PCB',k:3,name:'ポリ塩化ビフェニル',sol:'検出されないこと※',con:'',gw:'検出されないこと※',sol2:'0.003以下'},
 {id:'OP',k:3,name:'有機りん化合物',sol:'検出されないこと※',con:'',gw:'検出されないこと※',sol2:'1以下'},
];
const SUBBY=Object.fromEntries(SUB.map(s=>[s.id,s]));
const KIND={1:'第一種特定有害物質',2:'第二種特定有害物質',3:'第三種特定有害物質'};

/* 業種 → 想定する特定有害物質。
   ここには業種の見分け方だけを置く。対象物質は、公式資料（registry/industry.json：環境省の公表資料）と、
   版ごとの選定実績（EDITION.ind：その会社の既往報告書での選定）で上書きする。
   src.type: 'eco' = その会社の既往報告書での選定実績（社内根拠）／'moe' = 環境省の公表資料／'none' = 未登録。
   未登録の業種は substances を空にし、自動選定しない（担当者が選ぶ）。 */
const IND=[
 {id:'autorepair',label:'自動車・オートバイ整備業',re:/自動車|オートバイ|モーターサイクル|自動自転車|整備|修理|板金/,subs:[],why:'この業種の対象物質は未登録です。自社の選定実績か公式資料を登録すると、自動で選定します。',src:{type:'none'}},
 {id:'hospital',label:'病院（入院・検査設備を持つ医療機関）',re:/病院|療養所|厚生荘/,subs:[],why:'この業種の対象物質は未登録です。自社の選定実績か公式資料を登録すると、自動で選定します。',src:{type:'none'}},
 {id:'clinic',label:'個人の診療所・医院',re:/医院|診療所|クリニック/,subs:[],soft:true,why:'臨床試験・研究を伴わない個人の診療所かどうか、規模と検査設備の有無を確認して判断する。',src:{type:'none'}},
 {id:'leather',label:'皮革製品製造業',re:/革|皮革|製革|なめし/,subs:[],why:'この業種の対象物質は未登録です。自社の選定実績か公式資料を登録すると、自動で選定します。',src:{type:'none'}},
 {id:'elec',label:'電気機械・電子部品・通信機械器具製造業',re:/電気|電機|電測|電子|精電|計器|通信機/,subs:[],why:'この業種の対象物質は未登録です。自社の選定実績か公式資料を登録すると、自動で選定します。',src:{type:'none'}},
 {id:'bath',label:'公衆浴場（雑燃料・重油を使用）',re:/浴場|銭湯|湯$/,subs:[],why:'この業種の対象物質は未登録です。自社の選定実績か公式資料を登録すると、自動で選定します。',src:{type:'none'}},
 {id:'pharma',label:'医薬品製造業',re:/製薬|薬品|医薬/,subs:[],why:'この業種の対象物質は未登録です。自社の選定実績か公式資料を登録すると、自動で選定します。',src:{type:'none'}},
 {id:'paper',label:'パルプ・紙・紙加工品製造業',re:/紙器|製紙|パルプ|紙工/,subs:[],why:'この業種の対象物質は未登録です。自社の選定実績か公式資料を登録すると、自動で選定します。',src:{type:'none'}},
 {id:'oiltank',label:'用途不明のオイル類の地下タンク',re:/地下タンク|貯油|油槽/,subs:[],why:'この業種の対象物質は未登録です。自社の選定実績か公式資料を登録すると、自動で選定します。',src:{type:'none'}},
 {id:'plating',label:'めっき業',re:/鍍金|メッキ|めっき|電鍍/,subs:[],why:'公式資料での裏づけを登録するまで自動選定しません。',src:{type:'none'}},
 {id:'cleaning',label:'洗濯業（ドライクリーニング）',re:/クリーニング|洗濯|ランドリー/,subs:[],why:'公式資料での裏づけを登録するまで自動選定しません。',src:{type:'none'}},
 {id:'gas',label:'燃料小売業（ガソリンスタンド）',re:/給油|ガソリン|石油|SS$/,subs:[],why:'公式資料での裏づけを登録するまで自動選定しません。',src:{type:'none'}},
 {id:'print',label:'印刷業',re:/印刷|製版/,subs:[],why:'公式資料での裏づけを登録するまで自動選定しません。',src:{type:'none'}},
 {id:'chem',label:'化学工業',re:/化学|化成|化工|塗料|染料|染色/,subs:[],why:'公式資料での裏づけを登録するまで自動選定しません。',src:{type:'none'}},
 {id:'metal',label:'金属製品・機械器具製造業',re:/金属|鉄工|製作所|精機|機械|鋳造|鍛造|製造|工場|工業/,subs:[],soft:true,why:'「製造」「工業」の文言だけでは物質を特定できない。法人登記の目的と現地での作業内容を確認する。',src:{type:'none'}},
];
(EDITION.ind||[]).forEach(o=>{const i=IND.find(x=>x.id===o.id);if(i)Object.assign(i,o);});
const INDBY=Object.fromEntries(IND.map(i=>[i.id,i]));

/* 調査の契機（新規作成で選ぶ「目的」） */
const PURPOSES=[
 {id:'sale',label:'土地の売買・仕入れ前の確認',hint:'法の義務によらない自主調査'},
 {id:'develop',label:'開発・建替え（土地の形質変更あり）',hint:'面積によって法4条・条例の届出対象'},
 {id:'closure',label:'工場・事業場の廃止',hint:'有害物質使用特定施設があれば法3条'},
 {id:'order',label:'行政からの調査の求め',hint:'法5条の調査命令など'},
];

/* 国の法令。research/national.json の結果で上書きする（build時に埋め込み） */
let LAWS={checkedOn:null,items:[
 {id:'act',name:'土壌汚染対策法',number:'平成14年5月29日法律第53号',lastAmended:'令和4年6月17日法律第68号',url:'https://laws.e-gov.go.jp/law/414AC0000000053',verified:false},
 {id:'order',name:'土壌汚染対策法施行令',number:'平成14年11月13日政令第336号',lastAmended:'',url:'https://laws.e-gov.go.jp/law/414CO0000000336',verified:false},
 {id:'rule',name:'土壌汚染対策法施行規則',number:'平成14年12月26日環境省令第29号',lastAmended:'',url:'https://laws.e-gov.go.jp/law/414M60001000029',verified:false},
 {id:'notice1',name:'土壌汚染対策法の一部を改正する法律による改正後の土壌汚染対策法の施行について',number:'平成31年3月1日環水大土発第1903015号',lastAmended:'令和4年3月24日',url:'',verified:false},
 {id:'notice2',name:'土壌汚染状況調査における地歴調査について',number:'令和4年8月31日',lastAmended:'',url:'',verified:false},
 {id:'guide',name:'土壌汚染対策法に基づく調査及び措置に関するガイドライン（改訂第3.1版）',number:'令和4年8月31日 環境省',lastAmended:'',url:'',verified:false},
],articles:[],notes:[]};

/* 条例レジストリ。research/*.json の結果で上書きする（build時に埋め込み） */
let ORD=[];

/* 公開データの出典（公式） */
let DATASRC=[
 {id:'gsi-tile',name:'国土地理院 地理院タイル（空中写真・淡色地図・治水地形分類図）',url:'https://maps.gsi.go.jp/development/ichiran.html'},
 {id:'gsi-addr',name:'国土地理院 住所検索',url:'https://msearch.gsi.go.jp/address-search/AddressSearch'},
 {id:'gsi-elev',name:'国土地理院 標高API',url:'https://maps.gsi.go.jp/development/elevation_s.html'},
];
