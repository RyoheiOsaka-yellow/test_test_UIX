const pptxgen=require('pptxgenjs');
const {applyTheme}=require('/root/.claude/skills/synced/b6fded95-e769-492f-820c-b5cc0792de72_f0c24458-c8bc-4712-83fe-83b1556dc877/pptx/scripts/apply_theme.js');
const OUT=process.argv[2];
const F='Meiryo';
const THEME={name:'BBB',headFontFace:F,bodyFontFace:F,colors:{dk1:'16202E',lt1:'FFFFFF',dk2:'0B4A8F',lt2:'F1F4F8',accent1:'0B4A8F',accent2:'5A6B80',accent3:'C5352B',accent4:'D9E3F0',accent5:'1F7A4D',accent6:'B7791F',hlink:'0B4A8F',folHlink:'5A6B80'}};
(async()=>{
const p=new pptxgen();p.layout='LAYOUT_WIDE';p.theme={headFontFace:F,bodyFontFace:F};p.title='BBB 修繕リレー プロトタイプのご説明';
const C=p.SchemeColor;const INK=C.text1,BR=C.text2,MUTE=C.accent2,TINT=C.background2,W=C.background1;
p.defineSlideMaster({title:'ONE_PAGE',background:{color:'FFFFFF'},objects:[
 {placeholder:{options:{name:'title',type:'title',x:0.5,y:0.66,w:12.33,h:0.62,fontFace:F,fontSize:26,bold:true,color:INK,align:'left',valign:'middle',margin:0},text:''}}]});
p.addSection({title:'説明資料'});
const s=p.addSlide({masterName:'ONE_PAGE',sectionTitle:'説明資料'});
const T=(t,o)=>s.addText(t,Object.assign({isTextBox:true,fontFace:F,margin:0,color:INK,valign:'top'},o));
const circle=(n,x,y,d,name)=>s.addText(String(n),{shape:p.ShapeType.ellipse,x,y,w:d,h:d,fill:{color:BR},color:W,fontFace:F,fontSize:11,bold:true,align:'center',valign:'middle',margin:0,objectName:name});

T('BBB（仮称）修繕リレー ｜ 試作のご説明',{x:0.5,y:0.36,w:8,h:0.28,fontSize:11,bold:true,color:BR,objectName:'kicker'});
T('役員説明資料　2026年12月　説明者：榊原部長',{x:7.83,y:0.36,w:5.0,h:0.28,fontSize:10,color:MUTE,align:'right',objectName:'meta'});
s.addText('写真2枚で、修繕の「発見」から「完了の共有」までをつなぐ',{placeholder:'title'});

// left: issues
const LX=0.5,LW=3.55;
T('背景と課題（仮説）',{x:LX,y:1.55,w:LW,h:0.3,fontSize:14,bold:true,objectName:'h_issue'});
const issues=[
 ['発見から手配までに時間がかかる','連絡は電話や口頭が中心で、対応の優先順位が担当者によって変わる'],
 ['管理と営業の連携に隙間がある','修繕の進捗が営業に届かず、内見やお客様対応の前に都度確認が必要'],
 ['オーナー様の声を活かしきれていない','いただいた声と、その後の対応状況がひも付いていない']];
issues.forEach((it,k)=>{const y=1.97+k*0.86;
 circle(k+1,LX,y+0.01,0.28,'issue_no_'+(k+1));
 T(it[0],{x:LX+0.4,y,w:LW-0.4,h:0.28,fontSize:12,bold:true,objectName:'issue_t_'+(k+1)});
 T(it[1],{x:LX+0.4,y:y+0.3,w:LW-0.4,h:0.46,fontSize:10.5,color:MUTE,objectName:'issue_d_'+(k+1)});});
s.addShape(p.ShapeType.roundRect,{x:LX,y:4.66,w:LW,h:1.02,rectRadius:0.06,fill:{color:TINT},line:{type:'none'},objectName:'aim_bg'});
T('期待する効果（仮説・試行で検証）',{x:LX+0.15,y:4.75,w:LW-0.3,h:0.26,fontSize:11,bold:true,color:BR,objectName:'effect_h'});
T(['発見から着手までの時間を短縮','営業、オーナー様への報告の手間を削減','対応漏れと滞留の見える化'].map((t,i)=>({text:t,options:{bullet:{indent:12},breakLine:i<2}})),{x:LX+0.15,y:5.03,w:LW-0.3,h:0.6,fontSize:10.5,objectName:'effect_b'});

// steps with screenshots
const SX=4.45,CW=2.12,PH=2.68,PW=PH*390/844;
T('BBBの流れ（試作の実画面）｜配車アプリに近い仕組みを修繕に',{x:SX,y:1.55,w:8.3,h:0.3,fontSize:14,bold:true,objectName:'h_flow'});
const steps=[
 ['撮って報告','s2_analyze.png','現場で写真を2枚。場所は位置情報で特定し、取れないときは住所を入力'],
 ['優先度を判定し差配','s5_offer.png','緊急〜低を判定。近くで手の空いている人へオファーし、先に受けた人が担当'],
 ['対応と進捗が見える','s3_detail.png','到着までの時間と滞留を表示。結果は完了・対応不要・別途対応の3つ'],
 ['自動で共有','s7_chat.png','写真つきで管理・営業に共有。オーナー様にも結果を返す']];
steps.forEach((st,k)=>{const x=SX+k*CW;
 circle(k+1,x,1.99,0.28,'step_no_'+(k+1));
 T(st[0],{x:x+0.36,y:1.98,w:CW-0.4,h:0.3,fontSize:12,bold:true,valign:'middle',objectName:'step_t_'+(k+1)});
 s.addShape(p.ShapeType.roundRect,{x:x-0.04,y:2.38-0.04,w:PW+0.08,h:PH+0.08,rectRadius:0.05,fill:{color:INK},line:{type:'none'},objectName:'phone_'+(k+1)});
 s.addImage({path:st[1],x,y:2.38,w:PW,h:PH,altText:'BBB試作画面：'+st[0],objectName:'shot_'+(k+1)});
 if(k<3)T('▶',{x:x+PW+0.08,y:2.38+PH/2-0.15,w:CW-PW-0.16,h:0.3,fontSize:12,color:MUTE,align:'center',valign:'middle',objectName:'arrow_'+(k+1)});
 T(st[2],{x,y:2.38+PH+0.13,w:CW-0.2,h:0.6,fontSize:10.5,color:MUTE,objectName:'step_d_'+(k+1)});});

// bottom cards
const cards=[
 ['現在地（試作でできていること）',['現地・管理・営業・オーナーの4視点で操作可能','優先度の判定、差配、通知は模擬動作（筋書き固定）','既存システムとは未接続。実機での検証はこれから'],false],
 ['次のステップ（案）',['現場・管理・営業へのヒアリングで流れを確認','物件を絞って試行し、完了までの時間を計測','結果をもとに本開発の要否と範囲を判断'],true],
 ['本日ご意見をいただきたい点',['対象物件を絞った試行への着手可否','オファーの対象範囲（社員のみ／協力会社まで）','オーナー様への共有範囲と完了写真の扱い'],false]];
const BY=5.9,BH=1.2,G=0.25,BW=(12.333-2*G)/3;
cards.forEach((c,k)=>{const x=0.5+k*(BW+G);const last=k==2;
 s.addShape(p.ShapeType.roundRect,{x,y:BY,w:BW,h:BH,rectRadius:0.06,fill:{color:last?BR:TINT},line:{type:'none'},objectName:'card_bg_'+(k+1)});
 T(c[0],{x:x+0.18,y:BY+0.1,w:BW-0.36,h:0.26,fontSize:12,bold:true,color:last?W:BR,objectName:'card_h_'+(k+1)});
 T(c[1].map((t,i)=>({text:t,options:{bullet:c[2]?{type:'number',indent:14}:{indent:12},breakLine:i<c[1].length-1,paraSpaceAfter:1}})),{x:x+0.18,y:BY+0.42,w:BW-0.36,h:BH-0.52,fontSize:10,color:last?W:INK,objectName:'card_b_'+(k+1)});});
s.addNotes('【説明の流れ（約2分）】\n1. 結論：現場で写真を2枚撮るだけで、修繕の発見から完了の共有までをつなぐ仕組みを試作した。本日は試行に進めてよいかご意見をいただきたい。\n2. 課題（左）：3点とも現時点では仮説。試行前のヒアリングで確かめる。\n3. 流れ（中央）：実際の試作画面。報告、差配、対応、共有の順。\n4. 現在地（左下）：判定や差配は模擬動作で、既存システムとは未接続。効果の数値はまだ測っていない。\n5. お願い（右下）：試行の可否、オファーの対象範囲、オーナー様への共有範囲。');
await p.writeFile({fileName:OUT});await applyTheme(OUT,THEME);console.log('ok');
})();
