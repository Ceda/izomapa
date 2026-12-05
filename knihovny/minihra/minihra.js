// Společný základ miniher (řízení parníku, lední jachta, rybaření, let, penalty): tlačítko ve svislé liště, klávesy a
// ovládací panel (lišta se stavem a Koncem, tlačítka ▲◀▼▶ a akce, nápověda), kamera za hráčem a rekord v prohlížeči.
// Kreslení a pravidla si dělá každá hra sama.
(() => {
  const KEYS = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'action', Enter: 'action' };
  const TL = [['up', '▲', 'Nahoru'], ['left', '◀', 'Vlevo'], ['down', '▼', 'Dolů'], ['right', '▶', 'Vpravo'], ['action', '●', 'Akce']];
  const ZN = { up: '↑', down: '↓', left: '←', right: '→', action: 'mezerník' };   // popisky kláves na PC
  // rekord: uložený s (null = zatím žádný) a nové skóre; lepší z obou (nizsi: lepší je nižší, např. čas závodu)
  const lepsi = (s, score, nizsi) => (score == null || !Number.isFinite(+score) ? s : s == null ? +score : nizsi ? Math.min(s, +score) : Math.max(s, +score));
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  let current = null;                                    // najednou běží jen jedna hra
  // jedno tlačítko 🎮 ve svislé liště otevře nabídku všech her (dialog jako nápověda): ikona, název, popis, kdy jde hrát
  const hry = []; let menu = null, menuBtn = null;
  // líná hra (lina): dlaždice bez kódu; create se stejným id ji pak nahradí skutečnou hrou
  const nahrad = (hry, hra, o) => { const i = hry.findIndex((h) => !h.hra && h.o.skript && h.o.id === o.id); if (i < 0) return false; hry[i] = { hra, o }; return true; };
  const hraUrl = new URLSearchParams(location.search).get('hra'), cekaStart = new Set(), nacita = {};
  function nahraj(o) {                                   // stáhne skript líné hry jednou; po create se hra spustí
    cekaStart.add(o.id);
    if (nacita[o.id]) return;
    const s = nacita[o.id] = document.createElement('script'); s.src = o.skript;
    s.onerror = () => { delete nacita[o.id]; cekaStart.delete(o.id); s.remove(); ukazSouhrn(`${o.ikona} ${o.nazev}: hru se nepodařilo načíst, zkus to znovu.`); };
    document.head.append(s);
  }
  function seznam() {
    const ul = menu.querySelector('ul'); ul.replaceChildren();
    // dlaždice v mřížce: hratelné první, popis v bublině (title), u nehratelných kdy se hraje
    const vse = hry.map((x) => ({ ...x, ok: x.hra?.active || !x.o.dostupna || x.o.dostupna() }));
    for (const { hra, o, ok } of [...vse.filter((x) => x.ok), ...vse.filter((x) => !x.ok)]) {
      // externí hra (odkaz): tlačítko je odkaz do nové záložky a dlaždice říká, kam vede
      const lin = !hra && o.skript, li = el('li', 'minihra-polozka' + (ok ? '' : ' nejde')), b = hra || lin ? el('button', 'px-btn', hra?.active ? 'Konec' : 'Hrát') : el('a', 'px-btn', 'Hrát ↗');
      const popis = typeof o.popis === 'function' ? o.popis() : o.popis, tl = el('div', 'minihra-tl');
      li.append(el('span', 'minihra-ikona', o.ikona), el('b', '', o.nazev));
      li.dataset.hra = o.id;                             // knihovna zivi_hraci sem doplní, kdo hru právě hraje
      if (popis) li.append(el('span', 'minihra-popis', popis));   // popis u všech her, kdy se hraje jen u nehratelných
      if (!ok) li.append(el('span', 'minihra-kdy', o.kdy || 'Teď se hrát nedá.'));
      if (lin) {
        b.type = 'button'; b.disabled = !ok; b.setAttribute('aria-label', `Hrát: ${o.nazev}`);
        b.addEventListener('click', () => { menu.close(); nahraj(o); });
      } else if (hra) {
        b.type = 'button'; b.disabled = !ok; b.setAttribute('aria-label', `${hra.active ? 'Konec' : 'Hrát'}: ${o.nazev}`);
        b.addEventListener('click', () => { menu.close(); hra.active ? hra.stop() : hra.start(); });
      } else {
        const host = new URL(o.url).host;
        b.href = o.url; b.target = '_blank'; b.rel = 'noopener'; b.setAttribute('aria-label', `Hrát: ${o.nazev} (externí hra na ${host}, otevře se nová záložka)`);
        b.addEventListener('click', () => { menu.close(); stat(`${o.nazev}: odkaz`); });
        li.append(el('span', 'minihra-kdy', `Externí hra na ${host}`));
      }
      if (ok) tl.append(b);
      // jedno 🏆 na hru; víc tabulek (o.zebricek.tabulky = [[id, popisek]]) přepínají záložky v žebříčku
      if (zbOk !== false && o.zebricek) {
        const [tab, pop] = (o.zebricek.tabulky || [[o.zebricek.tabulka || o.id, '']])[0];
        const z = el('button', 'px-btn minihra-zb-btn', '🏆'); z.type = 'button'; z.title = z.ariaLabel = `Žebříček: ${o.nazev}`;
        z.addEventListener('click', () => zebricek(o, { ...o.zebricek, tabulka: tab, nadpis: pop })); tl.append(z);
      }
      li.append(tl); ul.append(li);
    }
  }
  // anonymní statistika mapy (web/js/58-statistika.js), bez ní se událost ničeho nedotkne
  const stat = (k) => dispatchEvent(new CustomEvent('izo-stat', { detail: ['g', k] }));
  // žebříček (functions/api/zebricek.js): po dokončené hře jméno a TOP 10; bez serveru (404) se okno neukáže.
  // Skóre počítá prohlížeč, takže je to žebříček pro zábavu.
  let zbOk = null, zbDlg = null;
  const zbApi = (q, init) => fetch('api/zebricek' + q, init).then((r) => (r.status === 404 ? Promise.reject(404) : r.json()));
  // tez: další tabulky, kam se po úspěšném zápisu zapíše totéž (např. týdenní kolo i celkový žebříček)
  function zebricek(o, { skore = null, nizsi = false, tabulka = o.id, text = '', nadpis = '', fmt = (v) => String(v), tez = [] } = {}) {
    if (zbOk === false) return;
    if (!zbDlg) {
      zbDlg = el('dialog', 'help minihra-zebricek'); const zavri = el('button', 'px-btn close', '×');
      zavri.type = 'button'; zavri.setAttribute('aria-label', 'Zavřít'); zavri.addEventListener('click', () => zbDlg.close());
      zbDlg.append(zavri, el('h2'), el('p', 'minihra-zb-vysl'), el('form', 'minihra-zb-form'), el('div', 'minihra-zb-tabs'), el('ol', 'minihra-zb-top'), el('p', 'muted', 'Výsledky počítá prohlížeč, žebříček je pro zábavu.'));
      zbDlg.addEventListener('click', (e) => { if (e.target === zbDlg) zbDlg.close(); });
      document.body.append(zbDlg);
    }
    const [, h, vysl, form, tabs, ol] = zbDlg.children, poradi = nizsi ? 'asc' : 'desc';
    tabs.replaceChildren(...(o.zebricek?.tabulky?.length > 1 ? o.zebricek.tabulky : []).map(([t, p]) => {
      const z = el('button', 'px-btn' + (t === tabulka ? ' on' : ''), p); z.type = 'button'; z.setAttribute('aria-pressed', t === tabulka);
      z.addEventListener('click', () => zebricek(o, { ...o.zebricek, tabulka: t, nadpis: p })); return z;
    }));
    h.textContent = `🏆 ${o.nazev}${nadpis ? ' – ' + nadpis : ''}`; vysl.textContent = skore == null ? '' : `Tvůj výsledek: ${text || fmt(skore)}`;
    const vypis = (top, ja) => {
      ol.replaceChildren(...top.map((r) => { const li = el('li', '', `${r.jmeno} – ${fmt(r.skore)}`); if (r.jmeno === ja) li.className = 'ja'; return li; }));
      if (!top.length) ol.append(el('li', 'muted', 'Zatím nikdo, buď první.'));
    };
    form.replaceChildren();
    if (skore != null) {
      let jm = ''; try { jm = localStorage.getItem('izomapa-jmeno') || ''; } catch {}
      const inp = el('input'), ok = el('button', 'px-btn', 'Zapsat'), msg = el('span', 'minihra-zb-msg');
      inp.maxLength = 24; inp.value = jm; inp.placeholder = 'Tvoje jméno'; inp.setAttribute('aria-label', 'Jméno do žebříčku'); ok.type = 'submit';
      form.append(inp, ok, msg);
      form.onsubmit = (e) => {
        e.preventDefault(); const jmeno = inp.value.trim();
        if (window.Izomapa?.getLib?.('profanity')?.contains?.(jmeno)) { msg.textContent = 'Tohle jméno do žebříčku nedáme, zkus jiné.'; return; }
        ok.disabled = true;
        zbApi('', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ hra: tabulka, skore, jmeno, poradi }) }).then((d) => {
          if (!d.ok) { msg.textContent = d.msg || 'Zápis se nepovedl.'; ok.disabled = false; return; }
          try { localStorage.setItem('izomapa-jmeno', jmeno); } catch {}
          for (const t of tez) zbApi('', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ hra: t, skore, jmeno, poradi }) }).catch(() => {});
          form.replaceChildren(el('p', '', `Zapsáno, jsi ${d.misto}. v pořadí.`)); vypis(d.top, jmeno);
        }).catch(() => { msg.textContent = 'Zápis se nepovedl.'; ok.disabled = false; });
      };
    }
    zbApi(`?hra=${encodeURIComponent(tabulka)}&poradi=${poradi}`).then((d) => {
      zbOk = true; vypis(d.top || []);
      if (!zbDlg.open) { menu?.close(); zbDlg.showModal(); if (skore != null) form.querySelector('input')?.focus(); }
    }).catch((e) => { if (e === 404) zbOk = false; });
  }
  let souhrnEl = null, souhrnT = 0;
  function ukazSouhrn(t) {
    if (!souhrnEl) { souhrnEl = el('div', 'minihra-souhrn'); souhrnEl.setAttribute('role', 'status'); souhrnEl.addEventListener('click', () => { souhrnEl.hidden = true; }); document.body.append(souhrnEl); }
    souhrnEl.textContent = t; souhrnEl.hidden = false; clearTimeout(souhrnT); souhrnT = setTimeout(() => { souhrnEl.hidden = true; }, 7000);
  }
  // přepne pohled tak, aby hra šla hrát (odkaz ?hra= z novinek): den, jasno, a když to nestačí, první období, kde jde
  function priprav(o) {
    const klik = (sel) => document.querySelector(sel)?.click(), pred = document.querySelector('[data-s][aria-pressed="true"]')?.dataset.s;
    const noc = document.getElementById('night');
    if (noc && +noc.value > 0) { noc.value = 0; noc.dispatchEvent(new Event('input')); }
    klik('[data-w="clear"]');
    if (!o.dostupna()) for (const s of ['summer', 'winter', 'spring', 'autumn']) { klik(`[data-s="${s}"]`); klik('[data-w="clear"]'); if (o.dostupna()) break; }
    if (o.dostupna()) {
      const ob = document.querySelector('[data-s][aria-pressed="true"]');
      ukazSouhrn(`${o.nazev}: přepnuto na den a jasno${ob && ob.dataset.s !== pred ? `, ${ob.textContent.trim().toLowerCase()}` : ''}, ať jde hrát.`);
    }
  }
  function zaregistruj(api, hra, o) {
    if (!menu) {
      menuBtn = el('button', 'px-btn minihra-btn', '🎮'); menuBtn.type = 'button'; menuBtn.title = 'Minihry: rybaření, plachtění, penalty a další hry na mapě'; menuBtn.setAttribute('aria-label', 'Minihry');
      menuBtn.dataset.poradi = 60; api.getUiSlot('sidebar-tabs')?.appendChild(menuBtn);
      menu = el('dialog', 'help minihra-menu'); menu.setAttribute('aria-labelledby', 'minihraTitle');
      const zavri = el('button', 'px-btn close', '×'), h = el('h2', '', 'Minihry');
      zavri.type = 'button'; zavri.setAttribute('aria-label', 'Zavřít'); zavri.addEventListener('click', () => menu.close()); h.id = 'minihraTitle';
      menu.append(zavri, h, el('ul'), el('p', 'muted', 'Ilustrační hry na mapě: ovládání šipkami a mezerníkem, na telefonu tlačítky. Esc hru ukončí.'));
      menu.addEventListener('click', (e) => { if (e.target === menu) menu.close(); });   // klik na pozadí zavře
      document.body.append(menu);
      menuBtn.addEventListener('click', () => { seznam(); menu.showModal(); dispatchEvent(new CustomEvent('izo-minihry-menu', { detail: { menu } })); });   // zivi_hraci se připojí až teď
    }
    hry.push({ hra, o });
  }

  // o = { id, ikona, nazev, souhrn (funkce: text po konci hry, i po Esc), popis (text nebo funkce, řádek v nabídce her), kdy (kdy jde hrát, když teď ne), napoveda (řádek pod tlačítky), klavesy: { up: 'plyn', action: 'nahodit', … } (popisky; tlačítka
  //       bez popisku se skryjí, bez klavesy jsou vidět všechna), dostupna(): bool (např. jen ve dne), onStart(), onStop(),
  //       led: true = hra na ledu jezera: když je v zimním pohledu hladina otevřená (getEnvironment().led === false), platí po dobu hry led }
  function create(api, o) {
    const keys = { up: false, down: false, left: false, right: false, action: false }, tap = new Set();   // tap: stisky od posledního pressed()

    const panel = el('div', 'minihra-panel'), top = el('div', 'minihra-top'), jm = el('span', 'minihra-jm');
    panel.setAttribute('role', 'group'); panel.setAttribute('aria-label', o.nazev); panel.hidden = true;
    jm.append(o.ikona + ' ', el('b', '', o.nazev));
    const stav = el('span', 'minihra-stav'), end = el('button', 'px-btn minihra-konec', 'Konec');
    end.type = 'button'; end.title = 'Konec hry (Esc)';
    top.append(jm, stav, end);
    const btns = el('div', 'minihra-btns'), B = {}, kl = o.klavesy;
    const drz = (k, v) => { keys[k] = v; if (v) tap.add(k); B[k].classList.toggle('on', v); };
    for (const [k, s, label] of TL) {
      const b = B[k] = el('button', 'px-btn minihra-' + k, s); b.type = 'button'; b.setAttribute('aria-label', kl?.[k] ? `${kl[k]}${k === 'left' ? ' vlevo' : k === 'right' ? ' vpravo' : ''}` : label);
      b.hidden = !!kl && !kl[k];
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); drz(k, true); try { b.setPointerCapture(e.pointerId); } catch {} });
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => drz(k, false));
      b.addEventListener('contextmenu', (e) => e.preventDefault());
      btns.append(b);
    }
    let popis = null;
    if (kl) {                                            // „↑ = plyn“, stejné popisky vedle sebe se slijí („←→ = kormidlo“)
      const radky = []; popis = el('div', 'minihra-kl');
      for (const k of ['up', 'down', 'left', 'right', 'action']) {
        if (!kl[k]) continue;
        const p = radky.at(-1);
        if (p && p.t === kl[k] && k !== 'action') p.z += ZN[k]; else radky.push({ z: ZN[k], t: kl[k] });
      }
      for (const r of radky) popis.append(el('span', '', `${r.z} = ${r.t}`));
      btns.append(popis);
    }
    const hint = el('p', 'minihra-hint'); hint.setAttribute('aria-live', 'polite');   // nápověda se mění jen při událostech
    hint.addEventListener('click', () => hint.classList.toggle('cela'));   // telefon: nápověda na dva řádky, klepnutí ukáže celou
    panel.append(top, btns, hint);
    document.body.append(panel);

    const onKey = (down) => (e) => {
      if (!hra.active || e.target.closest?.('input, textarea') || (e.code === 'Enter' && panel.contains(e.target))) return;
      if (down && (e.metaKey || e.ctrlKey || e.altKey)) return;   // Cmd+S apod.: macOS nepošle keyup, klávesa by zůstala držená
      const k = KEYS[e.code];
      if (e.code === 'Escape') { if (down) hra.stop(); } else if (k) { if (!(down && e.repeat)) drz(k, down); } else return;
      e.preventDefault(); e.stopPropagation();           // mapa (OpenSeadragon) by šipkami a WASD posouvala pohled
    };
    window.addEventListener('keydown', onKey(true), true); window.addEventListener('keyup', onKey(false), true);
    const pust = () => { for (const k in keys) if (keys[k]) drz(k, false); };   // přepnutí okna (Cmd+Tab): keyup nepřijde
    window.addEventListener('blur', pust); document.addEventListener('visibilitychange', pust);
    let stavTxt = '';
    const hra = {
      active: false, keys,
      start() {
        if (hra.active || (o.dostupna && !o.dostupna())) return;
        current?.stop(); current = hra; hra.active = true; document.querySelector?.('.pruvodce-nabidka')?.remove();
        menuBtn?.setAttribute('aria-pressed', 'true'); panel.hidden = false; document.body.classList.add('minihra-hraje'); hra.hud(''); hra.hint(o.napoveda || '');
        const e = api.getEnvironment?.() || {};             // hra na ledu (o.led): při otevřené vodě v zimě si led vynutí jen po dobu hry
        if ((hra.vratJezero = !!o.led && e.season === 'winter' && e.led === false)) api.setEnvironment({ hraJezero: 'led' });
        o.onStart?.(); hra.t0 = Date.now(); stat(`${o.nazev}: hra`);
      },
      stop() {
        if (!hra.active) return;
        hra.active = false; if (current === hra) current = null;
        const t = o.souhrn?.();                         // souhrn hry (rekord, úspěchy) zůstane chvíli vidět i po Esc
        for (const k in keys) drz(k, false); tap.clear();
        if (t) ukazSouhrn(`${o.ikona} ${o.nazev}: ${t}`);
        menuBtn?.setAttribute('aria-pressed', 'false'); panel.hidden = true; document.body.classList.remove('minihra-hraje');
        o.onStop?.();
        if (hra.vratJezero) { hra.vratJezero = false; api.setEnvironment({ hraJezero: null }); }
        const s = (Date.now() - hra.t0) / 1000; stat(`${o.nazev}: ${s < 30 ? 'do 30 s' : s < 180 ? '30 s–3 min' : s < 600 ? '3–10 min' : 'přes 10 min'}`);
      },
      ovladani(node) {                                    // vlastní ovládání místo šipek (kormidlo, páka…)
        btns.hidden = true; if (popis) node.append(popis); node.classList.add('minihra-vlastni'); panel.insertBefore(node, hint);
        // telefon: pult v jedné řadě (flex-wrap: nowrap), který se nevejde, se zmenší na šířku panelu, místo aby přetekl
        const fit = () => {
          node.style.zoom = ''; if (!matchMedia('(max-width: 640px)').matches || !node.classList.contains('minihra-rada')) return;
          const deti = [...node.children].filter((c) => c.offsetWidth), mez = parseFloat(getComputedStyle(node).columnGap) || 0;   // scrollWidth u vycentrovaného flexu nezná přetečení vlevo
          const w = deti.reduce((s, c) => s + c.offsetWidth, 0) + mez * Math.max(0, deti.length - 1), a = node.clientWidth;
          if (w > a + 1) node.style.zoom = (a / w).toFixed(3);
        };
        new ResizeObserver(fit).observe(panel);
      },
      drz,                                                // drz(k, true/false): vlastní ovládání drží klávesu jako tlačítko
      pressed(k) { return tap.delete(k); },               // byl od posledního dotazu stisk? (krátké ťuknutí mezi snímky se neztratí)
      hud(text) { const t = text == null ? '' : String(text); if (t !== stavTxt) stav.textContent = stavTxt = t; },   // stav v liště (DOM jen při změně)
      hint(text) {                                        // telefon nemá klávesu Esc (hru ukončí Konec)
        const t = matchMedia('(max-width: 640px)').matches ? String(text || '').replace(/,\s*Esc konec/g, '').replace(/\s*Esc konec\.?/g, '').trim() : text;
        hint.textContent = t || ''; hint.hidden = !t;
      },
      // kamera za hráčem (svět v m); zoom = přiblížení jako u api.panTo, bez něj zůstane
      follow(x, y, z, zoom) { const [ix, iy] = api.toImg(x, y, z ?? api.gz(x, y)); api.panTo(ix, iy, zoom, false); },
      // zoom podle výšky: m = metry na pixel obrazovky (cíl), dt = s od minula; ke kamerě se blíží plynule (~1 s), ať nečuká ve volném pádu
      // a ruční přiblížení kolečkem se pomalu vrátí
      zoomM(m, dt) { const cam = api.getCam(), cil = cam.w * cam.mpp / (m / 0.45 * 420), z = api.getView().zoom; return z * (cil / z) ** Math.min(1, dt * 1.2); },
      best(score, { nizsi = false } = {}) {               // rekord v tomto prohlížeči; bez score jen přečte (nizsi bez rekordu: null)
        const k = 'izomapa-minihra-' + o.id; let v = null;
        try { v = localStorage.getItem(k); } catch {}
        const s = nizsi ? (+v > 0 ? +v : null) : +v || 0, b = lepsi(s, score, nizsi);
        if (b !== s) try { localStorage.setItem(k, String(b)); } catch {}
        return b;
      },
      // dokončená hra: nabídne zápis do žebříčku (o.zebricek = { nizsi, fmt } popisuje tabulku hry, opts přepíše)
      vysledek(skore, opts = {}) { stat(`${o.nazev}: dokončeno`); zebricek(o, { ...o.zebricek, ...opts, skore }); },
    };
    if (!nahrad(hry, hra, o)) zaregistruj(api, hra, o);
    if (cekaStart.delete(o.id) && hraUrl !== o.id) setTimeout(() => hra.start());   // líná hra po kliknutí na Hrát (?hra= spouští níž)
    end.addEventListener('click', () => hra.stop());
    if (o.dostupna) setInterval(() => { if (hra.active && !o.dostupna()) hra.stop(); }, 1000);
    if (new URLSearchParams(location.search).get('hra') === o.id) {   // ?hra=<id>: hra se spustí sama; když v pohledu nejde, přepne den, jasno a období
      const zkus = (n) => {
        if (n === 1 && o.dostupna && !o.dostupna()) priprav(o);
        hra.start(); if (!hra.active && n < 10) setTimeout(zkus, 1000, n + 1);
      };
      setTimeout(zkus, 1500, 1);
    }
    return hra;
  }

  // externí hra: jen dlaždice v nabídce s odkazem ven (o = { id, ikona, nazev, popis, url: 'https://…' })
  const odkaz = (api, o) => { if (/^https:\/\//.test(o.url || '')) zaregistruj(api, null, o); };
  // líná hra: dlaždice hned, kód (o.skript) se stáhne až po Hrát nebo s ?hra=<id>; skript zavolá create se stejným id
  // vrátí spust(): stáhne a spustí hru (odkaz z lišty aktualit apod.)
  const lina = (api, o) => {
    const spust = () => { const h = hry.find((x) => x.o.id === o.id); if (h?.hra) h.hra.start(); else if (h) nahraj(h.o); };
    if (!o.skript || hry.some((h) => h.o.id === o.id)) return spust;
    zaregistruj(api, null, o); if (hraUrl === o.id) nahraj(o);
    return spust;
  };

  Izomapa.registerLib('minihra', {
    create, odkaz, lina, ikona: (id) => hry.find((h) => h.o.id === id)?.o.ikona,
    // jde hra teď hrát v pohledu tohohle návštěvníka (období, denní doba, počasí)? neznámá hra = ano
    dostupna: (id) => { const o = hry.find((h) => h.o.id === id)?.o; return !o?.dostupna || !!o.dostupna(); },
  });
})();
