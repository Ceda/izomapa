// Doplněk „Zvěř na kraji lesa“: ilustrační srnčí, divočáci a lišky (assets/doplnky/zver.json), nejde o skutečné pozorování.
// Stanoviště na okraji lesa u louky nebo pole připraví overlay_hook.py po čtvercích (site/doplnky/zver/<i>_<j>.json).
// Každé stanoviště je v okně 20 minut obsazené s pravděpodobností podle tmy (den ~3 %, šero ~35 %, noc ~25 %), počasí
// a úsporného režimu; zvíře vyjde z lesa na louku, pase se a na konci okna odejde zpět. Vše z hodin a čísla stanoviště,
// všichni návštěvníci vidí totéž. ?zver=1: všechna stanoviště obsazená, aspoň jako za šera (v konzoli izoZver()).
(() => {
  const ID = 'zver';
  const Izomapa = window.Izomapa;
  if (!Izomapa) return;

  const rnd = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const OKNO = 1200;                                     // s
  const POCASI = { clear: 1, fog: 0.8, rain: 0.6, snow: 0.8 };
  const zima = (s) => s === 'autumn' || s === 'winter';
  // null, nebo { druh, n dospělých, mlade, z seed }; i = číslo stanoviště, okno = floor(t / OKNO)
  const obsazeni = (i, okno, o) => {
    const z = i * 7.31 + (okno % 100000) * 13.17, nt = o.test ? Math.max(0.4, o.night) : o.night;
    const p = (nt < 0.2 ? 0.03 : nt <= 0.65 ? 0.35 : 0.25) * (POCASI[o.weather] ?? 1) * (o.eco ? 0.6 : 1) * (o.hustota ?? 1);
    if (!o.test && rnd(z) >= p) return null;
    const D = o.druhy || ['srnci', 'divocaci', 'lisky'];
    const K = [['srnci', 0.6], ['lisky', nt >= 0.2 ? 0.25 : 0], ['divocaci', nt > 0.5 ? 0.4 : 0]].filter(([d, v]) => v > 0 && D.includes(d));
    if (!K.length) return null;
    let r = rnd(z + 1) * K.reduce((s, k) => s + k[1], 0), d = K[0][0];
    for (const [k, v] of K) { if (r < v) { d = k; break; } r -= v; }
    const mlada = !zima(o.season), q = rnd(z + 2), q2 = rnd(z + 3);
    if (d === 'lisky') return { druh: 'liska', n: 1, mlade: 0, z };
    if (d === 'divocaci') return q < 0.35 ? { druh: 'divocaci', n: 1, mlade: 0, z }                       // kňour
      : { druh: 'divocaci', n: 1 + Math.floor(q2 * 2), mlade: mlada && q < 0.8 ? 3 + Math.floor(rnd(z + 4) * 4) : 0, z };
    const n = zima(o.season) ? 3 + Math.floor(q * 4) : 1 + Math.floor(q * 3);
    return { druh: 'srnci', n, mlade: mlada && q2 < 0.5 ? 1 + Math.floor(rnd(z + 4) * 2) : 0, z };
  };

  const hladce = (g) => g * g * (3 - 2 * g);
  // poloha zvířete k (0..n-1 dospělí, pak mláďata u první) v čase t: [podél okraje, do louky] v m od stanoviště
  const bod = (ob, k, t) => {
    const f = t / OKNO - Math.floor(t / OKNO), m = k < ob.n ? k : 0, zk = ob.z + k * 17.3, zm = ob.z + m * 17.3;
    const liska = ob.druh === 'liska', hl = (liska ? 4 : 8 + rnd(zm + 5) * 32) + (k < ob.n ? 0 : (rnd(zk + 6) - 0.5) * 4);
    let s = (rnd(zm + 7) - 0.5) * 14 + (k < ob.n ? 0 : (rnd(zk + 8) - 0.5) * 3), ph = rnd(zk + 9) * 6.283;
    if (liska) s = -40 + 80 * hladce(Math.min(1, Math.max(0, (f - 0.15) / 0.7)));   // liška přejde po okraji
    else if (f > 0.15 && f < 0.85) s += 4 * Math.sin(t / 40 + ph);
    const v = f < 0.15 ? -12 + (hl + 12) * hladce(f / 0.15) : f > 0.85 ? hl - (hl + 12) * hladce((f - 0.85) / 0.15)
      : hl + (liska ? 0 : 2.5 * Math.sin(t / 55 + ph * 1.7));
    return [s, v, f < 0.15 || f > 0.85 || liska ? 'jde' : rnd(zk + Math.floor(t / 15)) < 0.15 ? 'bdi' : 'pase'];
  };
  // [[x, y, úhel pohybu ve světě, fáze]] pro všechna zvířata stanoviště st = [x, y, ux, uy]
  const poza = (st, ob, t) => {
    const [x, y, ux, uy] = st, W = (p) => [x + p[0] * -uy + p[1] * ux, y + p[0] * ux + p[1] * uy], out = [];
    for (let k = 0; k < ob.n + ob.mlade; k++) {
      const a = bod(ob, k, t), b = bod(ob, k, t + 2), A = W(a), B = W(b);
      out.push([A[0], A[1], Math.atan2(B[1] - A[1], B[0] - A[0]), a[2]]);
    }
    return out;
  };
  const EL = Math.tan(Math.PI / 6), R2 = Math.SQRT1_2;       // sklon pohledu (geo.EL); kamera od jihozápadu
  // koruna mezi zvířetem a kamerou (jako zakryti v kempy): paprsek od hřbetu stoupá EL na metr, koruna od 40 % výšky stromu
  const zakryte = (T, x, y, z) => T.some((q) => {
    const dx = q[0] - x, dy = q[1] - y, d = -(dx + dy) * R2, lat = Math.abs(dx - dy) * R2, r = q[3] * (q[4] ? 0.35 : 0.45);
    const zr = z + 0.8 + Math.max(d, 0) * EL;
    return lat < r && d > -r && zr >= q[2] + 0.4 * q[3] && zr <= q[2] + q[3];
  });
  // ---- kreslení
  const layerOn = (id) => { const e = document.getElementById(id); return !e || e.checked; };
  const TEST = new URLSearchParams(location.search).get('zver') === '1';
  const RGB = { out: [24, 26, 32], sr: [150, 102, 60], sz: [116, 100, 86], w: [238, 232, 220], k: [30, 26, 24], pa: [196, 178, 140],
    dv: [58, 50, 44], dh: [36, 32, 30], ru: [150, 120, 120], sb: [150, 118, 78], li: [198, 98, 36] };
  let palF = -1, PAL = {};
  const palette = (night) => {                             // v noci a za šera ztmavené jako dlaždice (jako ptaci)
    const f = Math.round((1 - 0.55 * Math.min(1, night)) * 50) / 50;
    if (f !== palF) { palF = f; PAL = Object.fromEntries(Object.entries(RGB).map(([k, c]) => [k, k === 'out' ? 'rgba(24,26,32,0.85)' : `rgb(${c.map((q) => Math.round(q * f)).join(',')})`])); }
    return PAL;
  };
  // postavy: obdélníky [x, y, š, v, barva] v bodech 10 cm, čelem doprava, y = 0 je zem, nahoru záporně; 'S' = srst (letní/zimní)
  const nohy = (xs, h, c) => xs.map((x) => [x, -h, 0.7, h, c]);
  const FIG = {
    srnka: [...nohy([-4, -3, 3, 4], 4.5, 'S'), [-5, -7.5, 10, 3, 'S'], [-5.6, -7.3, 1, 2, 'w'], [4, -10, 1.4, 3, 'S'], [4.4, -11, 3, 1.5, 'S'], [7.2, -10.4, 0.5, 0.6, 'k'], [4.5, -12.2, 0.6, 1.3, 'S']],
    srnkaP: [...nohy([-4, -3, 3, 4], 4.5, 'S'), [-5, -7.5, 10, 3, 'S'], [-5.6, -7.3, 1, 2, 'w'], [4.5, -6.5, 1.4, 3.5, 'S'], [5.5, -3.5, 2.6, 1.4, 'S'], [7.8, -2.6, 0.5, 0.5, 'k'], [5, -4.4, 0.6, 1, 'S']],
    srnce: [...nohy([-2.5, -1.8, 2, 2.7], 3, 'sr'), [-3, -5, 6.5, 2, 'sr'], [-2, -4.6, 0.5, 0.5, 'w'], [0, -4.4, 0.5, 0.5, 'w'], [1.8, -4.7, 0.5, 0.5, 'w'], [3, -7, 1, 2.2, 'sr'], [3.2, -7.6, 2, 1.1, 'sr']],
    kanec: [...nohy([-4, -3, 3, 4], 2.5, 'dh'), [-5, -7, 10, 4.5, 'dv'], [-3, -7.8, 7, 0.9, 'dh'], [5, -6, 2.5, 3, 'dv'], [7.5, -4.6, 1, 1.4, 'ru'], [5.5, -6.8, 0.6, 1, 'dh']],
    kanecP: [...nohy([-4, -3, 3, 4], 2.5, 'dh'), [-5, -7, 10, 4.5, 'dv'], [-3, -7.8, 7, 0.9, 'dh'], [5, -4, 2.5, 3, 'dv'], [7.5, -2, 1, 1.4, 'ru'], [5.5, -4.8, 0.6, 1, 'dh']],
    sele: [...nohy([-2, 1.4], 1.3, 'dh'), [-2.5, -3.4, 5, 2.1, 'sb'], [-2, -3.4, 0.6, 2.1, 'dv'], [-0.3, -3.4, 0.6, 2.1, 'dv'], [1.4, -3.4, 0.6, 2.1, 'dv'], [2.5, -3, 1.4, 1.5, 'sb'], [3.9, -2.4, 0.4, 0.6, 'ru']],
    liska: [...nohy([-3, -2.2, 2, 2.8], 2.5, 'k'), [-3.5, -4.5, 7, 2, 'li'], [-7, -4.3, 3.6, 1.1, 'li'], [-8, -4.2, 1, 0.9, 'w'], [3.2, -5.8, 2, 2, 'li'], [5.2, -4.6, 1, 0.8, 'w'], [3.3, -6.8, 0.6, 1, 'k'], [4.4, -6.8, 0.6, 1, 'k']],
  };
  FIG.srnec = [...FIG.srnka, [4.6, -14.5, 0.4, 2.4, 'pa'], [5.3, -14, 0.4, 2, 'pa'], [4.6, -13.6, 1.1, 0.4, 'pa']];   // srnec s parůžky
  FIG.srnecP = [...FIG.srnkaP, [5.2, -6.4, 0.4, 2, 'pa'], [5.9, -6, 0.4, 1.6, 'pa']];
  const BOX = Object.fromEntries(Object.entries(FIG).map(([k, F]) => [k, F.reduce((b, [x, y, w, h]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x + w), Math.max(b[3], y + h)], [1e9, 1e9, -1e9, -1e9])]));
  const NAME = { srnka: 'Srnec obecný (srna)', srnec: 'Srnec obecný', srnce: 'Srnče', kanec: 'Prase divoké', sele: 'Sele divočáka', liska: 'Liška obecná' };
  // postava pro zvíře k stanoviště: dospělí, pak mláďata; hlava dolů při pastvě, občas zvedne (kmit hlavou)
  const postava = (ob, k, faze, t) => {
    const ml = k >= ob.n, dolu = faze === 'pase' && Math.sin(t * 0.9 + k * 2.1) < 0.6;
    if (ob.druh === 'liska') return 'liska';
    if (ob.druh === 'divocaci') return ml ? 'sele' : dolu ? 'kanecP' : 'kanec';
    if (ml) return 'srnce';
    return (k === 0 && rnd(ob.z + 11) < 0.4 ? 'srnec' : 'srnka') + (dolu ? 'P' : '');
  };

  Izomapa.registerPlugin(ID, {
    onInit(api) {
      const D = api.getPluginData(ID);
      if (!D || !D.ctverce) return;
      const toImg = api.toImg, gz = api.gz, half = api.getCam().half || 1150, CT = new Map(), drawn = [];
      let unsub = null, unsubClick = null, pop = null, kdy = 0, posl = null, tma = [-1, 0];
      const ZAK = new Map();                               // zakrytí zvířete (stanoviště_k) na 2 s, ne každý snímek
      const nacti = (k) => {                               // soubor čtverce jednou; nejvýš 9 v paměti (nejstarší pryč)
        CT.set(k, null);
        fetch(`doplnky/${ID}/${k}.json?${D.ctverce[k]}`).then((r) => (r.ok ? r.json() : null)).then((d) => {
          if (!d || !CT.has(k)) return;
          const T = d.t.map(([x, y, h, j]) => [x, y, gz(x, y), h, j]);     // [x, y, z, výška, jehličnan] jako stromy čtverce
          // stromy jen pro vlastní test zakrytí: přes addTrees by tisíce korun okraje lesa zdražily ořez všem vrstvám (+7 ms/snímek)
          CT.set(k, d.s.map((s) => ({ s, i: Math.round(s[0]) * 73 + Math.round(s[1]) * 31, z: gz(s[0], s[1]),
            t: T.filter((q) => Math.hypot(q[0] - s[0], q[1] - s[1]) < 110) })));
        }).catch(() => {});
        while (CT.size > 9) CT.delete(CT.keys().next().value);
      };
      const skryte = (q, k, x, y, z, now) => {
        const key = q.i * 8 + k, c = ZAK.get(key);
        if (c && now - c[0] < 2000) return c[1];
        const v = zakryte(q.t, x, y, z) || api.occluded(x, y, z + 0.5);
        ZAK.set(key, [now, v]); return v;
      };
      const hlidej = () => {                               // čtverce do 300 m od středu pohledu (vzdálenost k jejich okraji)
        const v = api.getView(), [cx, cy] = api.imgToWorld(v.x, v.y);
        for (const k of Object.keys(D.ctverce)) {
          const [i, j] = k.split('_').map(Number), dx = Math.max(0, Math.abs(cx - i * 2 * half) - half), dy = Math.max(0, Math.abs(cy - j * 2 * half) - half);
          if (Math.hypot(dx, dy) < 300 && !CT.has(k)) nacti(k);
        }
      };
      unsub = api.onFrame((ctx, view) => {
        drawn.length = 0;
        if (!layerOn('l-people')) return;
        const u = Math.abs(toImg(0, 0, 1)[1] - toImg(0, 0, 0)[1]) * 0.1 * view.sx;   // bod 10 cm jako chodci
        if (u < 0.3) return;
        const now = Date.now(), t = now / 1000, okno = Math.floor(t / OKNO);
        if (now - kdy > 1000) { kdy = now; hlidej(); }
        if (tma[0] !== okno) { tma = [okno, view.night]; ZAK.clear(); }   // tma zmrazená na okno: za šera se zvíře uprostřed okna nepřelosuje
        const o = { night: tma[1], season: view.season, weather: view.weather, eco: view.eco, hustota: D.hustota ?? 1, druhy: D.druhy, test: TEST };
        const P = palette(view.night), S = view.season === 'winter' ? 'sz' : 'sr', list = [], stopy = [];
        posl = { stanoviste: 0, obsazena: 0 };
        for (const st of CT.values()) for (const q of st || []) {
          posl.stanoviste++;
          const ip0 = toImg(q.s[0], q.s[1], q.z);
          if (!view.vis(ip0[0], ip0[1], 80 / 0.2 * view.sx)) continue;   // stanoviště daleko mimo obrazovku (zvíře dojde nejvýš ~50 m)
          const ob = obsazeni(q.i, okno, o);
          if (!ob) continue;
          posl.obsazena++;
          poza(q.s, ob, t).forEach(([x, y, a, faze], k) => {
            const z = gz(x, y), ip = toImg(x, y, z);
            if (!view.vis(ip[0], ip[1], 40) || skryte(q, k, x, y, z, now)) return;
            const b = toImg(x + Math.cos(a), y + Math.sin(a), z), f = postava(ob, k, faze, t);
            list.push([ip, f, b[0] >= ip[0] ? 1 : -1, f.replace(/P$/, '')]);
            if (view.season === 'winter' && faze === 'jde') stopy.push([q.s, ob, k]);
          });
        }
        const { sx, ox, oy } = view;
        for (const [s, ob, k] of stopy) for (let j = 1; j <= 6; j++) {   // stopy ve sněhu: poslední půlminuta chůze, blednou
          const [x, y] = poza(s, ob, t - j * 5)[k], ip = toImg(x, y, gz(x, y));
          ctx.fillStyle = `rgba(110,120,140,${0.5 - j * 0.07})`; ctx.fillRect(Math.round(ox + ip[0] * sx), Math.round(oy + ip[1] * sx), Math.max(1, Math.round(u * 0.8)), Math.max(1, Math.round(u * 0.5)));
        }
        list.sort((a, b) => a[0][1] - b[0][1]);
        for (const [ip, f, dir, nm] of list) {
          const X = Math.round(ox + ip[0] * sx), Y = Math.round(oy + ip[1] * sx), F = FIG[f];
          const Q = (x, y, w, h) => [Math.round(X + (dir > 0 ? x : -x - w) * u), Math.round(Y + y * u), Math.max(1, Math.round(w * u)), Math.max(1, Math.round(h * u))];
          ctx.fillStyle = P.out; for (const [x, y, w, h] of F) { const r = Q(x, y, w, h); ctx.fillRect(r[0] - 1, r[1] - 1, r[2] + 2, r[3] + 2); }
          for (const [x, y, w, h, c] of F) { ctx.fillStyle = P[c === 'S' ? S : c]; ctx.fillRect(...Q(x, y, w, h)); }
          const B = BOX[f], r = Q(B[0], B[1], B[2] - B[0], B[3] - B[1]); drawn.push([r[0], r[1], r[2], r[3], nm]);
        }
      }, { layer: 'world' });
      if (TEST) window.izoZver = () => ({ ctverce: [...CT.keys()], ...posl, drawn: drawn.map((d) => d[4]) });   // test: přehled v konzoli
      const closePop = () => { if (pop) { pop.remove(); pop = null; } };
      unsubClick = api.onMapClick?.((e) => {
        closePop();
        const r = document.getElementById('osd')?.getBoundingClientRect(), pad = 8;
        const hit = [...drawn].reverse().find(([x, y, w, h]) => e.screenX >= x - pad && e.screenX <= x + w + pad && e.screenY >= y - pad && e.screenY <= y + h + pad);
        if (!r || !hit) return false;
        pop = document.createElement('div');
        pop.style.cssText = 'position:fixed;z-index:50;max-width:260px;padding:8px 10px;border-radius:6px;background:rgba(24,26,32,.92);color:#f2f2ee;'
          + 'font:13px/1.35 system-ui,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.4)';
        if (matchMedia('(max-width: 640px)').matches) Object.assign(pop.style, { left: '8px', right: '8px', maxWidth: 'none', bottom: 'calc(72px + env(safe-area-inset-bottom, 0px))' });
        else { pop.style.left = `${Math.min(r.left + e.screenX + 12, innerWidth - 272)}px`; pop.style.top = `${Math.max(8, r.top + e.screenY - 70)}px`; }
        const b = document.createElement('b'); b.textContent = `${NAME[hit[4]]} · ilustrační`; pop.appendChild(b);
        const tx = document.createElement('div'); tx.textContent = 'Zvěř na mapě je ilustrační: kdy a kde vychází z lesa, je vymyšlené podle hodin a denní doby, nejde o skutečné pozorování.';
        pop.appendChild(tx); document.body.appendChild(pop);
        return true;
      }, { priority: 4 });
      this.konec = () => { if (unsub) unsub(); if (unsubClick) unsubClick(); closePop(); };
    },
    onDestroy() { this.konec?.(); },
  });
})();
