import assert from 'node:assert/strict';
import fs from 'node:fs';
// počet mraků podle modelové oblačnosti (web/js/87-oblacnost.js); bez dat dřívější chování
const js=fs.readdirSync('web/js').filter(f=>f.endsWith('.js')).sort().map(f=>fs.readFileSync('web/js/'+f,'utf8')).join('');
const src=js.match(/const cloudsFor = [^\n]*;/)?.[0];assert.ok(src);
const cloudsFor=Function(src+' return cloudsFor;')();
assert.equal(cloudsFor(null,'clear'),21);assert.equal(cloudsFor(null,'rain'),30);assert.equal(cloudsFor(undefined,'snow'),30);
assert.equal(cloudsFor(0,'rain'),0);assert.equal(cloudsFor(100,'clear'),30);assert.equal(cloudsFor(50,'clear'),15);
assert.equal(cloudsFor(140,'clear'),30);assert.equal(cloudsFor(-5,'clear'),0);
console.log('OK: počet mraků podle oblačnosti, bez dat 21/30');
