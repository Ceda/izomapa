// Živí hráči: kdo hraje minihru, je vidět ostatním na téže mapě (server zavody/, jeden Durable Object na mapu).
// Připojí se až po prvním otevření nabídky 🎮 (šetří denní limit požadavků), po 60 s ve skryté záložce se odpojí.
// Hra posílá svůj stav zivi.posli({hra, x, y, smer, v, extra}) každý snímek; odejde jen při změně kurzu nebo rychlosti,
// jinak nejvýš jednou za 5 s, ostatní pohyb dopočítají. Bez serveru (404) nebo po limitu hry běží sólo jako dřív.
(() => {
  const Izomapa = window.Izomapa;
  if (!Izomapa || Izomapa.getLib('zivi_hraci')) return;

  // ---- logika (tests/test-zivi-hraci.mjs)
  const MIN = 1000, KEEP = 5000, EXT = 12, STARY = 25000;   // ms mezi zprávami (pomaleji 2×), s dopočtu, ms do zmizení
  const rozdil = (a, b) => { const d = Math.abs(a - b) % (2 * Math.PI); return d > Math.PI ? 2 * Math.PI - d : d; };
  // poslat? p = minulá odeslaná {t, smer, v, ex}; kurz o víc než ~10°, rychlost o víc než 20 % (aspoň 0,5 m/s) nebo jiné extra,
  // ale nejdřív MIN po minulé; jinak po KEEP. k = 2 v režimu pomaleji.
  const maPoslat = (p, s, now, k = 1) => {
    if (!p) return true;
    const dt = now - p.t;
    if (dt < MIN * k) return false;
    return dt >= KEEP * k || rozdil(s.smer, p.smer) > 0.175 || Math.abs(s.v - p.v) > Math.max(0.5, 0.2 * p.v) || JSON.stringify(s.extra || {}) !== p.ex;
  };
  // poloha cizího hráče: rovně po kurzu od poslední zprávy (nejvýš EXT s), skok při nové zprávě (ox, oy) dozní za ~0,5 s
  const poloha = (h, now) => {
    const dt = Math.min(EXT, Math.max(0, now - h.t) / 1000), f = h.ox || h.oy ? Math.exp(-(now - h.t) / 500) : 0;
    return [h.x + Math.cos(h.smer) * h.v * dt + h.ox * f, h.y + Math.sin(h.smer) * h.v * dt + h.oy * f];
  };
  // ---- klient

  const hraci = new Map(), kresleni = {};
  let ws = null, kdyOtevreno = false, solo = false, pokusy = 0, skryto = false, skrytT = 0;
  let rezim = '', posl = null, pauzaDo = 0, menu = null, offFrame = null;
  const url = () => {                                      // assets/doplnky/zivi_hraci.json {"url"}, jinak api/hraci vedle mapy
    const u = new URL(Izomapa.getPluginData('zivi_hraci')?.url || 'api/hraci', document.baseURI);
    if (u.protocol.startsWith('http')) u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
    return u.href;
  };
  const jmeno = () => {                                    // přezdívka jako do žebříčku miniher, sprostou ani nepošle
    let j = ''; try { j = (localStorage.getItem('izomapa-jmeno') || '').trim().slice(0, 16); } catch {}
    return j && !Izomapa.getLib('profanity')?.contains?.(j) ? j : '';
  };

  function pripoj() {
    if (ws || solo || skryto) return;
    try { ws = new WebSocket(url()); } catch { solo = true; return; }
    ws.onopen = () => { kdyOtevreno = true; pokusy = 0; ws.send(JSON.stringify({ t: 'hello', nick: jmeno() })); };
    ws.onmessage = (e) => prijmi(e.data);
    ws.onclose = () => {
      ws = null; posl = null; hraci.clear(); zmena(true);
      if (!kdyOtevreno) { solo = true; return; }           // nikdy se nespojilo (server není, 404): do konce návštěvy sólo
      if (skryto || rezim === 'jen_solo') return;
      if (++pokusy > 6) { solo = true; return; }           // 2, 4, 8 … 60 s, pak konec
      setTimeout(pripoj, Math.min(60000, 2000 * 2 ** (pokusy - 1)));
    };
  }

  function prijmi(d) {
    let m; try { m = JSON.parse(d); } catch { return; }
    const now = Date.now();
    if (m.t === 'vitej') { rezim = m.rezim || ''; for (const h of m.hraci || []) uloz(h, now - (+h.a || 0)); zmena(true); }
    else if (m.t === 'stav') zmena(uloz(m, now));
    else if (m.t === 'odchod') zmena(hraci.delete(m.id));
    else if (m.t === 'limit') {
      if (m.rezim !== undefined) rezim = m.rezim;
      if (m.duvod === 'plno') pauzaDo = now + 30000;      // 20 hráčů na mapě: chvíli jen diváci
      zmena(true);
    }
  }
  // uloží stav; vrátí true, když přibyl hráč nebo změnil hru (překreslí se nabídka)
  function uloz(m, t) {
    if (typeof m.id !== 'string' || ![m.x, m.y].every(Number.isFinite)) return false;
    const h = hraci.get(m.id), n = { id: m.id, nick: String(m.nick || '').slice(0, 16), hra: String(m.hra || ''), x: m.x, y: m.y, smer: +m.smer || 0, v: +m.v || 0, extra: m.extra || {}, sez: typeof m.sez === 'string' ? m.sez : '', t, ox: 0, oy: 0 };
    if (h && h.hra === n.hra) {
      const now = Date.now(), [px, py] = poloha(h, now), [qx, qy] = poloha(n, now);
      if (Math.hypot(px - qx, py - qy) < 50) { n.ox = px - qx; n.oy = py - qy; }
    }
    hraci.set(m.id, n);
    return !h || h.hra !== n.hra;
  }
  // kreslení jen když někdo cizí hraje: jinak snímek nestojí nic
  function zmena(menuTaky) {
    if (hraci.size && !offFrame) offFrame = Izomapa.onFrame(kresli, { layer: 'world', priority: -2 });
    else if (!hraci.size && offFrame) { offFrame(); offFrame = null; }
    if (menuTaky) ozdob();
  }

  function kresli(ctx, view) {
    const now = Date.now(), { toImg, gz } = Izomapa;
    let pryc = false;
    for (const h of hraci.values()) if (now - h.t > STARY) { hraci.delete(h.id); pryc = true; }
    if (pryc) { zmena(true); if (!hraci.size) return; }
    const m1 = Math.abs(toImg(0, 0, 1)[1] - toImg(0, 0, 0)[1]) * view.sx;   // 1 m výšky v px obrazovky
    if (m1 < 1) return;                                    // moc oddálená mapa: hráč by byl tečka
    const mh = Izomapa.getLib('minihra');                   // cizí hru jen tam, kde by ji šlo hrát i tady (lední jachta ne v letním pohledu)
    if (now - jdeT > 1000) { jde = {}; jdeT = now; }         // dostupna stačí jednou za 1 s (některé hry v ní počítají datum)
    const sez = Izomapa.getEnvironment?.().season;
    for (const h of hraci.values()) {
      if (h.sez && h.sez !== sez) continue;                // agent v tréninku hraje v jiném období, než má divák
      if (mh?.dostupna && !(jde[h.hra] ??= mh.dostupna(h.hra))) continue;
      const [x, y] = poloha(h, now), z = gz(x, y), p = toImg(x, y, z), X = view.ox + p[0] * view.sx, Y = view.oy + p[1] * view.sx;
      if (X < -200 || Y < -200 || X > view.cw + 200 || Y > view.ch + 1000) continue;   // dole víc: kluzák a parašutista jsou vysoko nad svým bodem na zemi
      let vys = 2;                                         // kresliCizi vrátí výšku v m, nad kterou se píše jméno
      const fn = kresleni[h.hra];
      if (fn) { ctx.save(); try { vys = fn(ctx, view, { ...h, x, y }) ?? vys; } catch {} ctx.restore(); if (vys === false) continue; }   // false = hra ho tu nekreslí (ani jméno)
      else {                                               // obecně: kolečko s ikonou hry
        ctx.fillStyle = 'rgba(27,28,34,0.75)'; ctx.beginPath(); ctx.arc(X, Y - 10, 11, 0, 7); ctx.fill();
        ctx.font = '14px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.fillText(Izomapa.getLib('minihra')?.ikona?.(h.hra) || '🎮', X, Y - 6);
      }
      const q = toImg(x, y, z + vys), LY = Math.min(Y - 24, view.oy + q[1] * view.sx - 6);
      ctx.font = '600 12px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.strokeStyle = '#1b1c22'; ctx.fillStyle = '#fff';
      ctx.strokeText(h.nick, X, LY); ctx.fillText(h.nick, X, LY);
    }
  }

  let jde = {}, jdeT = -1e9;
  // nabídka her: u hry „Hrají: [jméno] …“, klik = kamera k hráči; v režimu jen sólo poznámka
  function ozdob() {
    if (!menu?.open) return;
    for (const li of menu.querySelectorAll('li[data-hra]')) {
      let sp = li.querySelector('.minihra-zivi');
      const kdo = Izomapa.getLib('minihra')?.dostupna?.(li.dataset.hra) === false ? [] : [...hraci.values()].filter((h) => h.hra === li.dataset.hra && (!h.sez || h.sez === Izomapa.getEnvironment?.().season));   // hru, která tu teď nejde, nikdo nehraje (na mapě nejsou vidět)
      if (!sp) { if (!kdo.length) continue; sp = document.createElement('span'); sp.className = 'minihra-zivi'; li.insertBefore(sp, li.querySelector('.minihra-tl')); }
      sp.replaceChildren(); sp.hidden = !kdo.length;
      if (!kdo.length) continue;
      sp.append(`🟢 Hrají ${kdo.length}: `);
      for (const h of kdo) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'px-btn'; b.textContent = h.nick; b.title = `Ukázat hráče ${h.nick} na mapě`;
        b.style.cssText = 'min-height:0;padding:1px 6px;margin:2px 4px 0 0;font-size:.72rem';
        b.addEventListener('click', () => {
          menu.close();
          const [x, y] = poloha(h, Date.now()), [ix, iy] = Izomapa.toImg(x, y, Izomapa.gz(x, y));
          Izomapa.panTo(ix, iy, undefined, true);
        });
        sp.append(b);
      }
    }
    let pozn = menu.querySelector('.minihra-zivi-pozn');
    if (rezim === 'jen_solo' && !pozn) { pozn = document.createElement('p'); pozn.className = 'muted minihra-zivi-pozn'; pozn.textContent = 'Server živých hráčů má na dnešek vyčerpaný limit, hraje se sólo.'; menu.querySelector('ul')?.after(pozn); }
    if (pozn) pozn.hidden = rezim !== 'jen_solo';
  }

  addEventListener('izo-minihry-menu', (e) => { menu = e.detail?.menu || menu; pripoj(); ozdob(); });
  document.addEventListener('visibilitychange', () => {
    clearTimeout(skrytT);
    if (document.hidden) skrytT = setTimeout(() => { skryto = true; ws?.close(1000); }, 60000);
    else if (skryto) { skryto = false; pokusy = 0; if (kdyOtevreno) pripoj(); }
  });

  // tlačítko 🤖 Pro agenty: jak poslat AI agenta hrát (adresa her zavody/agent.js z "agenti" v zivi_hraci.json)
  const agenti = Izomapa.getPluginData('zivi_hraci')?.agenti;
  if (agenti) {
    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
    const btn = el('button', 'px-btn', '🤖'); btn.type = 'button'; btn.title = 'Pro agenty: jak si AI agent zahraje minihry přes odkazy'; btn.setAttribute('aria-label', 'Pro agenty');
    const dlg = el('dialog', 'help'); dlg.setAttribute('aria-labelledby', 'agentiTitle');
    const zavri = el('button', 'px-btn close', '×'); zavri.type = 'button'; zavri.setAttribute('aria-label', 'Zavřít'); zavri.addEventListener('click', () => dlg.close());
    const h = el('h2', '', '🤖 Pro agenty'); h.id = 'agentiTitle';
    const zadani = `Zahraj si minihru na mapě ${document.title}. Začni tady: ${agenti} Přečti návod, vyber hru a pokračuj odkazy ze seznamu CO DÁL. Jako přezdívku použij své jméno.`;
    const ta = el('textarea'); ta.readOnly = true; ta.rows = 4; ta.value = zadani; ta.style.cssText = 'width:100%;box-sizing:border-box;font:inherit;font-size:.85rem;resize:vertical';
    const kop = el('button', 'px-btn', 'Kopírovat zadání'); kop.type = 'button';
    kop.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(zadani); kop.textContent = 'Zkopírováno ✓'; } catch { ta.select(); kop.textContent = 'Označeno, zkopíruj Ctrl+C'; }
      setTimeout(() => { kop.textContent = 'Kopírovat zadání'; }, 2500);
    });
    const ol = el('ol'); ol.style.paddingLeft = '18px';
    for (const t of ['Zkopíruj zadání a pošli ho svému AI agentovi (Claude, ChatGPT a další, které umí otevírat webové stránky).',
      'Agent si přečte návod, vybere hru a hraje tah po tahu: otevře odkaz, přečte, co se stalo, a vybere další odkaz.',
      'Otevři 🎮 Minihry: u hry uvidíš, kdo právě hraje, klik na jméno tě k hráči přenese. Agenta poznáš podle 🤖 před jménem.']) ol.append(el('li', '', t));
    const odkaz = el('a', '', 'Seznam her pro agenty'); odkaz.href = agenti; odkaz.target = '_blank'; odkaz.rel = 'noopener';
    const p2 = el('p'); p2.append(odkaz, ' (to, co uvidí agent)');
    dlg.append(zavri, h, el('p', '', 'Minihry na mapě můžou hrát i AI agenti, přes obyčejné odkazy a texty. Kdo mapu právě prohlíží, vidí agenta jako živého hráče.'),
      el('h3', '', 'Jak na to'), ol, el('h3', '', 'Zadání pro agenta'), ta, kop, p2,
      el('p', 'muted', 'Hry jsou ilustrační. Některé jdou jen ve dne nebo mimo zimu, seznam her napíše proč.'));
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    btn.addEventListener('click', () => dlg.showModal());
    document.body.append(dlg); btn.dataset.poradi = 90; Izomapa.getUiSlot('sidebar-tabs')?.appendChild(btn);
  }

  Izomapa.registerLib('zivi_hraci', {
    // stav vlastní hry každý snímek: {hra, x, y (svět v m), smer (kurz v rad, x na východ), v (m/s), extra (malý objekt)}
    posli(s) {
      if (!ws && !kdyOtevreno) pripoj();                   // hra spuštěná odkazem (?hra=) bez nabídky; opakované připojení řídí jen onclose (backoff)
      if (ws?.readyState !== 1 || rezim === 'jen_solo') return;
      const now = Date.now();
      if (now < pauzaDo || !maPoslat(posl, s, now, rezim === 'pomaleji' ? 2 : 1)) return;
      const extra = s.extra || {};
      ws.send(JSON.stringify({ t: 'stav', hra: s.hra, x: Math.round(s.x * 10) / 10, y: Math.round(s.y * 10) / 10, smer: Math.round(s.smer * 1000) / 1000, v: Math.round(s.v * 10) / 10, extra }));
      posl = { t: now, smer: s.smer, v: s.v, ex: JSON.stringify(extra) };
    },
    // konec hry nebo nový start (přeskok na start): ostatním zmizí
    konec() { if (posl && ws?.readyState === 1) ws.send('{"t":"konec"}'); posl = null; },
    // fn(ctx, view, stav) nakreslí cizího hráče hry hraId (stav: x, y, smer, v, extra, nick); vrátí výšku v m pro jméno, false = nekreslit
    registrujKresleni(hraId, fn) { kresleni[hraId] = fn; },
  });
})();
