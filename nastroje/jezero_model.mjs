// Odhad stavu hladiny jezera z počasí (Open-Meteo): voda | tenky | led | poprasek | snih | tani | nezname. Sdílí ho prostředník functions/api/jezero.js
// a testy; v prohlížeči neběží. Je to zjednodušený odhad vzhledu mapy, ne měření: nic neříká o nosnosti ani bezpečnosti ledu.
//   mráz:  A = součet denních průměrů pod nulou (°C·den); obleva ho ubírá TANI× rychleji. Led od ZAMRZ, voda až pod ROZTANI (hystereze).
//          Zamrznout může, až když voda vychladla: průměr vzduchu za VODA_DNI dní nejvýš VODA_T (pár ostrých mrazivých dnů po teplém týdnu nestačí)
//          a za PODZIM_DNI dní nejvýš PODZIM_T (mrazivý týden v listopadu taky ne, jezero ještě drží teplo).
//   vzhled ledu (věrohodná ilustrace, družicí neověřitelná): tenky = první TENKY_DNI dní po zamrznutí, dokud mráz nepřesáhne TENKY_MRAZ;
//          tani = průměr posledních TANI_DNI dní nad TANI_T; poprasek / snih podle sněhu napadlého na led (cm).
//   sníh:  jen sněžení po odhadnutém zamrznutí (snowfall_sum), ubírá ho obleva a déšť. Výška sněhu na souši (snow_depth) se
//          nepoužívá: sníh ležící na břehu neříká, že leží i na ledu, který zamrzl později.
// Prahy jsou pracovní, laděné u Máchova jezera na 32 družicových rozhodnutích Copernicus WIC ze zim 2017/18 až 2025/26
// (tests/vzorky/jezero_zimy.json; jen 3 z nich jsou led, voda/led sedí všech 32 v rozsahu zamrz 8–14, voda_dni 10–14, voda_t −1,25 až −0,75,
// roztani 6–10). Sníh na ledu družice nerozliší, ten je neověřený odhad.
export const PRAHY = { zamrz: 12, roztani: 8, voda_dni: 12, voda_t: -1, podzim_dni: 30, podzim_t: 2.5, tani: 2, max: 150, snih_od: 4, snih_do: 2.5, poprasek: 0.5, tenky_dni: 4, tenky_mraz: 25, tani_dni: 2, tani_t: 1.5, tani_snih: 1, dest_snih: 0.3, min_dni: 30, cerstve_dni: 2 };
export const VERZE = 1;

// dny = [{ den: 'RRRR-MM-DD', t: průměrná teplota °C, snih: cm nového sněhu, dest: mm }], od nejstaršího; null = chybí
export function odhad(dny, p = PRAHY) {
  const nezname = (duvod) => ({ verze: VERZE, stav: 'nezname', zdroj: duvod, observedAt: null, estimatedAt: null });
  const ok = (d) => d && Number.isFinite(d.t);
  if (!Array.isArray(dny)) return nezname('malo-dat');
  dny = dny.slice(Math.max(0, dny.findIndex(ok)));                          // Open-Meteo nemá průměr za nejstarší dny: kratší řada, ne výpadek
  if (dny.length < p.min_dni) return nezname('malo-dat');
  if (!dny.slice(-p.cerstve_dni).every(ok)) return nezname('vypadek');      // bez čerstvých vstupů se nehádá
  if (dny.filter((d) => !ok(d)).length > dny.length * 0.1) return nezname('vypadek');
  let A = 0, S = 0, led = false, snih = false, od = null, dni = 0;
  const okno = [];
  for (const d of dny) {
    if (!ok(d)) continue;                                                   // ojedinělý chybějící den: stav se nemění
    A = Math.max(0, Math.min(p.max, A + (d.t < 0 ? -d.t : -p.tani * d.t)));
    okno.push(d.t); if (okno.length > p.podzim_dni) okno.shift();
    const prumer = (n) => okno.length >= n && okno.slice(-n).reduce((a, b) => a + b, 0) / n;
    const vychladla = okno.length >= p.podzim_dni && prumer(p.voda_dni) <= p.voda_t && prumer(p.podzim_dni) <= p.podzim_t;
    if (led) dni++;
    if (!led && A >= p.zamrz && vychladla) { led = true; S = 0; snih = false; od = d.den; dni = 0; }
    else if (led && A <= p.roztani) { led = false; S = 0; snih = false; od = d.den; }
    if (led) {
      S = Math.max(0, S + (d.snih || 0) - (d.t > 0 ? p.tani_snih * d.t : 0) - p.dest_snih * (d.dest || 0));
      snih = snih ? S >= p.snih_do : S >= p.snih_od;
    }
  }
  const posl = dny[dny.length - 1];
  const taje = okno.slice(-p.tani_dni).reduce((a, b) => a + b, 0) / p.tani_dni > p.tani_t;
  const stav = !led ? 'voda' : snih ? 'snih' : taje ? 'tani' : S >= p.poprasek ? 'poprasek' : dni < p.tenky_dni && A < p.tenky_mraz ? 'tenky' : 'led';
  return { verze: VERZE, stav, zdroj: 'odhad-pocasi', observedAt: null, estimatedAt: posl.den, od, mraz: Math.round(A), snih_cm: Math.round(S * 10) / 10 };
}

// shortcut: stav před začátkem řady se nezná (začíná se od vody); ladilo se na okně 68 dní jako v provozu,
// po dlouhé zimě se sněhem starším než okno ukáže holý led. Kdyby to vadilo, brát delší řadu z archive-api.
// posledních 92 dní (víc předpovědní API nedává; denní průměr mívá jen za posledních ~68) do včerejška; dnešek je neúplný, proto se nebere
export const zdrojUrl = (lat, lon) => `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=temperature_2m_mean,snowfall_sum,rain_sum&past_days=92&forecast_days=1&timezone=Europe%2FPrague`;
export const zDenni = (j) => { const d = j?.daily; return d?.time ? d.time.map((den, i) => ({ den, t: d.temperature_2m_mean?.[i] ?? null, snih: d.snowfall_sum?.[i] ?? 0, dest: d.rain_sum?.[i] ?? 0 })) : null; };

export async function nacti(lat, lon, { fetchFn = fetch, timeout = 6000 } = {}) {
  try {
    const r = await fetchFn(zdrojUrl(lat, lon), { signal: AbortSignal.timeout(timeout), headers: { 'user-agent': 'izomapa-jezero/1.0' } });
    if (!r.ok) throw new Error(r.status);
    const dny = zDenni(await r.json());
    return odhad(dny ? dny.slice(0, -1) : null);
  } catch { return { verze: VERZE, stav: 'nezname', zdroj: 'vypadek', observedAt: null, estimatedAt: null }; }
}
