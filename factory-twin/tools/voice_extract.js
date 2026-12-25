// 自動説明の文を、ビルド済みHTMLから取り出す（数値は画面の計算結果が入ったもの）。
// 実行: NODE_PATH=$(npm root -g) node tools/voice_extract.js → src/voice/script.json
const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),R=path.resolve(__dirname,'..');
(async()=>{const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}),p=await b.newPage({viewport:{width:480,height:300}});
 await p.goto('file://'+path.join(R,'dist/index.html'));await p.waitForFunction('window.__demo&&window.__kz',{timeout:90000});await p.waitForTimeout(1500);
 const o=await p.evaluate(()=>window.__demo.texts());fs.mkdirSync(path.join(R,'src/voice'),{recursive:true});fs.writeFileSync(path.join(R,'src/voice/script.json'),JSON.stringify(o,null,1)+'\n');
 for(const k in o)console.log(k,o[k].length,'場面',o[k].reduce((a,s)=>a+s.x.length,0),'字');await b.close();})();
