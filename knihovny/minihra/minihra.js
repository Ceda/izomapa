// Společný základ miniher (řízení parníku, lední jachta, rybaření, let, penalty): tlačítko ve svislé liště, klávesy a
// dotyková tlačítka, panel se skóre, kamera za hráčem a rekord v prohlížeči. Kreslení a pravidla si dělá každá hra sama.
(() => {
  const KEYS = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'action', Enter: 'action' };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  let current = null;                                    // najednou běží jen jedna hra

  // o = { id, ikona, nazev, napoveda, dostupna(): bool (např. jen ve dne), onStart(), onStop() }
  function create(api, o) {
    const keys = { up: false, down: false, left: false, right: false, action: false }, tap = new Set();   // tap: stisky od posledního pressed()
    const btn = el('button', 'px-btn minihra-btn', o.ikona);
    btn.type = 'button'; btn.title = o.nazev; btn.setAttribute('aria-label', o.nazev);
    api.getUiSlot('sidebar-tabs')?.appendChild(btn);
    const hud = el('div', 'minihra-hud'), txt = el('span'), end = el('button', 'px-btn', '×');
    end.type = 'button'; end.title = 'Konec hry (Esc)'; end.setAttribute('aria-label', 'Konec hry');
    hud.append(txt, end); hud.hidden = true; hud.setAttribute('aria-live', 'polite');
    const pad = el('div', 'minihra-pad'); pad.hidden = true;
    for (const [k, s] of [['left', '◀'], ['up', '▲'], ['action', '●'], ['down', '▼'], ['right', '▶']]) {
      const b = el('button', 'px-btn minihra-' + k, s); b.type = 'button'; b.setAttribute('aria-label', k);
      const set = (v) => (e) => { e.preventDefault(); keys[k] = v; if (v) tap.add(k); };
      b.addEventListener('pointerdown', set(true)); for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, set(false));
      pad.append(b);
    }
    document.body.append(hud, pad);
    const onKey = (down) => (e) => {
      if (!hra.active || e.target.closest?.('input, textarea')) return;
      if (e.code === 'Escape') { if (down) hra.stop(); } else if (KEYS[e.code]) { keys[KEYS[e.code]] = down; if (down && !e.repeat) tap.add(KEYS[e.code]); } else return;
      e.preventDefault(); e.stopPropagation();           // mapa (OpenSeadragon) by šipkami a WASD posouvala pohled
    };
    window.addEventListener('keydown', onKey(true), true); window.addEventListener('keyup', onKey(false), true);
    const hra = {
      active: false, keys,
      start() {
        if (hra.active || (o.dostupna && !o.dostupna())) return;
        current?.stop(); current = hra; hra.active = true;
        btn.setAttribute('aria-pressed', 'true'); hud.hidden = false; pad.hidden = false; hra.hud(o.napoveda || '');
        o.onStart?.();
      },
      stop() {
        if (!hra.active) return;
        hra.active = false; if (current === hra) current = null;
        for (const k in keys) keys[k] = false; tap.clear();
        btn.setAttribute('aria-pressed', 'false'); hud.hidden = true; pad.hidden = true;
        o.onStop?.();
      },
      pressed(k) { return tap.delete(k); },               // byl od posledního dotazu stisk? (krátké ťuknutí mezi snímky se neztratí)
      hud(text) { txt.textContent = text; },
      follow(x, y, z) { const [ix, iy] = api.toImg(x, y, z ?? api.gz(x, y)); api.panTo(ix, iy, undefined, false); },   // kamera za hráčem (svět v m)
      best(score) {                                        // rekord v tomto prohlížeči; bez score jen přečte
        const k = 'izomapa-minihra-' + o.id; let b = 0;
        try { b = +localStorage.getItem(k) || 0; if (score > b) { localStorage.setItem(k, String(score)); b = score; } } catch { b = Math.max(b, score || 0); }
        return b;
      },
    };
    btn.addEventListener('click', () => (hra.active ? hra.stop() : hra.start()));
    end.addEventListener('click', () => hra.stop());
    if (o.dostupna) setInterval(() => { const ok = o.dostupna(); btn.hidden = !ok; if (!ok) hra.stop(); }, 1000);
    if (new URLSearchParams(location.search).get('hra') === o.id) setTimeout(() => hra.start(), 1500);   // ?hra=<id>: hra se spustí sama (zkoušení)
    return hra;
  }

  Izomapa.registerLib('minihra', { create });
})();
