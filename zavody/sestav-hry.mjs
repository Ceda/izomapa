// Hry pro agenty: logiku miniher (oddíl „// ---- logika“ v doplnky/<id>/<id>.js, bez kreslení) vyřízne do modulu
// zavody/hry/_gen/<id>.mjs, ať ji worker může importovat. Workers nedovolí new Function, proto při stavbě, ne za běhu.
// Spouští ho wrangler (build.command v wrangler.jsonc) a testy: node zavody/sestav-hry.mjs
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const KOREN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const HRY = ['rybareni'];

export function vyrizni(src) {
  const a = src.indexOf('  // ---- logika'), b = src.indexOf('  // ---- ', a + 10);
  if (a < 0 || b < 0) throw new Error('chybí oddíl // ---- logika');
  const kod = src.slice(src.indexOf('\n', a) + 1, b);
  // jména nejvyšší úrovně oddílu (odsazení 2 mezery): const X = …, function X(
  const jmena = [...kod.matchAll(/^ {2}(?:const|let|function)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1])
;   // shortcut: víc jmen v jednom const (a = 1, b = 2) se neexportuje, kdyby bylo potřeba, rozepiš je v doplňku
  return `// VYGENEROVÁNO zavody/sestav-hry.mjs z doplňku, neupravovat\n${kod}\nexport { ${[...new Set(jmena)].join(', ')} };\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  fs.mkdirSync(path.join(KOREN, 'zavody/hry/_gen'), { recursive: true });
  for (const id of HRY) fs.writeFileSync(path.join(KOREN, `zavody/hry/_gen/${id}.mjs`), vyrizni(fs.readFileSync(path.join(KOREN, `doplnky/${id}/${id}.js`), 'utf8')));
  console.log('hry pro agenty:', HRY.join(' '));
}
