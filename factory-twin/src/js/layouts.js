// ================= 図面ベースの実配置（第二ペイント工場） =================
// 出典: 260925_アトミクス加須_第二現状レイアウト.pdf / 第二変更レイアウト.pdf を読図（誤差±0.3m程度）。
// 建屋 43.5m×38m（柱スパン 1.5+6.0×7 / 4.9+4.75×6+4.6）。原点=建屋中心、+x=図面右、+z=図面下。
// 設備の高さ・外形は仮定。「変更案」は図面記載どおりで、移設計画として確定したものではない。
const TWIN=JSON.parse(document.getElementById('twinAnalytics').textContent);
const DRAW_DECK_H=2.6;   // 架台デッキ高さ（仮定）
function drawTankQuad(prefix,nums,cx,cz,dia,dx,dz,only,sys){
  // nums: [左上,右上,左下,右下]
  const pos=[[-dx,-dz],[dx,-dz],[-dx,dz],[dx,dz]];
  return nums.map((n,i)=>["TNK",`調合タンク ${prefix}${n}`,[prefix+n],cx+pos[i][0],cz+pos[i][1],dia,dia,2.9,{only,sys}]);
}
const DRAWING_LAYOUTS={
 paint2:{
  source:"図面 260925（第二現状 / 第二変更レイアウト）",
  scenarios:{concept:"初期イメージ（仮配置）",current:"図面 現状（260925）",plan:"図面 変更案（260925・未確定）",relocate:"移設検討（ワニス・調色を受け入れ）"},
  // [proc, 名称, 設備番号(別名可), x, z, w, d, h, {only, sys, note}]
  items:[
   // --- 荷役（位置は仮定。図面に記載なし）: リフトは 搬入口→原料置場、製品仮置き→搬出口 ---
   ["IN","搬入口（位置は仮定）",["IN"],-21.2,-12.0,0.6,3.2,0.3,{sys:"リフト",note:"図面に開口の記載なし"}],
   ["BAG","原料パレット置場 1（仮定）",["RAW-1"],-17.0,-13.2,1.3,1.1,1.2,{sys:"リフト"}],
   ["BAG","原料パレット置場 2（仮定）",["RAW-2"],-15.2,-13.2,1.3,1.1,1.2,{sys:"リフト"}],
   ["DRM","樹脂・溶剤ドラム置場（仮定）",["RAW-3"],-13.3,-13.2,1.3,1.1,1.0,{sys:"リフト"}],
   ["CAN","製品パレット仮置き 1（仮定）",["FG-1"],11.2,9.6,1.4,1.1,1.3,{sys:"リフト"}],
   ["CAN","製品パレット仮置き 2（仮定）",["FG-2"],13.2,9.6,1.4,1.1,1.3,{sys:"リフト"}],
   ["OUT","搬出口（位置は仮定）",["OUT"],15.5,18.7,3.2,0.6,0.3,{sys:"リフト",note:"図面に開口の記載なし"}],
   // --- 北側通路ゾーン ---
   ["MILL","ADミル",["ADミル","AD-1"],-8.4,-17.5,1.5,1.0,1.5,{}],
   ["DSP","ディスパー D-136 (7.5kW)",["D-136"],-5.8,-17.6,1.0,1.7,2.6,{}],
   ["DSP","ディスパー D-137 (7.5kW)",["D-137"],-4.1,-17.6,1.0,1.7,2.6,{}],
   ["FIL","小缶充填機",["小缶充填機"],16.7,-16.8,1.8,1.0,1.5,{only:"current"}],
   // --- 架台 上段（5mスパン）---
   ["PTK","可搬タンク PT-11",["PT-11","PT-19"],-18.9,-4.4,0.95,0.95,1.1,{}],
   ["PTK","可搬タンク PT-12",["PT-12","PT-20"],-17.7,-4.4,0.95,0.95,1.1,{}],
   ["DSP","可搬ディスパー PD-111 (3.7kW)",["PD-111","D-111"],-18.3,-5.6,0.8,0.8,2.4,{}],
   ["PTK","可搬タンク PT-13",["PT-13","PT-21"],-14.5,-5.3,0.95,0.95,1.1,{}],
   ["PTK","可搬タンク PT-14",["PT-14","PT-22"],-12.2,-5.3,0.95,0.95,1.1,{}],
   ["DSP","可搬ディスパー PD-112 (3.7kW)",["PD-112","D-112"],-13.35,-6.1,0.8,0.8,2.4,{}],
   ["MILL","スパイクミル SHG2-4 (15kW)",["SHG2-4"],-15.6,-3.6,1.3,0.9,1.5,{}],
   ["MILL","スパイクミル SHG2-3 (15kW)",["SHG2-3"],-13.3,-3.6,1.3,0.9,1.5,{}],
   ["MILL","スパイクミル SHG2-5 (15kW)",["SHG2-5"],-10.5,-3.5,2.0,2.2,1.6,{}],
   ["MILL","ハンディミル HM (5.5kW)",["HM"],-7.6,-3.7,0.7,1.1,1.3,{}],
   ["DSP","ディスパー D-123 (7.5kW INV)",["D-123"],-6.0,-3.4,1.2,1.9,2.6,{}],
   // --- 架台 下段（6mスパン）---
   ["DSP","ディスパー D-101 (7.5kW)",["D-101"],-18.25,1.5,0.55,0.55,4.2,{noOcc:true}],
   ["DSP","ディスパー D-107 (22kW)",["D-107"],-13.85,1.2,0.6,0.6,4.2,{noOcc:true}],
   ["TNK","調合タンク T-129",["T-129"],-14.45,2.3,1.1,1.1,2.9,{}],
   ["TNK","調合タンク T-130/131",["T-130","T-131"],-13.2,2.3,1.1,1.1,2.9,{}],
   ["DSP","ディスパー D-105 (11kW)",["D-105"],-9.25,1.5,0.55,0.55,4.2,{noOcc:true}],
   ["DSP","ディスパー D-121 (3.7kW)",["D-121"],-3.3,-1.2,0.7,1.2,2.4,{}],
   ["DSP","ディスパー D-122 (3.7kW)",["D-122"],-7.15,3.1,0.7,1.2,2.4,{}],
   ["DSP","ディスパー D-135 (1.5kW)",["D-135"],-2.55,3.3,0.5,0.9,2.0,{}],
   ["DSP","ディスパー D-103 (22kW)",["D-103"],-0.75,1.5,0.6,0.6,4.2,{noOcc:true}],
   ["DSP","ディスパー D-104 (22kW)",["D-104"],4.2,1.5,0.6,0.6,4.2,{noOcc:true}],
   // --- 現状のみ: 東側 D-108 系・PD-113/114・ミル ---
   ["DSP","ディスパー D-108 (37kW)",["D-108"],18.0,2.4,0.65,0.65,4.2,{only:"current",noOcc:true}],
   ["PTK","可搬タンク PT-15",["PT-15","PT-23"],-0.2,-4.6,0.95,0.95,1.1,{only:"current"}],
   ["PTK","可搬タンク PT-16",["PT-16","PT-24"],1.25,-4.6,0.95,0.95,1.1,{only:"current"}],
   ["DSP","可搬ディスパー PD-113 (30kW)",["PD-113","D-113"],0.55,-3.4,0.9,0.9,2.6,{only:"current"}],
   ["PTK","可搬タンク PT-17",["PT-17","PT-25"],4.3,-4.6,0.95,0.95,1.1,{only:"current"}],
   ["PTK","可搬タンク PT-18",["PT-18","PT-26"],5.75,-4.6,0.95,0.95,1.1,{only:"current"}],
   ["DSP","可搬ディスパー PD-114 (30kW)",["PD-114","D-114"],5.0,-3.4,0.9,0.9,2.6,{only:"current"}],
   ["MILL","ミル SHG2-2 (30kW)",["SHG2-2","SM2-2"],1.0,-6.2,0.9,1.3,1.6,{only:"current",note:"図面の文字が不鮮明。SM-2-2/SHG2-2 の読み"}],
   ["MILL","スーパーミル SM2-3 (22kW)",["SM2-3"],5.05,-6.2,0.9,1.3,1.6,{only:"current"}],
   // --- 南側通路ゾーン ---
   ["FIL","デジタル充填機 (D-3)",["D-3","D-1"],-2.4,6.4,0.9,1.3,1.5,{note:"号機の割当は仮定"}],
   ["FIL","デジタル充填機 (D-7)",["D-7","D-2"],-0.9,6.4,0.9,1.3,1.5,{note:"号機の割当は仮定"}],
   ["FIL","デジタル充填機 (D-5)",["D-5"],0.6,6.4,0.9,1.3,1.5,{note:"号機の割当は仮定"}],
   ["FIL","PS-50 充填機 1",["PS-50"],-9.7,6.4,0.9,1.3,1.5,{only:"current"}],
   ["FIL","PS-50 充填機 2",["PS-50B"],-6.9,6.4,0.9,1.3,1.5,{only:"current"}],
   // --- 変更案のみ: ワニス生産エリア（東側）---
   ["DSP","硬化剤ライン ディスパー",["D-201","D-202","T-202","T-47","T-48","T-46"],9.05,1.85,0.6,0.6,4.2,{only:"plan",sys:"ワニス",noOcc:true,note:"ワニス設備番号の割当は仮定"}],
   ["TNK","ハイシルバー 樹脂タンク",["KV-4","KV-5","D-301"],13.05,-0.35,1.75,1.75,2.9,{only:"plan",sys:"ワニス",note:"ワニス設備番号の割当は仮定"}],
   ["DSP","ハイシルバー ディスパー A",["HS-DA"],14.6,-0.6,0.5,0.5,4.2,{only:"plan",sys:"ワニス",noOcc:true}],
   ["DSP","ハイシルバー ディスパー B",["HS-DB"],14.6,0.75,0.5,0.5,4.2,{only:"plan",sys:"ワニス",noOcc:true}],
   ["TNK","ハイシルバー 調合タンク",["HS-MIX"],13.3,2.55,2.35,2.35,2.9,{only:"plan",sys:"ワニス"}],
   ["TNK","ギルソ溶解槽 A",["ギルソ溶解槽A"],17.45,-0.45,1.2,1.2,2.9,{only:"plan",sys:"ワニス"}],
   ["TNK","ギルソ溶解槽 B",["ギルソ溶解槽B"],19.2,-0.45,1.2,1.2,2.9,{only:"plan",sys:"ワニス"}],
   ["TNK","アスファルーフ 調合タンク 1",["ASR-T1"],17.4,2.85,1.3,1.3,2.9,{only:"plan",sys:"ワニス"}],
   ["TNK","アスファルーフ 調合タンク 2",["ASR-T2"],19.1,2.85,1.3,1.3,2.9,{only:"plan",sys:"ワニス"}],
   ["DSP","アスファルーフ 調合ディスパー",["ASR調合槽ディスパ-"],18.25,1.6,0.6,0.6,4.2,{only:"plan",sys:"ワニス",noOcc:true}],
   ["KVT","No.1プライマー タンク",["NO1プライマ-"],18.5,-4.75,2.4,2.4,3.4,{only:"plan",sys:"ワニス"}],
   ["KVT","シンナータンク 1",["シンナ-1"],12.7,-5.7,1.7,1.7,3.2,{only:"plan",sys:"ワニス"}],
   ["KVT","シンナータンク 2",["シンナ-2"],12.7,-3.5,1.7,1.7,3.2,{only:"plan",sys:"ワニス"}],
   ["KVT","充填用サービスタンク 1",["SV-1"],0.25,-5.55,1.75,1.75,3.2,{only:"plan",sys:"ワニス"}],
   ["KVT","充填用サービスタンク 2",["SV-2"],0.25,-3.4,1.75,1.75,3.2,{only:"plan",sys:"ワニス"}],
   ["FIL","ワニス充填ライン 1",["移動式石油缶充填機","SS-2000充填機","ASR充填機","デジタルオ-プン充填機"],4.4,-4.5,2.6,1.0,1.5,{only:"plan",sys:"ワニス",note:"充填ラインスペース内の機器配置は図面未記載（仮置き）"}],
   ["FIL","ワニス充填ライン 2",["AT-1充填機","二連式充填機","300ML充填機"],8.4,-4.5,2.6,1.0,1.5,{only:"plan",sys:"ワニス",note:"充填ラインスペース内の機器配置は図面未記載（仮置き）"}],
   ["EV","簡易リフト",["簡易リフト"],-5.7,6.4,1.4,1.4,3.2,{only:"plan"}],
   // --- 変更案のみ: 調色エリア（南側）---
   ["DSP","調色ディスパー 水性 (3.7kW)",["調色D-1"],-7.3,14.8,0.7,1.2,2.4,{only:"plan",sys:"調色"}],
   ["DSP","調色ディスパー (7.5kW)",["調色D-2"],-3.3,14.8,0.8,1.4,2.6,{only:"plan",sys:"調色"}],
   ["DSP","調色ディスパー 油性 (3.7kW)",["調色D-3"],-1.1,14.8,0.7,1.2,2.4,{only:"plan",sys:"調色"}],
   ["DSP","調色ディスパー (1.5kW) 1",["調色D-4"],-7.05,17.7,0.5,0.9,2.0,{only:"plan",sys:"調色"}],
   ["DSP","調色ディスパー (1.5kW) 2",["調色D-5"],-5.4,17.7,0.5,0.9,2.0,{only:"plan",sys:"調色"}],
   ["DSP","調色ディスパー (1.5kW) 3",["調色D-6"],-3.8,17.7,0.5,0.9,2.0,{only:"plan",sys:"調色"}],
   ["DSP","調色ディスパー (7.5kW) 2",["調色D-7"],-0.85,17.7,0.8,1.4,2.6,{only:"plan",sys:"調色"}],
   ["DSP","調色ディスパー (1.5kW) 4",["調色D-8"],1.2,17.7,0.5,0.9,2.0,{only:"plan",sys:"調色"}],
   ["DSP","調色ディスパー (1.5kW) 5",["調色D-9"],2.85,17.7,0.5,0.9,2.0,{only:"plan",sys:"調色"}],
   ["FIL","調色 充填機 1",["調色F-1"],5.8,16.9,0.9,1.3,1.5,{only:"plan",sys:"調色"}],
   ["FIL","調色 充填機 2",["調色F-2"],7.65,16.9,0.9,1.3,1.5,{only:"plan",sys:"調色"}],
   ...drawTankQuad("T-",[114,113,112,111],-18.25,1.5,1.12,.76,.7),
   ...drawTankQuad("T-",[128,127,126,125],-9.25,1.5,1.12,.7,.68),
   ...drawTankQuad("T-",[124,123,122,121],-0.75,1.5,1.32,.84,.76),
   ...drawTankQuad("T-",[120,119,118,117],4.2,1.5,1.32,.84,.76),
   ...drawTankQuad("T-",[104,103,102,101],18.0,2.4,1.32,.84,.76,"current"),
   ...["硬化剤タンク 1","硬化剤タンク 2","硬化剤タンク 3","硬化剤タンク 4"].map((n,i)=>["TNK",n,["硬化剤T-"+(i+1)],[7.9,9.6,7.9,9.6][i],[0.8,0.8,2.35,2.35][i],1.36,1.36,2.9,{only:"plan",sys:"ワニス"}]),
  ],
  // 周辺物（原料・製品・空缶・ラック等）。図面に記載はなく、配置は仮定。設備ではないので台帳・実績とは連動しないが、通路判定の障害物には含める。
  // [種類, 名称, x, z, w, d, h, 柄, only]
  props:[
   // 北壁沿い: 顔料棚・原料ラック
   ...[-19.6,-17.6,-15.6].map((x,i)=>["SHL","顔料棚 "+(i+1),x,-18.4,1.8,.6,1.9]),
   ...[0.5,3.4,6.3,9.2,12.1].map((x,i)=>["RCK","原料ラック "+(i+1),x,-18.3,2.6,1.1,3.2]),
   // 北側通路の南寄り: 原料袋・フレコン・ドラム（架台への投入待ち）
   ...[2.0,3.5,5.0,6.5,8.0,9.5].map((x,i)=>["BAG",["酸化チタン","KC-1000","ソフトン","炭カル","タルク","体質顔料"][i],x,-9.3,1.15,1.1,1.2]),
   ...[11.2,12.6].map((x,i)=>["FRC","フレコン "+(i+1),x,-9.3,1.0,1.0,1.3]),
   ...[-11.0,-9.6,-8.2].map((x,i)=>["DRM",["樹脂ドラム","溶剤ドラム","添加剤ドラム"][i],x,-9.3,1.2,1.2,1.0]),
   ...[-7.2,-6.2,-5.2,-3.2,-2.2].map((x,i)=>["PTK","缶釜 "+[35,20,15,10,5][i]+"缶",x,-14.4,.5+(4-i)*.07,.5+(4-i)*.07,.55+(4-i)*.06]),
   ...[19.6,19.6,19.6].map((x,i)=>["FRC","顔料フレコン "+(i+1),x,-12.6+i*1.3,1.0,1.0,1.3,null,"current"]),
   ...[17.6,17.6].map((x,i)=>["FRC","投入待ちフレコン "+(i+1),x,-11.4+i*1.3,1.0,1.0,1.3,null,"plan"]),
   ["IBC","IBCコンテナ 1",-20.2,-16.2,1.2,1.0,1.2],["IBC","IBCコンテナ 2",-20.2,-14.9,1.2,1.0,1.2],
   // 充填機まわり: 空缶・充填済み
   ...[-12.6,-11.3].map((x,i)=>["CAN","空缶（充填待ち）",x,10.4,1.2,1.0,1.4,"silver","current"]),
   ...[4.6,6.0,7.4].map((x,i)=>["CAN","空缶（充填待ち）",x,11.2,1.2,1.0,1.4,"silver"]),   // 充填機の通路を塞がない位置
   // 南西: 製品ブロック
   ...[-20.2,-18.7,-17.2,-15.7].map((x,i)=>["CAN",["製品（ハードライン）","製品（橙縞）","製品（フォルティス）","製品（緑市松）"][i],x,10.6,1.25,1.05,1.4,["tiger","orangeStripe","blueCheck","greenCheck"][i]]),
   ...[-20.2,-18.7,-17.2].map((x,i)=>["CAN",["製品（EPO缶）","製品（溶剤缶）","製品（フォルティス）"][i],x,12.2,1.25,1.05,1.4,["grayGreen","gray","blueCheck"][i]]),
   // 南壁沿い（現状のみ。変更案では調色エリアになる）
   ...[-7.5,-6.0,-4.5,-3.0,-1.5,0.0].map((x,i)=>["CAN",["製品（緑市松）","製品（ハードライン）","製品（橙縞）","製品（フォルティス）","製品（EPO缶）","製品（銀缶）"][i],x,17.9,1.25,1.05,1.4,["greenCheck","tiger","orangeStripe","blueCheck","grayGreen","silver"][i],"current"]),
   ["NST","ネステナー 1",2.2,17.8,1.4,1.1,1.9,null,"current"],["NST","ネステナー 2",3.9,17.8,1.4,1.1,1.9,null,"current"],
   ["RCK","製品ラック",7.0,17.9,2.6,1.1,3.2,null,"current"],
   // 南東: 製品ドラム・IBC・ネステナー
   ["DRM","製品ドラム 1",16.4,9.6,1.2,1.2,1.0],["DRM","製品ドラム 2",17.9,9.6,1.2,1.2,1.0],
   ["IBC","IBCコンテナ 3",19.6,9.6,1.2,1.0,1.2],["NST","ネステナー 3",20.4,11.6,1.1,1.4,1.9],
   ["CAN","製品（出荷待ち）",11.4,12.0,1.25,1.05,1.4,"tiger"],["CAN","製品（出荷待ち）",12.9,12.0,1.25,1.05,1.4,"blueCheck"],
   ["FEX","消火栓",-21.2,5.6,.45,.8,1.1],["FEX","消火栓",21.2,-7.6,.45,.8,1.1],["FEX","消火栓",-12.5,18.5,.8,.45,1.1,null,"current"],
  ],
  // 室・階段（通行不可の構造物）。[名称, x, z, w, d, h, only]
  rooms:[["事務所",-17.4,16.5,5.9,4.9,2.7],["WC",19.5,15.6,4.0,3.6,2.7],["調色事務所",-11.3,16.5,5.8,4.9,2.7,"plan"],
         ["制御盤設置スペース",18.6,-16.4,5.8,4.7,2.2,"plan"],["衝立",9.8,16.7,0.12,4.6,1.8,"plan"]],
  stairs:[[-21.15,-5.6,1.0,2.4],[-21.15,-3.0,1.0,1.2],[-21.15,1.2,1.0,4.6],[-1.35,-5.5,1.0,2.4],[-1.35,-3.0,1.0,1.0],[20.6,1.4,1.0,4.6],
          [14.95,-4.8,0.9,2.8,"current"],[15.3,-4.8,0.9,2.8,"plan"],[20.6,-3.1,1.0,1.2]],
  // 床面のゾーン表示。[名称, x, z, w, d, 色, only]
  zones:[["架台（2F デッキ）",0.35,-1.35,42.0,11.1,0x7f97a0],["ワニス生産エリア（硬化剤ライン）",8.75,1.05,4.5,6.3,0xd29922,"plan"],
         ["ワニス生産エリア（ハイシルバー）",13.5,1.05,4.5,6.3,0xd29922,"plan"],["ワニス生産エリア（アスファルーフ用）",18.3,1.05,5.6,6.3,0xd29922,"plan"],
         ["充填ラインスペース",6.5,-4.5,9.0,4.6,0xc6a965,"plan"],["調色エリア",-1.0,16.5,14.0,4.9,0xf778ba,"plan"],
         ["投入コンベアー",20.9,-9.7,0.7,7.2,0x3aa0c8,"plan"]],
  deck:{x0:-20.65,x1:21.35,rows:[-6.9,-2.1,4.2],pitch:4.5},
 }
};
const twinSlug=s=>String(s).replace(/[^\w぀-ヿ一-鿿-]+/g,'');
const layoutState={};            // 建屋ID → 表示中のシナリオ
const layoutCtxs={};             // 建屋ID → {current:ctx, plan:ctx}（設備を動かした結果もシナリオごとに保持）
function makeDrawingCtx(b,scen){
  const L=DRAWING_LAYOUTS[b.id], base=scen==='relocate'?'current':scen;   // 移設検討は図面現状をもとに、ワニス・調色の設備を受け入れる
  const items=L.items.filter(e=>!e[8]?.only||e[8].only===base).map(([proc,name,tags,x,z,w,d,h,o={}])=>({
    assetId:b.id+"-"+twinSlug(tags[0]), tag:tags[0], tags, sys:o.sys||"2B", evidence:"imported",
    maintenance:0.6, notes:(o.note?o.note+"。":"")+"位置は図面260925の読図。高さ・外形は仮定。", proc, name, x, z, w, d, h, bw:w, bd:d, rot:0,
    color:PROC_COLOR[proc]||0x9da7b3, fixed:proc==='IN'||proc==='OUT', noOcc:!!o.noOcc, variant:proc==='CAN'?'silver':null, num:(tags[0].match(/[A-Z]+-?\d+$/)||[null])[0], kv:o.sys==="ワニス"?"green":"pink" }));
  // 工程フロー = 生産データの実バッチ頻度（回/稼働日）。設備番号で両端が特定できたものだけ経路化する。
  const find=t=>items.find(i=>i.tags.includes(t));
  const agg=new Map(), unassigned=[];
  for(const f of TWIN.flows){
    const mine=f.building===b.id||(scen==="plan"&&f.line==="ワニス");
    if(!mine) continue;
    const a=find(f.source), z=find(f.target);
    if(!a||!z){ unassigned.push(f); continue; }
    if(a===z) continue;
    const k=a.assetId+">"+z.assetId; const e=agg.get(k)||{a,z,n:0,line:f.line}; e.n+=f.per_day; agg.set(k,e);
  }
  const flows=[...agg.values()].map(e=>["#"+e.a.assetId,"#"+e.z.assetId,e.n,e.line]);
  // 工程の入口・出口を荷役点につなぐ（原料置場→最初の設備、充填機→製品仮置き）。回数は実バッチ頻度の差し引き。
  const net=new Map(); for(const e of agg.values()){ const k=e.line; net.set(e.a,[(net.get(e.a)?.[0]||0)+e.n,k]); net.set(e.z,[(net.get(e.z)?.[0]||0)-e.n,k]); }
  const raws=items.filter(i=>/^RAW-/.test(i.tag)), fgs=items.filter(i=>/^FG-/.test(i.tag)), near=(list,it)=>list.reduce((b,x)=>Math.hypot(x.x-it.x,x.z-it.z)<Math.hypot(b.x-it.x,b.z-it.z)?x:b,list[0]);
  for(const [it,[n,line]] of net){ if(n>.02&&raws.length) flows.push(["#"+near(raws,it).assetId,"#"+it.assetId,n,line]); else if(n<-.02&&fgs.length) flows.push(["#"+it.assetId,"#"+near(fgs,it).assetId,-n,line]); }
  // リフト便（仮定）: 出来高 ÷ 稼働日 ≒ 1日あたりのパレット数（1パレット≒1tで概算）
  const T=l=>TWIN.line_total.find(x=>x.line===l), pal=Math.max(1,Math.round(T("2B").output_t/T("2B").work_days+(scen==="plan"?T("ワニス").output_t/T("ワニス").work_days:0)));
  const inn=items.find(i=>i.proc==="IN"), out=items.find(i=>i.proc==="OUT");
  if(inn&&out&&raws.length&&fgs.length){ raws.forEach(r=>flows.push(["#"+inn.assetId,"#"+r.assetId,pal/raws.length,"リフト"])); fgs.forEach(f=>flows.push(["#"+f.assetId,"#"+out.assetId,pal/fgs.length,"リフト"])); }
  const c=newCtx(b.id,"interior",(b.iw||b.w)*INT_SCALE,(b.id2||b.d)*INT_SCALE,0.4,0.05,items,flows,b.name);
  c.drawing={layout:L,scen,base,unassigned,
    obstacles:[...L.rooms.filter(r=>!r[6]||r[6]===base).map(r=>({name:r[0],x:r[1],z:r[2],w:r[3],d:r[4],h:r[5]})),
               ...L.stairs.filter(s=>!s[4]||s[4]===base).map(s=>({name:"階段",x:s[0],z:s[1],w:s[2],d:s[3],h:DRAW_DECK_H}))]};
  c.drawing.props=L.props.filter(q=>!q[8]||q[8]===base).filter(q=>scen!=='relocate'||q[0]==='FEX'||!((q[3]<-8&&q[2]>-3)||(q[3]>7.5&&q[2]>-9)));   // 移設検討では受け入れ場所（北東・南側）の仮置き物を除く
  c.baseFlows=flows.slice();
  for(const [pr,name,x,z,w,d,h] of c.drawing.props) if(pr!=='FEX') c.drawing.obstacles.push({name,x,z,w,d,h});
  for(let x=L.deck.x0;x<=L.deck.x1+.01;x+=L.deck.pitch)for(const z of L.deck.rows)c.drawing.obstacles.push({name:"架台柱",x,z,w:.25,d:.25,h:DRAW_DECK_H});   // 架台の柱は最初から障害物に含める
  return c;
}
function flowEnds(c,key){ return key[0]==="#" ? c.items.filter(i=>i.assetId===key.slice(1)) : c.items.filter(i=>i.proc===key); }
for(const id of Object.keys(DRAWING_LAYOUTS)){
  const b=siteCtx.items.find(i=>i.id===id); if(!b) continue;
  // 既定は初期イメージ（従来の仮配置）。図面ベースの現状／変更案は切替で表示。
  layoutState[id]="concept"; layoutCtxs[id]={concept:interiorCtxs.get(id),current:makeDrawingCtx(b,"current"),plan:makeDrawingCtx(b,"plan"),relocate:makeDrawingCtx(b,"relocate")};
}
// 図面ベース建屋の構造物（架台・階段・室・ゾーン）を描く
function twinStructure(b,ic,groups){
  const L=ic.drawing.layout, scen=ic.drawing.base, {mezzanine,zones,walls}=groups, dk=L.deck, H=DRAW_DECK_H;
  const deckMat=new THREE.MeshStandardMaterial({color:0x9aa5a6,roughness:.5,metalness:.65,transparent:true,opacity:.30,depthWrite:false});
  for(const [x,z,w,d] of [[(dk.x0+dk.x1)/2,dk.rows[0]-.55,dk.x1-dk.x0+1.3,.1],[(dk.x0+dk.x1)/2,dk.rows[2]+.55,dk.x1-dk.x0+1.3,.1],[dk.x0-.6,(dk.rows[0]+dk.rows[2])/2,.1,dk.rows[2]-dk.rows[0]+1.2],[dk.x1+.6,(dk.rows[0]+dk.rows[2])/2,.1,dk.rows[2]-dk.rows[0]+1.2]])v3Box(zones,w,.012,d,x,.02,z,0xe2c23a);
  const deck=new THREE.Mesh(new THREE.BoxGeometry(dk.x1-dk.x0,.08,dk.rows[2]-dk.rows[0]),deckMat);deck.position.set((dk.x0+dk.x1)/2,H,(dk.rows[0]+dk.rows[2])/2);mezzanine.add(deck);
  for(let x=dk.x0;x<=dk.x1+.01;x+=dk.pitch)for(const z of dk.rows){v3Box(mezzanine,.2,H,.2,x,H/2,z,0x5d737b);v3.obstacles.push({x,z,w:.3,d:.3,layer:'mezzanine'});}
  for(const z of dk.rows)v3Box(mezzanine,dk.x1-dk.x0,.22,.14,(dk.x0+dk.x1)/2,H-.11,z,0x6f858c);
  for(let x=dk.x0;x<=dk.x1+.01;x+=dk.pitch)v3Box(mezzanine,.12,.2,dk.rows[2]-dk.rows[0],x,H-.1,(dk.rows[0]+dk.rows[2])/2,0x6f858c);
  const rail=(a,c)=>{for(const y of [H+.55,H+1.1])v3Beam(mezzanine,[a[0],y,a[1]],[c[0],y,c[1]],.022,0xdbc251);};
  rail([dk.x0,dk.rows[0]],[dk.x1,dk.rows[0]]);rail([dk.x0,dk.rows[2]],[dk.x1,dk.rows[2]]);rail([dk.x0,dk.rows[0]],[dk.x0,dk.rows[2]]);rail([dk.x1,dk.rows[0]],[dk.x1,dk.rows[2]]);
  for(const s of L.stairs.filter(s=>!s[4]||s[4]===scen)){const [x,z,w,d]=s,n=10;for(let i=0;i<n;i++)v3Box(mezzanine,w,.06,d/n,x,(i+1)*H/n,z-d/2+(i+.5)*d/n,0x8c9da4);v3.obstacles.push({x,z,w,d,layer:'mezzanine'});}
  for(const r of L.rooms.filter(r=>!r[6]||r[6]===scen)){const [name,x,z,w,d,h]=r;const m=v3Box(mezzanine,w,h,d,x,h/2,z,r[6]==="plan"?0xbfa66a:0xa9b6b2);m.material.transparent=true;m.material.opacity=.5;
    const lb=makeLabel(name,.12,r[6]==="plan"?'#ffe0a0':'#d6e2df');lb.position.set(x,h+.5,z);mezzanine.add(lb);v3.obstacles.push({x,z,w,d,layer:'mezzanine'});}
  for(const zn of L.zones.filter(z=>!z[6]||z[6]===scen)){const [name,x,z,w,d,col]=zn;const p=new THREE.Mesh(new THREE.PlaneGeometry(w,d),new THREE.MeshBasicMaterial({color:col,transparent:true,opacity:zn[6]?.22:.07,depthWrite:false}));p.rotation.x=-Math.PI/2;p.position.set(x,.018,z);zones.add(p);
    const e=new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(w,d)),new THREE.LineBasicMaterial({color:col}));e.rotation.x=-Math.PI/2;e.position.set(x,.03,z);zones.add(e);
    v3FloorLabel(zones,name,x,z+d/2+.45,.11,zn[6]?'#ffd98a':'#b8d3ce');}
  // 周辺物（原料・製品・空缶・ラック等）— 初期イメージの密度に合わせる
  const propG=new THREE.Group();propG.name='twin-props';intGroup.add(propG);
  for(const [proc,name,x,z,w,d,h,variant] of ic.drawing.props){
    const pi={proc,name,x,z,w,d,h,variant:variant||null,num:null,kv:null,assetId:'prop'+proc+x+z}, g=(fnOn()&&fineShape(pi,ic))||makeEquipment(pi);g.position.set(x,0,z);propG.add(g);
  }
  for(const [t,x,z] of [['原料・資材（仮置き）',5.5,-7.9],['顔料棚',-17.6,-17.4],['原料ラック',6.3,-16.9],['製品（出荷待ち）',-18.0,13.6],['空缶',6.0,12.3]])v3FloorLabel(zones,t,x,z,.09,'#b8d3ce');
  // 架台上の配管ラック（製品・原料=赤、冷却水=青、エア=灰）と各設備への立下り。経路・口径は仮定。
  const pipeY=H+2.35, px0=dk.x0+.3, px1=dk.x1-.3, pz=dk.rows[1];
  [[0xb5382e,.055,-.24],[0x3d7fc4,.045,0],[0xa9b2b6,.035,.2]].forEach(([col,r,dz])=>{const m=v3Beam(mezzanine,[px0,pipeY,pz+dz],[px1,pipeY,pz+dz],r,col);m.material.metalness=.3;});
  for(let x=dk.x0;x<=dk.x1+.01;x+=dk.pitch){v3Beam(mezzanine,[x,H,pz],[x,pipeY+.15,pz],.05,0x5d737b);v3Box(mezzanine,.9,.06,.08,x,pipeY-.12,pz,0x5d737b);}
  for(const it of ic.items.filter(i=>i.proc==='TNK'||(i.proc==='MILL'))){const top=Math.max(it.h+.25,H+.4);v3Beam(mezzanine,[it.x,pipeY,pz-.24],[it.x,pipeY,it.z],.03,0xb5382e);v3Beam(mezzanine,[it.x,pipeY,it.z],[it.x,top,it.z],.03,0xb5382e);}
  v3Beam(mezzanine,[px1,pipeY,pz],[ic.W/2-.3,pipeY,pz],.055,0xb5382e);v3Beam(mezzanine,[px0,pipeY,pz],[-ic.W/2+.3,pipeY,pz],.045,0x3d7fc4);
  // 柱スパンの寸法線（図面の通り芯）
  let gx=-ic.W/2;for(const [i,s] of [1.5,6,6,6,6,6,6,6].entries()){v3FloorLabel(zones,(s*1000).toLocaleString(),gx+s/2,-ic.D/2-.9,.07,'#9fb6bd');gx+=s;v3Box(zones,.04,.01,.8,gx,.02,-ic.D/2-.6,0x9fb6bd);}
}
