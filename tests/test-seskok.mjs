import fs from 'fs'; import assert from 'assert';
const src = fs.readFileSync('doplnky/seskok/seskok.js', 'utf8');
const { krok, nalet, body, PADAK, H0, AUTO, termiky, stoupani } = new Function(src.slice(src.indexOf('// ---- logika'), src.indexOf('// ---- hra')) + 'return { krok, nalet, body, PADAK, H0, AUTO, termiky, stoupani };')();
const DZ = [100, -50], dt = 0.05, nic = { left: false, right: false, up: false, down: false, skok: false };
const uhel = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// seskok s jednoduchým pilotem: skočí `za` m za křížem po směru náletu, padák otevře po `pad` s, pak letí na kříž
// (míří vzduchem na g − W, kde g je chtěná rychlost nad zemí ke kříži, u kříže pomalá; brzdí, když stačí pomalý let);
// vrací stav po dopadu a události
function seskok(W, { za = 0, pad = 3, ridit = true } = {}) {
  const s = nalet(DZ, W), ev = [];
  let tp = 0;
  for (let i = 0; i < 40000 && s.faze !== 'dole'; i++) {
    const k = { ...nic };
    const pred = (s.x - DZ[0]) * Math.cos(s.h) + (s.y - DZ[1]) * Math.sin(s.h);
    if (s.faze === 'letadlo' && pred >= za) k.skok = true;
    if (s.faze === 'pad' && (tp += dt) >= pad) k.skok = true;
    if (s.faze === 'padak' && ridit) {
      // chtěná rychlost nad zemí g ke kříži (u kříže pomalu), vzduchem tedy g − W; brzda, když stačí pomalý let
      const d = Math.hypot(DZ[0] - s.x, DZ[1] - s.y) || 1e-6, gv = Math.min(PADAK.zaklad.v, d * 0.3), ax = (DZ[0] - s.x) / d * gv - W[0], ay = (DZ[1] - s.y) / d * gv - W[1];
      const r = uhel(Math.atan2(ay, ax) - s.h);
      k.left = r > 0.05; k.right = r < -0.05; k.down = Math.hypot(ax, ay) < (PADAK.brzda.v + PADAK.zaklad.v) / 2;
    }
    const e = krok(s, k, dt, W, DZ); if (e) ev.push(e);
  }
  return { s, ev, d: Math.hypot(s.x - DZ[0], s.y - DZ[1]) };
}
// nálet: An-2 letí proti větru ve výšce výskoku, kříž je před ním
{
  const s = nalet(DZ, [6, 0]);
  assert(Math.abs(Math.cos(s.h) + 1) < 1e-9, 'proti větru');
  assert(s.x > DZ[0] && s.z === H0);
}
// bez větru: skok nad křížem, padák po 3 s, řízení na kříž = dopad blízko
{
  const { s, ev, d } = seskok([0, 0]);
  assert.deepStrictEqual(ev.slice(0, 2), ['skok', 'padak']); assert.strictEqual(ev.at(-1), 'dopad');
  assert(!s.zalozni && s.faze === 'dole' && s.z === 0);
  assert(d < 15, `bez větru dopad ${d.toFixed(1)} m`);
  assert(body(d, false) > 85);
  console.log(`bez větru OK (${d.toFixed(1)} m)`);
}
// s větrem 6 m/s: ve volném pádu ho vítr unáší, bez řízení padák letí proti větru (je rychlejší), s řízením doletí na kříž
{
  const W = [0, 6], pad = (W) => { const s = { faze: 'pad', x: 0, y: 0, z: H0, vx: 0, vy: 0, vz: 0, h: 0 }; while (s.faze === 'pad') krok(s, nic, dt, W, DZ); return s; };
  assert(pad(W).y > 40 && Math.abs(pad([0, 0]).y) < 1e-9, 'vítr unáší ve volném pádu');
  const vol = seskok(W, { ridit: false });
  assert(vol.s.y - DZ[1] < -100, `bez řízení proti větru (${(vol.s.y - DZ[1]).toFixed(0)} m)`);
  const { d } = seskok(W, { za: 150 });
  assert(d < 20, `s větrem dopad ${d.toFixed(1)} m`);
  console.log(`s větrem OK (${d.toFixed(1)} m)`);
}
// neotevře: pod 300 m se otevře záložní sám, body se půlí
{
  const { s, ev } = seskok([0, 0], { pad: 1e9 });
  assert(ev.includes('zalozni') && !ev.includes('padak') && s.zalozni);
  const s2 = nalet(DZ, [0, 0]); krok(s2, { ...nic, skok: true }, dt, [0, 0], DZ);
  let z = s2.z; while (s2.faze === 'pad') { z = s2.z; krok(s2, nic, dt, [0, 0], DZ); }
  assert(z <= AUTO && z > AUTO - 3, 'záložní kolem 300 m');   // z = výška, ve které se otevřel
  assert.strictEqual(body(10, true), Math.round(body(10, false) / 2));
}
// volný pád: mezní rychlost ~50 m/s, pod padákem ~5 m/s; brzda zpomalí vpřed i klesání, plný výkon zrychlí
{
  const s = nalet(DZ, [0, 0]); krok(s, { ...nic, skok: true }, dt, [0, 0], DZ);
  for (let i = 0; i < 300 && s.faze === 'pad'; i++) krok(s, nic, dt, [0, 0], DZ);
  assert(s.vz > 40 && s.vz <= 50);
  krok(s, { ...nic, skok: true }, dt, [0, 0], DZ);
  for (let i = 0; i < 200; i++) krok(s, nic, dt, [0, 0], DZ);
  assert(Math.abs(s.vz - PADAK.zaklad.vz) < 0.1 && Math.abs(Math.hypot(s.vx, s.vy) - PADAK.zaklad.v) < 0.1);
  assert(PADAK.brzda.v < PADAK.zaklad.v && PADAK.brzda.vz < PADAK.zaklad.vz && PADAK.plny.v > PADAK.zaklad.v);
  assert(PADAK.zaklad.v > 6.6, 'proti nejsilnějšímu větru mapy doletí');
}
// letadlo bez výskoku: přeletí a zkusí to znovu
{
  const s = nalet(DZ, [0, 0]), ev = [];
  for (let i = 0; i < 2000; i++) { const e = krok(s, nic, dt, [0, 0], DZ); if (e) ev.push(e); }
  assert(ev.includes('prelet') && s.faze === 'letadlo');
}
// body: střed 100, dál méně, za 150 m nic, voda nic
assert.strictEqual(body(0, false), 100); assert(body(30, false) > body(60, false)); assert.strictEqual(body(200, false), 0); assert.strictEqual(body(0, false, true), 0);
console.log('seskok OK');
// řidičky z pultu: rozdíl zatáčí, obě brzdí; podrázek těsně před zemí = měkké přistání (+10 b.), brzda celou cestu ne
{
  const zac = () => ({ faze: 'padak', x: 0, y: 0, z: 40, vx: 10, vy: 0, vz: 5, h: 0 });
  const a = zac(); krok(a, { ...nic, lt: 1, rt: 0 }, 1, [0, 0], DZ); assert(a.h > 0.5, 'levá řidička zatáčí doleva');
  const b = zac(); for (let i = 0; i < 60; i++) krok(b, { ...nic, lt: 1, rt: 1 }, dt, [0, 0], DZ); assert(b.vz < 4 && Math.abs(b.h) < 1e-9, 'obě brzdí');
  const flare = zac(); while (flare.faze === 'padak') krok(flare, { ...nic, lt: +(flare.z < 8), rt: +(flare.z < 8) }, dt, [0, 0], DZ);
  const celou = zac(); while (celou.faze === 'padak') krok(celou, { ...nic, lt: 1, rt: 1 }, dt, [0, 0], DZ);
  assert(flare.mekke && !celou.mekke, 'měkké jen s podrázkem na konci');
  assert(body(0, false, false, true) === 110 && body(200, false, false, true) === 0 && body(0, true, false, true) === 60);
  console.log('řidičky a podrázek OK');
}

