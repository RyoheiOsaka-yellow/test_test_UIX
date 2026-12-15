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

T('BBB 修繕リレー ｜ プロトタイプのご説明',{x:0.5,y:0.36,w:8,h:0.28,fontSize:11,bold:true,color:BR,objectName:'kicker'});
T('経営会議 説明資料　2026年12月',{x:9.33,y:0.36,w:3.5,h:0.28,fontSize:10,color:MUTE,align:'right',objectName:'meta'});
s.addText('写真2枚で、修繕の「発見」から「完了の共有」までをつなぐ',{placeholder:'title'});

// left: issues
const LX=0.5,LW=3.55;
T('背景と課題',{x:LX,y:1.55,w:LW,h:0.3,fontSize:14,bold:true,objectName:'h_issue'});
const issues=[
 ['発見しても、伝わるまでが遅い','連絡は電話や口頭が中心で、どれを先に直すかが人によって変わる'],
 ['管理と営業の間が空いている','修繕の進み具合が営業に届かず、内見やお客様対応の前に確認が要る'],
 ['オーナーの声が埋もれる','届いた声と、その後の対応状況がひも付いていない']];
issues.forEach((it,k)=>{const y=1.97+k*0.86;
 circle(k+1,LX,y+0.01,0.28,'issue_no_'+(k+1));
 T(it[0],{x:LX+0.4,y,w:LW-0.4,h:0.28,fontSize:12,bold:true,objectName:'issue_t_'+(k+1)});
 T(it[1],{x:LX+0.4,y:y+0.3,w:LW-0.4,h:0.46,fontSize:10.5,color:MUTE,objectName:'issue_d_'+(k+1)});});
s.addShape(p.ShapeType.roundRect,{x:LX,y:4.6,w:LW,h:0.92,rectRadius:0.06,fill:{color:TINT},line:{type:'none'},objectName:'aim_bg'});
T([{text:'ねらい　',options:{bold:true,color:BR}},{text:'誰でも報告でき、優先度の高いものから近くで動ける人へ自動で回す。配車アプリに近い仕組みを修繕に当てはめる。'}],{x:LX+0.15,y:4.7,w:LW-0.3,h:0.72,fontSize:10.5,valign:'middle',objectName:'aim'});

// steps with screenshots
const SX=4.45,CW=2.12,PH=2.68,PW=PH*390/844;
T('BBBの流れ（試作の実画面）',{x:SX,y:1.55,w:6,h:0.3,fontSize:14,bold:true,objectName:'h_flow'});
const steps=[
 ['撮って報告','s2_analyze.png','現場で写真を2枚。場所は位置情報で特定し、取れないときは住所を入力'],
 ['優先度を判定し差配','s5_offer.png','緊急〜低を判定。近くで手の空いている人へオファーし、先に受けた人が担当'],
 ['対応と進捗が見える','s3_detail.png','到着までの時間と滞留を表示。結果は完了・対応不要・別途対応の3つ'],
 ['自動で共有','s7_chat.png','写真つきで管理・営業に共有。オーナーの声にも結果を返す']];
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
 ['ご判断・ご意見をいただきたい点',['試行に進めてよいか、対象の物件と部署','オファーの対象範囲（社員のみ／協力会社まで）','オーナーへの共有範囲と完了写真の扱い'],false]];
const BY=5.9,BH=1.2,G=0.25,BW=(12.333-2*G)/3;
cards.forEach((c,k)=>{const x=0.5+k*(BW+G);const last=k==2;
 s.addShape(p.ShapeType.roundRect,{x,y:BY,w:BW,h:BH,rectRadius:0.06,fill:{color:last?BR:TINT},line:{type:'none'},objectName:'card_bg_'+(k+1)});
 T(c[0],{x:x+0.18,y:BY+0.1,w:BW-0.36,h:0.26,fontSize:12,bold:true,color:last?W:BR,objectName:'card_h_'+(k+1)});
 T(c[1].map((t,i)=>({text:t,options:{bullet:c[2]?{type:'number',indent:14}:{indent:12},breakLine:i<c[1].length-1,paraSpaceAfter:1}})),{x:x+0.18,y:BY+0.42,w:BW-0.36,h:BH-0.52,fontSize:10,color:last?W:INK,objectName:'card_b_'+(k+1)});});
s.addNotes('BBB（修繕リレー）のプロトタイプ説明。優先度判定・差配・通知は模擬動作であり、効果の数値は未計測。課題は企画時の想定で、現場ヒアリングでの確認が必要。');
await p.writeFile({fileName:OUT});await applyTheme(OUT,THEME);console.log('ok');
})();
