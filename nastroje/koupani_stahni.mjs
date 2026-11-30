// Kvalita koupací vody zapečená do buildu: stejné stažení jako živý prostředník functions/api/koupani.js (nastroje/koupani.mjs)
// -> assets/doplnky/koupani.json. Prohlížeč ji použije, když api/koupani není (jiný hosting než Cloudflare) nebo neodpoví.
// Spouštět z kořene repa: node nastroje/koupani_stahni.mjs   (pak overlay.py). Když MZd nebo KHS nejde nebo v mapě není
// žádné místo, skončí chybou a starý soubor nepřepíše.
import fs from 'node:fs';
import { nacti } from './koupani.mjs';

const M = JSON.parse(fs.readFileSync(process.env.IZO_MESTO || 'mesto.json', 'utf8'));
// obdélník mapy jako geo.extent(geo.MARGIN + 20) a geo.to_lonlat
const [LON0, LAT0] = M.stred, HALF = Number(M.polovina ?? 1150), OKRAJ = 80.5 + 20;
const KX = Math.cos(LAT0 * Math.PI / 180) * 111320, KY = 110574;
const I = M.ctverce.map((c) => c[0]), J = M.ctverce.map((c) => c[1]);
const x0 = Math.min(...I) * 2 * HALF - HALF - OKRAJ, x1 = Math.max(...I) * 2 * HALF + HALF + OKRAJ;
const y0 = Math.min(...J) * 2 * HALF - HALF - OKRAJ, y1 = Math.max(...J) * 2 * HALF + HALF + OKRAJ;
const d = await nacti([LAT0 + y0 / KY, LAT0 + y1 / KY, LON0 + x0 / KX, LON0 + x1 / KX], { timeout: 60000 });
if (!d) { console.error('MZd neodpovídá, soubor nepřepisuji'); process.exit(1); }
if (!d.mista.length) { console.error('MZd: v mapě není žádné sledované koupací místo, soubor nepřepisuji'); process.exit(1); }
if (d.chyba_khs) { console.error('KHS neodpovídá nebo se změnila stránka (bez teploty a poznámky), soubor nepřepisuji'); process.exit(1); }
fs.mkdirSync('assets/doplnky', { recursive: true });
fs.writeFileSync('assets/doplnky/koupani.json.tmp', JSON.stringify(d, null, 1));
fs.renameSync('assets/doplnky/koupani.json.tmp', 'assets/doplnky/koupani.json');
for (const r of d.mista) console.log(`${r.nazev}: ${r.datum} stupeň ${r.stupen}, ${r.teplota ?? '-'} °C, ${r.pozn || '-'} (${r.zdroj})`);
