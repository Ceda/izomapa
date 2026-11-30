import assert from 'node:assert/strict';
import fs from 'node:fs';
// počet mraků podle modelové oblačnosti (web/js/86-voda-mraky.js, realCloud plní loadWind v 00-zaklad.js)
const js=fs.readdirSync('web/js').filter(f=>f.endsWith('.js')).sort().map(f=>fs.readFileSync('web/js/'+f,'utf8')).join('');
const src=js.match(/const cloudsFor = [\s\S]*?\n  const cloudsShown = [^\n]*;/)?.[0];assert.ok(src);
assert.ok(/current=[^&`]*cloud_cover/.test(js),'loadWind se ptá na cloud_cover');
assert.equal((js.match(/api\.open-meteo\.com/g)||[]).length,1,'jediný dotaz na Open-Meteo');
// prostředí: realCloud, přepínač „Podle skutečného počasí“, state
const make=(realCloud,checked,weather)=>Function('realCloud','$','state',src+' return {cloudsFor, cloudsShown};')(realCloud,()=>({checked}),{weather});
const {cloudsFor}=make(null,true,'clear');
assert.equal(cloudsFor(null,'clear'),21);assert.equal(cloudsFor(null,'rain'),30);assert.equal(cloudsFor(undefined,'snow'),30);
assert.equal(cloudsFor(100,'clear'),30);assert.equal(cloudsFor(50,'clear'),15);assert.equal(cloudsFor(0,'clear'),0);
assert.equal(cloudsFor(0,'rain'),21);assert.equal(cloudsFor(10,'snow'),21);assert.equal(cloudsFor(100,'rain'),30);   // neprší z prázdné oblohy
assert.equal(cloudsFor(140,'clear'),30);assert.equal(cloudsFor(-5,'clear'),0);
// cloudsShown: vypnuté skutečné počasí nebo bez dat = dřívější chování 21/30, zapnuté = podle oblačnosti (i 0 %)
assert.equal(make(0,false,'clear').cloudsShown(),21);assert.equal(make(100,false,'rain').cloudsShown(),30);
assert.equal(make(null,true,'clear').cloudsShown(),21);assert.equal(make(null,true,'snow').cloudsShown(),30);
assert.equal(make(0,true,'clear').cloudsShown(),0);assert.equal(make(100,true,'clear').cloudsShown(),30);assert.equal(make(20,true,'rain').cloudsShown(),21);
console.log('OK: počet mraků podle oblačnosti, při srážkách aspoň 21, bez dat nebo vypnuto 21/30, jediný dotaz na Open-Meteo');
