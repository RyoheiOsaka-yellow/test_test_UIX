const {chromium}=require('playwright');
(async()=>{
 const b=await chromium.launch();
 const c=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true,isMobile:true,geolocation:{latitude:35.65,longitude:139.63},permissions:['geolocation']});
 const p=await c.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('file:///home/user/test_test_UIX/naosu/index.html');await p.waitForTimeout(1500);
 const ev=f=>p.evaluate(f);const shot=async n=>{await p.waitForTimeout(1600);await p.screenshot({path:n+'.png'})};
 await ev(()=>{A.start();S.avail=false;render()});await shot('s1_home');
 await ev(()=>{A.report();render()});await p.waitForTimeout(800);
 await ev(()=>{A.sample();});await p.waitForTimeout(1500);await ev(()=>{A.sample();});await p.waitForTimeout(4500);await shot('s2_analyze');
 await ev(()=>{A.camclose();A.open(101);render()});await shot('s3_detail');
 await ev(()=>{S.role='mgmt';S.screen='main';S.tab='map';render()});await shot('s4_mgmt');
 await ev(()=>{S.issueId=105;A.offer();render()});await shot('s5_offer');
 await ev(()=>{S.role='field';S.screen='main';S.avail=true;S.nextOffer=Date.now();render()});await p.waitForTimeout(2500);await shot('s6_incoming');
 await ev(()=>{S.inc=null;S.sheet=null;S.avail=false;A.tochat('ms');render()});await shot('s7_chat');
 console.log('screen',await ev(()=>S.screen),'errs',errs);await b.close();
})();