{ // termiky: tři kolem kříže mimo vodu, padák v nich stoupá nad výšku výskoku, body navíc jen s bodovaným dopadem
  const T = termiky(493000, DZ, (x) => x > 600);
  assert.equal(T.length, 3);
  for (const t of T) { const d = Math.hypot(t.x - DZ[0], t.y - DZ[1]); assert(d >= 200 && d <= 450 && t.x <= 600, 'termika mimo pás nebo na vodě'); }
  const t = T[0], s = { faze: 'padak', x: t.x, y: t.y, z: 600, vx: 0, vy: 0, vz: 5, h: 0, zalozni: false };
  let zmax = 0;
  for (let i = 0; i < 20 * 120; i++) { krok(s, { lt: 1, rt: 0 }, 0.05, [0, 0], DZ, T); zmax = Math.max(zmax, s.z); }   // 2 min kroužení
  assert(zmax > H0 + 50, `v termice nestoupá: ${zmax.toFixed(0)}`);
  const sw = { faze: 'padak', x: t.x + 0.7 * t.r, y: t.y, z: 600, vx: 0, vy: 0, vz: 5, h: 0, zalozni: false };   // ve větru 3,6 m/s z kraje termiky: kroužícího neodfoukne
  for (let i = 0; i < 20 * 120; i++) krok(sw, { lt: 0.6, rt: 0 }, 0.05, [-3.6, 0], DZ, T);
  assert(sw.z > H0 + 30, `ve větru z termiky vypadne: ${sw.z.toFixed(0)}`);
  assert(stoupani(T, t.x, t.y, 2000) === 0, 'nad stropem termika nefouká');
  assert.equal(body(10, false, false, false, 400), 93 + 20);
  assert.equal(body(10, false, false, false, 5000), 93 + 50);
  assert.equal(body(200, false, false, false, 400), 0);
  const s2 = { ...nalet(DZ, [0, 0]), faze: 'padak', z: 600, vz: 5 }; krok(s2, { ...nic }, 0.05, [0, 0], DZ); assert(s2.z < 600, 'bez termik klesá');
}
console.log('seskok termiky OK');
