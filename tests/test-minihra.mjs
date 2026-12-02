import fs from 'fs'; import assert from 'assert';
const src = fs.readFileSync('knihovny/minihra/minihra.js', 'utf8');
const line = src.split('\n').find((l) => l.trim().startsWith('const lepsi'));
const lepsi = new Function(line + ' return lepsi;')();
// výchozí: vyšší je lepší, bez skóre jen čte
assert.strictEqual(lepsi(0, 5), 5); assert.strictEqual(lepsi(7, 5), 7); assert.strictEqual(lepsi(7, undefined), 7); assert.strictEqual(lepsi(0, NaN), 0);
// nizsi: nižší je lepší (čas), bez rekordu (null) vyhraje první výsledek, 0 se nebere jako nepřekonatelný rekord
assert.strictEqual(lepsi(null, 42.3, true), 42.3); assert.strictEqual(lepsi(40, 42.3, true), 40); assert.strictEqual(lepsi(45, 42.3, true), 42.3);
assert.strictEqual(lepsi(null, undefined, true), null); assert.strictEqual(lepsi(null, '12', true), 12);
// líná hra (lina): create se stejným id nahradí dlaždici bez kódu; externí odkaz ani cizí id se nemění
const nl = src.split('\n').find((l) => l.trim().startsWith('const nahrad'));
const nahrad = new Function(nl + ' return nahrad;')();
const H = { active: false }, ext = { hra: null, o: { id: 'web', url: 'https://x' } };
const hry = [{ hra: null, o: { id: 'x', skript: 'a.js' } }, ext];
assert.strictEqual(nahrad(hry, H, { id: 'x' }), true); assert.deepStrictEqual(hry[0], { hra: H, o: { id: 'x' } }); assert.strictEqual(hry.length, 2);
assert.strictEqual(nahrad(hry, H, { id: 'nic' }), false); assert.strictEqual(nahrad(hry, H, { id: 'web' }), false); assert.strictEqual(hry[1], ext);
console.log('minihra OK');
