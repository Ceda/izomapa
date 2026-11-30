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
  function seznam() {
    const ul = menu.querySelector('ul'); ul.replaceChildren();
    for (const { hra, o } of hry) {
      const ok = !o.dostupna || o.dostupna(), li = el('li', 'minihra-polozka'), b = el('button', 'px-btn', hra.active ? 'Konec' : 'Hrát');
      const t = el('div'), popis = typeof o.popis === 'function' ? o.popis() : o.popis;
      t.append(el('b', '', `${o.ikona} ${o.nazev}`));
      if (popis) t.append(el('span', '', popis));
      if (!ok) t.append(el('span', 'minihra-kdy', o.kdy || 'Teď se hrát nedá.'));
      b.type = 'button'; b.disabled = !ok && !hra.active; b.setAttribute('aria-label', `${hra.active ? 'Konec' : 'Hrát'}: ${o.nazev}`);
      b.addEventListener('click', () => { menu.close(); hra.active ? hra.stop() : hra.start(); });
      li.append(t, b); ul.append(li);
    }
  }
  let souhrnEl = null, souhrnT = 0;
  function ukazSouhrn(t) {
    if (!souhrnEl) { souhrnEl = el('div', 'minihra-souhrn'); souhrnEl.setAttribute('role', 'status'); souhrnEl.addEventListener('click', () => { souhrnEl.hidden = true; }); document.body.append(souhrnEl); }
    souhrnEl.textContent = t; souhrnEl.hidden = false; clearTimeout(souhrnT); souhrnT = setTimeout(() => { souhrnEl.hidden = true; }, 7000);
  }
  function zaregistruj(api, hra, o) {
    if (!menu) {
      menuBtn = el('button', 'px-btn minihra-btn', '🎮'); menuBtn.type = 'button'; menuBtn.title = 'Minihry'; menuBtn.setAttribute('aria-label', 'Minihry');
      api.getUiSlot('sidebar-tabs')?.appendChild(menuBtn);
      menu = el('dialog', 'help minihra-menu'); menu.setAttribute('aria-labelledby', 'minihraTitle');
      const zavri = el('button', 'px-btn close', '×'), h = el('h2', '', 'Minihry');
      zavri.type = 'button'; zavri.setAttribute('aria-label', 'Zavřít'); zavri.addEventListener('click', () => menu.close()); h.id = 'minihraTitle';
      menu.append(zavri, h, el('ul'), el('p', 'muted', 'Ilustrační hry na mapě: ovládání šipkami a mezerníkem, na telefonu tlačítky. Esc hru ukončí.'));
      menu.addEventListener('click', (e) => { if (e.target === menu) menu.close(); });   // klik na pozadí zavře
      document.body.append(menu);
      menuBtn.addEventListener('click', () => { seznam(); menu.showModal(); });
    }
    hry.push({ hra, o });
  }

  // o = { id, ikona, nazev, souhrn (funkce: text po konci hry, i po Esc), popis (text nebo funkce, řádek v nabídce her), kdy (kdy jde hrát, když teď ne), napoveda (řádek pod tlačítky), klavesy: { up: 'plyn', action: 'nahodit', … } (popisky; tlačítka
  //       bez popisku se skryjí, bez klavesy jsou vidět všechna), dostupna(): bool (např. jen ve dne), onStart(), onStop() }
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
        current?.stop(); current = hra; hra.active = true;
        menuBtn?.setAttribute('aria-pressed', 'true'); panel.hidden = false; document.body.classList.add('minihra-hraje'); hra.hud(''); hra.hint(o.napoveda || '');
        o.onStart?.();
      },
      stop() {
        if (!hra.active) return;
        hra.active = false; if (current === hra) current = null;
        const t = o.souhrn?.();                         // souhrn hry (rekord, úspěchy) zůstane chvíli vidět i po Esc
        for (const k in keys) drz(k, false); tap.clear();
        if (t) ukazSouhrn(`${o.ikona} ${o.nazev}: ${t}`);
        menuBtn?.setAttribute('aria-pressed', 'false'); panel.hidden = true; document.body.classList.remove('minihra-hraje');
        o.onStop?.();
      },
      ovladani(node) { btns.hidden = true; if (popis) node.append(popis); node.classList.add('minihra-vlastni'); panel.insertBefore(node, hint); },   // vlastní ovládání místo šipek (kormidlo, páka…)
      drz,                                                // drz(k, true/false): vlastní ovládání drží klávesu jako tlačítko
      pressed(k) { return tap.delete(k); },               // byl od posledního dotazu stisk? (krátké ťuknutí mezi snímky se neztratí)
      hud(text) { const t = text == null ? '' : String(text); if (t !== stavTxt) stav.textContent = stavTxt = t; },   // stav v liště (DOM jen při změně)
      hint(text) { hint.textContent = text || ''; hint.hidden = !text; },
      // kamera za hráčem (svět v m); zoom = přiblížení jako u api.panTo, bez něj zůstane
      follow(x, y, z, zoom) { const [ix, iy] = api.toImg(x, y, z ?? api.gz(x, y)); api.panTo(ix, iy, zoom, false); },
      best(score, { nizsi = false } = {}) {               // rekord v tomto prohlížeči; bez score jen přečte (nizsi bez rekordu: null)
        const k = 'izomapa-minihra-' + o.id; let v = null;
        try { v = localStorage.getItem(k); } catch {}
        const s = nizsi ? (+v > 0 ? +v : null) : +v || 0, b = lepsi(s, score, nizsi);
        if (b !== s) try { localStorage.setItem(k, String(b)); } catch {}
        return b;
      },
    };
    zaregistruj(api, hra, o);
    end.addEventListener('click', () => hra.stop());
    if (o.dostupna) setInterval(() => { if (hra.active && !o.dostupna()) hra.stop(); }, 1000);
    if (new URLSearchParams(location.search).get('hra') === o.id) {   // ?hra=<id>: hra se spustí sama (zkoušení), až bude dostupná (nejvýš ~10 s)
      const zkus = (n) => { hra.start(); if (!hra.active && n < 10) setTimeout(zkus, 1000, n + 1); };
      setTimeout(zkus, 1500, 1);
    }
    return hra;
  }

  Izomapa.registerLib('minihra', { create });
})();
