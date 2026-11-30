import fs from 'fs'; import assert from 'assert';
const src = fs.readFileSync('knihovny/minihra/minihra.js', 'utf8');
const line = src.split('\n').find((l) => l.trim().startsWith('const lepsi'));
const lepsi = new Function(line + ' return lepsi;')();
// výchozí: vyšší je lepší, bez skóre jen čte
assert.strictEqual(lepsi(0, 5), 5); assert.strictEqual(lepsi(7, 5), 7); assert.strictEqual(lepsi(7, undefined), 7); assert.strictEqual(lepsi(0, NaN), 0);
// nizsi: nižší je lepší (čas), bez rekordu (null) vyhraje první výsledek, 0 se nebere jako nepřekonatelný rekord
assert.strictEqual(lepsi(null, 42.3, true), 42.3); assert.strictEqual(lepsi(40, 42.3, true), 40); assert.strictEqual(lepsi(45, 42.3, true), 42.3);
assert.strictEqual(lepsi(null, undefined, true), null); assert.strictEqual(lepsi(null, '12', true), 12);
console.log('minihra OK');
