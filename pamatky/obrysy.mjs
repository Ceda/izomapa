// obrys vlastního modelu památky při najetí myší: node pamatky/obrysy.mjs [slug …]   (bez slugů všechny schválené)
// Do pamatky/vrsky.json zapíše "obrys": vrcholy konvexního obalu průmětu modelu z pohledu mapy (od JZ), světové [x, y, výška].
// overlay.py z nich udělá obrys (prep.py je předá v info_src), jinak by obrys byl půdorys zvednutý až do vršku modelu (i věže).
// render.html se nemění (změna by přerenderovala celou mapu, nastroje/otisk.py): model se načte přes obal, který si zapíše
// jeho vrcholy z bufferů kitu (K.BUF).
import fs from 'node:fs'; import path from 'node:path';
import { ROOT, server, prohlizec, vyrez, stranka, cti } from './_spolecne.mjs';

const schv = cti('pamatky/schvalene.json', []), want = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const slugs = (want.length ? want : schv).filter((s) => /^[a-z0-9-]{1,40}$/.test(s) && fs.existsSync(path.join(ROOT, `pamatky/${s}.js`)) && cti(`pamatky/${s}.json`, {}).ram);
const D = Object.fromEntries(slugs.map((s) => [s, cti(`pamatky/${s}.json`)]));
const VF = path.join(ROOT, 'pamatky/vrsky.json'), vrsky = cti('pamatky/vrsky.json', {});

// obal modelu: spustí původní model a z nově přidaných vrcholů spočítá konvexní obal průmětu (monotónní řetězec)
const obal = (s) => `import f from './${s}.js?puvodni=1';
export default (M, K) => {
  const B = ['W', 'R', 'X'].map((k) => K.BUF[k]), n0 = B.map((b) => b.p.length);
  f(M, K);
  const EL = Math.asin(Math.tan(Math.atan(0.5))), AZ = 225 * Math.PI / 180;
  const cz = [Math.sin(AZ) * Math.cos(EL), Math.sin(EL), -Math.cos(AZ) * Math.cos(EL)];
  const l = Math.hypot(cz[2], cz[0]), ex = [cz[2] / l, 0, -cz[0] / l];                    // (0,1,0) × cz
  const ey = [cz[1] * ex[2] - cz[2] * ex[1], cz[2] * ex[0] - cz[0] * ex[2], cz[0] * ex[1] - cz[1] * ex[0]];
  const P = [];
  B.forEach((b, k) => { for (let i = n0[k]; i < b.p.length; i += 3) { const p = [b.p[i], b.p[i + 1], b.p[i + 2]];
    if (!p.every(Number.isFinite)) continue;                                               // degenerovaný vrchol (NaN), render ho nekreslí
    P.push([p[0] * ex[0] + p[1] * ex[1] + p[2] * ex[2], p[0] * ey[0] + p[1] * ey[1] + p[2] * ey[2], p]); } });
  P.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const x = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const pul = (L) => { const h = []; for (const p of L) { while (h.length > 1 && x(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); } h.pop(); return h; };
  const dx = M.data.bod[0] - M.bod[0], dy = M.data.bod[1] - M.bod[1];                   // místní -> světové (M.ram si model smí upravit)
  const o = P.length < 3 ? [] : [...pul(P), ...pul([...P].reverse())].map(([, , p]) => [p[0] + dx, -p[2] + dy, p[1]].map((v) => Math.round(v * 100) / 100));
  (window.PAM_OBRYS ||= {})[M.slug] = o.every((p) => p.every(Number.isFinite)) ? o : [];
};`;

const srv = await server(), port = srv.address().port, browser = slugs.length ? await prohlizec() : null;
for (const dir of [...new Set(slugs.map((s) => vyrez(D[s]).dir))]) {             // po čtvercích: scéna se načte jednou
  const mine = slugs.filter((s) => vyrez(D[s]).dir === dir);
  const page = await stranka(browser, port, dir, `pamatka=${mine.join(',')}&jen=1`, 'summer', (ctx) => ctx.route(/\/pamatky\/[a-z0-9-]+\.js\?v=/, (r) => {
    const s = new URL(r.request().url()).pathname.match(/([a-z0-9-]+)\.js$/)[1];                 // obal místo modelu, model sám přes ?puvodni=1
    return r.fulfill({ status: 200, contentType: 'text/javascript', body: obal(s) });
  }));
  const ob = await page.evaluate(() => window.PAM_OBRYS || {});
  for (const l of page.chyby) console.log('  ! ' + l);
  for (const s of mine) {
    if (!ob[s]?.length) { console.log(`${s}: model se nevolal, obrys beze změny`); continue; }
    vrsky[s] = { ...(vrsky[s] || { oids: D[s].oids || [] }), obrys: ob[s] };
    console.log(s, ob[s].length, 'bodů obrysu');
  }
  await page.context().close();
}
if (browser) await browser.close();
srv.close();
fs.writeFileSync(VF, JSON.stringify(vrsky, null, 1));
