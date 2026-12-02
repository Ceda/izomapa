// snímky miniher na telefonu: node nastroje/minihry_mobil.mjs [id …]   (bez id všechny zapnuté hry s vlastním pultem)
// Otevře běžící náhled (npm run nahled, IZO_URL jinak http://localhost:8000) ve výřezu iPhonu 393×852 s dotykem,
// spustí ?hra=<id> a uloží build/minihry_mobil/<id>.png. Vypíše výšku ovládání hry (panel) a tlačítka menší než 44 px.
import fs from 'node:fs'; import { chromium } from 'playwright';

const URL0 = process.env.IZO_URL || 'http://localhost:8000', OUT = 'build/minihry_mobil';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
let ids = process.argv.slice(2);
if (!ids.length)                                          // zapnuté doplňky (assets/doplnky/<id>.json), které mají vlastní pult hry
  ids = fs.readdirSync('assets/doplnky').filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5))
    .filter((id) => fs.existsSync(`doplnky/${id}`) && fs.readdirSync(`doplnky/${id}`).some((f) => f.endsWith('.js') && fs.readFileSync(`doplnky/${id}/${f}`, 'utf8').includes('.ovladani(')));
for (const id of ids) {
  const p = await ctx.newPage(); await p.goto(`${URL0}/?hra=${id}`); await p.waitForTimeout(6000);
  const m = await p.evaluate(() => {
    const pan = [...document.querySelectorAll('.minihra-panel')].find((e) => !e.hidden);
    if (!pan) return null;
    const r = pan.getBoundingClientRect(), male = [];
    for (const b of pan.querySelectorAll('button, [role=button]')) {
      const q = b.getBoundingClientRect();
      if (q.width && q.height && (q.width < 44 || q.height < 44)) male.push(`${(b.textContent || b.getAttribute('aria-label') || '?').trim().slice(0, 14)} ${q.width | 0}×${q.height | 0}`);
    }
    return { vyska: r.height | 0, nahore: r.top | 0, male };
  });
  await p.screenshot({ path: `${OUT}/${id}.png` });
  console.log(id, m ? `panel ${m.vyska} px (od ${m.nahore} px z 852)${m.male.length ? ' · malé: ' + m.male.join(', ') : ''}` : 'hra neběží');
  await p.close();
}
await browser.close();
