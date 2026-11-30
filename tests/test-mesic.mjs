import fs from 'fs'; import assert from 'assert';
const src = fs.readFileSync('doplnky/mesic/mesic.js', 'utf8');
const { moon, nazev, dalsiPrechod } = new Function(src.slice(src.indexOf('const rnd'), src.indexOf('const HM')) + 'return { moon, nazev, dalsiPrechod };')();
const lat = 50.585, lon = 14.65, at = (s) => new Date(s).getTime();
const nov = moon(at('2024-04-08T18:18Z'), lat, lon), upl = moon(at('2025-03-14T06:58Z'), lat, lon);   // úplné zatmění Slunce a Měsíce
assert(nov.frac < 0.01 && nazev(nov.phase) === 'nov', JSON.stringify(nov));
assert(upl.frac > 0.99 && nazev(upl.phase) === 'úplněk', JSON.stringify(upl));
// první čtvrť 2025-04-05 02:15 UTC: polovina, dorůstá
const q = moon(at('2025-04-05T02:15Z'), lat, lon); assert(Math.abs(q.frac - 0.5) < 0.03 && nazev(q.phase) === 'první čtvrť', JSON.stringify(q));
// úplněk vychází proti Slunci: 14. 3. 2025 večer nad obzorem na východě, ráno 6:58 UTC nízko na západě
const vecer = moon(at('2025-03-14T19:00Z'), lat, lon); assert(vecer.alt > 0 && vecer.az > 60 * Math.PI / 180 && vecer.az < 150 * Math.PI / 180, JSON.stringify(vecer));
assert(upl.az > 230 * Math.PI / 180 && upl.az < 300 * Math.PI / 180 && upl.alt < 15 * Math.PI / 180, JSON.stringify(upl));
const p = dalsiPrechod(at('2025-03-14T12:00Z'), lat, lon); assert(p && p.vychod && p.ms > at('2025-03-14T16:00Z') && p.ms < at('2025-03-14T18:00Z'), JSON.stringify(p));
console.log('mesic OK');
