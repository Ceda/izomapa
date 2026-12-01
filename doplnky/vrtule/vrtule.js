// Doplněk „Větrné elektrárny“: animovaná 3D gondola, kužel náboje, 3 listy rotoru s červenými špičkami
// a noční letecké výstražné světlo. Pokud na místě nestojí vlastní statický 3D tubus v dlaždicích (tubus: true),
// kreslí doplněk i samotný kónický tubus s jemným stínem – funguje tedy na každé mapě bez nového renderu.
// Směr gondoly a otáčky rotoru se plynule řídí skutečným větrem (view.wind z Open-Meteo) a počasím.
// Lokální záznam v mista.json (do 35 m) má přednost před obecným popiskem z OSM.
(() => {
  const ID = 'vrtule';
  const Izomapa = window.Izomapa;
  if (!Izomapa) return;

  const SUN = (() => { const v = [0.38, -0.68, 0.62], n = Math.hypot(...v); return v.map((q) => q / n); })();
  const CAM_DIR = (() => { const v = [-1, -1, 0.85], n = Math.hypot(...v); return v.map((q) => q / n); })();

  const shade = (rgb, nx, ny, nz, night) => {
    const dot = Math.max(0, nx * SUN[0] + ny * SUN[1] + nz * SUN[2]);
    const lit = (0.64 + 0.40 * dot) * (1 - 0.56 * night);
    return `rgb(${rgb.map((q) => Math.min(255, Math.max(0, Math.round(q * lit)))).join(',')})`;
  };

  let unsub = null, unsubClick = null, pop = null;

  Izomapa.registerPlugin(ID, {
    onInit(api) {
      const D = api.getPluginData(ID);
      if (!D || !(D.vrtule || []).length) return;
      const toImg = api.toImg, gz = api.gz;

      const state = D.vrtule.map((v, i) => ({
        ...v,
        phase: i * 1.1 + 0.35,
        yaw: 0.65,
        omega: 1.0,
      }));
      let drawn = [];

      unsub = api.onFrame((ctx, view) => {
        const { sx, ox, oy, dt, now, night, weather, wind } = view;
        drawn = [];
        if (sx < 0.08) return;

        // Cílový směr a síla větru ze stejného view.wind (Open-Meteo), které používá kouř z komínů
        let targetStrength;
        let targetYaw = null;
        if (wind && typeof wind.strength === 'number') {
          targetStrength = wind.strength;
          // Zpětný převod screen vektoru (dx, dy) z 00-zaklad.js zpět na světový vítr (e, n)
          const e = (wind.dx - 2 * wind.dy) * 0.7071;
          const n = (-wind.dx - 2 * wind.dy) * 0.7071;
          if (Math.hypot(e, n) > 0.05) {
            targetYaw = Math.atan2(-n, -e); // proti směru proudění (tam, odkud vítr fouká)
          }
          if (weather === 'fog') targetStrength *= 0.3;
          else if (weather === 'rain' || weather === 'snow') targetStrength = Math.min(2.4, targetStrength * 1.35 + 0.25);
        } else {
          targetStrength = weather === 'rain' ? 1.85 : weather === 'snow' ? 1.55 : weather === 'fog' ? 0.22 : 0.95;
          targetYaw = 0.65;
        }

        const targetOmega = targetStrength < 0.28 ? 0.06 : Math.min(3.4, 0.35 + targetStrength * 1.25);
        const toScr = (x, y, z) => {
          const p = toImg(x, y, z);
          return [ox + p[0] * sx, oy + p[1] * sx];
        };

        for (const v of state) {
          const baseZ = gz(v.x, v.y);
          const hubZ = baseZ + v.h + 0.9;
          const hubImg = toImg(v.x, v.y, hubZ);
          if (!view.vis(hubImg[0], hubImg[1], Math.max(100, (v.h + v.r) / 0.2 * sx + 40))) continue;

          v.omega += (targetOmega - v.omega) * Math.min(1, dt * 1.8);
          v.phase = (v.phase + v.omega * dt) % (Math.PI * 2);
          if (targetYaw !== null) {
            const diff = Math.atan2(Math.sin(targetYaw - v.yaw), Math.cos(targetYaw - v.yaw));
            v.yaw += diff * Math.min(1, dt * 0.45);
          }

          const fx = Math.cos(v.yaw), fy = Math.sin(v.yaw);
          const rx = -fy, ry = fx;
          const W = (fl, rt, up) => [v.x + fx * fl + rx * rt, v.y + fy * fl + ry * rt, hubZ + up];
          const P = (fl, rt, up) => { const q = W(fl, rt, up); return toScr(q[0], q[1], q[2]); };
          // Projekce 3D bodu (fl, rt, up) po paprsku od slunce (-SUN) na terén (1 iterace kvůli sklonu svahu)
          const shPt = (fl, rt, up) => {
            const q = W(fl, rt, up);
            let t = Math.max(0, (q[2] - baseZ) / SUN[2]);
            let sx0 = q[0] - SUN[0] * t, sy0 = q[1] - SUN[1] * t;
            let sz0 = gz(sx0, sy0);
            t = Math.max(0, (q[2] - sz0) / SUN[2]);
            sx0 = q[0] - SUN[0] * t; sy0 = q[1] - SUN[1] * t;
            return toScr(sx0, sy0, gz(sx0, sy0));
          };
          const rotorInFront = (fx * CAM_DIR[0] + fy * CAM_DIR[1]) >= -0.05;

          const drawPoly = (pts, col, stroke) => {
            ctx.beginPath();
            for (let i = 0; i < pts.length; i++) {
              if (i) ctx.lineTo(pts[i][0], pts[i][1]);
              else ctx.moveTo(pts[i][0], pts[i][1]);
            }
            ctx.closePath();
            ctx.fillStyle = col;
            ctx.fill();
            if (stroke) {
              ctx.strokeStyle = stroke;
              ctx.lineWidth = Math.max(0.6, 0.7 * sx);
              ctx.stroke();
            }
          };

          const edgeCol = `rgba(60,68,78,${(0.45 * (1 - 0.5 * night)).toFixed(2)})`;
          const shAlpha = weather === 'fog' ? 0 : (weather === 'rain' || weather === 'snow' ? 0.14 : 0.28) * Math.max(0, 1 - night * 1.35);

          // Animovaný stín gondoly a všech 3 rotujících lopatek na terénu (přesně navazuje na stín tubusu ze SUN v render.html)
          const [bx, by] = toScr(v.x, v.y, baseZ);
          const [tx, ty] = toScr(v.x, v.y, baseZ + v.h);
          if (shAlpha > 0.02) {
            const shCol = `rgba(18,26,34,${shAlpha.toFixed(2)})`;
            if (v.tubus !== false) {
              const [shTopX, shTopY] = shPt(0, 0, -0.9);
              ctx.save();
              ctx.strokeStyle = shCol;
              ctx.lineWidth = Math.max(1.5, (2.4 / 0.2) * sx);
              ctx.lineCap = 'round';
              ctx.beginPath();
              ctx.moveTo(bx, by);
              ctx.lineTo(shTopX, shTopY);
              ctx.stroke();
              ctx.restore();
            }
            // Stín gondoly
            drawPoly([shPt(-3.2, -1.35, 0.2), shPt(2.2, -1.35, 0.2), shPt(2.2, 1.35, 0.2), shPt(-3.2, 1.35, 0.2)], shCol);
            // Stíny 3 rotujících listů (v jedné cestě kvůli nulovému zdvojení průhlednosti v náboji)
            const R = v.r, bF = 2.7;
            ctx.beginPath();
            for (let i = 0; i < 3; i++) {
              const a = v.phase + i * (Math.PI * 2 / 3);
              const ca = Math.cos(a), sa = Math.sin(a), tr = -sa, tu = ca;
              const pts = [
                shPt(bF, ca * 0.6 - tr * 0.65, sa * 0.6 - tu * 0.65),
                shPt(bF, ca * (R * 0.25) - tr * 1.25, sa * (R * 0.25) - tu * 1.25),
                shPt(bF, ca * R - tr * 0.26, sa * R - tu * 0.26),
                shPt(bF, ca * R + tr * 0.26, sa * R + tu * 0.26),
                shPt(bF, ca * (R * 0.25) + tr * 0.70, sa * (R * 0.25) + tu * 0.70),
                shPt(bF, ca * 0.6 + tr * 0.65, sa * 0.6 + tu * 0.65),
              ];
              for (let j = 0; j < pts.length; j++) {
                if (j) ctx.lineTo(pts[j][0], pts[j][1]);
                else ctx.moveTo(pts[j][0], pts[j][1]);
              }
              ctx.closePath();
            }
            ctx.fillStyle = shCol;
            ctx.fill();
          }

          // Samostatný kónický tubus (když město nemá vlastní statický 3D tubus v dlaždicích)
          if (v.tubus !== false) {
            // Kónický tubus (2 odstíny pro válcové stínování + otočný límec nahoře)
            const rBot = Math.max(1.6, (2.1 / 0.2) * sx);
            const rTop = Math.max(1.0, (1.1 / 0.2) * sx);
            drawPoly([[bx - rBot, by], [bx + rBot * 0.15, by], [tx + rTop * 0.15, ty], [tx - rTop, ty]], shade([235, 240, 246], -0.4, -0.8, 0.2, night));
            drawPoly([[bx + rBot * 0.15, by], [bx + rBot, by], [tx + rTop, ty], [tx + rTop * 0.15, ty]], shade([210, 216, 224], 0.7, -0.3, 0.2, night));
            ctx.strokeStyle = edgeCol;
            ctx.lineWidth = Math.max(0.6, 0.7 * sx);
            ctx.beginPath();
            ctx.moveTo(bx - rBot, by); ctx.lineTo(tx - rTop, ty);
            ctx.moveTo(bx + rBot, by); ctx.lineTo(tx + rTop, ty);
            ctx.stroke();
            const rCol = rTop * 1.12;
            const cH = Math.max(1.0, (0.7 / 0.2) * sx);
            drawPoly([[tx - rCol, ty + cH * 0.5], [tx + rCol, ty + cH * 0.5], [tx + rCol, ty - cH * 0.5], [tx - rCol, ty - cH * 0.5]], shade([208, 216, 226], 0.2, -0.7, 0.3, night), edgeCol);
          }

          const drawNacelle = () => {
            const fl0 = -3.2, fl1 = 2.0, w = 1.35, z0 = -1.1, z1 = 1.35;
            const BODY = [234, 238, 244];
            const faces = [
              { pts: [P(fl0, -w, z1), P(fl1, -w, z1), P(fl1, w, z1), P(fl0, w, z1)], n: [0, 0, 1], vis: true },
              { pts: [P(fl1, -w, z0), P(fl1, w, z0), P(fl1, w, z1), P(fl1, -w, z1)], n: [fx, fy, 0], vis: fx * CAM_DIR[0] + fy * CAM_DIR[1] > 0 },
              { pts: [P(fl0, w, z0), P(fl0, -w, z0), P(fl0, -w, z1), P(fl0, w, z1)], n: [-fx, -fy, 0], vis: -fx * CAM_DIR[0] - fy * CAM_DIR[1] > 0 },
              { pts: [P(fl1, w, z0), P(fl0, w, z0), P(fl0, w, z1), P(fl1, w, z1)], n: [rx, ry, 0], vis: rx * CAM_DIR[0] + ry * CAM_DIR[1] > 0 },
              { pts: [P(fl0, -w, z0), P(fl1, -w, z0), P(fl1, -w, z1), P(fl0, -w, z1)], n: [-rx, -ry, 0], vis: -rx * CAM_DIR[0] - ry * CAM_DIR[1] > 0 },
            ];
            for (const fc of faces) {
              if (!fc.vis) continue;
              drawPoly(fc.pts, shade(BODY, fc.n[0], fc.n[1], fc.n[2], night), edgeCol);
            }
          };

          const drawRotor = () => {
            const hubF = 2.45;
            const R = v.r;
            const BLADE_C = [242, 245, 248];
            const TIP_RED = [212, 54, 44];
            const bladeEdge = `rgba(74,82,94,${(0.48 * (1 - 0.45 * night)).toFixed(2)})`;

            const blades = [0, 1, 2].map((i) => {
              const a = v.phase + i * (Math.PI * 2 / 3);
              const ca = Math.cos(a), sa = Math.sin(a);
              const depth = rx * ca * CAM_DIR[0] + ry * ca * CAM_DIR[1] + sa * CAM_DIR[2];
              return { ca, sa, depth };
            }).sort((a, b) => a.depth - b.depth);

            for (const b of blades) {
              const ca = b.ca, sa = b.sa;
              const tr = -sa, tu = ca;
              const w0 = 0.62, w1 = 1.35, wMid = 0.72, wTip = 0.24;
              const r0 = 0.7, r1 = R * 0.22, rRed = R * 0.84, rEnd = R;
              const bF = hubF + 0.25;
              const bodyPts = [
                P(bF, ca * r0 - tr * w0, sa * r0 - tu * w0),
                P(bF, ca * r1 - tr * w1, sa * r1 - tu * w1),
                P(bF, ca * rRed - tr * wMid * 0.65, sa * rRed - tu * wMid * 0.65),
                P(bF, ca * rRed + tr * wMid * 0.35, sa * rRed + tu * wMid * 0.35),
                P(bF, ca * r1 + tr * w1 * 0.55, sa * r1 + tu * w1 * 0.55),
                P(bF, ca * r0 + tr * w0, sa * r0 + tu * w0),
              ];
              const tipPts = [
                P(bF, ca * rRed - tr * wMid * 0.65, sa * rRed - tu * wMid * 0.65),
                P(bF, ca * rEnd - tr * wTip, sa * rEnd - tu * wTip),
                P(bF, ca * rEnd + tr * wTip, sa * rEnd + tu * wTip),
                P(bF, ca * rRed + tr * wMid * 0.35, sa * rRed + tu * wMid * 0.35),
              ];
              const nx = fx * 0.75 + rx * tr * 0.35;
              const ny = fy * 0.75 + ry * tr * 0.35;
              const nz = tu * 0.35 + 0.25;
              drawPoly(bodyPts, shade(BLADE_C, nx, ny, nz, night), bladeEdge);
              drawPoly(tipPts, shade(TIP_RED, nx, ny, nz, night), bladeEdge);
            }

            const [hx, hy] = P(hubF + 0.55, 0, 0);
            const hr = Math.max(1.8, (1.45 / 0.2) * sx);
            ctx.beginPath();
            ctx.arc(hx, hy, hr, 0, Math.PI * 2);
            ctx.fillStyle = shade([238, 242, 246], fx, fy, 0.4, night);
            ctx.fill();
            ctx.strokeStyle = bladeEdge;
            ctx.lineWidth = Math.max(0.6, 0.7 * sx);
            ctx.stroke();
          };

          if (rotorInFront) {
            drawNacelle();
            drawRotor();
          } else {
            drawRotor();
            drawNacelle();
          }

          if (night > 0.22) {
            const blink = Math.sin(now / 1000 * Math.PI * 1.4) > 0.15;
            if (blink) {
              const [lx, ly] = P(-2.2, 0, 1.85);
              const gr = Math.max(4, 14 * sx);
              const g = ctx.createRadialGradient(lx, ly, 0, lx, ly, gr);
              const al = Math.min(0.85, (night - 0.18) * 1.1);
              g.addColorStop(0, `rgba(255, 58, 42, ${al.toFixed(2)})`);
              g.addColorStop(1, 'rgba(255, 58, 42, 0)');
              ctx.fillStyle = g;
              ctx.fillRect(lx - gr, ly - gr, gr * 2, gr * 2);
              ctx.fillStyle = '#ff4a38';
              const dotR = Math.max(1.4, 2.2 * sx);
              ctx.beginPath();
              ctx.arc(lx, ly, dotR, 0, Math.PI * 2);
              ctx.fill();
            }
          }

          const hitR = Math.max(14, (v.r * 0.45 / 0.2) * sx);
          drawn.push({ v, bx, by, tx, ty, hitR });
        }
      }, { layer: 'world', priority: 5 });

      const closePop = () => { if (pop) { pop.remove(); pop = null; } };
      unsubClick = api.onMapClick?.((e) => {
        closePop();
        const r = document.getElementById('osd')?.getBoundingClientRect();
        const hit = [...drawn].reverse().find(({ bx, by, tx, ty, hitR }) => {
          const inHub = Math.hypot(e.screenX - tx, e.screenY - ty) <= hitR;
          const inShaft = Math.abs(e.screenX - tx) <= Math.max(8, hitR * 0.35) && e.screenY >= ty - 8 && e.screenY <= by + 8;
          return inHub || inShaft;
        });
        if (!r || !hit) return false;
        const V = hit.v;
        // Pokud má město na místě vlastní dominantu (tubus: false) nebo vlastní záznam v mista.json (ma_misto),
        // předá kliknutí kartě místa/budovy – lokální popisek tak automaticky přepíše obecný z OSM.
        if (V.tubus === false || V.ma_misto) return false;

        pop = document.createElement('div');
        pop.style.cssText = 'position:fixed;z-index:50;max-width:260px;padding:8px 10px;border-radius:6px;background:rgba(24,26,32,.92);color:#f2f2ee;'
          + 'font:13px/1.35 system-ui,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.4)';
        if (matchMedia('(max-width: 640px)').matches) {
          Object.assign(pop.style, { left: '8px', right: '8px', maxWidth: 'none', bottom: 'calc(72px + env(safe-area-inset-bottom, 0px))' });
        } else {
          pop.style.left = `${Math.min(r.left + e.screenX + 12, innerWidth - 272)}px`;
          pop.style.top = `${Math.max(8, r.top + e.screenY - 70)}px`;
        }
        const b = document.createElement('b');
        b.textContent = V.nazev || 'Větrná elektrárna';
        pop.appendChild(b);
        if (V.popis) {
          const d = document.createElement('div');
          d.textContent = V.popis;
          pop.appendChild(d);
        }
        const info = [`Výška osy: ${V.h} m`, `průměr rotoru: ${Math.round(V.r * 2)} m`];
        if (V.vykon) info.push(`výkon: ${V.vykon}`);
        const meta = document.createElement('div');
        meta.style.opacity = '0.82';
        meta.textContent = info.join(', ');
        pop.appendChild(meta);
        document.body.appendChild(pop);
        return true;
      }, { priority: 4 });
    },
    onDestroy() {
      if (unsub) unsub();
      if (unsubClick) unsubClick();
      if (pop) { pop.remove(); pop = null; }
    },
  });
})();
