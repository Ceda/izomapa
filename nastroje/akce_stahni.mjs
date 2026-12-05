// Kulturní akce zapečené do buildu (záloha pro jiný hosting než Cloudflare a pro výpadek živého prostředníka
// functions/api/akce.js): stáhne kalendář "ics" z assets/doplnky/akce.json a zapíše akce do téhož souboru (ostatní klíče zůstanou).
// Spouštět z kořene repa: node nastroje/akce_stahni.mjs   (pak overlay.py). Při výpadku starý soubor nepřepíše.
import fs from 'node:fs';
import { nacti } from './akce.mjs';

const F = 'assets/doplnky/akce.json';
const raw = fs.existsSync(F) ? JSON.parse(fs.readFileSync(F, 'utf8')) : {};
if (!/^https:\/\//.test(raw.ics || '')) { console.error(`V ${F} chybí "ics": "https://…/kalendar.ics"`); process.exit(1); }
const d = await nacti(raw.ics, { timeout: 60000 });
if (!d) { console.error('Kalendář neodpovídá nebo je prázdný, soubor nepřepisuji'); process.exit(1); }
Object.assign(raw, d);
fs.writeFileSync(F + '.tmp', JSON.stringify(raw, null, 1));
fs.renameSync(F + '.tmp', F);
for (const a of d.akce) console.log(a.od, a.nazev, '|', a.misto || '-');
console.log(`${d.akce.length} akcí -> ${F}`);
