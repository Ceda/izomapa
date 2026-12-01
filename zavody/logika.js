// Živí hráči: čistá logika serveru (zavody/worker.js) bez Cloudflare API, ať jde testovat v node (tests/test-zivi-hraci.mjs).
// Kontrola zpráv, limit zpráv na spojení, kontrola skoků a denní rozpočet (pojistka proti vyčerpání limitů Workers Free).
import { P } from './profanity-shim.js';
import '../knihovny/profanity/profanity.js';
delete globalThis.window;

export const MAX_HRACU = 20;          // hráčů (posílají stav) na mapu; další se můžou dívat
export const MAX_SPOJENI = 200;       // spojení (hráči i diváci) na mapu
export const NICK_MAX = 16;
export const VMAX = 60;               // m/s, rychlejší pohyb je skok (kluzák ~30, jachta ~22)
export const MEZ = 100000;            // m od středu mapy
export const MAX_ZPRAVA = 512;        // znaků JSON od klienta
export const MAX_EXTRA = 120;         // znaků JSON v extra (ukládá se do přílohy spojení, ta má strop 16 kB)
export const STARY = 30000;           // ms: starší stav do snímku pro nově příchozí nejde
export const KAPACITA = 5, ZA_S = 1;  // limit zpráv: dávka 5, pak 1 za s
const HRA = /^[a-z0-9_]{1,30}$/;

// přezdívka: jedna mezera, bez řídicích znaků, nejvýš NICK_MAX; prázdná nebo sprostá = „Hráč n“
export function nick(s, n) {
  const t = String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, NICK_MAX).trim();
  return t.length >= 2 && !P.lib.contains(t) ? t : `Hráč ${n}`;
}

// zpráva od klienta: JSON objekt s t = hello | stav | konec, jinak null
export function zprava(raw) {
  if (typeof raw !== 'string' || raw.length > MAX_ZPRAVA) return null;
  let m; try { m = JSON.parse(raw); } catch { return null; }
  return m && typeof m === 'object' && ['hello', 'stav', 'konec'].includes(m.t) ? m : null;
}

const cislo = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null);
// stav hráče (svět v m, smer v rad, v v m/s): čísla ořezaná do rozsahu a zaokrouhlená, extra jen malý objekt; vadný = null
export function stav(m, now) {
  if (!HRA.test(typeof m?.hra === 'string' ? m.hra : '')) return null;
  const x = cislo(m.x, -MEZ, MEZ), y = cislo(m.y, -MEZ, MEZ);
  if (x === null || y === null) return null;
  const smer = Math.atan2(Math.sin(cislo(m.smer, -1e3, 1e3) ?? 0), Math.cos(cislo(m.smer, -1e3, 1e3) ?? 0));
  let extra = {};
  if (m.extra && typeof m.extra === 'object' && !Array.isArray(m.extra) && JSON.stringify(m.extra).length <= MAX_EXTRA) extra = m.extra;
  return { hra: m.hra, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, smer: Math.round(smer * 1000) / 1000, v: Math.round((cislo(m.v, 0, VMAX) ?? 0) * 10) / 10, extra, t: now };
}

// nemožný skok od minulého stavu téže hry (rychleji než VMAX, s rezervou 30 m na nepřesnost)
export const skok = (pred, s) => !!pred && pred.hra === s.hra && Math.hypot(s.x - pred.x, s.y - pred.y) > VMAX * (s.t - pred.t) / 1000 + 30;

// limit zpráv na spojení (token bucket): b = { k: zbývá, t: kdy }; vrátí { ok, b }
export function token(b, now) {
  const k = Math.min(KAPACITA, (b?.k ?? KAPACITA) + Math.max(0, now - (b?.t ?? now)) / 1000 * ZA_S);
  return k >= 1 ? { ok: true, b: { k: k - 1, t: now } } : { ok: false, b: { k, t: now } };
}

// Denní rozpočet objektu (reset 00:00 UTC jako limity Cloudflare). Požadavky: spojení 1, příchozí zpráva 1/20 (ceník Durable
// Objects); doba běhu: čas mezi událostmi, nejvýš 10 s (pak objekt s uspanými WebSockety usne a neplatí se), × 128 MB.
// Je to odhad jednoho objektu, ne měření účtu: ostatní mapy a workery na účtu tenhle objekt nevidí, proto se limity nastavují nižší.
export const den = (now) => new Date(now).toISOString().slice(0, 10);
export function zapocti(r, now, { spojeni = 0, zpravy = 0 } = {}) {
  if (!r || r.den !== den(now)) r = { den: den(now), poz: 0, bdi: 0, posl: 0 };
  if (r.posl) r.bdi += Math.min(10, Math.max(0, now - r.posl) / 1000);
  r.poz += spojeni + zpravy / 20; r.posl = now;
  return r;
}
// ~70 % → klienti posílají řidčeji, ~90 % → jen sólo (stavy se nepřijímají)
export function rezim(r, lim) {
  const f = Math.max(r.poz / lim.poz, r.bdi * 0.125 / lim.gbs);
  return f >= 0.9 ? 'jen_solo' : f >= 0.7 ? 'pomaleji' : '';
}
export const limity = (env) => ({ poz: +env.DENNI_POZADAVKY || 50000, gbs: +env.DENNI_GBS || 10000 });

// Origin z povoleného seznamu (POVOLENE_ORIGINY, čárkami) → host = jméno objektu mapy; jinak null. Klient si tak nemůže
// vymyslet libovolný počet objektů.
export function mapaZOriginu(env, origin) {
  const ok = String(env.POVOLENE_ORIGINY || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!origin || !ok.includes(origin)) return null;
  try { return new URL(origin).host; } catch { return null; }
}
