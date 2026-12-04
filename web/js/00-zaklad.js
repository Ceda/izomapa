(async () => {
  // zelený rámeček fokusu jen při ovládání klávesnicí (iPhone ho jinak ukazuje na × každého otevřeného okna)
  document.documentElement.classList.add('ukazatel');
  addEventListener('pointerdown', () => document.documentElement.classList.add('ukazatel'), { capture: true, passive: true });
  addEventListener('keydown', (e) => { if (e.key === 'Tab') document.documentElement.classList.remove('ukazatel'); }, { capture: true });

  const getJson = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(`${u}: HTTP ${r.status}`); return r.json(); });
  const [TILES, OV] = await Promise.all([getJson('tiles.json'), getJson('overlay.json')]).catch((e) => {
    console.error(e);                                      // výpadek sítě nebo serveru: místo věčného „Načítám mapu…“ říct, co dělat
    const l = document.getElementById('loading'), b = document.createElement('button');
    b.className = 'px-btn'; b.type = 'button'; b.textContent = 'Zkusit znovu'; b.addEventListener('click', () => location.reload());
    const t = document.createElement('p'); t.textContent = 'Mapu se nepodařilo načíst. Zkontrolujte připojení k internetu a zkuste to znovu.';
    t.style.cssText = 'max-width: 32ch; margin: 0; text-align: center';
    l.replaceChildren(t, b); l.style.cssText = 'pointer-events: auto; align-content: center; gap: 16px; padding: 16px';
    return [];
  });
  if (!TILES) return;
  // dlaždice z jiného serveru (např. R2): "dlazdice_url" v mesto.json se dá před tiles/… (prázdné = stejný web)
  const DLAZDICE_URL = {{DLAZDICE_URL}};
  if (DLAZDICE_URL) for (const d of [TILES, ...Object.values(TILES.chunks || {})].flatMap((c) => Object.values(c))) if (d && d.Image) d.Image.Url = DLAZDICE_URL + d.Image.Url;
  // real wind for chimney smoke; the map camera looks from the south-west, so east is right and up, north is left and up
  let realWind = null, realWeather = null, realCloud = null, applyRealWeather = () => {};
  // model hlásí kód srážek i při 0 mm: padat smí jen to, co opravdu padá
  const wmoWeather = (c, mm) => mm === 0 && ((c >= 51 && c <= 67) || (c >= 71 && c <= 77) || (c >= 80 && c <= 86) || c >= 95) ? 'clear' : (c >= 51 && c <= 67) || (c >= 80 && c <= 82) || c >= 95 ? 'rain' : (c >= 71 && c <= 77) || c === 85 || c === 86 ? 'snow' : c === 45 || c === 48 ? 'fog' : 'clear';
  // oblačnost (modelový odhad, ne měření) v mřížce bodů přes mapu po ~2 km, lichý počet: prostřední bod = střed mapy, z něj vítr a počasí.
  // Jeden dotaz na všechny body (Open-Meteo bere souřadnice oddělené čárkou); mraky podle ní rozmisťuje 86-voda-mraky.js.
  const cloudGridOf = (chunks, half) => {
    const R = (Math.max(0, ...chunks.flatMap(([i, j]) => [Math.abs(i), Math.abs(j)])) * 2 + 1) * half, m = Math.min(2, Math.max(1, Math.ceil(R / 2000)));
    return { m, n: 2 * m + 1, R, step: R / m };
  };
  const CG = cloudGridOf(Object.values(TILES.chunks || {}).map((c) => c.chunk || [0, 0]), OV.cam.half);
  const CGP = [];
  if ({{POCASI}}) { for (let j = -CG.m; j <= CG.m; j++) for (let i = -CG.m; i <= CG.m; i++) CGP.push([OV.cam.lat0 + j * CG.step / OV.cam.ky, OV.cam.lon0 + i * CG.step / OV.cam.kx]); } else CGP.push([OV.cam.lat0, OV.cam.lon0]);
  // testovací ?oblaka=0,100: oblačnost od západu k východu (lineárně mezi hodnotami), místo dat modelu
  const OBLAKA = (new URLSearchParams(location.search).get('oblaka') || '').split(',').filter((v) => v !== '').map(Number);
  const testCloud = (v, n) => Array.from({ length: n * n }, (_, k) => { const t = (k % n) / (n - 1) * (v.length - 1), a = Math.floor(t), b = Math.min(v.length - 1, a + 1); return v[a] + (v[b] - v[a]) * (t - a); });
  if ({{POCASI}} && OBLAKA.length && OBLAKA.every(Number.isFinite)) realCloud = testCloud(OBLAKA, CG.n);
  const loadWind = () => fetch(`https://api.open-meteo.com/v1/forecast?latitude=${CGP.map((p) => p[0].toFixed(4))}&longitude=${CGP.map((p) => p[1].toFixed(4))}&current=precipitation,wind_speed_10m,wind_direction_10m,weather_code,cloud_cover&wind_speed_unit=ms`)
    .then((r) => r.json()).then((d) => {
      const all = Array.isArray(d) ? d : [d], c = all[(all.length - 1) >> 1].current;
      if ({{POCASI}}) { realWeather = wmoWeather(c.weather_code, c.precipitation); applyRealWeather(); }
      const cov = all.map((a) => a.current?.cloud_cover);
      if ({{POCASI}} && !OBLAKA.length && cov.length === CG.n * CG.n && cov.every(Number.isFinite)) {   // jinak zůstává poslední hodnota
        realCloud = cov;
        document.getElementById('realWeatherRow').title = `Oblačnost ${Math.min(...cov)}–${Math.max(...cov)} % – modelový odhad Open-Meteo po ~${(CG.step / 1000).toFixed(1).replace('.', ',')} km pro ${c.time.slice(11)} UTC, ne měření`;
      }
      if (!{{VITR}}) return;
      const from = c.wind_direction_10m * Math.PI / 180, e = -Math.sin(from), n = -Math.cos(from);
      realWind = { dx: 0.7071 * (e - n), dy: -0.3536 * (e + n), strength: Math.min(2.2, Math.max(0.15, c.wind_speed_10m / 3)) };
    }).catch(() => {});
  if ({{VITR}} || {{POCASI}}) { loadWind(); setInterval(loadWind, 30 * 60 * 1000); }
  const W = OV.w, Hh = OV.h;
  const $ = (id) => document.getElementById(id);
  const isMobile = () => matchMedia('(max-width: 640px)').matches;
  let uiDepth = 0, uiPop = false, uiBackAt = 0, uiSelf = 0;
  const state = { season: 'summer', night: 0, weather: 'clear', sel: null, hover: null, wip: false };
  const hashTokens = (location.hash || '').slice(1).split('@')[0].split('-');
  const SEASON_TOKEN = { jaro: 'spring', leto: 'summer', podzim: 'autumn', zima: 'winter' };
  // bez období v odkazu se mapa otevře v ročním období podle dnešního (pražského) data
  if (!hashTokens.some((t) => SEASON_TOKEN[t])) {
    const m = +new Intl.DateTimeFormat('en', { month: 'numeric', timeZone: 'Europe/Prague' }).format(new Date());
    state.season = m === 12 || m < 3 ? 'winter' : m < 6 ? 'spring' : m < 9 ? 'summer' : 'autumn';
  }
  for (const t of hashTokens) { if (SEASON_TOKEN[t]) state.season = SEASON_TOKEN[t]; if (t === 'noc') state.night = 1; if (t === 'soumrak') state.night = 0.42; if (t === 'vse') state.wip = true; }
  if (state.season === 'winter' && !{{POCASI}}) state.weather = 'snow';   // se skutečným počasím nesněží, dokud ho Open-Meteo nepotvrdí
  // vzhled v odkazu (#zima-noc@lat,lon,km): sdílení ho má vždy, adresní řádek jen když ho člověk zvolil sám nebo přišel z odkazu
  let lookPinned = hashTokens.some((t) => SEASON_TOKEN[t] || t === 'noc' || t === 'soumrak');
  function lookTokens(all) {
    const tok = [];
    if (all || lookPinned) tok.push({ spring: 'jaro', summer: 'leto', autumn: 'podzim', winter: 'zima' }[state.season]);
    if (all || (lookPinned && !$('realTime').checked)) { if (state.night > 0.7) tok.push('noc'); else if (state.night > 0.25) tok.push('soumrak'); }
    return tok;
  }
  function writeHash(at = location.hash.split('@')[1]) {      // ostatní značky (vse, doplňky) zůstávají
    const keep = location.hash.slice(1).split('@')[0].split('-').filter((t) => t && !SEASON_TOKEN[t] && t !== 'noc' && t !== 'soumrak');
    const base = [...lookTokens(false), ...keep].join('-'), h = at ? `#${base}@${at}` : base ? `#${base}` : '';
    if (h !== location.hash) history.replaceState(null, '', h || location.pathname + location.search);
  }
  // ---------- stav hladiny jezera: nezávislý na ročním období (zimní krajina může mít vodu, holý led i sníh na ledu) ----------
  // voda | led | snih | nezname. Pořadí: prostředí běžící minihry → simulace ?jezero=voda|led|snih → živá data (jen když vzhled
  // nikdo nezvolil ručně ani nepřišel ze sdíleného odkazu) → nezname. Mimo zimní pohled je hladina vždy voda.
  // Živá data = odhad z počasí (api/jezero, nastroje/jezero_model.mjs), výchozí vypnuto.
  // „nezname“ není potvrzená voda ani led: kreslí se dosavadní zimní dlaždice a ilustrační dění se chová jako dosud (jezeroLed).
  // Jediný výpočet pro jádro i doplňky (view.jezero, view.led, getEnvironment); vrstvy dlaždic vyrábí jezero.sh.
  const jezeroPlatne = (v) => (['voda', 'tenky', 'led', 'poprasek', 'snih', 'tani'].includes(v) ? v : null);
  const stavJezera = ({ season, hra, sim, zive, rucni }) => (season !== 'winter' ? 'voda' : jezeroPlatne(hra) || jezeroPlatne(sim) || (!rucni && jezeroPlatne(zive)) || 'nezname');
  const jezeroLed = (stav, season) => season === 'winter' && !['voda', 'tenky', 'tani'].includes(stav);   // led, na kterém se v mapě něco děje (i neznámý stav: dosavadní chování zimy), tenký a tající led je bez lidí jako voda
  const JEZERO_SIM = jezeroPlatne(new URLSearchParams(location.search).get('jezero'));   // neplatná hodnota = bez simulace
  let jezeroHra = null;                                        // setEnvironment({ hraJezero }): jen po dobu hry
  let jezeroZive = null;                                       // odpověď api/jezero (odhad z počasí), jen s "jezero_zive" v mesto.json
  // živá odpověď platí jen jako odhad se známým dnem vstupů, nejvýš 3 dny starým; výpadek zdroje nebo stará data = neznámý stav
  const jezeroCerstve = (z, now) => (z && z.zdroj === 'odhad-pocasi' && now - Date.parse(z.estimatedAt) < 4 * 864e5 && now >= Date.parse(z.estimatedAt) ? jezeroPlatne(z.stav) : null);
  // živý režim: vzhled nikdo nezvolil ručně, nepřišel ze sdíleného odkazu a běží „Podle skutečného počasí“
  const jezeroRucni = () => lookPinned || !$('realWeather').checked;
  const jezero = () => stavJezera({ season: state.season, hra: jezeroHra, sim: JEZERO_SIM, zive: jezeroCerstve(jezeroZive, Date.now()), rucni: jezeroRucni() });
  const WIP = Object.values(TILES.chunks || {}).some((c) => c.status !== 'hotovo');


