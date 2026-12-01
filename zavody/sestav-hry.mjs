// Hry pro agenty: logiku miniher (oddíl „// ---- logika“ v doplnky/<id>/<id>.js, bez kreslení) vyřízne do modulu
// zavody/hry/_gen/<id>.mjs, ať ji worker může importovat. Workers nedovolí new Function, proto při stavbě, ne za běhu.
// Spouští ho wrangler (build.command v wrangler.jsonc) a testy: node zavody/sestav-hry.mjs
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const KOREN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const HRY = ['rybareni', 'penalty', 'lov_lochnesky', 'plavcik', 'ledni_jachta', 'plachetnice', 'let_kluzakem', 'seskok', 'rizeni_lodi', 'rizeni_vlacku', 'bruslar'];

export function vyrizni(src) {
  const a = src.indexOf('  // ---- logika'), b = src.indexOf('  // ---- ', a + 10);
  if (a < 0 || b < 0) throw new Error('chybí oddíl // ---- logika');
  const kod = src.slice(src.indexOf('\n', a) + 1, b);
  // jména nejvyšší úrovně oddílu (odsazení 2 mezery): function X(, const/let X = …, i víc jmen v jednom (const A = 1, B = 2)
  const jmena = [...kod.matchAll(/^ {2}function\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  for (const m of kod.matchAll(/^ {2}(?:const|let)\s+(.*)$/gm)) {
    jmena.push(/^[A-Za-z_$][\w$]*/.exec(m[1])[0]);   // první jméno vždy, další za čárkou mimo závorky (víceřádková hodnota končí v závorce)
    let hl = 0;
    [...m[1]].forEach((ch, i) => {
      if ('([{'.includes(ch)) hl++; else if (')]}'.includes(ch)) hl--;
      else if (ch === ',' && hl === 0) { const j = /^\s*([A-Za-z_$][\w$]*)\s*=(?!=)/.exec(m[1].slice(i + 1)); if (j) jmena.push(j[1]); }
    });
  }
  return `// VYGENEROVÁNO zavody/sestav-hry.mjs z doplňku, neupravovat\n${kod}\nexport { ${[...new Set(jmena)].join(', ')} };\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  fs.mkdirSync(path.join(KOREN, 'zavody/hry/_gen'), { recursive: true });
  for (const id of HRY) fs.writeFileSync(path.join(KOREN, `zavody/hry/_gen/${id}.mjs`), vyrizni(fs.readFileSync(path.join(KOREN, `doplnky/${id}/${id}.js`), 'utf8')));
  console.log('hry pro agenty:', HRY.join(' '));
}
