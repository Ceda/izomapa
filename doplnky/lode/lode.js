// Doplněk „Lodě a koupání“: ilustrační provoz na jezeře (assets/doplnky/lode.json).
// Parníky jezdí po trase lodní linky (čára [lat, lon], uzavřená smyčka nebo tam a zpět) a na zastávkách stojí; poloha
// se počítá z hodin, takže všichni návštěvníci vidí loď na stejném místě. Šlapadla bloumají kolem půjčoven, plachetnice
// křižují po jezeře (nebo po "plachetnice.oblast") podle větru (mimo mrtvý úhel, plachty na závětrné straně); každý úsek cesty se předem ověří, že vede po vodě dál od břehu.
// Kajaky a kánoe jezdí tam a zpět podél břehu (5–30 m od něj, mimo trasu parníku) a jejich poloha se počítá z hodin.
// V létě za jasného počasí se u pláží koupou lidé a na plážích leží, sedí a chodí k vodě (slunečníky, deky). Jen ve dne a v sezóně (v létě nejvíc, na jaře a na podzim málo,
// v zimě nic), za deště a mlhy méně. Lodě se kreslí jako vozidla mapy (kvádry stínované sluncem, obrys 1 px, cache
// podle druhu a směru), plavci po bodech 10 cm; lidé, kteří stojí, jdou nebo bruslí, jsou postavy chodců mapy (api.drawPerson). Lodě patří k vrstvě Doprava, plavci k vrstvě Lidé.
// V zimě (zimní dlaždice kreslí jezero jako led) jezdí po ledu ve dne za jasna lední jachty a snowkiteři (podle větru,
// v bezvětří skoro nikdo) a u břehu bruslí lidé ("zima" v datech). Ilustrační provoz, na led se smí jen v mrazivé zimě.
(() => {
  const ID = 'lode';
  const Izomapa = window.Izomapa;
  if (!Izomapa) return;
  let unsub = null, unsubClick = null, pop = null;

  const NDIR = 32;
  const SUNV = (() => { const v = [0.38, -0.68, 0.62], n = Math.hypot(...v); return v.map((q) => q / n); })();
  const lit = (rgb, d) => { const f = (0.62 + 0.42 * Math.max(0, d)) / 0.88; return `rgb(${rgb.map((q) => Math.min(255, Math.round(q * f))).join(',')})`; };
  const rnd = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const SEASON = { summer: 1, spring: 0.3, autumn: 0.3, winter: 0 };     // sezóna zhruba květen až září
  const WEATHER = { clear: 1, rain: 0.35, fog: 0.5, snow: 0 };
  const SL_COL = [[242, 196, 48], [214, 64, 40], [47, 111, 209], [236, 238, 236], [42, 163, 107]];
  const SAIL_COL = [[246, 246, 240], [246, 246, 240], [246, 246, 240], [214, 64, 40], [240, 200, 90]];
  const SKIN = ['#e8b894', '#d9a27c', '#f0c8a8', '#b97f5a'], CAPS = ['#d8352a', '#2f6fd1', '#f2c230', '#f2f0ea', '#2aa36b', '#e0629a'];
  const HAIR = ['#3a2a22', '#6b4a2e', '#c9a05a', '#1d1f24'];
  const layerOn = (id) => { const e = document.getElementById(id); return !e || e.checked; };
  // posun Europe/Prague proti UTC v sekundách (jízdní řád parníků je v pražském čase, ne v pásmu prohlížeče); jednou za minutu
  const PRG = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Prague', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  let offT = -1e15, off = 0;
  const pragueOff = (t) => {
    if (Math.abs(t - offT) > 60000) {
      const p = Object.fromEntries(PRG.formatToParts(new Date(t)).map((q) => [q.type, +q.value]));
      offT = t; off = Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - t) / 1000);
    }
    return off;
  };
  const pragueDay = (t) => new Date(t + pragueOff(t) * 1000).toISOString().slice(0, 10);   // pražské datum YYYY-MM-DD

  // plachetnice a vítr; WD = jednotkový vektor ve světě, kam vítr fouká (x na východ, y na sever), h = směr lodi
  // mrtvý úhel: blíž než ~45° proti větru nejede; stejně úzký kužel přímo po větru taky ne, aby se kurzy v průměru
  // vyrovnaly a plachetnice se za hodinu nesjely u závětrného břehu (jako kiteři na ledu)
  const NOGO = 0.8;
  const sailOk = (dx, dy, WD) => Math.abs(dx * WD[0] + dy * WD[1]) <= Math.cos(NOGO) * Math.hypot(dx, dy);
  const sailSide = (h, WD) => Math.cos(h) * -WD[1] + Math.sin(h) * WD[0] < 0 ? 'R' : 'L';   // R = plachta na levoboku (+t), vždy na závětrné straně
  const sailTrim = (h, WD) => Math.cos(h) * WD[0] + Math.sin(h) * WD[1] < 0 ? 0 : 1;   // 0 proti větru (plachta přitažená), 1 po větru (povolená)

  // modely lodí: kvádry [s0, s1, t0, t1, z0, z1, rgb] (s podél lodi dopředu, t napříč, z nahoru; metry)
  const WHITE = [238, 240, 238], GL = [64, 84, 108], DK = [44, 46, 50], WOOD = [150, 108, 66], BLUE = [40, 86, 160], SKN = [222, 172, 136];
  function model(kind, c) {
    const B = [];
    const box = (...a) => B.push(a);
    if (kind === 'sl') {                                      // šlapadlo 3 × 1,6 m: dva plováky, sedadlo, dva lidé
      box(-1.5, 1.5, -0.8, -0.42, 0, 0.35, c); box(-1.5, 1.5, 0.42, 0.8, 0, 0.35, c);
      box(-1.0, 1.0, -0.6, 0.6, 0.28, 0.4, WHITE);
      box(0.2, 0.7, -0.22, 0.22, 0.4, 0.7, c);                // kryt šlapacího kola
      box(-0.75, -0.5, -0.6, 0.6, 0.4, 0.95, c);             // opěradlo
      for (const t of [-0.3, 0.3]) { box(-0.5, -0.2, t - 0.17, t + 0.17, 0.4, 0.95, t < 0 ? [47, 111, 209] : [214, 64, 40]); box(-0.45, -0.25, t - 0.1, t + 0.1, 0.95, 1.2, SKN); }
    } else if (kind.startsWith('pl')) {                      // plachetnice 5 m: trup, kokpit, stěžeň, hlavní plachta a kosatka (stupňovitě)
      // plR1: strana plachet (R = +t) a povolení 0–1 podle větru (sailSide, sailTrim); šikmá plachta po kouscích, kvádry jsou podél os lodi
      const sd = kind[2] === 'R' ? 1 : kind[2] === 'L' ? -1 : 0, be = [0.3, 0.9][+kind[3] || 0] * sd;
      const sail = (s0, dir, L, z0, z1, n) => { for (let m = 0; m < n; m++) { const a = L * m / n, b2 = L * (m + 1) / n, s1 = s0 + dir * Math.cos(be) * a, s2 = s0 + dir * Math.cos(be) * b2, t1 = Math.sin(be) * a, t2 = Math.sin(be) * b2;
        box(Math.min(s1, s2), Math.max(s1, s2), Math.min(t1, t2) - 0.03, Math.max(t1, t2) + 0.03, z0, z1, c); } };
      box(-2.5, 1.9, -0.9, 0.9, 0, 0.5, WHITE); box(1.9, 2.5, -0.45, 0.45, 0, 0.5, WHITE);
      box(-2.5, 1.9, -0.92, 0.92, 0.12, 0.22, BLUE);
      box(-2.1, -0.5, -0.6, 0.6, 0.5, 0.6, WOOD);
      box(-1.7, -1.4, -0.4, -0.1, 0.6, 1.2, SKN);            // kormidelník
      box(0.55, 0.7, -0.06, 0.06, 0.5, 7.5, [190, 192, 196]);
      for (let k = 0; k < 6; k++) sail(0.55, -1, 3.0 * (1 - k / 6.5), 0.9 + k * 1.05, 1.95 + k * 1.05, sd ? 5 : 1);
      for (let k = 0; k < 5; k++) { const L = 1.7 * (1 - k / 5.5), t = sd * 0.35 * (k + 1) / 5;   // kosatka: z přídě ke stěžni, vyfouknutá na stejnou stranu
        box(0.7, 0.7 + L, Math.min(0, t) - 0.03, Math.max(0, t) + 0.03, 0.6 + k * 1.2, 1.8 + k * 1.2, c); }
    } else if (kind === 'jt') {                              // jetsurf 1,8 m s motorem vzadu, jezdec stojí bokem v neoprenu
      box(-0.9, 0.9, -0.3, 0.3, 0, 0.12, c); box(0.9, 1.1, -0.15, 0.15, 0, 0.1, c); box(-0.9, -0.5, -0.22, 0.22, 0.12, 0.2, DK);
      box(-0.35, 0.05, -0.18, 0.18, 0.12, 0.85, DK); box(-0.3, 0.1, -0.22, 0.22, 0.85, 1.4, [30, 32, 38]); box(-0.18, 0.02, -0.1, 0.1, 1.4, 1.65, [236, 238, 236]);
    } else if (kind === 'sp') {                              // paddleboard 3,2 m, jezdec stojí; pádlo kreslí lode.js zvlášť
      box(-1.6, 1.6, -0.4, 0.4, 0, 0.12, c); box(1.6, 1.9, -0.22, 0.22, 0, 0.1, c);
      box(-0.12, 0.12, -0.2, 0.2, 0.12, 0.9, [40, 52, 80]); box(-0.15, 0.15, -0.24, 0.24, 0.9, 1.45, [242, 196, 48]); box(-0.1, 0.1, -0.1, 0.1, 1.45, 1.7, SKN);
    } else if (kind === 'kj' || kind === 'kn') {             // kajak 4,6 m s jedním, kánoe 5,2 m se dvěma (vesty); pádla kreslí lode.js zvlášť, aby se hýbala
      const kn = kind === 'kn', hw = kn ? 0.42 : 0.3, L = kn ? 2.3 : 2.05;
      box(-L, L, -hw, hw, 0, kn ? 0.38 : 0.28, c); box(L, L + 0.4, -hw * 0.4, hw * 0.4, 0, kn ? 0.42 : 0.22, c); box(-L - 0.4, -L, -hw * 0.4, hw * 0.4, 0, kn ? 0.42 : 0.22, c);
      for (const s of kn ? [-1.3, 1.3] : [-0.1]) {
        box(s - 0.17, s + 0.13, -0.2, 0.2, 0.3, 0.82, s > 0 ? [214, 64, 40] : [242, 196, 48]);
        box(s - 0.11, s + 0.09, -0.1, 0.1, 0.82, 1.06, SKN);
      }
    } else if (kind[0] === 'j') {                            // lední jachta ~6 m: trup, příčník se dvěma bruslemi, řiditelná brusle vpředu, jezdec vleže
      const sd = kind === 'jL' ? -1 : 1;                     // plachta vyfouknutá na závětrnou stranu
      box(-2.6, 3.4, -0.16, 0.16, 0.35, 0.5, c);
      box(-1.25, -0.95, -2.3, 2.3, 0.35, 0.45, WOOD);
      for (const tt of [-2.2, 2.2]) box(-1.7, -0.5, tt - 0.05, tt + 0.05, 0, 0.35, DK);
      box(2.9, 3.8, -0.05, 0.05, 0, 0.35, DK);
      box(-2.4, -0.7, -0.28, 0.28, 0.5, 0.78, [214, 64, 40]); box(-0.7, -0.4, -0.22, 0.22, 0.5, 0.85, [240, 240, 236]);   // jezdec vleže a přilba
      box(0.85, 1.0, -0.06, 0.06, 0.5, 7.0, [190, 192, 196]);
      for (let k = 0; k < 6; k++) { const L = 3.2 * (1 - k / 6.5), tt = sd * 0.12 * (6 - k); box(0.85 - L, 0.85, tt - 0.03, tt + 0.03, 0.8 + k * 1.0, 1.85 + k * 1.0, [246, 246, 240]); }
    } else if (kind[0] === 'K') {                            // stojící loď (kotvici), délka z dat: Kp plachetnice se staženými plachtami, Kc motorový člun, Kd lodička na břehu
      const L = +kind.slice(2) / 4, hw = Math.max(0.55, L * 0.36);   // kind nese délku v půlmetrech, L je polovina délky
      if (kind[1] === 'd') {                                  // na břehu: trup bez stěžně, uvnitř dno
        const w = 0.7;                                         // boky a záď jako obruba, uvnitř tmavé dno (z výšky by plný kvádr vypadal jako prkno)
        box(-L, L - 0.5, -w, w, 0, 0.12, c); box(-L + 0.1, L - 0.55, -w + 0.1, w - 0.1, 0.12, 0.16, [70, 62, 54]);
        for (const t of [-1, 1]) box(-L, L - 0.5, t > 0 ? w - 0.1 : -w, t > 0 ? w : -w + 0.1, 0.12, 0.42, c);
        box(-L, -L + 0.1, -w, w, 0.12, 0.42, c); box(L - 0.5, L, -w * 0.45, w * 0.45, 0, 0.42, c); box(-0.15, 0.15, -w, w, 0.12, 0.3, WHITE);   // záď, příď, lavička
      } else {
        box(-L, L * 0.75, -hw, hw, 0, 0.55, WHITE); box(L * 0.75, L, -hw * 0.45, hw * 0.45, 0, 0.55, WHITE);
        box(-L, L * 0.75, -hw - 0.02, hw + 0.02, 0.14, 0.24, c);
        if (kind[1] === 'p') {
          box(-L * 0.25, L * 0.45, -hw * 0.6, hw * 0.6, 0.55, 0.85, WHITE); box(-L * 0.85, -L * 0.3, -hw * 0.6, hw * 0.6, 0.55, 0.62, WOOD);   // nástavba a kokpit
          box(L * 0.3, L * 0.3 + 0.14, -0.07, 0.07, 0.55, 0.55 + L * 2.6, [190, 192, 196]);                                               // stěžeň
          box(-L * 0.7, L * 0.3, -0.12, 0.12, 1.5, 1.75, c);                                                                              // ráhno s plachtou v obalu
        } else {
          box(-L * 0.1, L * 0.15, -hw * 0.7, hw * 0.7, 0.55, 1.0, GL); box(-L * 0.8, -L * 0.15, -hw * 0.7, hw * 0.7, 0.55, 0.7, [214, 206, 190]);   // čelní sklo a sedačky
        }
      }
    } else if (kind[0] === 'P') {                            // parník podle vzhledu z dat (c = spec lodi, viz shipModel)
      return shipModel(c, kind.includes('p'));
    }
    return B;
  }

  // parník: vzhled z dat lodi (delka, sirka, bok, salon, horni_paluba, stricha, kormidelna, stozar, lavice, barvy {…});
  // úseky [od, do] jsou podíly délky od zádě (0) k přídi (1). Bez "delka" vezme výchozí vzhled podle "typ" (maly / velky).
  const TYP = {
    maly: { delka: 16, sirka: 4, salon: [0.12, 0.72], kormidelna: [0.62, 0.74], barvy: { pruh: [40, 110, 170], strecha: [40, 110, 170] } },
    velky: { delka: 30, sirka: 6.4, salon: [0.08, 0.84], horni_paluba: true, stricha: [0.08, 0.66], kormidelna: [0.7, 0.82], barvy: { pruh: [36, 70, 140], stricha_okraj: [36, 70, 140] } },
  };
  const PEOPLE = [[214, 64, 40], [47, 111, 209], [240, 240, 236], [42, 163, 107], [242, 196, 48]];
  function shipModel(P, people) {
    const B = [], box = (...a) => B.push(a), C = P.barvy || {};
    const L = P.delka, hw = (P.sirka ?? L * 0.2) / 2, F = P.bok ?? (L > 20 ? 1.3 : 0.9), X = (f) => -L / 2 + f * L;
    const hull = C.trup ?? WHITE, roof = C.strecha ?? WHITE, win = C.okna ?? GL, nb = Math.min(L * 0.14, 3.5), bb = L / 2 - nb;
    const segs = [[-L / 2, bb, 1], ...[0.8, 0.55, 0.28].map((w, k) => [bb + nb * k / 3, bb + nb * (k + 1) / 3, w])];   // trup, příď ve třech zúžených stupních
    const band = (a, b, w, z0, z1, c) => {                   // pruh jen po bocích a na zádi (celá šířka by přebarvila palubu)
      box(a, b, -w - 0.04, -w + 0.08, z0, z1, c); box(a, b, w - 0.08, w + 0.04, z0, z1, c);
      if (a === -L / 2) box(a - 0.04, a + 0.08, -w, w, z0, z1, c);
    };
    for (const [a, b, w] of segs) {
      box(a, b, -hw * w, hw * w, 0, F, hull);
      if (C.dno) band(a, b, hw * w, 0, 0.3, C.dno);                                      // pruh u čáry ponoru (antifouling)
      if (C.pruh) band(a, b, hw * w, F - 0.4, F - 0.2, C.pruh);
      if (C.okraj) band(a, b, hw * w, F - 0.12, F + 0.08, C.okraj);                       // okraj paluby (dřevěný, tmavý)
    }
    const busy = [];                                          // úseky paluby pod salonem a kormidelnou (tam nejsou lavice ani lidé)
    let top = F;
    const sa = P.salon, Hs = P.salon_vyska ?? 2.0;
    if (sa) {
      const [a, b] = [X(sa[0]), Math.min(X(sa[1]), bb + nb / 3)], w = hw - 0.15;
      box(a, b, -w, w, F, F + Hs, C.salon ?? WHITE);
      box(a + 0.3, b - 0.3, -w - 0.02, w + 0.02, F + 0.75, F + Hs - 0.35, win);
      box(a - 0.1, b + 0.1, -w - 0.08, w + 0.08, F + Hs, F + Hs + 0.15, roof);
      top = F + Hs + 0.15; busy.push([a, b]);
    }
    const crowd = (a, b, z, w, seed) => {                     // cestující na otevřené palubě (jen když loď pluje)
      for (let s = a + 0.5, k = 0; s < b - 0.5; s += 1.3, k++) for (const t of [-w * 0.55, w * 0.1]) {
        if (!people || rnd(seed + k * 7 + t) > 0.55) continue;
        box(s, s + 0.4, t, t + 0.4, z, z + 1.1, PEOPLE[Math.abs(seed + k) % PEOPLE.length]); box(s + 0.05, s + 0.35, t + 0.05, t + 0.35, z + 1.1, z + 1.45, SKN);
      }
    };
    const rail = (a, b, w, z) => {                            // zábradlí: sloupky po 1,5 m a madlo
      for (let s = a; s <= b; s += 1.5) for (const t of [-w, w - 0.1]) box(s, s + 0.1, t, t + 0.1, z, z + 0.95, WHITE);
      for (const t of [-w, w - 0.1]) box(a, b, t, t + 0.1, z + 0.85, z + 0.97, WHITE);
    };
    if (sa && P.horni_paluba) {                               // otevřená horní paluba na střeše salonu
      const [a, b] = [X(sa[0]), Math.min(X(sa[1]), bb + nb / 3)];
      crowd(a + 0.5, b - 1, top, hw - 0.5, 300);
      rail(a, b, hw - 0.1, top);
      for (let s = a + 2; s < b - 1; s += 5) box(s, s + 0.5, -hw + 0.08, -hw + 0.2, top + 0.3, top + 0.8, [214, 64, 40]);   // záchranné kruhy
      if (P.stricha) {                                        // stříška na tenkých sloupcích
        const [c0, c1] = [X(P.stricha[0]), X(P.stricha[1])];
        for (let s = c0; s <= c1 + 0.01; s += Math.max(2, (c1 - c0) / 4)) for (const t of [-hw + 0.25, hw - 0.35]) box(s, s + 0.1, t, t + 0.1, top, top + 2.1, [200, 202, 206]);
        if (C.stricha_okraj) box(c0 - 0.05, c1 + 0.05, -hw + 0.05, hw - 0.05, top + 1.95, top + 2.15, C.stricha_okraj);
        box(c0, c1, -hw + 0.1, hw - 0.1, top + 2.1, top + 2.22, C.stricha ?? WHITE);
      }
    }
    if (P.kormidelna) {
      const [a, b] = [X(P.kormidelna[0]), X(P.kormidelna[1])], wk = Math.min(hw * 0.7, 1.4), m = (a + b) / 2;
      const z = sa && m > X(sa[0]) && m < X(sa[1]) ? top : F, hk = z > F && P.horni_paluba && P.stricha ? 2.6 : 1.9;   // na horní palubě se stříškou kouká nad ni
      box(a, b, -wk, wk, z, z + hk, C.kormidelna ?? WHITE);
      box(a + 0.15, b + 0.03, -wk - 0.03, wk + 0.03, z + hk - 0.9, z + hk - 0.3, win);
      box(a - 0.1, b + 0.1, -wk - 0.1, wk + 0.1, z + hk, z + hk + 0.15, C.kormidelna_strecha ?? roof);
      if (P.stozar) box(a + 0.3, a + 0.45, -0.07, 0.07, z + hk + 0.15, z + hk + 0.15 + P.stozar, [190, 192, 196]);
      busy.push([a, b]);
    }
    let s = -L / 2 + 0.4;                                     // otevřená hlavní paluba: lavice (napříč) a cestující
    for (const [a, b] of [...busy.sort((p, q) => p[0] - q[0]), [bb - 0.2, bb]]) {
      if (a - s > 1.2) {
        if (P.lavice) for (let q = s + 0.4; q < a - 0.5; q += 1.4) box(q, q + 0.35, -hw + 0.35, hw - 0.35, F, F + 0.45, WOOD);
        crowd(s, a, F, hw - 0.4, Math.round(s * 13));
      }
      s = Math.max(s, b + 0.3);
    }
    if (P.xmas && sa && P.horni_paluba) for (const s0 of treeS(P, X)) {                  // vánoční stromky na horní palubě
      box(s0 - 0.05, s0 + 0.05, -0.05, 0.05, top, top + 0.3, WOOD);
      for (let k = 0; k < 4; k++) { const r = 0.5 - k * 0.11; box(s0 - r, s0 + r, -r, r, top + 0.3 + k * 0.35, top + 0.7 + k * 0.35, [34, 96, 56]); }
    }
    return B;
  }
  const treeS = (P, X) => [X(P.salon[0]) + 0.9, X(P.stricha?.[1] ?? P.salon[1]) + 0.8];

  // vánoční výzdoba parníku ("vyzdoba"): řetězy světýlek po zábradlí přídě a horní paluby, po okraji a sloupcích stříšky,
  // ze stožáru k přídi a k zádi, na stromcích teplé; body [s, t, z, teplé] po ~0,5 m ve stejných souřadnicích jako shipModel
  function xmasLights(P) {
    const L = P.delka, hw = (P.sirka ?? L * 0.2) / 2, F = P.bok ?? (L > 20 ? 1.3 : 0.9), X = (f) => -L / 2 + f * L, nb = Math.min(L * 0.14, 3.5), bb = L / 2 - nb;
    const pts = [], line = (a, b) => { const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 0.5)); for (let k = 0; k <= n; k++) pts.push(a.map((v, i) => v + (b[i] - v) * k / n)); };
    const sa = P.salon, top = sa ? F + (P.salon_vyska ?? 2.0) + 0.15 : F, w = hw - 0.1, sa1 = sa ? Math.min(X(sa[1]), bb + nb / 3) : X(0.6), zr0 = F + 0.95;
    for (const t of [-w, w]) line([sa1, t, zr0], [bb + nb, 0, zr0]);
    if (sa && P.horni_paluba) {
      const a = X(sa[0]), z = top + 0.97;
      for (const [p, q] of [[[a, -w], [sa1, -w]], [[a, w], [sa1, w]], [[a, -w], [a, w]], [[sa1, -w], [sa1, w]]]) line([...p, z], [...q, z]);
      if (P.stricha) {
        const [c0, c1] = [X(P.stricha[0]), X(P.stricha[1])], zr = top + 2.22, ws = hw - 0.3;
        for (const [p, q] of [[[c0, -ws], [c1, -ws]], [[c0, ws], [c1, ws]], [[c0, -ws], [c0, ws]], [[c1, -ws], [c1, ws]]]) line([...p, zr], [...q, zr]);
        for (let s = c0; s <= c1 + 0.01; s += Math.max(2, (c1 - c0) / 4)) for (const t of [-ws, ws]) line([s, t, top], [s, t, zr]);
      }
      for (const s0 of treeS(P, X)) for (let k = 0; k < 10; k++) { const r = 0.5 - k * 0.04, an = k * 2.4; pts.push([s0 + Math.cos(an) * r, Math.sin(an) * r, top + 0.4 + k * 0.13, 1]); }
    } else for (const t of [-w, w]) line([X(0), t, zr0], [sa1, t, zr0]);
    if (P.stozar && P.kormidelna) {
      const a = X(P.kormidelna[0]), m = (a + X(P.kormidelna[1])) / 2, z = sa && m > X(sa[0]) && m < X(sa[1]) ? top : F, hk = z > F && P.horni_paluba && P.stricha ? 2.6 : 1.9;
      const tip = [a + 0.37, 0, z + hk + 0.15 + P.stozar];
      line(tip, [bb + nb, 0, zr0]); line(tip, [X(0), 0, top + 0.97]);
    }
    return pts;
  }

  Izomapa.registerPlugin(ID, {
    onInit(api) {
      const D = api.getPluginData(ID);
      if (!D || !D.voda) return;
      const W = (q) => api.latLonToWorld(q[0], q[1]);
      const toImg = api.toImg, gz = api.gz;
      // stromy na plážích (data čtverců mají jen stromy u cest) schovají lidi za korunou; jsou v souborech po čtvercích a stahují se, až je pláž vidět zblízka
      const maStromy = new Set();
      const stromy = (L) => { for (const k of L || []) if (!maStromy.has(k)) { maStromy.add(k); fetch(`doplnky/${ID}/stromy_${k}.json?${D.stromy[k]}`).then((r) => (r.ok ? r.json() : [])).then(api.addTrees).catch(() => {}); } };
      // plocha z prstenců: sudo-liché pravidlo, takže ostrovy (další prstence uvnitř) jsou díry
      const area = (rings) => {
        const E = []; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
        for (const r0 of rings) { const r = r0.map(W); for (let i = 0, j = r.length - 1; i < r.length; j = i++) E.push([r[j], r[i]]); for (const [x, y] of r) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } }
        const inside = (x, y) => { let c = false; for (const [[xj, yj], [xi, yi]] of E) if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; return c; };
        const dist = (x, y) => { let m = 1e9; for (const [a, b] of E) { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))); m = Math.min(m, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy)); } return m; };
        const near = (x, y) => { let m = 1e9, q = null; for (const [a, b] of E) { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy); if (d < m) { m = d; q = [a[0] + t * dx, a[1] + t * dy]; } } return q; };
        return { inside, dist, near, box: [x0, y0, x1, y1] };
      };
      const voda = area(D.voda), sailA = D.plachetnice?.oblast ? area(D.plachetnice.oblast) : null;
      const ok = (x, y, mg, A) => voda.inside(x, y) && voda.dist(x, y) > mg && (!A || A.inside(x, y));
      const legOk = (a, b, mg, A) => {                       // celý úsek po vodě (jezero je členité, rovná čára může přejít poloostrov)
        const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 10));
        for (let k = 1; k <= n; k++) if (!ok(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, mg, A)) return false;
        return true;
      };
      const pick = (cx, cy, R, mg, A, from, f) => {
        for (let k = 0; k < 40; k++) {
          const a = Math.random() * Math.PI * 2, r = R * Math.sqrt(Math.random()), x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
          if ((!f || f(x, y)) && ok(x, y, mg, A) && (!from || legOk(from, [x, y], mg, A))) return [x, y];
        }
        return null;
      };

      // vítr ve světových souřadnicích (kam fouká) pro plachetnice a zimu na ledu; prohlížeč zná jen směr na obrazovce, převod zpět z 00-zaklad.js
      const windOf = (w) => w && Number.isFinite(w.strength) && Number.isFinite(w.dx) && Number.isFinite(w.dy) ? w : null;   // neúplná odpověď modelu (NaN) = jako bez větru
      let WD = [0.7071, -0.7071], windSt = 1;                // bez skutečného větru jako kouř z komínů: vítr na obrazovce doprava
      const setWind = (w) => { if (!w) return; windSt = w.strength; const a = w.dx / 0.7071, c = -w.dy / 0.3536, e = (a + c) / 2, nn = (c - a) / 2, l = Math.hypot(e, nn); if (l > 1e-6) WD = [e / l, nn / l]; };

      // bloudící lodě: šlapadla u půjčoven, plachetnice po jezeře
      const boats = [];
      let n = 0;
      for (const P of D.pujcovny || []) {
        const h = W(P.q);
        for (let k = 0; k < (P.pocet ?? 5); k++, n++) {
          const p = pick(h[0], h[1], P.radius ?? 110, 6); if (!p) continue;
          boats.push({ kind: 'sl', c: SL_COL[n % SL_COL.length], x: p[0], y: p[1], home: h, R: P.radius ?? 110, mg: 6, v: 0.9 + rnd(n) * 0.4, q: rnd(n + 50), h: rnd(n + 7) * 6.28, wait: rnd(n + 3) * 20, len: 3 });
        }
      }
      const [bx0, by0, bx1, by1] = (sailA || voda).box, bc = [(bx0 + bx1) / 2, (by0 + by1) / 2], bR = Math.hypot(bx1 - bx0, by1 - by0) / 2;
      for (let k = 0; k < (D.plachetnice?.pocet ?? 0); k++, n++) {
        const p = pick(bc[0], bc[1], bR, 20, sailA); if (!p) continue;
        const v0 = 2.2 + rnd(n) * 1.2;
        boats.push({ kind: 'pl', c: SAIL_COL[k % SAIL_COL.length], x: p[0], y: p[1], home: null, mg: 20, v: v0, q: rnd(n + 50), h: rnd(n + 7) * 6.28, wait: rnd(n + 3) * 10, len: 5,
          next: (b) => { b.v = v0 * Math.min(1.3, 0.6 + 0.4 * windSt);   // slabý vítr = pomalu
            // cíl jen mimo mrtvý úhel; v úzké zátoce napříč větrem žádný není, po 3 marných pokusech (3 s čekání) proto i bez větru
            const t = pick(b.x, b.y, 600, b.mg, sailA, [b.x, b.y], (x, y) => sailOk(x - b.x, y - b.y, WD) && Math.hypot(x - b.x, y - b.y) >= 15);
            if (t) { b.nf = 0; return t; }
            if ((b.nf = (b.nf || 0) + 1) < 3) return null;
            b.nf = 0; return pick(b.x, b.y, 600, b.mg, sailA, [b.x, b.y], (x, y) => Math.hypot(x - b.x, y - b.y) >= 15); } });
      }
      // stojící lodě (kotvici: [záď], [příď]): uvázané u mola, motorové čluny, lodičky vytažené na břehu; v noci i mimo sezónu (v zimě je jezero zamrzlé)
      const KCOL = [BLUE, [30, 56, 120], [178, 40, 36], [42, 120, 90], [60, 62, 68]], DCOL = [[214, 64, 40], [238, 240, 238], [47, 111, 209], [242, 196, 48], [42, 163, 107]];
      const moored = (D.kotvici || []).filter((K) => K.q?.length === 2).map((K, i) => {
        const [a, b] = K.q.map(W), t = K.typ === 'clun' ? 'c' : K.typ === 'breh' ? 'd' : 'p', len = Math.max(2.5, Math.min(t === 'd' ? 4.2 : 12, Math.hypot(b[0] - a[0], b[1] - a[1])));
        return { kind: 'K' + t + Math.round(len * 2), c: K.barva || (t === 'd' ? DCOL : KCOL)[i % 5], x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, h: Math.atan2(b[1] - a[1], b[0] - a[0]), len, moving: false, stk: K.st };
      });
      function stepBoat(b, dt) {
        if (!b.t) {
          b.wait -= dt; if (b.wait > 0) return;
          const t = b.next ? b.next(b) : pick(b.home[0], b.home[1], b.R, b.mg, null, [b.x, b.y]);
          if (!t || Math.hypot(t[0] - b.x, t[1] - b.y) < 15) { b.wait = 3; return; }
          b.t = t;
        }
        const dx = b.t[0] - b.x, dy = b.t[1] - b.y, d = Math.hypot(dx, dy);
        let dh = Math.atan2(dy, dx) - b.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
        const tr = b.tr ?? 0.5; b.h += Math.max(-tr * dt, Math.min(tr * dt, dh));   // nejdřív se natočí, pak jede rovně po ověřeném úseku
        if (Math.abs(dh) > 0.35) { b.moving = false; return; }
        const s = Math.min(d, b.v * dt); b.x += dx / d * s; b.y += dy / d * s; b.moving = true;
        if (d - s < 0.5) { b.t = null; b.moving = false; b.wait = b.pause ? b.pause() : b.kind === 'pl' ? 2 + Math.random() * 8 : 5 + Math.random() * 25; }
      }

      // parníky: poloha z hodin na trase (stání na zastávkách, mezi nimi stálá rychlost). S "odjezdy" ["H:MM", …] (pražský čas)
      // vypluje loď jen v tu dobu na jedno kolo trasy (se "strida" každý druhý odjezd opačným směrem) a jinak stojí u první
      // zastávky nebo na "kotviste" [[záď], [příď]]; jezdí jen v ročních obdobích ze "sezona" (výchozí léto). "odjezdy": [] = jen kotví.
      // Bez "odjezdy" jezdí dokola celý den (posun = fáze 0–1 v rámci kola).
      const tripOf = (pts0, S) => {
        const pts = pts0.slice(), closed = Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 30;
        if (!closed) for (let k = pts.length - 2; k > 0; k--) pts.push(pts[k]);   // otevřená trasa: tam a zpět
        pts.push(pts[0]);
        const len = [0]; for (let k = 1; k < pts.length; k++) len.push(len[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
        const L = len[len.length - 1], V = S.rychlost ?? 2.0, DW = S.stani ?? (S.zastavky?.length > 1 ? 60 : 600);
        const stops = (S.zastavky || []).map((q) => { const w = W(q); let b = 0; pts.forEach((p, k) => { if (Math.hypot(p[0] - w[0], p[1] - w[1]) < Math.hypot(pts[b][0] - w[0], pts[b][1] - w[1])) b = k; }); return len[b] % L; }).sort((a, b) => a - b);
        const plan = []; let T = 0;                          // [začátek, s0, s1, stání?]
        if (!stops.length) { plan.push([0, 0, L, 0]); T = L / V; }
        stops.forEach((s, k) => { plan.push([T, s, s, 1]); T += DW; const s1 = k + 1 < stops.length ? stops[k + 1] : stops[0] + L; plan.push([T, s, s1, 0]); T += (s1 - s) / V; });
        const at = (s) => { s = ((s % L) + L) % L; let k = 1; while (k < len.length - 1 && len[k] < s) k++; const a = pts[k - 1], b = pts[k], f = (s - len[k - 1]) / ((len[k] - len[k - 1]) || 1); return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, b[0] - a[0], b[1] - a[1]]; };
        return { plan, T, at, V, DW0: stops.length ? DW : 0 };
      };
      const ships = (D.parniky || []).map((S, i) => {
        const P = S.delka ? S : { ...TYP[S.typ] || TYP.maly, ...S, barvy: { ...(TYP[S.typ] || TYP.maly).barvy, ...S.barvy } };
        const pts = (S.trasa || []).map(W), Fw = pts.length >= 2 ? tripOf(pts, S) : null;
        const kot = S.kotviste?.length === 2 ? S.kotviste.map(W) : null;
        const hms = (a) => a.map((hm) => { const [h, m] = String(hm).split(':'); return +h * 3600 + +(m || 0) * 60; });
        const dep = S.odjezdy ? hms(S.odjezdy) : S.odjezdy_dny ? [] : null;
        const dny = S.odjezdy_dny ? Object.fromEntries(Object.entries(S.odjezdy_dny).map(([d, a]) => [d, hms(a)])) : null;
        const vyz = S.vyzdoba ? { ...S.vyzdoba, lights: xmasLights(P), spec: { ...P, xmas: 1 }, specW: { ...P, xmas: 1, barvy: { ...P.barvy, okna: [255, 204, 110] } } } : null;
        return { i, nazev: S.nazev, popis: S.popis, spec: P, len: P.delka, F: Fw, Bw: Fw && S.strida ? tripOf(pts.slice().reverse(), S) : null, kot, dep, dny, vyz, sezona: S.sezona || ['summer'],
          off: Fw ? (S.posun ?? 0) * Fw.T : 0, q: rnd(i + 200) * 0.6 };
      }).filter((S) => S.F || S.kot);
      const drawnS = [];                                   // parníky na obrazovce v posledním snímku [x, y, š, v, loď] pro kliknutí
      const live = [];                                     // jedoucí parníky v tomto snímku {i, x, y, h, len} pro jiné doplňky (racci za lodí v doplňku ptaci)
      const liveB = [], liveI = [], liveK = [];            // lodičky (šlapadla, plachetnice), zimní provoz (bruslaři, jachty, kiteři) a kajaky nakreslené v tomto snímku
      // pro jiné doplňky (racci za lodí, minihry): jedoucí parníky, voda, kreslení lodě a příšery; lodička nebo zimní objekt
      // s b.skryt_do > Date.now() se do té doby nehýbe ani nekreslí (minihra ho převrhla a kreslí si ho sama); u kajaku platí
      // totéž pro jeho předlohu k.ref (poloha kajaku je z hodin)
      api.registerLib('lode', {
        parniky: live, lodicky: liveB, led: liveI, kajaky: liveK, area, voda, ships,
        drawShip: (ctx, view, b) => drawShip(ctx, view, b),
        drawNessie: (ctx, view, s, nt) => { const o = nes; nes = { ...o, ...s }; drawNessie(ctx, view, nt); nes = o; },   // s = {x, y oběť, mx, my hlava}
      });
      const tripPose = (R, tau) => {
        let k = R.plan.length - 1; while (k > 0 && R.plan[k][0] > tau) k--;
        const [t0, s0, s1, dwell] = R.plan[k], s = dwell ? s0 : s0 + (tau - t0) * R.V, p = R.at(dwell ? s0 + 1 : s);
        return { x: p[0], y: p[1], h: Math.atan2(p[3], p[2]), moving: !dwell };
      };
      // "odjezdy_dny" {"2026-12-06": ["16:00"], …}: zvláštní plavby v ty dny i mimo "sezona"; jen za dobrého počasí a ne po ledu (zima)
      const shipPose = (S, now, season, weather) => {        // null = nekreslit (bez jízdního řádu mimo podíl provozu řeší volající)
        if (!S.dep) return tripPose(S.F, ((now / 1000 + S.off) % S.F.T + S.F.T) % S.F.T);
        const dz = S.dny?.[pragueDay(now)], deps = [...(S.sezona.includes(season) ? S.dep : []), ...(dz && season !== 'winter' && weather !== 'rain' && weather !== 'fog' ? dz : [])].sort((a, b) => a - b);
        if (S.F && deps.length) {
          const sec = ((now / 1000 + pragueOff(now)) % 86400 + 86400) % 86400;
          for (let j = deps.length - 1; j >= 0; j--) {
            const d = sec - deps[j]; if (d < 0) continue;
            const R = S.Bw && j % 2 ? S.Bw : S.F;
            if (d < R.T - R.DW0) return tripPose(R, d + R.DW0);
            break;
          }
        }
        if (S.kot) { const [a, b] = S.kot; return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, h: Math.atan2(b[1] - a[1], b[0] - a[0]), moving: false }; }
        return { ...tripPose(S.F, 0), moving: false };
      };

      // parníky na stejné trase se potkají: jedoucí loď uhne doprava (míjejí se levoboky), při předjíždění rychlejší doleva;
      // vybočení roste plynule od vzdálenosti (délky lodí)/2 + 25 m, mimo vodu neuhne. pz = [[S, poloha]], polohy se mění na místě
      const uhni = (pz) => {
        const d = pz.map(() => [0, 0]);
        for (let a = 0; a < pz.length; a++) for (let b = a + 1; b < pz.length; b++) {
          const [A, p] = pz[a], [B, r] = pz[b];
          if (!p.moving && !r.moving) continue;
          const R = (A.len + B.len) / 2 + 25, f = Math.max(0, Math.min(1, 2 * (R - Math.hypot(p.x - r.x, p.y - r.y)) / R));
          if (!f) continue;
          const sep = ((A.spec.sirka || 3) + (B.spec.sirka || 3)) / 2 + 6, k = f * f * (3 - 2 * f);
          const proti = Math.cos(p.h - r.h) < 0, rychlejsiA = (A.F?.V || 0) > (B.F?.V || 0);
          for (const [i, q, sg] of [[a, p, proti || !rychlejsiA ? 1 : -1], [b, r, proti || rychlejsiA ? 1 : -1]]) {
            if (!q.moving) continue;
            const o = k * sep / (p.moving && r.moving ? 2 : 1) * sg;   // doprava od směru jízdy = (sin h, −cos h)
            d[i][0] += Math.sin(q.h) * o; d[i][1] -= Math.cos(q.h) * o;
          }
        }
        pz.forEach(([, p], i) => { const x = p.x + d[i][0], y = p.y + d[i][1]; if ((d[i][0] || d[i][1]) && voda.inside(x, y)) { p.x = x; p.y = y; } });
      };

      // koupající: body ve vodě do 22 m od pláže
      const swimmers = [];
      (D.plaze || []).forEach((P, bi) => {
        const A = area([P.q]), [x0, y0, x1, y1] = A.box, N = P.pocet ?? 30;
        for (let k = 0, tries = 0; k < N && tries < N * 80; tries++) {
          const x = x0 - 30 + rnd(bi * 9973 + tries * 2) * (x1 - x0 + 60), y = y0 - 30 + rnd(bi * 7919 + tries * 2 + 1) * (y1 - y0 + 60);
          if (!voda.inside(x, y) || A.inside(x, y) || A.dist(x, y) > 22 || voda.dist(x, y) < 1.5) continue;
          const z = bi * 1000 + k++;
          swimmers.push({ x, y, ph: rnd(z) * 6.28, kind: rnd(z + 1) < 0.25 ? 1 : rnd(z + 2) < 0.15 ? 2 : 0, skin: SKIN[z % SKIN.length], cap: rnd(z + 3) < 0.4 ? CAPS[z % CAPS.length] : HAIR[z % HAIR.length],
            suit: CAPS[(z + 2) % CAPS.length], ring: CAPS[(z + 4) % CAPS.length], q: rnd(z + 4) });
        }
      });

      // kajaky a kánoe: smyčka tam a zpět podél břehu (5–30 m od něj, 25 m od trasy parníku), poloha z hodin a z čísla lodi,
      // takže všichni návštěvníci je vidí na stejném místě; domov je u půjčoven a pláží
      const route = (x, y) => { let m = 1e9; for (const S of D.parniky || []) { const r = (S.trasa || []).map(W); for (let i = 1; i < r.length; i++) { const [a, b] = [r[i - 1], r[i]], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))); m = Math.min(m, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy)); } } return m; };
      const band = (x, y, lo = 5, hi = 30) => { if (!voda.inside(x, y)) return false; const d = voda.dist(x, y); return d >= lo && d <= hi && route(x, y) > 25; };
      const bandLeg = (a, b, lo, hi) => { const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 5)); for (let k = 1; k <= n; k++) if (!band(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, lo, hi)) return false; return true; };
      const homes = [...(D.pujcovny || []).map((P) => W(P.q)), ...(D.plaze || []).map((P) => { const r = P.q.map(W); return [r.reduce((a, q) => a + q[0], 0) / r.length, r.reduce((a, q) => a + q[1], 0) / r.length]; })];
      const kayaks = [];
      // jetsurfy (kajaky.jetsurfy = počet): stejná smyčka, ale 40–200 m od břehu, delší úseky a ~8 m/s
      const nK = homes.length ? D.kajaky?.pocet ?? 0 : 0, nJ = homes.length ? D.kajaky?.jetsurfy ?? 0 : 0;
      for (let k = 0; k < nK + nJ; k++) {
        const js = k >= nK, lo = js ? 40 : 5, hi = js ? 200 : 30, R = js ? 400 : 150;
        const h = homes[k % homes.length], z = 900 + k * 61; let p = null;
        for (let t = 0; t < 200 && !p; t++) { const a = rnd(z + t * 2) * 6.283, r = R * Math.sqrt(rnd(z + t * 2 + 1)), q = [h[0] + Math.cos(a) * r, h[1] + Math.sin(a) * r]; if (band(...q, lo, hi)) p = q; }
        if (!p) continue;
        const pts = [p];
        for (let leg = 0, t = 0; leg < 10 && t < 400; t++) {
          const a = rnd(z + 500 + t * 2) * 6.283, L = (js ? 60 : 20) + rnd(z + 501 + t * 2) * (js ? 120 : 40), c = pts[pts.length - 1], q = [c[0] + Math.cos(a) * L, c[1] + Math.sin(a) * L];
          if (Math.hypot(q[0] - h[0], q[1] - h[1]) < R + 110 && bandLeg(c, q, lo, hi)) { pts.push(q); leg++; }
        }
        if (pts.length < 2) continue;
        for (let i = pts.length - 2; i >= 0; i--) pts.push(pts[i]);   // tam a zpět
        const len = [0]; for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
        kayaks.push({ kind: js ? 'jt' : rnd(z + 7) < (D.kajaky?.paddleboardy ?? 0.3) ? 'sp' : rnd(z + 3) < 0.35 ? 'kn' : 'kj', c: [[214, 64, 40], [236, 128, 32], [42, 163, 107], [47, 111, 209], [236, 238, 236]][k % 5], pts, len, v: js ? 7 + rnd(z + 4) * 3 : 1.0 + rnd(z + 4) * 0.5, off: rnd(z + 5) * 1e4, q: rnd(z + 6) });
      }
      const kayakPose = (K, now) => {
        const L = K.len[K.len.length - 1], s = ((now / 1000 * K.v + K.off) % L + L) % L; let i = 1; while (i < K.len.length - 1 && K.len[i] < s) i++;
        const a = K.pts[i - 1], b = K.pts[i], f = (s - K.len[i - 1]) / ((K.len[i] - K.len[i - 1]) || 1);
        return { x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f, h: Math.atan2(b[1] - a[1], b[0] - a[0]), moving: true, kind: K.kind, c: K.c, len: { kn: 5.2, sp: 3.5, jt: 4 }[K.kind] ?? 4.6, paddle: K.kind === 'jt' ? undefined : now / 1000 * (K.kind === 'sp' ? 1.6 : 2.4) + K.off };
      };

      // lidé na plážích (plaze[].lezaci): leží na dekách, sedí, chodí k vodě a zpět, děti; slunečníky. Místa pevně podle čísla pláže
      // a postavy, chůze k vodě podle hodin: všichni návštěvníci vidí totéž
      // zakrytí stromem nebo domem se u postav neptá každý snímek: stojící stačí jednou za 2 s, jdoucí za 0,3 s (rozložené podle q)
      const skryte = (o, x, y, z, now, ms) => { if (!(now < o.hT)) { o.hid = api.occluded(x, y, z); o.hT = now + ms * (0.75 + 0.5 * o.q); } return o.hid; };
      const kmen = (x, y) => (D.kmeny || []).some((t) => Math.hypot(t[0] - x, t[1] - y) < 1.2);   // deka pod korunou ano, postava v kmeni ne (kmeny jsou v datech, nezávisí na stažení stromů)
      const TOWEL = ['#e8402a', '#2f6fd1', '#f2c230', '#f2f0ea', '#2aa36b', '#e0629a', '#7a3fa8'], beach = [], plazeO = [];
      (D.plaze || []).forEach((P, bi) => {
        const A = area([P.q]), [x0, y0, x1, y1] = A.box, N = P.lezaci ?? 0;
        plazeO.push([P, [(x0 + x1) / 2, (y0 + y1) / 2], Math.hypot(x1 - x0, y1 - y0) * 2.5 + 100]);   // střed a dosah v px obrazu (0,2 m/px)
        for (let k = 0, t = 0; k < N && t < N * 80; t++) {
          const z = 3000 + bi * 7001 + t * 3, x = x0 + rnd(z) * (x1 - x0), y = y0 + rnd(z + 1) * (y1 - y0);
          if (!A.inside(x, y) || A.dist(x, y) < 1.5 || voda.inside(x, y) || kmen(x, y)) continue;
          const w = bi * 1000 + k++, r = rnd(w + 7), o = { x, y, q: rnd(w + 8), d: rnd(w + 9) < 0.5 ? 1 : -1, skin: SKIN[w % SKIN.length], hair: HAIR[w % HAIR.length], suit: CAPS[(w + 1) % CAPS.length], towel: TOWEL[w % TOWEL.length], oi: w % 160 };
          o.m = r < 0.45 ? 'lie' : r < 0.7 ? 'sit' : r < 0.85 ? 'walk' : 'kid';
          if (o.m === 'walk') { const wq = voda.near(x, y), d = Math.hypot(wq[0] - x, wq[1] - y); o.wq = [x + (wq[0] - x) * (d + 1.5) / d, y + (wq[1] - y) * (d + 1.5) / d]; o.T = 2 * (d + 1.5) / 1.1 + 40 + rnd(w + 10) * 60; o.off = rnd(w + 11) * o.T; }
          beach.push(o);
          if (o.m === 'lie' && rnd(w + 12) < 0.35 && !kmen(x + 0.6, y - 0.6)) beach.push({ m: 'umb', x: x + 0.6, y: y - 0.6, q: o.q, c: [CAPS[w % CAPS.length], CAPS[(w + 3) % CAPS.length]] });   // slunečník trochu před dekou, aby ji kryl
        }
      });
      const beachPos = (o, now) => {
        if (o.m !== 'walk') return [o.x, o.y, 0];
        const ph = ((now / 1000 + o.off) % o.T + o.T) % o.T, d = Math.hypot(o.wq[0] - o.x, o.wq[1] - o.y), tw = d / 1.1, rest = (o.T - 2 * tw) / 2;
        const f = ph < tw ? ph / tw : ph < tw + rest ? 1 : ph < 2 * tw + rest ? 1 - (ph - tw - rest) / tw : 0, mv = ph < tw ? 1 : ph >= tw + rest && ph < 2 * tw + rest ? -1 : 0;   // k vodě, zpět, stojí
        return [o.x + (o.wq[0] - o.x) * f, o.y + (o.wq[1] - o.y) * f, mv];
      };

      const Z = D.zima || {}, ice = [];
      const legTo = (b, ang, L0, L1) => {                    // dlouhý rovný úsek přes led pod úhlem k větru, ověřený po celé délce
        for (let k = 0; k < 24; k++) {
          const a = Math.atan2(WD[1], WD[0]) + (Math.random() < 0.5 ? -1 : 1) * (ang[0] + Math.random() * (ang[1] - ang[0])), L = L0 + Math.random() * (L1 - L0);
          const p = [b.x + Math.cos(a) * L, b.y + Math.sin(a) * L];
          if (ok(p[0], p[1], b.mg) && legOk([b.x, b.y], p, b.mg)) return p;
        }
        return pick(b.x, b.y, 300, b.mg, null, [b.x, b.y]);
      };
      (Z.bruslari || []).forEach((P, bi) => {
        const h = W(P.q);
        for (let k = 0; k < (P.pocet ?? 12); k++) {
          const z = 500 + bi * 100 + k, p = pick(h[0], h[1], P.radius ?? 140, 8); if (!p) continue;
          ice.push({ kind: 'br', oi: z % 160, x: p[0], y: p[1], home: h, R: P.radius ?? 140, mg: 8, v: 2 + rnd(z) * 2.5, tr: 3, q: rnd(z + 1), h: rnd(z + 2) * 6.28, wait: rnd(z + 3) * 8,
            ph: rnd(z + 4) * 6.28, next: (b) => pick(b.home[0], b.home[1], b.R, b.mg, null, [b.x, b.y]), pause: () => 1 + Math.random() * 6 });
        }
      });
      for (let k = 0; k < (Z.jachty ?? 0); k++) {            // lední jachty: napříč větrem (nejrychlejší kurz), dlouhé dráhy
        const z = 700 + k, p = pick(bc[0], bc[1], bR, 30); if (!p) continue;
        ice.push({ kind: 'lj', c: [[214, 64, 40], [47, 111, 209], [242, 196, 48], [238, 240, 238]][k % 4], x: p[0], y: p[1], mg: 30, v: 9 + rnd(z) * 5, tr: 1.2, q: rnd(z + 1), h: rnd(z + 2) * 6.28, wait: rnd(z + 3) * 10, len: 6,
          next: (b) => legTo(b, [1.2, 1.95], 250, 700), pause: () => 2 + Math.random() * 6 });
      }
      for (let k = 0; k < (Z.kitari ?? 0); k++) {            // snowkiting: jízdy napříč větrem tam a zpět (jen po větru by se za hodinu všichni sjeli u závětrného břehu)
        const z = 800 + k, p = pick(bc[0], bc[1], bR, 30); if (!p) continue;
        ice.push({ kind: 'kt', oi: z % 160, x: p[0], y: p[1], mg: 30, v: 6 + rnd(z) * 4, tr: 1.5, q: rnd(z + 1), h: rnd(z + 2) * 6.28, wait: rnd(z + 3) * 10, len: 2,
          kite: [['#e8402a', '#f2c230'], ['#2f6fd1', '#f2f0ea'], ['#2aa36b', '#f2c230'], ['#e0629a', '#1d1f24']][k % 4], ph: rnd(z + 4) * 6.28,
          next: (b) => legTo(b, [1.2, 1.95], 150, 450), pause: () => 3 + Math.random() * 10 });
      }

      // obrázek lodi (cache podle druhu, barvy a směru): kvádry od nejnižších a nejvzdálenějších, obrys 1 px
      const SPR = new Map();
      function sprite(kind, c, k) {
        const key = kind + c + k; if (SPR.has(key)) return SPR.get(key);
        const a = k / NDIR * Math.PI * 2, fx = Math.cos(a), fy = Math.sin(a), sxv = -fy, syv = fx;
        const O = toImg(0, 0, 0), R = (s, t, h) => { const p = toImg(fx * s + sxv * t, fy * s + syv * t, h); return [p[0] - O[0], p[1] - O[1]]; };
        const vis = (nx, ny) => nx + ny < 0, sun = (nx, ny, nz) => nx * SUNV[0] + ny * SUNV[1] + nz * SUNV[2];
        const boxes = model(kind, c).map((b) => [b, b[4], R((b[0] + b[1]) / 2, (b[2] + b[3]) / 2, 0)[1]]).sort((p, q) => p[1] - q[1] || p[2] - q[2]);
        const faces = [];
        for (const [[s0, s1, t0, t1, z0, z1, rgb]] of boxes) {
          for (const [nx, ny, P0, P1] of [[fx, fy, [s1, t0], [s1, t1]], [-fx, -fy, [s0, t1], [s0, t0]], [sxv, syv, [s1, t1], [s0, t1]], [-sxv, -syv, [s0, t0], [s1, t0]]])
            if (vis(nx, ny)) faces.push([[R(P0[0], P0[1], z0), R(P1[0], P1[1], z0), R(P1[0], P1[1], z1), R(P0[0], P0[1], z1)], lit(rgb, sun(nx, ny, 0))]);
          faces.push([[R(s0, t0, z1), R(s1, t0, z1), R(s1, t1, z1), R(s0, t1, z1)], lit(rgb, sun(0, 0, 1))]);
        }
        let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
        for (const [pts] of faces) for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
        x0 = Math.floor(x0) - 1; y0 = Math.floor(y0) - 1;
        const cw = Math.ceil(x1) - x0 + 2, chh = Math.ceil(y1) - y0 + 2, cv = document.createElement('canvas'); cv.width = cw; cv.height = chh;
        const g = cv.getContext('2d');
        for (const [pts, fill] of faces) { g.fillStyle = fill; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x - x0, y - y0) : g.moveTo(x - x0, y - y0))); g.closePath(); g.fill(); }
        const im = g.getImageData(0, 0, cw, chh), d = im.data, solid = new Uint8Array(cw * chh);
        for (let i = 0; i < cw * chh; i++) { solid[i] = d[i * 4 + 3] >= 110 ? 1 : 0; d[i * 4 + 3] = solid[i] ? 255 : 0; }
        for (let y = 0; y < chh; y++) for (let x = 0; x < cw; x++) {
          const i = y * cw + x; if (solid[i]) continue;
          if ((x > 0 && solid[i - 1]) || (x < cw - 1 && solid[i + 1]) || (y > 0 && solid[i - cw]) || (y < chh - 1 && solid[i + cw])) d.set([27, 28, 34, 255], i * 4);
        }
        g.putImageData(im, 0, 0);
        const spr = { c: cv, x0, y0 }; SPR.set(key, spr); return spr;
      }

      // Lochneska (vtip, "prisera"): v každém okně interval_min minut se s pravděpodobností "sance" (výchozí 0,5) jednou vynoří
      // u lodi, kajaku nebo plavce na vodě, spolkne ho (do konce okna se nekreslí) a zase se ponoří. Okno a chvíle z hodin;
      // oběť z kajaků a plavců vyjde všem stejně, šlapadla a plachetnice bloumají u každého návštěvníka jinak. ?lochneska=1 = hned a každých 35 s.
      const PR = D.prisera, NTEST = new URLSearchParams(location.search).get('lochneska') === '1', T0 = Date.now();
      const NWIN = NTEST ? 35 : Math.max(3, PR?.interval_min ?? 20) * 60, NEP = 26, GULP = 8;
      let nes = null;                                      // {w, t0, ref, x, y (oběť), mx, my (příšera), p (zastavená poloha kajaku)}
      const drawnN = [];                                   // příšera na obrazovce [x, y, š, v] pro kliknutí
      if (NTEST) window.lochneska = () => nes;           // test: stav epizody v konzoli
      const nesWindow = (now) => {
        if (NTEST) { const w = Math.floor((now - T0) / 1000 / NWIN); return { w, t0: T0 + (w * NWIN + 1.5) * 1000 }; }
        if (!PR) return null;
        const w = Math.floor(now / 1000 / NWIN);
        return rnd(w * 1.7 + 11) < (PR.sance ?? 0.5) ? { w, t0: (w * NWIN + 60 + rnd(w * 3.1 + 7) * (NWIN - NEP - 120)) * 1000 } : null;
      };
      const nesSpot = (x, y) => {                          // příšera 4 m od oběti směrem od břehu, sama aspoň 4 m od břehu a nezakrytá korunami u břehu
        const nq = voda.near(x, y), d0 = Math.atan2(y - nq[1], x - nq[0]);
        for (const da of [0, 0.7, -0.7, 1.4, -1.4, Math.PI]) { const p = [x + Math.cos(d0 + da) * 4, y + Math.sin(d0 + da) * 4]; if (ok(p[0], p[1], 4) && !api.occluded(p[0], p[1], gz(p[0], p[1]) + 1)) return p; }
        return null;
      };
      const nesStart = (W0, view, cand) => {
        let c = cand[Math.floor(rnd(W0.w * 5.3 + 2) * cand.length)];
        if (NTEST) {                                       // test: oběť nejblíž středu obrazovky, bez oběti jen vynoření
          const cx = (view.cw / 2 - view.ox) / view.sx, cy = (view.ch / 2 - view.oy) / view.sx, dd = (q) => { const p = toImg(q[1], q[2], 0); return Math.hypot(p[0] - cx, p[1] - cy); };
          c = cand.sort((a, b) => dd(a) - dd(b)).find((q) => nesSpot(q[1], q[2]));   // nejbližší, u které se příšera vynoří na očích
          for (let k = 0; k < 1500 && !c; k++) {             // nikdo na vodě: místo na vodě nejblíž středu obrazovky
            const q = [null, voda.box[0] + rnd(k * 2) * (voda.box[2] - voda.box[0]), voda.box[1] + rnd(k * 2 + 1) * (voda.box[3] - voda.box[1])];
            if (ok(q[1], q[2], 8)) cand.push(q);
            if (k === 1499) c = cand.sort((a, b) => dd(a) - dd(b)).find((q) => nesSpot(q[1], q[2]));
          }
        }
        const m = c && nesSpot(c[1], c[2]);
        return m ? { w: W0.w, t0: W0.t0, ref: c[0], x: c[1], y: c[2], p: c[3], mx: m[0], my: m[1] } : { w: W0.w, none: true };
      };
      const NG = '#3f8f4a', ND = '#2c6b37', NL = '#8fc47a', NO = 'rgba(24,26,32,0.9)';
      function drawNessie(ctx, view, nt) {
        drawnN.length = 0;
        const { sx, ox, oy } = view, hpx = Math.abs(toImg(0, 0, 1)[1] - toImg(0, 0, 0)[1]), bp = hpx * 0.25 * sx;   // článek 25 cm
        const z = gz(nes.mx, nes.my), A = toImg(nes.mx, nes.my, z), V = toImg(nes.x, nes.y, gz(nes.x, nes.y));
        if (bp < 0.5 || !view.vis(A[0], A[1], 80) || api.occluded(nes.mx, nes.my, z + 1)) return;
        const X = ox + A[0] * sx, Y = oy + A[1] * sx, vx = (V[0] - A[0]) * sx / bp, vy = (V[1] - A[1]) * sx / bp, dir = vx < 0 ? -1 : 1;
        const ring = (px, py, a) => {                      // kruhy na vodě: elipsy 2:1, rozbíhají se a blednou
          if (a < 0 || a > 5) return;
          ctx.strokeStyle = 'rgba(236,246,255,0.8)'; ctx.lineWidth = Math.max(1, bp * 0.3);
          for (let k = 0; k < 3; k++) { const r = (a * 1.8 - k * 1.1) * hpx * sx; if (r <= 0) continue; ctx.globalAlpha = 0.7 * (1 - a / 5); ctx.beginPath(); ctx.ellipse(px, py, r, r / 2, 0, 0, 6.2832); ctx.stroke(); }
          ctx.globalAlpha = 1;
        };
        ring(X, Y, nt); ring(X + vx * bp, Y + vy * bp, nt - GULP); ring(X, Y, nt - 15);
        const rise = Math.max(0, Math.min(1, nt / 3, (19 - nt) / 4)), sink = (1 - rise) * 22;
        if (rise <= 0) return;
        const H0 = [dir * 9, -16], ease = (f) => f * f * (3 - 2 * f), lerp = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
        const neckUp = ease(Math.max(0, Math.min(1, (nt - 3) / 3))), Vt = [vx, vy - 1];
        let head = lerp([dir * 6, -2], H0, neckUp), open = nt > 5.5 && nt < GULP;
        if (nt > 6.5 && nt < GULP) head = lerp(H0, Vt, ease((nt - 6.5) / 1.5));                  // výpad k oběti
        else if (nt >= GULP && nt < 9.5) head = lerp(Vt, H0, ease((nt - GULP) / 1.5));          // a zpátky nahoru
        else if (nt >= 9.5 && nt < 14) head = [H0[0], H0[1] + (Math.sin(nt * 9) > 0 ? 1 : 0)]; // žvýká
        const clip = rise < 1;                             // při vynořování a ponoru je vidět jen část nad hladinou
        if (clip) { ctx.save(); ctx.beginPath(); ctx.rect(X - 60 * bp, Y - 60 * bp, 120 * bp, 60 * bp); ctx.clip(); }
        const R = (bx, by, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(X + (dir > 0 ? bx : -bx - w) * bp), Math.round(Y + (by + sink) * bp), Math.ceil(w * bp), Math.ceil(h * bp)); };
        const RO = (bx, by, w, h, c) => { const e = Math.max(1, bp * 0.4) / bp; R(bx - e, by - e, w + 2 * e, h + 2 * e, NO); R(bx, by, w, h, c); };
        for (const [cx, w, h] of [[-16, 2, 1], [-11, 4, 2], [-5, 6, 4], [1, 6, 3]]) for (let i = 0; i < h; i++) {   // ocas a hrby, stupňovitě
          const ww = Math.max(1, Math.round(w * Math.sqrt(1 - (i / h) ** 2))); RO(cx - ww / 2, -i - 1, ww, 1, i === h - 1 ? NL : NG);
        }
        const P0 = [6, 0], P2 = [head[0] * dir, head[1]], C = [6, P2[1] * 0.6], segs = [];   // krk: Bézierova křivka v souřadnicích bez zrcadlení
        for (let k = 0; k <= 14; k++) { const f = k / 14, g = 1 - f; segs.push([g * g * P0[0] + 2 * g * f * C[0] + f * f * P2[0], g * g * P0[1] + 2 * g * f * C[1] + f * f * P2[1], 3.2 - f * 1.2]); }
        for (const [x, y, w] of segs) RO(x - w / 2, y - w / 2, w, w, NG);
        for (const [x, y, w] of segs) R(x + w / 2 - 0.8, y - w / 2 + 0.3, 0.8, w - 0.6, NL);   // světlejší hrdlo vpředu
        const [hx, hy] = P2;                                // hlava: čumák dopředu, oko vzadu nahoře, otevřená tlama
        RO(hx - 1.5, hy - 2, 5, 2, NG); RO(hx - 1.5, hy + (open ? 1 : 0), 4.5, 1, ND);
        if (open) R(hx - 1, hy, 4, 1, '#a8323a');
        R(hx - 0.5, hy - 1.6, 1, 1, '#f2f0ea'); R(hx, hy - 1.6, 0.5, 0.6, '#1b1c22'); R(hx + 2.8, hy - 1.8, 0.4, 0.4, '#1b1c22');
        if (clip) ctx.restore();
        const sp = nt - GULP;                               // šplouchnutí v místě oběti
        if (sp >= 0 && sp < 1.2) { ctx.fillStyle = '#eef6ff'; for (let k = 0; k < 10; k++) { const a = rnd(k + 70) * 6.28, v = 3 + rnd(k + 80) * 4; R(dir * (vx + Math.cos(a) * v * sp), vy - (v * 2.2 * sp - 9 * sp * sp) + Math.sin(a) * sp * 2 - sink, 0.8, 0.8, '#eef6ff'); } }
        drawnN.push(X - 18 * bp, Y - 22 * bp + sink * bp, 36 * bp, 24 * bp);
      }

      // vánoční výzdoba ("vyzdoba" {od, do} jako "MM-DD", přes Nový rok taky): podle pražského data, jen v podzimním a zimním pohledu
      const xmasOn = (S, view) => {
        if (!S.vyz || (view.season !== 'autumn' && view.season !== 'winter')) return false;
        const md = pragueDay(Date.now()).slice(5), { od, do: dd } = S.vyz;
        return od <= dd ? md >= od && md <= dd : md >= od || md <= dd;
      };
      const shipItem = (S, p, view) => {
        const x = xmasOn(S, view), warm = x && view.night > 0.3;
        return { ...p, kind: 'P' + S.i + (p.moving ? 'p' : '') + (x ? (warm ? 'xw' : 'x') : ''), c: x ? (warm ? S.vyz.specW : S.vyz.spec) : S.spec, len: S.len, ship: S, xl: x ? S.vyz.lights : null };
      };
      function drawShip(ctx, view, b, ix, iy, z) {
        const { sx, ox, oy } = view;
        if (ix === undefined) { [ix, iy] = toImg(b.x, b.y, gz(b.x, b.y)); z = gz(b.x, b.y) + 0.5; if (!view.vis(ix, iy, 200)) return; }
        const k = ((Math.round(b.h / (Math.PI * 2) * NDIR) % NDIR) + NDIR) % NDIR, spr = sprite(b.kind === 'pl' ? 'pl' + sailSide(b.h, WD) + sailTrim(b.h, WD) : b.kind, b.c, k);
        api.drawOccluded(spr.c, ix + spr.x0, iy + spr.y0, spr.c.width, spr.c.height, b.x, b.y, z, view);   // stromy a domy na břehu loď zakryjí
        if (b.ship) drawnS.push([ox + (ix + spr.x0) * sx, oy + (iy + spr.y0) * sx, spr.c.width * sx, spr.c.height * sx, b.ship]);
        if (!b.xl || sx < 0.2) return;
        const z0 = gz(b.x, b.y); if (api.occluded(b.x, b.y, z0 + 3)) return;          // světýlka: za stromem na břehu celá loď schovaná
        const fx = Math.cos(b.h), fy = Math.sin(b.h), n = view.night || 0, q = Math.max(1, Math.round(sx * 0.7)), tt = view.now / 1000;
        for (let i = 0; i < b.xl.length; i++) {
          const [s, t, zz, warm] = b.xl[i], p = toImg(b.x + fx * s - fy * t, b.y + fy * s + fx * t, z0 + zz);
          const X = Math.round(ox + p[0] * sx), Y = Math.round(oy + p[1] * sx), tw = 0.75 + 0.25 * Math.sin(tt * 2.3 + i * 1.7);
          ctx.fillStyle = warm ? '#ffd27a' : i % 5 ? '#e6f2ff' : '#8fc4ff';
          ctx.globalAlpha = (0.35 + 0.65 * n) * tw; ctx.fillRect(X - (q >> 1), Y - (q >> 1), q, q);
          if (n > 0.3) { ctx.globalAlpha = 0.3 * n * tw; ctx.fillRect(X - q, Y - q, q * 3, q * 3); }   // záře za tmy
        }
        ctx.globalAlpha = 1;
      }

      // čeřiny na jezeře podle skutečného větru (model Open-Meteo, ne měření nad jezerem): body v mřížce obrazu po RG px
      // (poloha a fáze z hashe buňky, všude stejné), kreslí se jen tam, kde je podle masky jezera voda; čárka napříč větrem,
      // se silou větru jich je víc, jsou delší a rychleji se unášejí, od ~6 m/s výraznější (beránci). Bez dat o větru nic.
      const MS = 8;
      const rip = (() => {
        const rings = D.voda.map((r) => r.map(W).map(([x, y]) => toImg(x, y, gz(x, y))));
        let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
        for (const r of rings) for (const [x, y] of r) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
        const w = Math.ceil((x1 - x0) / MS) + 1, h = Math.ceil((y1 - y0) / MS) + 1, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        const g = cv.getContext('2d'); g.beginPath();
        for (const r of rings) r.forEach(([x, y], i) => (i ? g.lineTo((x - x0) / MS, (y - y0) / MS) : g.moveTo((x - x0) / MS, (y - y0) / MS)));
        g.fill('evenodd');                                   // ostrovy jsou díry
        const d = g.getImageData(0, 0, w, h).data, m = new Uint8Array(w * h);
        for (let i = 0; i < w * h; i++) m[i] = d[i * 4 + 3] > 200 ? 1 : 0;
        return { x0, y0, x1, y1, w, m };
      })();
      // zakrytí buňky stromem nebo domem na břehu: každá buňka má vlastní platnost 3–6 s (stromy se načítají se čtverci)
      // a ve snímku se dopočítá nejvýš RIP_Q buněk, ostatní se zatím nekreslí (bez špičky stovek dotazů naráz)
      const ripOcc = new Map(), RIP_Q = 12;
      const hash = (a, b) => { let h = Math.imul(a, 73856093) ^ Math.imul(b, 19349663); h = Math.imul(h ^ (h >>> 13), 0x5bd1e995); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };
      const wet = (ix, iy) => { const mx = ((ix - rip.x0) / MS) | 0, my = ((iy - rip.y0) / MS) | 0; return mx >= 0 && my >= 0 && mx < rip.w && rip.m[my * rip.w + mx] === 1; };
      function drawRipples(ctx, view, w) {
        const { sx, ox, oy, cw, ch } = view;
        if (!w || w.strength < 0.34 || view.eco || view.night > 0.6 || sx <= 0.25) return;   // bezvětří (< 1 m/s), úsporný režim a slabá zařízení bez čeřin
        const RG = sx < 0.5 ? 112 : 56;                     // buňka v px obrazu; z dálky řidší mřížka (4× méně buněk ve snímku)
        const share = Math.min(0.6, w.strength * 0.3), t = view.now / 1000, q = Math.max(1, Math.round(sx * 1.5)), wl = Math.min(4, Math.round(w.strength * 1.5));
        const cl = Math.hypot(2 * w.dy, w.dx / 2) || 1, ux = 2 * w.dy / cl, uy = -w.dx / 2 / cl, cx = ux * q, cy = uy * q, dr = w.strength * 2 * sx, A = w.strength > 2 ? 3.3 : 2.6;   // hřeben kolmo na vítr ve světě
        // krajní body čárky v px obrazu: půl délky napříč větrem a největší posun po větru (záblesk trvá fázi 0,78–2,37)
        const hx = ux * (wl + 1) * q / sx, hy = uy * (wl + 1) * q / sx, Dx = w.dx * 2.37 * dr / sx, Dy = w.dy * 2.37 * dr / sx;
        const gx0 = Math.floor(Math.max(rip.x0, -ox / sx) / RG), gx1 = Math.floor(Math.min(rip.x1, (cw - ox) / sx) / RG);
        const gy0 = Math.floor(Math.max(rip.y0, -oy / sx) / RG), gy1 = Math.floor(Math.min(rip.y1, (ch - oy) / sx) / RG);
        if (ripOcc.size > 6000) ripOcc.clear();              // po dlouhém posouvání po jezeře
        let budget = RIP_Q;
        ctx.fillStyle = 'rgb(235,248,255)';
        for (let gy = gy0; gy <= gy1; gy++) for (let gx = gx0; gx <= gx1; gx++) {
          const r = hash(gx, gy); if (r >= share) continue;
          const f = t * 2.2 + r * 977, a = Math.sin(f); if (a < 0.7) continue;
          const ix = (gx + hash(gy, gx)) * RG, iy = (gy + r / share) * RG;
          if (!wet(ix - hx, iy - hy) || !wet(ix + hx, iy + hy) || !wet(ix + Dx - hx, iy + Dy - hy) || !wet(ix + Dx + hx, iy + Dy + hy)) continue;   // celá dráha čárky na vodě
          const key = RG * 1e9 + gy * 65536 + gx; let o = ripOcc.get(key);
          if (!o || view.now > o[1]) {
            if (!budget) { if (!o) continue; } else {
              budget--;
              const hid = [[ix - hx, iy - hy], [ix + hx, iy + hy], [ix + Dx - hx, iy + Dy - hy], [ix + Dx + hx, iy + Dy + hy]].some(([px, py]) => { const [x, y] = api.imgToWorld(px, py); return api.occluded(x, y, gz(x, y) + 0.1); });
              ripOcc.set(key, (o = [hid, view.now + 3000 + r / share * 3000]));
            }
          }
          if (o[0]) continue;
          const dd = (f % 6.2832) * dr, X = ox + ix * sx + w.dx * dd, Y = oy + iy * sx + w.dy * dd;
          ctx.globalAlpha = Math.min(1, (a - 0.7) * A);
          for (let k = -wl; k <= wl; k++) ctx.fillRect(Math.round(X + k * cx), Math.round(Y + k * cy), q, q);
        }
        ctx.globalAlpha = 1;
      }

      unsub = api.onFrame((ctx, view, t) => {
        const dt = Math.min(0.1, view.dt || 0), { sx, ox, oy } = view;
        const vw = windOf(view.wind);
        drawnS.length = 0; live.length = 0; liveB.length = 0; liveI.length = 0; liveK.length = 0; setWind(vw);
        if (view.season === 'winter') {                    // v zimě je jezero zamrzlé: žádné lodě ani koupání, jen ozdobené parníky u mola
          if (view.led !== false) drawIce(ctx, view, dt);   // otevřená voda v zimě (view.jezero): bez bruslařů, jachet a draků, ale ani letní plavby
          if (layerOn('l-traffic') && view.sx > 0.12) for (const S of ships) if (S.kot && xmasOn(S, view)) drawShip(ctx, view, shipItem(S, shipPose(S, Date.now(), 'winter', view.weather), view));
          return;
        }
        drawRipples(ctx, view, vw);
        const day = view.night > 0.45 ? 0 : 1, share = (SEASON[view.season] ?? 0) * (WEATHER[view.weather] ?? 1) * day;
        const smallShare = share * (view.eco ? 0.5 : 1), nowMs = Date.now();
        const windF = view.wind && view.wind.strength > 1.5 ? 0.4 : 1;   // od ~4,5 m/s na kajaku jezdí málokdo
        const swimOn = view.season === 'summer' && view.weather === 'clear' && view.night <= 0.3 && layerOn('l-people'), swimQ = (view.eco ? 0.5 : 1) * (1 - 0.8 * view.night);
        const W0 = (PR || NTEST) && !api.getLib('lode')?.bezPrisery && nesWindow(nowMs);   // bezPrisery: minihra lov_lochnesky má vlastní
        if (!W0 || nowMs < W0.t0 || (nes && nes.w !== W0.w)) nes = null;
        else if (!nes && (day || NTEST)) {                  // začátek epizody: kandidáti, kteří jsou právě na vodě
          const cand = [], tr = layerOn('l-traffic');
          if (tr) for (const K of kayaks) if (K.q < smallShare * windF) { const p = kayakPose(K, W0.t0); cand.push([K, p.x, p.y, p]); }
          if (swimOn) for (const s of swimmers) if (s.q <= swimQ) cand.push([s, s.x + Math.sin(view.now / 1000 * 0.05 + s.ph) * 2, s.y + Math.cos(view.now / 1000 * 0.04 + s.ph * 1.3) * 2]);
          if (tr) for (const b of boats) if (b.q < smallShare) cand.push([b, b.x, b.y]);
          nes = nesStart(W0, view, cand);
        }
        const nt = nes && !nes.none ? (nowMs - nes.t0) / 1000 : -1, held = (o) => nt >= 0 && nes.ref === o, gone = (o) => held(o) && nt >= GULP;
        if (layerOn('l-traffic')) {
          const list = [...moored];
          for (const b of boats) if (b.q < smallShare && !gone(b) && !(b.skryt_do > nowMs)) { if (held(b)) b.moving = false; else stepBoat(b, dt); list.push(b); liveB.push(b); }   // oběť příšery ztuhne
          const pz = [];
          for (const S of ships) {                           // s jízdním řádem pluje i za deště a večer, mimo plavbu kotví
            if (!S.dep && S.q >= share) continue;
            pz.push([S, shipPose(S, nowMs, view.season, view.weather)]);
          }
          uhni(pz);
          for (const [S, p] of pz) {
            if (p.moving) live.push({ i: S.i, x: p.x, y: p.y, h: p.h, len: S.len });
            list.push(shipItem(S, p, view));
          }
          for (const K of kayaks) if (K.q < smallShare * windF && !gone(K) && !(K.skryt_do > nowMs)) {
            const p = held(K) ? { ...nes.p, moving: false, paddle: undefined } : kayakPose(K, nowMs);
            list.push(p); if (!held(K)) liveK.push({ ...p, ref: K });
          }
          if (sx > 0.12) {
            const q = Math.max(1, Math.round(sx));
            const drawn = list.map((b) => { const [ix, iy] = toImg(b.x, b.y, gz(b.x, b.y)); return [b, ix, iy]; }).filter((e) => view.vis(e[1], e[2], 200)).sort((p, r) => p[2] - r[2]);
            for (const [b] of drawn) if (b.stk) stromy(b.stk);   // stromy u stojící lodi (soubory po čtvercích) až zblízka
            for (const [b, ix, iy] of drawn) {
              const z = gz(b.x, b.y) + 0.5;
              if (b.moving && !api.occluded(b.x - Math.cos(b.h) * b.len / 2, b.y - Math.sin(b.h) * b.len / 2, z)) {                                   // brázda za zádí
                const fx = Math.cos(b.h), fy = Math.sin(b.h);
                ctx.fillStyle = 'rgba(236,246,255,0.55)';
                for (let k = 1; k <= 7; k++) for (const sd of [-1, 1]) {
                  const s = -b.len / 2 - k * b.len * 0.18, w = sd * (b.len * 0.08 + k * b.len * 0.05), x = b.x + fx * s - fy * w, y = b.y + fy * s + fx * w, p = toImg(x, y, gz(x, y));
                  ctx.globalAlpha = 1 - k / 8; ctx.fillRect(Math.round(ox + p[0] * sx), Math.round(oy + p[1] * sx), q * 2, q);
                }
                ctx.globalAlpha = 1;
              }
              drawShip(ctx, view, b, ix, iy, z);
              if (b.paddle !== undefined && !api.occluded(b.x, b.y, z + 0.5)) {   // pádla: kajak dvojpádlo kolébavě, kánoe každý na své straně
                const fx = Math.cos(b.h), fy = Math.sin(b.h), z0 = gz(b.x, b.y), sn = Math.sin(b.paddle), cs = Math.cos(b.paddle), qq = Math.max(1, Math.round(sx * 1.2));
                const P = (s, t, hh) => { const p = toImg(b.x + fx * s - fy * t, b.y + fy * s + fx * t, z0 + hh); return [Math.round(ox + p[0] * sx), Math.round(oy + p[1] * sx)]; };
                ctx.strokeStyle = '#3a2f26'; ctx.fillStyle = '#2a2c31'; ctx.lineWidth = Math.max(1, sx * 0.8);
                if (b.kind === 'sp') {                       // paddleboard: jedno dlouhé pádlo, po šesti tazích na druhou stranu
                  const sd = Math.sin(b.paddle / 12) < 0 ? -1 : 1, a = P(0.15, sd * 0.3, 1.5), e = P(0.1 - 0.6 * cs, sd * 0.55, 0.05 + 0.3 * Math.max(0, sn));
                  ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(e[0], e[1]); ctx.stroke(); ctx.fillRect(e[0] - qq, e[1] - qq / 2, 2 * qq, qq);
                }
                for (const s of { kn: [1.3, -1.3], sp: [] }[b.kind] ?? [-0.1]) {
                  const sd = s > 0 ? 1 : -1, ends = b.kind === 'kn' ? [P(s + 0.1, sd * 0.35, 1.05), P(s - 0.5 * cs, sd * 0.75, 0.05 + 0.3 * Math.max(0, sn))] : [P(s + 0.3 * cs, 1.1, 0.75 + 0.45 * sn), P(s - 0.3 * cs, -1.1, 0.75 - 0.45 * sn)];
                  ctx.beginPath(); ctx.moveTo(ends[0][0], ends[0][1]); ctx.lineTo(ends[1][0], ends[1][1]); ctx.stroke();
                  for (const e of b.kind === 'kn' ? [ends[1]] : ends) ctx.fillRect(e[0] - qq, e[1] - qq / 2, 2 * qq, qq);
                }
              }
            }
          }
        }
        if (nt >= 0 && nt < NEP && sx > 0.12) drawNessie(ctx, view, nt); else drawnN.length = 0;
        // koupající: jen v létě za jasna ve dne
        if (!swimOn || (!swimmers.length && !beach.length)) return;
        const hpx = Math.abs(toImg(0, 0, 1)[1] - toImg(0, 0, 0)[1]), u = hpx * 0.1 * sx;   // bod 10 cm jako u chodců
        if (u < 0.3) return;
        for (const [P, c, r] of plazeO) { const ip = toImg(c[0], c[1], gz(c[0], c[1])); if (view.vis(ip[0], ip[1], r)) stromy(P.st); }
        const tt = view.now / 1000, list = [];
        for (const s of swimmers) {
          if (s.q > swimQ || gone(s)) continue;
          const x = held(s) ? nes.x : s.x + Math.sin(tt * 0.05 + s.ph) * 2, y = held(s) ? nes.y : s.y + Math.cos(tt * 0.04 + s.ph * 1.3) * 2, ip = toImg(x, y, gz(x, y));
          if (view.vis(ip[0], ip[1], 30) && !skryte(s, x, y, gz(x, y) + 0.3, view.now, 2000)) list.push([s, ip]);
        }
        for (const o of beach) {
          if (o.q > (view.eco ? 0.5 : 1) * (1 - 0.8 * view.night)) continue;
          const [x, y, mv] = beachPos(o, nowMs), z = gz(x, y), ip = toImg(x, y, z);
          if (view.vis(ip[0], ip[1], 40) && !skryte(o, x, y, z + (o.m === 'umb' ? 1.2 : 0.3), view.now, mv ? 300 : 2000)) list.push([o, ip, mv, x, y, z]);   // slunečník se spodkem za korunou celý pryč (samotná stříška nad korunou mate)
        }
        list.sort((a, b) => a[1][1] - b[1][1]);
        const R = (X, Y, x0, y0, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(X + x0 * u, Y + y0 * u, w * u, h * u); };
        const OUT = 'rgba(24,26,32,0.85)';
        for (const [s, ip, mv, wx, wy, wz] of list) {
          const X = Math.round(ox + ip[0] * sx), Y = Math.round(oy + ip[1] * sx);
          if (s.m === 'walk' || s.m === 'kid') {             // stojí nebo jde k vodě: postava chodce mapy v plavkách
            api.drawPerson(wx, wy, wz, s.oi, { kid: s.m === 'kid', swim: s.suit, season: 'summer', dx: s.m === 'walk' ? (s.wq[0] - s.x) * (mv || 1) : s.d, dy: s.m === 'walk' ? (s.wq[1] - s.y) * (mv || 1) : -1, frame: mv ? Math.floor(nowMs / 250 + s.oi) % 4 : 0 }, view);
            continue;
          }
          if (s.m) {                                          // deka, ležící, sedící, slunečník: body po 10 cm; d zrcadlí ležící a sedící
            const M = (x0, y0, w, h, c) => R(X, Y, s.d > 0 ? x0 : -x0 - w, y0, w, h, c);
            if (s.m === 'umb') {
              R(X, Y, -9, -1, 18, 3, 'rgba(60,44,20,0.18)'); R(X, Y, -0.5, -23, 1, 23, '#e8e4da');
              R(X, Y, -12.5, -26.5, 25, 5, OUT); R(X, Y, -4, -28, 8, 2, OUT);
              for (let i = 0; i < 6; i++) R(X, Y, -12 + i * 4, -26, 4, 4, s.c[i % 2]);
              R(X, Y, -3.5, -27.5, 7, 1.5, s.c[0]);
            } else if (s.m === 'lie' || s.m === 'sit') {
              M(-7.5, -2.5, 15, 5, OUT); M(-7, -2, 14, 4, s.towel);
              if (s.m === 'lie') { M(-4.5, -3, 10, 3, OUT); M(-4, -2.5, 9, 2, s.skin); M(-0.5, -2.5, 3, 2, s.suit); M(-6.5, -3.5, 3, 3, OUT); M(-6, -3, 2, 2, s.skin); M(-6, -3, 2, 1, s.hair); }
              else { M(-1, -3, 5, 2.5, OUT); M(-0.5, -2.5, 4, 1.5, s.skin); M(-3, -9, 4, 7, OUT); M(-2.5, -8.5, 3, 5, s.skin); M(-2.5, -4.5, 3, 2, s.suit); M(-3, -12, 4, 4, OUT); M(-2.5, -11.5, 3, 3, s.skin); M(-2.5, -11.5, 3, 1, s.hair); }
            }
            continue;
          }
          const bob = Math.sin(tt * 2 + s.ph * 5) > 0.6 ? 1 : 0, Yb = Y + bob * u;
          R(X, Y, -4, 0, 2, 1, 'rgba(236,246,255,0.7)'); R(X, Y, 2, 0, 2, 1, 'rgba(236,246,255,0.7)'); R(X, Y, -2, 1, 4, 1, 'rgba(236,246,255,0.45)');
          if (s.kind === 1) {                                 // stojí po pás ve vodě: trup v plavkách a ruce
            R(X, Yb, -3, -6, 6, 6, 'rgba(24,26,32,0.85)'); R(X, Yb, -2, -5, 4, 5, s.skin); R(X, Yb, -2, -3, 4, 3, s.suit); R(X, Yb, -3, -5, 1, 3, s.skin); R(X, Yb, 2, -5, 1, 3, s.skin);
            R(X, Yb, -2, -9, 4, 4, 'rgba(24,26,32,0.85)'); R(X, Yb, -1.5, -8.5, 3, 3, s.skin); R(X, Yb, -1.5, -8.5, 3, 1, s.cap);
          } else {                                            // plave: hlava nad hladinou, ramena, někdo v kruhu
            if (s.kind === 2) { R(X, Yb, -4, -1, 8, 2, s.ring); R(X, Yb, -2, -1, 1, 2, '#f2f0ea'); R(X, Yb, 1, -1, 1, 2, '#f2f0ea'); }
            R(X, Yb, -2, -4, 4, 4, 'rgba(24,26,32,0.85)'); R(X, Yb, -1.5, -3.5, 3, 3, s.skin); R(X, Yb, -1.5, -3.5, 3, 1.2, s.cap);
            R(X, Yb, -3, -0.5, 6, 1, s.kind === 2 ? s.ring : s.skin);
          }
        }
      }, { layer: 'world' });

      // stopa bruslaře: bod po 2 m do kruhové fronty (48 bodů [ix, iy, čas], bod obrazu mapy), střídavě kousek vlevo a vpravo
      // jako odrazy bruslí; mizí za STOPA_MS. Bod za stromem nebo domem (zakrytí bruslaře z posledního snímku) čáru přeruší.
      const STOPA_N = 48, STOPA_MS = 30000;
      function stopaKrok(b, ix, iy, now) {
        if (b.st && Math.hypot(b.x - b.lx, b.y - b.ly) < 2) return;
        if (!b.st) { b.st = new Float64Array(STOPA_N * 3); b.sk = 0; b.sn = 0; }
        else if (Math.hypot(b.x - b.lx, b.y - b.ly) > 10) b.sn = 0;   // přemístěný bruslař (minihra) nekreslí přes jezero čáru
        const s = (b.sk & 1 ? 0.25 : -0.25), o = toImg(b.x - Math.sin(b.h) * s, b.y + Math.cos(b.h) * s, 0), c = toImg(b.x, b.y, 0), k = b.sk * 3;
        b.st[k] = ix + o[0] - c[0]; b.st[k + 1] = iy + o[1] - c[1]; b.st[k + 2] = b.hid ? -1 : now;
        b.sk = (b.sk + 1) % STOPA_N; b.sn = Math.min(STOPA_N, b.sn + 1); b.lx = b.x; b.ly = b.y;
      }
      // všechny stopy čtyřmi tahy podle stáří (světlé tenké rýhy, starší průhlednější), pod bruslaři
      function stopyKresli(ctx, view, u) {
        const { sx, ox, oy, now } = view, P = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
        let any = false;
        for (const b of liveI) {
          if (b.kind !== 'br' || !(b.sn >= 2)) continue;
          const S = b.st, j0 = (b.sk - 1 + STOPA_N) % STOPA_N;
          if (!view.vis(S[j0 * 3], S[j0 * 3 + 1], 700)) continue;   // stopa sahá nejvýš ~130 m za bruslaře
          for (let m = 0; m < b.sn - 1; m++) {
            const a = ((j0 - m + STOPA_N) % STOPA_N) * 3, c = ((j0 - m - 1 + STOPA_N) % STOPA_N) * 3, age = now - S[c + 2];
            if (age > STOPA_MS) break;
            if (S[a + 2] < 0 || S[c + 2] < 0) continue;
            const p = P[Math.min(3, Math.floor(age / STOPA_MS * 4))];
            p.moveTo(ox + S[a] * sx, oy + S[a + 1] * sx); p.lineTo(ox + S[c] * sx, oy + S[c + 1] * sx); any = true;
          }
        }
        if (!any) return;
        ctx.strokeStyle = '#eef6ff'; ctx.lineWidth = Math.max(1, u * 0.6);
        [0.5, 0.34, 0.2, 0.09].forEach((a, k) => { ctx.globalAlpha = a; ctx.stroke(P[k]); });
        ctx.globalAlpha = 1;
      }

      // zimní provoz ve dne: bruslaři za jasna i ve sněžení (pak polovina), jachty a kiteři jen za jasna a potřebují vítr (síla 1 ≈ 3 m/s), silný vítr (≥ 6,6 m/s, víc prohlížeč nerozliší) je nepustí
      function drawIce(ctx, view, dt) {
        const { sx, ox, oy } = view, w = windOf(view.wind), st = w ? w.strength : 1;
        if (!ice.length || view.night > 0.3 || (view.weather !== 'clear' && view.weather !== 'snow')) return;
        const eco = (view.eco ? 0.5 : 1) * (view.weather === 'snow' ? 0.5 : 1), windShare = view.weather === 'clear' && st < 2.2 ? Math.max(0, Math.min(1, (st - 0.3) / 0.7)) * eco : 0;
        const traffic = layerOn('l-traffic') && sx > 0.12, people = layerOn('l-people');
        const u = Math.abs(toImg(0, 0, 1)[1] - toImg(0, 0, 0)[1]) * 0.1 * sx;   // bod 10 cm jako u chodců
        const list = [];
        for (const b of ice) {
          const on = b.kind === 'br' ? people && b.q < eco : traffic && b.q < windShare;
          if (!on || b.skryt_do > Date.now()) continue;
          stepBoat(b, dt); liveI.push(b);
          const [ix, iy] = toImg(b.x, b.y, gz(b.x, b.y));
          if (b.kind === 'br' && b.moving) stopaKrok(b, ix, iy, view.now);
          if (view.vis(ix, iy, 300)) list.push([b, ix, iy]);
        }
        list.sort((p, r) => p[2] - r[2]);
        if (people && u >= 0.3) stopyKresli(ctx, view, u);
        const tt = view.now / 1000;
        for (const [b, ix, iy] of list) {
          const X = Math.round(ox + ix * sx), Y = Math.round(oy + iy * sx);
          if (b.kind === 'lj') {
            const sideW = Math.cos(b.h) * -WD[1] + Math.sin(b.h) * WD[0] < 0 ? 'jR' : 'jL';   // na kterou stranu trupu vítr tlačí plachtu
            const k = ((Math.round(b.h / (Math.PI * 2) * NDIR) % NDIR) + NDIR) % NDIR, spr = sprite(sideW, b.c, k);
            api.drawOccluded(spr.c, ix + spr.x0, iy + spr.y0, spr.c.width, spr.c.height, b.x, b.y, gz(b.x, b.y) + 0.5, view);
            continue;
          }
          // bruslaři a kiteři jsou stejné postavy jako chodci mapy v zimním oblečení; za stromem nebo domem na břehu se nekreslí
          const z = gz(b.x, b.y), hid = skryte(b, b.x, b.y, z + 1, view.now, 300), dx = Math.cos(b.h), dy = Math.sin(b.h);
          if (b.kind === 'br') {                             // bruslař: při jízdě střídá nohy pomaleji než chodec
            if (hid) continue;
            ctx.fillStyle = 'rgba(236,246,255,0.7)'; ctx.fillRect(X - 3 * u, Y, 6 * u, Math.max(1, u));   // rýha v ledu pod bruslemi
            api.drawPerson(b.x, b.y, z, b.oi, { season: 'winter', dx, dy, frame: b.moving ? Math.floor(tt * 3 + b.ph) % 4 : 0 }, view);
            continue;
          }
          // snowkiter: postava na prkně, drak výš po větru na dvou šňůrách, oblouk napříč větrem
          const pw = [-WD[1], WD[0]], sd = Math.sin(tt * 0.3 + b.ph) * 0.35, kx = b.x + WD[0] * 16 + pw[0] * sd * 8, ky = b.y + WD[1] * 16 + pw[1] * sd * 8, kh = gz(b.x, b.y) + 15;
          // oblouk kreslený napříč šňůrami na obrazovce: skutečný oblouk napříč větrem by se při větru od JZ/SV jevil jako svislá čárka
          const hand = toImg(b.x, b.y, gz(b.x, b.y) + 1.1), kc = toImg(kx, ky, kh), lx = kc[0] - hand[0], ly = kc[1] - hand[1], ll = Math.hypot(lx, ly) || 1, nx = -ly / ll, ny = lx / ll, half = 25;   // půl rozpětí 5 m v pixelech mapy
          const arc = []; for (let i = -3; i <= 3; i++) { const f = i / 3; arc.push([kc[0] + nx * f * half - lx / ll * f * f * half * 0.45, kc[1] + ny * f * half - ly / ll * f * f * half * 0.45]); }
          if (!api.occluded(kx, ky, kh)) {
          ctx.strokeStyle = 'rgba(30,32,38,0.55)'; ctx.lineWidth = 1; ctx.beginPath();
          for (const a of [arc[0], arc[6]]) { ctx.moveTo(Math.round(ox + hand[0] * sx) + 0.5, Math.round(oy + hand[1] * sx) + 0.5); ctx.lineTo(Math.round(ox + a[0] * sx) + 0.5, Math.round(oy + a[1] * sx) + 0.5); }
          ctx.stroke();
          const kq = Math.max(2, Math.round(sx * 9));   // článek oblouku ~1,8 m, drak ~10 m napříč
          arc.forEach((a, i) => { ctx.fillStyle = '#1b1c22'; ctx.fillRect(Math.round(ox + a[0] * sx) - kq / 2 - 1, Math.round(oy + a[1] * sx) - kq / 2 - 1, kq + 2, kq + 2); });
          arc.forEach((a, i) => { ctx.fillStyle = b.kite[i % 2]; ctx.fillRect(Math.round(ox + a[0] * sx) - kq / 2, Math.round(oy + a[1] * sx) - kq / 2, kq, kq); });
          }
          if (hid) continue;
          if (b.moving) { ctx.fillStyle = 'rgba(255,255,255,0.8)'; for (let k = 1; k <= 4; k++) { const p = toImg(b.x - Math.cos(b.h) * k * 1.5, b.y - Math.sin(b.h) * k * 1.5, z); ctx.globalAlpha = 1 - k / 5; ctx.fillRect(Math.round(ox + p[0] * sx), Math.round(oy + p[1] * sx), Math.max(1, u * 4), Math.max(1, u * 2)); } ctx.globalAlpha = 1; }
          ctx.fillStyle = '#1b1c22'; ctx.fillRect(X - 7.5 * u, Y - 1.5 * u, 15 * u, 3 * u); ctx.fillStyle = '#f2f0ea'; ctx.fillRect(X - 7 * u, Y - u, 14 * u, 2 * u);   // prkno 1,4 m
          api.drawPerson(b.x, b.y, z, b.oi, { season: 'winter', dx, dy }, view);
        }
      }

      // kliknutí na parník: bublina se jménem lodi a upozorněním, že poloha je ilustrační (jako u doplňku letiste)
      const closePop = () => { if (pop) { pop.remove(); pop = null; } };
      unsubClick = api.onMapClick?.((e) => {
        closePop();
        const r = document.getElementById('osd')?.getBoundingClientRect();
        const hit = [...drawnS].reverse().find(([x, y, w, h]) => e.screenX >= x - 6 && e.screenX <= x + w + 6 && e.screenY >= y - 6 && e.screenY <= y + h + 6);
        const [nx, ny, nw, nh] = drawnN, nHit = drawnN.length && e.screenX >= nx && e.screenX <= nx + nw && e.screenY >= ny && e.screenY <= ny + nh;
        if (!r || (!nHit && (!hit || !hit[4].nazev))) return false;
        pop = document.createElement('div');
        pop.style.cssText = 'position:fixed;z-index:50;max-width:260px;padding:8px 10px;border-radius:6px;background:rgba(24,26,32,.92);color:#f2f2ee;'
          + 'font:13px/1.35 system-ui,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.4)';
        if (matchMedia('(max-width: 640px)').matches) {   // telefon: dole nad lištou jako karta místa (40-mobil.css), ne přes panel
          Object.assign(pop.style, { left: '8px', right: '8px', maxWidth: 'none', bottom: 'calc(72px + env(safe-area-inset-bottom, 0px))' });
        } else { pop.style.left = `${Math.min(r.left + e.screenX + 12, innerWidth - 272)}px`; pop.style.top = `${Math.max(8, r.top + e.screenY - 70)}px`; }
        const b = document.createElement('b'); b.textContent = nHit ? 'Lochneska · smyšlená postava' : `${hit[4].nazev} · ilustrační provoz`; pop.appendChild(b);
        const t = document.createElement('div');
        t.textContent = nHit ? 'Jezerní příšera je jen vtip mapy, stejně jako celý ilustrační provoz na jezeře. Nikoho doopravdy nesnědla: spolknutá loď nebo plavec se za pár minut vrátí v pořádku. Koupat se dá klidně dál.'
          : `${hit[4].popis ? hit[4].popis + ' ' : ''}Poloha lodi je odvozená z jízdního řádu, ne skutečná.`;
        pop.appendChild(t); document.body.appendChild(pop);
        return true;
      }, { priority: 5 });
    },
    onDestroy() { if (unsub) unsub(); if (unsubClick) unsubClick(); if (pop) pop.remove(); },
  });
})();
