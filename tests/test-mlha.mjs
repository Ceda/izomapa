import fs from 'fs'; import assert from 'assert';
const src = fs.readFileSync('doplnky/mlha/mlha.js', 'utf8');
const { strength, sunriseUTC } = new Function(src.slice(src.indexOf('const rnd'), src.indexOf('// dlaždice šumu')) + 'return { strength, sunriseUTC };')();
const lat = 50.585, lon = 14.65;
const sr = sunriseUTC(new Date('2026-04-15T12:00Z'), lat, lon); assert(sr > 3.6 && sr < 4.4);   // ~6:10 SELČ
const at = (day, h) => new Date(day + 'T00:00Z').getTime() + h * 3600e3, rise = (d) => sunriseUTC(new Date(d + 'T12:00Z'), lat, lon);
const days = Array.from({ length: 60 }, (_, k) => new Date(Date.UTC(2026, 3, 1 + k)).toISOString().slice(0, 10));
const on = days.filter((d) => strength(at(d, rise(d)), 'spring', 'clear', null, lat, lon) > 0);
assert(on.length > 15 && on.length < 55, on.length);
const d = on[0], f = (h, se = 'spring', we = 'clear', wi = null) => strength(at(d, rise(d) + h), se, we, wi, lat, lon);
assert(f(-1.5) === 0 && f(2.2) === 0 && f(0) > f(1) && f(1) > f(1.9) && f(1.9) > 0);
assert(f(0, 'winter') === 0 && f(0, 'spring', 'rain') === 0 && f(0, 'spring', 'snow') === 0);
assert(f(0, 'spring', 'clear', { dx: 1, dy: 0, strength: 1.2 }) === 0 && f(0, 'spring', 'clear', { dx: 1, dy: 0, strength: 0.4 }) === f(0));
console.log('mlha OK', on.length, '/ 60 jarních rán');
