import assert from 'node:assert/strict';
import fs from 'node:fs';
// mraky podle oblačnosti v mřížce (web/js/00-zaklad.js loadWind + web/js/86-voda-mraky.js)
const js=fs.readdirSync('web/js').filter(f=>f.endsWith('.js')).sort().map(f=>fs.readFileSync('web/js/'+f,'utf8')).join('');
const grab=(re)=>{const m=js.match(re)?.[0];assert.ok(m,String(re));return m;};
// jeden dotaz na Open-Meteo, souřadnice všech bodů mřížky, cloud_cover
assert.equal((js.match(/api\.open-meteo\.com/g)||[]).length,1,'jediný dotaz na Open-Meteo');
assert.ok(/latitude=\$\{CGP\.map[^`]*longitude=\$\{CGP\.map[^`]*cloud_cover/.test(js),'dotaz s body mřížky a cloud_cover');
const src=[grab(/const cloudGridOf = [\s\S]*?\n  \};/),grab(/const testCloud = [^\n]*;/),grab(/const coverAt = [\s\S]*?\n  \};/),grab(/const cloudAlpha = [^\n]*;/),grab(/const cloudVis = [^\n]*;/)].join('\n');
const make=(weather,imgToWorld=(x,y)=>[x,y])=>Function('state','imgToWorld','CG0',src+'; const CG=CG0; return {cloudGridOf,testCloud,coverAt,cloudAlpha,cloudVis};')({weather},imgToWorld,{m:2,n:5,R:3450,step:1725});
const {cloudGridOf,testCloud,coverAt,cloudAlpha}=make('clear');
// mřížka: 3×3 čtverce po 2,3 km → 5×5 bodů po 1,725 km, střed mapy je prostřední bod; jeden čtverec → 3×3
const chunks=[];for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)chunks.push([i,j]);
assert.deepEqual(cloudGridOf(chunks,1150),{m:2,n:5,R:3450,step:1725});assert.deepEqual(cloudGridOf([[0,0]],1150),{m:1,n:3,R:1150,step:1150});
assert.deepEqual(cloudGridOf([],1150),{m:1,n:3,R:1150,step:1150});
// testovací ?oblaka=0,100: lineárně od západu k východu
assert.deepEqual(testCloud([0,100],5).slice(0,5),[0,25,50,75,100]);assert.deepEqual(testCloud([40],3),Array(9).fill(40));
// bilineární interpolace: v uzlech hodnoty, mezi nimi průměr, mimo mřížku krajní hodnota
const G={m:2,n:5,R:3450,step:1725},cov=Array.from({length:25},(_,k)=>k);
assert.equal(coverAt(G,cov,-3450,-3450),0);assert.equal(coverAt(G,cov,3450,3450),24);assert.equal(coverAt(G,cov,0,0),12);
assert.equal(coverAt(G,cov,1725/2,0),12.5);assert.equal(coverAt(G,cov,0,1725/2),14.5);assert.equal(coverAt(G,cov,9999,-9999),4);
// jasná západní polovina, zatažená východní: mraky jen ve východní
const half=Array.from({length:25},(_,k)=>k%5>=3?100:0);
let vychod=0;for(let k=0;k<300;k++){const x=-3450+6900*((k*37)%300)/300,y=-3450+6900*((k*91)%300)/300,a=cloudAlpha(coverAt(G,half,x,y),(k%30)/30*0.85,'clear');
  if(a>0){assert.ok(x>0,'mrak nad jasnem x='+x);if(x>=1725)vychod++;}else assert.ok(x<1725,'chybí mrak v zatažené x='+x);}
assert.ok(vychod>50);
// zataženo = všechny mraky plně, jasno = žádný, při dešti a sněžení aspoň 70 %
assert.equal(cloudAlpha(100,0.85,'clear'),1);assert.equal(cloudAlpha(0,0,'clear'),0);assert.ok(cloudAlpha(0,0.5,'rain')>0);assert.equal(cloudAlpha(0,0.7,'snow'),0);
// bez dat nebo s vypnutým skutečným počasím: dřívější chování (za jasna 21, jinak 30), poloha nehraje roli
const vis=(w,cv)=>Array.from({length:30},(_,i)=>make(w).cloudVis({x:0,y:0,r:0.5},i,cv)).filter(a=>a>0).length;
assert.equal(vis('clear',null),21);assert.equal(vis('rain',null),30);assert.equal(vis('snow',null),30);
assert.equal(vis('clear',Array(25).fill(100)),30);assert.equal(vis('clear',Array(25).fill(0)),0);
console.log('OK: jeden dotaz s mřížkou, interpolace, jasná polovina bez mraků, srážky aspoň 70 %, bez dat 21/30');
