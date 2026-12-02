  // ---------- karta ----------
  const DUM = $('cardDum');                              // výřez budovy z mapy: první obrázek v pásu fotek
  function showCard({ title, text, rows, lon, lat, k, link, linkText, target, odkazy, fotky, anon }) {
    $('cardTitle').textContent = title; if (!anon) st('b', title);   // anon: budova bez jména, vybrané místo
    if (k && !(LAYERS.find((l) => l.key === k) || {}).status?.startsWith('hotovo')) { const t = document.createElement('span'); t.className = 'wip-tag'; t.textContent = 'Rozpracováno'; $('cardTitle').append(' ', t); }
    $('cardText').hidden = !text; $('cardText').textContent = text || '';
    const dl = $('cardDl'); dl.replaceChildren();
    for (const [k, v] of rows) { if (v === undefined || v === null || v === '') continue; const dt = document.createElement('dt'); dt.textContent = k; const dd = document.createElement('dd'); dd.textContent = v; dl.append(dt, dd); }
    const fo = $('cardFoto'); fo.replaceChildren(DUM); fo.hidden = !fotky?.length;   // fotky místa (mista.json "fotky")
    for (const f of fotky || []) {
      const a = document.createElement('a'), im = document.createElement('img'), c = document.createElement('figcaption'), fig = document.createElement('figure');
      a.href = im.src = 'mista_fotky/' + encodeURIComponent(f.soubor); a.target = '_blank'; a.rel = 'noopener';
      im.alt = f.popis || title; im.loading = 'lazy'; a.append(im); fig.append(a);
      c.textContent = [f.popis, f.autor && 'foto: ' + f.autor].filter(Boolean).join(' · '); if (c.textContent) fig.append(c);
      fo.append(fig);
    }
    const links = $('cardLinks'); links.replaceChildren();
    for (const o of odkazy || []) {
      if (!/^https?:\/\//.test(o.url)) continue;
      const a = document.createElement('a'); a.href = o.url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = (o.text || o.url) + ' ↗'; links.append(a);
    }
    if (link) {
      const btn = document.createElement('a'); btn.href = link; btn.className = 'card-neighbor-btn';
      if (target) btn.target = target;
      if (btn.target === '_blank') btn.rel = 'noopener';
      btn.textContent = linkText || `Přejít na mapu ${title} ↗`;
      links.append(btn);
    }
    const geo = Number.isFinite(lon) && Number.isFinite(lat);   // soused nebo místo bez souřadnic: bez odkazů na Mapy.cz a bez hlášení
    if (geo) {
      const a = document.createElement('a'); a.target = '_blank'; a.rel = 'noopener';
      a.href = `https://mapy.cz/zakladni?x=${lon.toFixed(6)}&y=${lat.toFixed(6)}&z=19&source=coor&id=${lon.toFixed(6)}%2C${lat.toFixed(6)}`;
      a.textContent = 'Ukázat ve skutečnosti (Mapy.cz)';
      const s = document.createElement('a'); s.target = '_blank'; s.rel = 'noopener';
      s.href = `https://mapy.cz/letecka?x=${lon.toFixed(6)}&y=${lat.toFixed(6)}&z=19`; s.textContent = 'Letecký snímek';
      links.append(a, s);
    }
    DUM.hidden = true; dumBest = 0;
    $('card').style.transform = '';
    $('card').hidden = false;
    $('report').hidden = !HLASENI || !geo;
    if (geo) setReport(`pt:${lat.toFixed(5)},${lon.toFixed(5)}`, title, lon, lat);     // výchozí cíl hlášení = místo, budova ho přepíše
    else repTarget = null;
  }
  // hlášení nepřesností: jen když je zapnuté v mesto.json ("hlaseni": true) a běží server z hlaseni/
  const HLASENI = {{HLASENI}};
  $('report').hidden = !HLASENI;
  let repTarget = null;
  const repMsg = (t, cls) => { $('repMsg').textContent = t; $('repMsg').className = cls ? 'rep-' + cls : ''; };
  function setReport(target, title, lon, lat) {
    repTarget = { target, title, lon, lat };
    $('report').open = false; repMsg('', ''); $('repNote').value = '';
  }
  $('reportForm').addEventListener('submit', async (e) => {
    e.preventDefault(); if (!repTarget) return;
    if ($('repNote').value.trim().length < 3) { repMsg('Napište prosím, co tu nesedí (aspoň pár slov).', 'err'); return; }
    $('reportForm').querySelector('button').disabled = true;
    repMsg('Odesílám…', '');
    try {
      const r = await fetch('api/report', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...repTarget, note: $('repNote').value.trim() }) });
      const d = await r.json().catch(() => ({}));
      if (d.ok) { $('repNote').value = ''; repMsg('Díky! Hlášení je odeslané.', 'ok'); }
      else repMsg(d.msg || 'Hlášení se nepovedlo odeslat. Zkuste to prosím za chvíli.', 'err');
    } catch { repMsg('Hlášení teď nejde odeslat (bez připojení?). Zkuste to prosím později.', 'err'); }
    $('reportForm').querySelector('button').disabled = false;
  });
  // speciální místo k budově: špendlík místa leží v obrysu budovy a budova je do 35 m (OSM má jiné názvy, „sv. Jan Křtitel“)
  const geoM = (lat, lon, p) => Math.hypot(lat - p.lat, (lon - p.lon) * Math.cos(p.lat * Math.PI / 180)) * 111320;
  function placeOf(b) {
    let best = null, bd = 35;
    for (const p of OV.places) { const d = geoM(b.lat, b.lon, p); if (d < bd && inPoly(p.xy[0], p.xy[1], b.hull)) { best = p; bd = d; } }
    return best;
  }
  const DEV = ['localhost', '127.0.0.1'].includes(location.hostname);
  function showBuilding(b) {
    state.sel = b;
    const pl = placeOf(b);
    const nm = pl ? pl.name : b.name;
    const story = (pl && pl.text) || b.text || (nm && placeByName[nm] ? placeByName[nm].text : null);
    const title = nm || b.cls[0].toUpperCase() + b.cls.slice(1);
    // lokální náhled: proklik do dashboardu památek (npm run pamatky); Přemodelovat stavbu rovnou přidá nebo znovu zařadí do fronty
    const adr = (b.addr || [])[0], pu = `http://127.0.0.1:8792/#adresa=${encodeURIComponent(adr || '')}${nm ? `&nazev=${encodeURIComponent(nm)}` : ''}`;
    const odkazy = DEV && (adr || b.oid) ? [{ text: '🏛 Přemodelovat (lokálně)', url: `${pu}${b.oid ? `&oid=${encodeURIComponent(b.oid)}` : ''}&premodelovat=1` }, ...(adr ? [{ text: '🏛 Do památek (lokálně)', url: pu }] : [])] : [];
    showCard({ title, anon: !nm, text: story, lon: b.lon, lat: b.lat, k: b.k, odkazy: [...(pl?.odkazy || []), ...odkazy], fotky: pl?.fotky, rows: [
      ['Adresa', (b.addr || []).join(', ')], ['Typ', nm ? b.cls : null],
    ] });
    setReport(b.oid ? 'b:' + b.oid : b.id, [title, (b.addr || [])[0]].filter(Boolean).join(', '), b.lon, b.lat);
    dumVyrez();
  }
  // výřez vybrané budovy do karty: obdélník kolem obrysu (hull) z plátna OpenSeadragonu, tedy přesně to, co je na mapě vidět (období, noc).
  // shortcut: bere jen to, co je právě na obrazovce; budova napůl mimo pohled výřez nedostane, kdyby vadilo, skládat z dlaždic.
  let dumBest = 0;                                       // největší měřítko, ve kterém už výřez máme (oddálení ho nezhorší)
  function dumVyrez() {
    const b = state.sel, src = viewer.drawer && viewer.drawer.canvas, cv = DUM;
    if (!b || !src || !src.clientWidth || $('card').hidden) return;
    const vp = viewer.viewport, p0 = vp.pixelFromPoint(new OpenSeadragon.Point(0, 0), true), p1 = vp.pixelFromPoint(new OpenSeadragon.Point(1, 0), true);
    const sx = (p1.x - p0.x) / W, ox = p0.x, oy = p0.y;
    if (!Number.isFinite(sx + ox + oy) || sx <= dumBest) return;
    const xs = b.hull.map(([x]) => ox + x * sx), ys = b.hull.map(([, y]) => oy + y * sx);
    const pad = 0.08 * (Math.max(...xs) - Math.min(...xs));   // kousek okolí kolem obdélníku budovy
    let x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, y0 = Math.min(...ys) - pad, y1 = Math.max(...ys) + pad;
    const SW = src.clientWidth, SH = src.clientHeight;
    if (x1 - x0 < 24 || x0 < 0 || y0 < 0 || x1 > SW || y1 > SH) return;   // moc malá nebo useknutá: počká na lepší pohled
    // bez fotek přes celou šířku karty: obdélník rozšířit na poměr stran karty (dům uprostřed, přibude okolí) a posunout do obrazovky
    const tw = DUM.parentNode.childElementCount === 1 ? $('cardDl').clientWidth : 0, maxH = 180;
    let full = false;
    if (tw > maxH) {
      const A = tw / maxH, w = Math.max(x1 - x0, (y1 - y0) * A), h = w / A;
      if (w <= SW && h <= SH) {
        const nx = Math.min(Math.max((x0 + x1 - w) / 2, 0), SW - w), ny = Math.min(Math.max((y0 + y1 - h) / 2, 0), SH - h);
        x0 = nx; x1 = nx + w; y0 = ny; y1 = ny + h; full = true;
      }
    }
    DUM.style.width = full ? '100%' : '';
    const r = src.width / SW, maxW = full ? tw : 360;
    const k = Math.min(maxW / (x1 - x0), maxH / (y1 - y0), 4 / sx);   // nejvýš 4 obrazovkové px na pixel mapy (0,2 m), víc je jen rozmazané zvětšení
    cv.width = Math.round((x1 - x0) * k); cv.height = Math.round((y1 - y0) * k);
    const c = cv.getContext('2d'); c.imageSmoothingEnabled = false;
    c.drawImage(src, x0 * r, y0 * r, (x1 - x0) * r, (y1 - y0) * r, 0, 0, cv.width, cv.height);   // celý obdélník i se sousedy
    cv.hidden = false; $('cardFoto').hidden = false; dumBest = sx;
  }
  // po doletu (hledání adresy) a po načtení ostřejších dlaždic výřez obnovit
  let dumT = 0;
  const dumPozdeji = () => { if (!state.sel) return; clearTimeout(dumT); dumT = setTimeout(() => { dumBest *= 0.999; dumVyrez(); }, 250); };
  viewer.addHandler('animation-finish', dumPozdeji);
  viewer.addHandler('tile-loaded', dumPozdeji);
  function showPoint(ix, iy) {
    state.sel = null;
    const [x, y] = imgToWorld(ix, iy); const [lon, lat] = lonlat(x, y);
    // sousední mapa: klik do 40 m od špendlíku (1 px = 0,2 m)
    let nb = null, nd = 200;
    for (const n of OV.neighbors || []) {
      if (!shown(n.k) || (OBEC && n.obec && n.obec !== OBEC)) continue;
      const d = Math.hypot(ix - n.xy[0], iy - n.xy[1]);
      if (d < nd) { nb = n; nd = d; }
    }
    if (nb) {
      showCard({ title: nb.name, text: nb.text || 'Sousední izometrická mapa.', lon: nb.lon, lat: nb.lat, k: nb.k, link: neighborHref(nb), linkText: `Přejít na mapu ${nb.name} ↗`, target: nb.target, rows: [['Sousední mapa', nb.name]] });
      return;
    }
    // místo bez budovy (náměstí, hřbitov, přehrada): klik do 40 m od jeho špendlíku (1 px = 0,2 m)
    let pl = null, bd = 200;
    for (const p of OV.places) { if (!shown(p.k)) continue; const d = Math.hypot(ix - p.xy[0], iy - p.xy[1]); if (d < bd) { pl = p; bd = d; } }
    if (pl) { showCard({ title: pl.name, text: pl.text, lon: pl.lon, lat: pl.lat, k: pl.k, odkazy: pl.odkazy, fotky: pl.fotky, rows: [] }); return; }
    showCard({ title: 'Vybrané místo', anon: true, rows: [], lon, lat });
  }
  const closeCard = () => { $('card').hidden = true; state.sel = null; };
  $('cardClose').addEventListener('click', closeCard);
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('card').hidden && !document.querySelector('dialog[open]') && !e.target.matches('input, textarea')) closeCard(); });
  // mobil: kartu jde stáhnout prstem dolů
  { let y0 = null;
    const card = $('card');
    // z pole hlášení, odkazů a tlačítek ne: tah prstem v textu by kartu zavřel a smazal rozepsané hlášení
    card.addEventListener('pointerdown', (e) => { if (isMobile() && !e.target.closest('textarea, input, select, a, button, summary') && (e.target === $('grab') || card.scrollTop === 0)) { y0 = e.clientY; } });
    card.addEventListener('pointermove', (e) => { if (y0 !== null) { const d = Math.max(0, e.clientY - y0); card.style.transform = `translateY(${d}px)`; } });
    const end = (e) => { if (y0 === null) return; const d = e.clientY - y0; y0 = null; if (d > 70) closeCard(); else card.style.transform = ''; };
    card.addEventListener('pointerup', end); card.addEventListener('pointercancel', end);
  }

  const vpToImg = (pos) => { const p = viewer.viewport.viewerElementToViewportCoordinates(pos); return [p.x * W, p.y * W]; };
