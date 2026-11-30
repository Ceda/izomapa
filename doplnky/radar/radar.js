// Doplněk radar: se zapnutým „Podle skutečného počasí“ kreslí déšť jen tam, kde ho právě měří radary ČHMÚ
// (odrazivost ve 2 km, krok 5 min, prostředník functions/api/radar.js). Celoplošný déšť jádra se mezitím vypne (setOwnRain).
// Sníh a zimní dlaždice nechává jádru (radar sníh od deště nerozliší). Bez prostředníka (404), při výpadku nebo snímku starším než 25 min
// se vrátí dnešní chování. Vyzkoušet bez prostředníka: ?radar=test (vymyšlená srážková buňka jede přes mapu).
(() => {
  const DENS = (z) => (z < 14 ? 0 : Math.min(1, 0.2 + (z - 14) / 30));   // dBZ → podíl kapek; 14 dBZ ≈ 0,3 mm/h, od 44 dBZ (≈ 18 mm/h) všechny
  // dBZ v bodě mřížky (col, row ve sloupcích a řádcích od severozápadního rohu), bilineárně mezi středy buněk, mimo mřížku 0
  function vzorek(g, c, r) {
    c -= 0.5; r -= 0.5;
    const x = Math.floor(c), y = Math.floor(r), fx = c - x, fy = r - y;
    const at = (i, j) => (i < 0 || j < 0 || i >= g.w || j >= g.h ? 0 : g.z[j * g.w + i]);
    return (at(x, y) * (1 - fx) + at(x + 1, y) * fx) * (1 - fy) + (at(x, y + 1) * (1 - fx) + at(x + 1, y + 1) * fx) * fy;
  }
  if (typeof module === 'object' && module) module.exports = { DENS, vzorek };
  if (typeof window === 'undefined' || !window.Izomapa) return;

  const ID = 'radar', ZDROJ = 'https://opendata.chmi.cz/meteorology/weather/radar/', STARI = 25 * 60e3;
  const test = /[?&]radar=test\b/.test(location.search);
  let unsub = null, timer = 0, cur = null, prev = null, tNovy = 0, off = false, stitek = null, stitekT = 0, stitekTxt = '';

  Izomapa.registerPlugin(ID, {
    onInit(api) {
      const cam = api.getCam(), XF = test ? 4000 : 20000;   // prolnutí starého a nového snímku (ms)
      // mřížka → obrázek mapy: afinně ze tří rohů (výřez je ~30 km, Mercator je na něm prakticky lineární)
      const img = (lat, lon) => { const [x, y] = api.latLonToWorld(lat, lon); return api.toImg(x, y, 0); };
      function priprav(g) {
        const p0 = img(g.lat0, g.lon0), pc = img(g.lat0, g.lon1), pr = img(g.lat1, g.lon0);
        const ax = (pc[0] - p0[0]) / g.w, ay = (pc[1] - p0[1]) / g.w, bx = (pr[0] - p0[0]) / g.h, by = (pr[1] - p0[1]) / g.h, det = ax * by - bx * ay;
        Object.assign(g, { p0, ax, ay, bx, by, det, ms: Date.parse(g.t), mokro: g.z.some((z) => DENS(z) > 0) });
        return g;
      }
      function prijmi(g) {
        if (!g || !g.w || !g.h || !Array.isArray(g.z) || g.z.length !== g.w * g.h || !Number.isFinite(Date.parse(g.t))) return;
        if (cur && cur.t === g.t && !test) return;
        prev = cur; cur = priprav(g); tNovy = performance.now();
      }
      async function nacti() {
        if (off || document.hidden || (!test && !api.getEnvironment().realWeather)) return;   // bez skutečného počasí se radar nekreslí, neptej se
        if (test) { prijmi(testMrizka(cam)); return; }
        const q = `lamin=${(cam.lat0 - 0.15).toFixed(4)}&lamax=${(cam.lat0 + 0.15).toFixed(4)}&lomin=${(cam.lon0 - 0.25).toFixed(4)}&lomax=${(cam.lon0 + 0.25).toFixed(4)}`;
        try {
          const r = await fetch(`api/radar?${q}`, { signal: AbortSignal.timeout(15000) });
          if (r.status === 404) { off = true; clearInterval(timer); return; }   // statický hosting bez prostředníka
          if (r.ok) prijmi(await r.json());
        } catch {}
      }
      nacti(); timer = setInterval(nacti, test ? 5000 : 120000);

      stitek = document.createElement('a');
      stitek.className = 'radar-stitek'; stitek.href = ZDROJ; stitek.target = '_blank'; stitek.rel = 'noopener'; stitek.hidden = true;
      stitek.title = 'Radarová odrazivost ve výšce 2 km. Radar nevidí vše, co dopadne na zem (mrholení), a občas vidí srážky, které se cestou vypaří.';
      document.body.appendChild(stitek);

      const drops = Array.from({ length: 420 }, (_, i) => ({ x: Math.random(), y: Math.random(), v: 0.6 + Math.random() * 0.5, s: (i * 0.618034) % 1 }));
      unsub = api.onFrame((ctx, view) => {
        const env = api.getEnvironment();
        const on = !!cur && (test || (env.realWeather && Date.now() - cur.ms < STARI)) && view.weather !== 'snow' && !view.snowy;   // v zimě (zasněžené dlaždice) radar sníh od deště nerozliší, nech to jádru
        api.setOwnRain(on);
        if (!on) { if (!stitek.hidden) stitek.hidden = true; return; }
        const { sx, ox, oy, cw, ch, dt } = view, mix = Math.min(1, (performance.now() - tNovy) / XF);
        const grids = prev && mix < 1 ? [[prev, 1 - mix], [cur, mix]] : [[cur, 1]];
        if (performance.now() - stitekT > 5000) {                  // text štítku stačí obnovit jednou za 5 s
          stitekT = performance.now();
          const t = new Date(cur.ms), min = Math.max(0, Math.round((Date.now() - cur.ms) / 60e3));
          const txt = test ? 'Srážky: TEST, vymyšlený radar' : `Srážky: radar ČHMÚ ${t.getHours()}:${String(t.getMinutes()).padStart(2, '0')} (před ${min} min)${cur.mokro ? '' : ', nad mapou neprší'}`;
          if (txt !== stitekTxt) stitek.textContent = stitekTxt = txt;
        }
        stitek.hidden = false;
        if (!grids.some(([g]) => g.mokro)) return;
        // bez ztmavení plochy: roztažený obrázek mřížky přes celou obrazovku ubral při oddálení polovinu snímků (vykon.mjs)
        ctx.fillStyle = view.night > 0.5 ? 'rgba(150,170,200,0.45)' : 'rgba(210,225,245,0.55)';
        for (const d of drops) {
          d.y += d.v * dt * 1.6; if (d.y > 1) { d.y -= 1; d.x = Math.random(); }
          const x = Math.round(d.x * cw + d.y * 60), y = Math.round(d.y * ch);
          const ix = (x - ox) / sx, iy = (y - oy) / sx;
          let dens = 0;
          for (const [g, a] of grids) {
            const u = ix - g.p0[0], v = iy - g.p0[1];
            dens += a * DENS(vzorek(g, (u * g.by - v * g.bx) / g.det, (g.ax * v - g.ay * u) / g.det));
          }
          if (d.s >= dens) continue;
          for (let k = 0; k < 4; k++) ctx.fillRect(x - k, y - k * 3, 1, 3);
        }
      }, { layer: 'top' });
    },
    onDestroy() {
      if (unsub) unsub(); unsub = null; clearInterval(timer);
      if (stitek) stitek.remove(); stitek = null;
      if (window.Izomapa.setOwnRain) window.Izomapa.setOwnRain(false);
    },
  });

  // ?radar=test: buňka 50 dBZ s okrajem slabšího deště krouží 3 km kolem středu mapy (oběh 3 min)
  function testMrizka(cam) {
    const w = 30, h = 24, f = (Date.now() / 180000) % 1, cc = w / 2 + 3 * Math.cos(2 * Math.PI * f), cr = h / 2 + 2 * Math.sin(2 * Math.PI * f), z = [];
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
      const v = 52 * Math.exp(-((c + 0.5 - cc) ** 2 + ((r + 0.5 - cr) * 1.6) ** 2) / 4);
      z.push(v < 8 ? 0 : Math.floor(v / 4) * 4);
    }
    return { t: new Date().toISOString().slice(0, 19) + 'Z', lat0: cam.lat0 + 0.12, lat1: cam.lat0 - 0.12, lon0: cam.lon0 - 0.2, lon1: cam.lon0 + 0.2, w, h, z };
  }
})();
