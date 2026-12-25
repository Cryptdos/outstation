/* Outstation — the kit as it stands in the room. Every prop draws itself in 3D with the camera of the moment: far off
   from the doorway, or close up when you walk over to it. Close up, its switches, levers, buttons, plugs and terminal
   heads become things you can work with your hands or your tools. Front faces are drawn in centimetres from their
   top-left corner. No DOM here. */
(function (G) {
  const OS = G.OS, P = OS.Persp, clamp = OS.clamp, f0 = OS.f0, f1 = OS.f1;
  const PR = (OS.Props = {});
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const r1 = (v) => Math.round(v * 10) / 10;

  /* ---------- Drawing on a face (centimetres) ---------- */
  const T = (x, y, s, sz, cls = 'w-a', anchor = 'middle', extra = '') => `<text x="${r1(x)}" y="${r1(y)}" font-size="${sz}" class="${cls}" text-anchor="${anchor}" ${extra}>${esc(s)}</text>`;
  const rect = (x, y, w, h, fill, o = '') => `<rect x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(h)}" fill="${fill}" ${o}/>`;
  const lamp = (A, x, y, r, col, fn) => `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r}" class="wl ${col}" data-c="${A.g('l', fn)}"/><circle cx="${r1(x - r * 0.3)}" cy="${r1(y - r * 0.3)}" r="${r * 0.3}" fill="#fff" opacity=".35"/>`;
  const lcd = (A, x, y, w, h, fn, sz) => rect(x, y, w, h, '#0d1a13', 'rx="1.2" stroke="#000" stroke-width=".6"') + `<text x="${r1(x + w - 1.5)}" y="${r1(y + h * 0.74)}" font-size="${sz || h * 0.66}" class="w-lcd" text-anchor="end" data-t="${A.g('t', fn)}">--</text>`;
  const plate = (x, y, w, h, s, sz) => rect(x, y, w, h, '#f4f4ef', 'rx=".8" stroke="#8a8a84" stroke-width=".5"') + T(x + w / 2, y + h * 0.72, s, sz || h * 0.62, 'w-pl');
  const screw = (x, y, r = 1.2) => `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r}" fill="#b9bfc2" stroke="#6c7376" stroke-width=".4"/><path d="M${r1(x - r * 0.6)} ${r1(y + r * 0.25)}l${r1(r * 1.2)} ${r1(-r * 0.5)}" stroke="#555" stroke-width=".4"/>`;
  const louvres = (x, y, w, h, n) => Array.from({ length: n }, (_, i) => rect(x, y + (i * h) / n, w, (h / n) * 0.45, '#000', 'opacity=".22"')).join('');
  const warn = (x, y, s) => `<path d="M${x} ${y - s}l${s * 0.9} ${s * 1.6}h${-s * 1.8}z" fill="#ffd23f" stroke="#222" stroke-width="${s * 0.12}"/><path d="M${x + s * 0.12} ${y - s * 0.45}l${-s * 0.32} ${s * 0.6}h${s * 0.3}l${-s * 0.22} ${s * 0.52}" stroke="#222" stroke-width="${s * 0.14}" fill="none"/>`;
  const spin = (A, cx, cy, r, n, col, fn, w) => `<g class="wspin" data-c="${A.g('s', fn)}" style="transform-origin:${r1(cx)}px ${r1(cy)}px">${Array.from({ length: n }, (_, i) => { const a = (i * 2 * Math.PI) / n; return `<path d="M${r1(cx)} ${r1(cy)}L${r1(cx + r * Math.cos(a))} ${r1(cy + r * Math.sin(a))}" stroke="${col}" stroke-width="${w || r * 0.22}" stroke-linecap="round"/>`; }).join('')}</g>`;
  PR.h = { T, rect, lamp, lcd, plate, screw, louvres, warn, spin };

  const K = () => OS.Kit;
  const running = (eq) => (K() && K().running ? K().running(eq) : false);
  const tripped = (eq) => (K() && K().tripped ? K().tripped(eq) : false);
  const posOf = (eq, k) => { const h = eq.hand && eq.hand[k]; if (h != null) return h; try { const p = eq.points().find((x) => /POS|VLV|DMP|BYP|CMD/.test(x.tag) && typeof x.get() === 'number'); return p ? p.get() : 0; } catch (e) { return 0; } };
  const ptv = (eq, re) => { try { const p = eq.points().find((x) => re.test(x.tag)); return p ? p.get() : undefined; } catch (e) { return undefined; } };
  const actIdx = (eq, re) => { try { return (eq.actions ? eq.actions() : []).findIndex((a) => re.test(a.label) && a.show !== false); } catch (e) { return -1; } };
  PR.posOf = posOf;
  PR.actIdx = actIdx;

  /* ---------- Things fixed beside kit ---------- */
  // The local starter box: Hand/Off/Auto, run and trip lamps, and a reset button when it can trip.
  const powered = (eq) => { const B = eq.B; try { return !B.lv || !eq.lvKey || B.lv.ok(eq.lvKey); } catch (e) { return true; } };
  const isClose = (R, id) => R.lod === 'close' && R.focus === id;
  const f2 = (v) => (v == null || !isFinite(v) ? '--' : v.toFixed(2));
  function starter(R, eq, x, y, z, o = {}) {
    const close = R.lod === 'close' && R.focus === eq.id;
    P.box(R, { x0: x, x1: x + 0.24, y0: y, y1: y + 0.32, z0: z, z1: z + 0.14 }, { col: '#c9ccc6', shadow: false, eq, lod: close ? 'close' : 'room', depth: R.dist(z + 0.14), hit: close ? null : { act: 'kit:' + eq.id },
      art: (A, W, H) => {
        let s = rect(0, 0, W, H, '#cfd2cc', 'rx="1.5" stroke="#7d827c" stroke-width=".6"') + plate(3, 2.5, W - 6, 4.5, 'STARTER ' + eq.id, 2.6);
        const a = eq.hoa === 'HAND' ? -50 : eq.hoa === 'OFF' ? 0 : 50;
        s += `<circle cx="${W / 2}" cy="15" r="5.6" fill="#1f2426" stroke="#555" stroke-width=".6"/><g transform="rotate(${a} ${W / 2} 15)"><rect x="${W / 2 - 1.3}" y="9.2" width="2.6" height="11.6" rx="1.2" fill="#3b4246"/><path d="M${W / 2} 9.6v2.8" stroke="#f0b323" stroke-width="1"/></g>`;
        [['H', -50], ['O', 0], ['A', 50]].forEach(([l, ang]) => { const rr = ((ang - 90) * Math.PI) / 180; s += T(W / 2 + Math.cos(rr) * 8.6, 15.9 + Math.sin(rr) * 8.6, l, 2.6, 'w-pl'); });
        // Supply on (white), run (green), trip (red). The isolator on the starter kills all three.
        s += lamp(A, 4.2, 27, 1.6, 'w', () => (!eq.iso && powered(eq) ? 'on' : '')) + lamp(A, W - 8, 27, 1.6, 'g', () => (running(eq) ? 'on' : '')) + lamp(A, W - 3.8, 27, 1.6, 'r', () => (tripped(eq) ? 'on' : ''));
        const ri = actIdx(eq, /^Reset/);
        s += `<circle cx="${W / 2}" cy="27" r="2.2" fill="${ri >= 0 ? '#1f6fd1' : '#2f4f78'}" stroke="#111" stroke-width=".5"/>`;
        if (close) {
          // Tap a side of the knob to turn it that way.
          const L = { HAND: 'HAND', OFF: 'HAND', AUTO: 'OFF' }[eq.hoa] || 'OFF', Rt = { HAND: 'OFF', OFF: 'AUTO', AUTO: 'AUTO' }[eq.hoa] || 'AUTO';
          A.hit({ x: W / 2 - 9, y: 6, w: 9, h: 16 }, { act: 'hoa:' + L, eq: eq.id, say: 'Hand/Off/Auto: turned to ' + L });
          A.hit({ x: W / 2, y: 6, w: 9, h: 16 }, { act: 'hoa:' + Rt, eq: eq.id, say: 'Hand/Off/Auto: turned to ' + Rt });
          if (ri >= 0) A.hit({ x: W / 2 - 4, y: 23, w: 8, h: 8 }, { act: 'act:' + ri, eq: eq.id });
          A.hit({ x: 0, y: 0, w: W, h: H }, { act: 'look:' + eq.id, eq: eq.id, low: true });
        }
        return s;
      } });
  }
  // A rotary isolator: red handle on a yellow plate. ON is along the arrow, OFF across.
  function isolator(R, eq, k, x, y, z, o = {}) {
    const close = R.lod === 'close' && R.focus === eq.id, off = !!(eq.hand && eq.hand[k]);
    P.box(R, { x0: x, x1: x + 0.16, y0: y, y1: y + 0.19, z0: z, z1: z + 0.11 }, { col: '#9aa0a3', shadow: false, eq, depth: R.dist(z + 0.11), hit: close ? null : { act: 'kit:' + eq.id },
      art: (A, W, H) => {
        let s = rect(0, 0, W, H, '#8f969a', 'rx="1.5" stroke="#555" stroke-width=".5"') + rect(2, 2, W - 4, W - 4, '#f2c200', 'rx="1" stroke="#7a6100" stroke-width=".5"');
        s += T(4.2, 5.4, 'I', 2.6, 'w-pl', 'start') + T(W - 3.4, 5.4, 'O', 2.6, 'w-pl', 'end');
        s += `<circle cx="${W / 2}" cy="${(W - 4) / 2 + 2}" r="3.8" fill="#c41f1f"/><g transform="rotate(${off ? 90 : 0} ${W / 2} ${(W - 4) / 2 + 2})"><rect x="${W / 2 - 1.5}" y="${(W - 4) / 2 + 2 - 5.6}" width="3" height="11.2" rx="1.3" fill="#d62a2a" stroke="#6d1010" stroke-width=".4"/></g>`;
        s += T(W / 2, H - 1.6, (o.label || 'ISOLATOR'), 1.9, 'w-pl lt');
        if (close) A.hit({ x: 0, y: 0, w: W, h: H }, { act: 'iso:' + k, eq: eq.id, say: off ? 'You turn the isolator back on.' : 'You turn the isolator off.' });
        return s;
      } });
  }
  // The things fixed beside any piece of kit with a starter or an isolator: on the wall side by side, or one above
  // the other on a galvanised post standing beside it.
  PR.controls = (R, eq, x, y, z, o = {}) => {
    if (!eq) return;
    const iso = Object.keys(eq.hands || {}).find((k) => eq.hands[k].kind === 'iso');
    const y0 = y || 1.1, hasS = eq.hoa !== undefined;
    if (!hasS && !iso) return;
    if (o.post) {
      // A low frame beside the kit: starter and isolator side by side, below the level of what is behind.
      const w = (hasS ? 0.28 : 0) + (iso ? 0.16 : 0), top = y0 + 0.36;
      for (const px of [x + 0.04, x + w - 0.06]) P.box(R, { x0: px, x1: px + 0.035, y0: 0, y1: top, z0: z - 0.05, z1: z - 0.015 }, { col: '#a9b0b3', shadow: false, dz: 0.01 });
      P.box(R, { x0: x, x1: x + w, y0: top - 0.035, y1: top, z0: z - 0.05, z1: z - 0.015 }, { col: '#a9b0b3', shadow: false, dz: 0.01 });
      let xx = x;
      if (hasS) { starter(R, eq, xx, y0, z, o); xx += 0.28; }
      if (iso) isolator(R, eq, iso, xx, y0 + 0.06, z, { label: o.isoLabel });
      R.reg(eq.id, { x0: x, x1: x + w, y0: 0, y1: top, z0: z - 0.05, z1: z + 0.14 });
      return;
    }
    let xx = x;
    if (hasS) { starter(R, eq, xx, y0, z, o); xx += 0.28; }
    if (iso) isolator(R, eq, iso, xx, y0 + 0.06, z, { label: o.isoLabel });
    R.reg(eq.id, { x0: x, x1: xx + (iso ? 0.16 : 0), y0, y1: y0 + 0.32, z0: z, z1: z + 0.14 });
  };

  /* ---------- Plant ---------- */
  // A floor-standing condensing boiler with its flue going up.
  PR.boiler = (R, eq, it) => {
    const b = { x0: it.x, x1: it.x + 0.9, y0: 0.1, y1: 1.65, z0: it.z, z1: it.z + 0.85 }, close = R.lod === 'close' && R.focus === eq.id;
    P.box(R, { x0: b.x0 - 0.04, x1: b.x1 + 0.04, y0: 0, y1: 0.1, z0: b.z0 - 0.04, z1: b.z1 + 0.04 }, { col: '#86877f', dz: 0.3 });
    P.cyl(R, { x: (b.x0 + b.x1) / 2, z: b.z0 + 0.25, r: 0.11, y0: b.y1, y1: R.room.h }, { col: '#c7ccd0', bands: [[b.y1 + 0.3, '#8c9396', 0.05], [b.y1 + 1.0, '#8c9396', 0.05]], cap: false });
    P.box(R, b, { col: '#e6e4dc', top: '#d6d4cb', eq, lod: close ? 'close' : 'room', depth: R.dist(b.z1), hit: close ? null : { act: 'kit:' + eq.id },
      art: (A, W, H) => {
        const fire = A.g('f', () => (eq.fire > 0 ? '1' : ''));
        let s = rect(0, 0, W, H, '#ebe9e1', 'rx="2" stroke="#8d8b84" stroke-width=".7"') + rect(0, 0, W, H, 'url(#pFace)');
        s += rect(4, 5, W - 8, 26, '#2a3134', 'rx="1.5"');
        s += lcd(A, 8, 10, 36, 12, () => f1(eq.Tf != null ? eq.Tf : (eq.B.lthw && eq.B.lthw.T) || 0) + '°C', 8);
        s += lamp(A, W - 30, 16, 2.6, 'r', () => (eq.lockout ? 'on blink' : '')) + lamp(A, W - 18, 16, 2.6, 'a', () => (eq.fire > 0 ? 'on' : ''));
        s += T(W - 30, 26.5, 'LOCK', 2.4, 'w-pl lt') + T(W - 18, 26.5, 'BURN', 2.4, 'w-pl lt');
        s += plate(W / 2 - 16, 38, 32, 8, eq.id, 5.2);
        s += `<circle cx="${W / 2}" cy="74" r="14" fill="#151010" stroke="#5d5d58" stroke-width="2.4"/><g data-show="${fire}" class="wflame"><path d="M${W / 2} 85c-9-5-7-15 0-21 7 6 9 16 0 21z" fill="#ff9a2e"/><path d="M${W / 2} 85c-4-2-3-8 0-11 3 3 4 9 0 11z" fill="#ffe28a"/></g><circle cx="${W / 2 - 5}" cy="68" r="3" fill="#fff" opacity=".12"/>`;
        s += `<circle cx="15" cy="108" r="7.5" fill="#f6f6f2" stroke="#666" stroke-width=".8"/><path d="M15 108l-3.5-4.6" stroke="#c62828" stroke-width="1" data-tr="${A.g('pr', () => `rotate(${clamp(((eq.B.pu ? eq.B.pu.P : 1.5) / 4) * 270 - 135, -135, 135).toFixed(0)} 15 108)`)}"/>`;
        s += louvres(10, 122, W - 20, 26, 6);
        s += rect(W - 22, 100, 14, 9, '#fff8d8', 'stroke="#c9b76a" stroke-width=".5"') + T(W - 15, 104.5, 'SERVICE', 1.9, 'w-pl') + T(W - 15, 107.5, 'CALL OUT', 1.9, 'w-pl');
        if (A.lod === 'close') {
          A.hit({ x: 0, y: 0, w: W, h: H }, { act: 'look:' + eq.id, eq: eq.id, low: true });
          A.hit({ x: W / 2 - 16, y: 38, w: 32, h: 8 }, { act: 'plate:' + eq.id, eq: eq.id });
          A.hit({ x: W - 22, y: 100, w: 14, h: 9 }, { act: 'sticker:' + eq.id, eq: eq.id });
          const ri = actIdx(eq, /^Reset/);
          if (ri >= 0) { s += `<circle cx="${W - 10}" cy="38" r="3" fill="#1f6fd1" stroke="#111" stroke-width=".5"/>`; A.hit({ x: W - 15, y: 33, w: 10, h: 10 }, { act: 'act:' + ri, eq: eq.id }); }
        }
        return s;
      } });
    PR.controls(R, eq, b.x1 + 0.12, 1.05, 0.02);
    return b;
  };

  // An end-suction pump on its plinth: volute, coupling guard and motor. Suction in at the left, delivery up.
  PR.pump = (R, eq, it) => {
    const L = it.len || 0.95, b = { x0: it.x, x1: it.x + L, y0: 0.14, y1: 0.66, z0: it.z, z1: it.z + 0.36 }, close = R.lod === 'close' && R.focus === eq.id;
    P.box(R, { x0: b.x0 - 0.05, x1: b.x1 + 0.05, y0: 0, y1: 0.14, z0: b.z0 - 0.06, z1: b.z1 + 0.06 }, { col: '#86877f', dz: 0.3 });
    P.box(R, b, { col: '#8a9196', shadow: false, eq, lod: close ? 'close' : 'room', depth: R.dist(b.z1), hit: close ? null : { act: 'kit:' + eq.id }, edge: false,
      art: (A, W, H) => {
        const run = A.g('r', () => (running(eq) ? 'on' : '') + (eq.spd > 66 ? ' fast' : eq.spd > 0 && eq.spd < 40 ? ' slow' : ''));
        const vx = W * 0.27, vy = H * 0.5, vr = H * 0.34;
        let s = rect(1, H - 7, W - 2, 6, '#3b4246', 'rx="1"');
        s += rect(vx - 6, 0, 12, vy - vr + 2, '#b53a2b') + rect(0, vy - 5.5, vx - vr + 2, 11, '#b53a2b');
        s += `<circle cx="${vx}" cy="${vy}" r="${vr}" fill="#b53a2b" stroke="#5a1a12" stroke-width="1"/><circle cx="${vx}" cy="${vy}" r="${vr * 0.6}" fill="#3a1410" stroke="#5a1a12" stroke-width=".8"/>`;
        s += spin(A, vx, vy, vr * 0.5, 6, '#d6745f', () => (running(eq) ? 'on' : '') + (eq.spd > 66 ? ' fast' : eq.spd > 0 && eq.spd < 40 ? ' slow' : ''), 2);
        s += `<circle cx="${vx - vr * 0.25}" cy="${vy - vr * 0.25}" r="${vr * 0.18}" fill="#fff" opacity=".15"/>`;
        s += rect(W * 0.46, H * 0.32, W * 0.12, H * 0.36, '#e6b520', 'stroke="#7a5d0d" stroke-width=".6"');
        s += rect(W * 0.58, H * 0.17, W * 0.4, H * 0.62, '#2f5f9e', 'rx="3" stroke="#123a66" stroke-width=".8"');
        for (let i = 1; i < 7; i++) s += `<path d="M${r1(W * 0.58 + (i * W * 0.4) / 7)} ${r1(H * 0.19)}v${r1(H * 0.58)}" stroke="#123a66" stroke-width=".7" opacity=".6"/>`;
        s += rect(W * 0.7, H * 0.06, W * 0.13, H * 0.12, '#244d82') + rect(W * 0.62, H * 0.42, W * 0.14, H * 0.14, '#f4f4ef') + T(W * 0.69, H * 0.52, (eq.kw || 2.2) + 'kW', 2.4, 'w-pl');
        s += plate(W * 0.6, H * 0.84 - 5, W * 0.36, 6, eq.id, 4);
        void run;
        if (A.lod === 'close') {
          A.hit({ x: 0, y: 0, w: W, h: H }, { act: 'look:' + eq.id, eq: eq.id, low: true });
          A.hit({ x: W * 0.62, y: H * 0.42, w: W * 0.14, h: H * 0.14 }, { act: 'plate:' + eq.id, eq: eq.id });
        }
        return s;
      } });
    PR.controls(R, eq, b.x0 - (eq.hoa !== undefined ? 0.5 : 0.22), 0.36, (b.z0 + b.z1) / 2, { post: true });
    // A dial gauge on the delivery, reading higher when the pump runs.
    const gq = R.p(b.x0 + L * 0.27 + 0.08, b.y1 + 0.32, (b.z0 + b.z1) / 2 + 0.06), gr = Math.max(3, 0.045 * gq.s);
    R.add(R.dist((b.z0 + b.z1) / 2 + 0.07), `<path d="M${r1(gq.x - 0.08 * gq.s)} ${r1(gq.y)}h${r1(0.06 * gq.s)}" stroke="#9aa0a3" stroke-width="${r1(Math.max(1, 0.012 * gq.s))}"/><circle cx="${r1(gq.x)}" cy="${r1(gq.y)}" r="${r1(gr)}" fill="#f6f6f2" stroke="#555" stroke-width="${r1(Math.max(0.8, gr * 0.12))}"/><path d="M${r1(gq.x)} ${r1(gq.y)}l0 ${r1(-gr * 0.78)}" stroke="#c62828" stroke-width="${r1(Math.max(0.8, gr * 0.12))}" data-tr="${R.g('gg', () => `rotate(${-120 + (PR.gaugeBar(eq) / 4) * 240} ${r1(gq.x)} ${r1(gq.y)})`)}"/>`);
    if (isClose(R, eq.id)) R.hit([[gq.x - gr * 1.4, gq.y - gr * 1.4], [gq.x + gr * 1.4, gq.y - gr * 1.4], [gq.x + gr * 1.4, gq.y + gr * 1.4], [gq.x - gr * 1.4, gq.y + gr * 1.4]], R.dist((b.z0 + b.z1) / 2 + 0.07) - 0.02, { act: 'gauge:' + eq.id, eq: eq.id });
    return Object.assign(b, { suc: [b.x0, 0.14 + 0.26, (b.z0 + b.z1) / 2], dis: [b.x0 + L * 0.27, b.y1, (b.z0 + b.z1) / 2] });
  };

  PR.gaugeBar = (eq) => {
    const B = eq.B, sys = eq.service === 'LTHW' && B.pu ? B.pu.P : eq.service === 'CWS' ? 0.3 : 1.6;
    const spd = eq.run ? (eq.vsd ? Math.max(20, eq.spd || 0) : 100) / 100 : 0;
    return Math.max(0, sys + (eq.service === 'CWS' ? 3.2 : 1.1) * spd * spd);
  };
  // A vessel standing on the floor or on legs: the low loss header, the expansion vessel, the calorifier.
  PR.vessel = (R, it) => {
    const eq = it.id && R.B.eq[it.id];
    const c = { x: it.x, z: it.z, r: it.r || 0.3, y0: it.y0 || 0, y1: it.y1 || 1.2 };
    if (it.legs) for (const dx of [-c.r * 0.6, c.r * 0.6]) P.box(R, { x0: c.x + dx - 0.025, x1: c.x + dx + 0.025, y0: 0, y1: c.y0 + 0.05, z0: c.z - 0.025, z1: c.z + 0.025 }, { col: '#555c60', shadow: false });
    P.cyl(R, c, { col: it.col || '#c9ced1', bands: it.bands, hit: eq || it.act ? { act: it.act || 'kit:' + it.id } : null,
      art: it.label ? (A) => { const w = c.r * 140; return plate(-w / 2 + c.r * 100 - c.r * 100, (c.y1 - c.y0) * 30, w, Math.min(8, w / 5), it.label, Math.min(4.6, w / 9)); } : null });
    return c;
  };

  // A controller's panel on the wall, door shut: its label, power and comms lamps and the 230 V sticker.
  PR.panel = (R, eq, it) => {
    const ctl = (eq && eq.id ? eq.id : it.id).replace(/^NET:/, '').replace(/^FCP-/, 'FC-');
    const w = it.w || 0.7, h = it.h || 0.9, y0 = it.y || 1.0, B = R.B;
    const b = { x0: it.x, x1: it.x + w, y0, y1: y0 + h, z0: it.z || 0, z1: (it.z || 0) + (it.d || 0.25) };
    const close = R.lod === 'close' && R.focus === (eq ? eq.id : it.id);
    P.box(R, b, { col: '#d2d4ce', shadow: false, eq, depth: R.dist(b.z1), hit: close ? null : { act: 'kit:' + (eq ? eq.id : it.id) },
      art: (A, W, H) => {
        let s = rect(0, 0, W, H, '#d5d7d1', 'rx="1.6" stroke="#8f938d" stroke-width=".8"') + rect(0, 0, W, H, 'url(#pFace)') + rect(3, 3, W - 6, H - 6, 'none', 'stroke="#aeb2ac" stroke-width=".7" rx="1"');
        s += plate(W * 0.18, 8, W * 0.64, 11, ctl, 7) + T(W / 2, 24, it.sub || (ctl.startsWith('FC') ? 'FLOOR CONTROLLER' : 'BMS OUTSTATION'), 2.6, 'w-pl');
        s += lamp(A, W * 0.3, 36, 2.6, 'g', () => (B.io && B.io.powered(ctl) ? 'on' : '')) + lamp(A, W * 0.45, 36, 2.6, 'a', () => { const nd = B.net.node(ctl); return nd && nd.lstatus !== 'down' && B.io && B.io.powered(ctl) ? 'on blink' : ''; });
        s += T(W * 0.3, 43, 'PWR', 2, 'w-pl') + T(W * 0.45, 43, 'COMMS', 2, 'w-pl') + warn(W * 0.68, 37, 4.5);
        s += `<rect x="${W - 9}" y="${H / 2 - 6}" width="5" height="12" rx="2" fill="#3a3f42"/><circle cx="${W - 6.5}" cy="${H / 2}" r="1.3" fill="#999"/>`;
        s += louvres(W * 0.2, H - 18, W * 0.6, 10, 5);
        for (const yy of [12, H - 12]) s += rect(0.6, yy - 3, 2, 6, '#9a9e98');
        if (close) {
          A.hit({ x: W - 14, y: H / 2 - 12, w: 14, h: 24 }, { act: 'panel:' + ctl, say: 'You unlock the door with your panel key.' });
          A.hit({ x: 0, y: 0, w: W, h: H }, { act: 'panel:' + ctl, low: true });
        }
        return s;
      } });
    // Conduit up from the top of the panel into the tray.
    if (it.tray) for (let i = 0; i < 3; i++) P.cable(R, [[b.x0 + 0.15 + i * 0.12, b.y1, b.z0 + 0.12], [b.x0 + 0.15 + i * 0.12, it.tray, b.z0 + 0.12]], { col: '#4b5155', w: 0.025, conduit: true, dz: -0.002 });
    return b;
  };

  // A small box on the wall: a meter, a transmitter, a controller of something.
  PR.wallbox = (R, eq, it, art) => {
    const w = it.w || 0.24, h = it.h || 0.3, y0 = it.y || 1.3;
    const b = { x0: it.x, x1: it.x + w, y0, y1: y0 + h, z0: it.z || 0, z1: (it.z || 0) + (it.d || 0.1) };
    const close = R.lod === 'close' && R.focus === eq.id;
    P.box(R, b, { col: it.col || '#e6e8e3', shadow: false, eq, lod: close ? 'close' : 'room', depth: R.dist(b.z1), hit: close ? null : { act: 'kit:' + eq.id }, art });
    return b;
  };
  // Meters: a display with its value, a pulse lamp, and the bus cable on its plug.
  // What a meter's display steps through when you press its button: a heat meter shows power, flow, both
  // temperatures and energy; an electricity meter power, current and energy.
  PR.pagesOf = (eq) => {
    const B = eq.B, fl = B.floors && B.floors.find((f) => f.hmf === eq || f.em === eq);
    if (eq.type === 'heatmeter' && eq.tf !== undefined) return [['POWER', () => f1(eq.kw) + ' kW'], ['FLOW', () => f1(eq.flow) + ' m³/h'], ['FLOW T', () => f1(eq.tf) + ' °C'], ['RETURN T', () => f1(eq.tr) + ' °C'], ['ENERGY', () => f0(eq.kwh) + ' kWh']];
    if (eq.type === 'heatmeter' && fl) {
      const zs = fl.north.concat(fl.south), s = (k) => zs.reduce((a, z) => a + (z.bal ? z.bal[k] : 0), 0);
      return [['HEAT NOW', () => f1(s('heat')) + ' kW'], ['COOL NOW', () => f1(s('cool')) + ' kW'], ['HEAT', () => f0(fl.heatKwh) + ' kWh'], ['COOL', () => f0(fl.coolKwh) + ' kWh']];
    }
    if (eq.type === 'elecmeter' && fl) return [['POWER', () => f1(fl.kw) + ' kW'], ['CURRENT', () => f1((fl.kw * 1000) / (Math.sqrt(3) * 400 * 0.95)) + ' A'], ['VOLTS', () => (B.lv.ok('floors') ? '400 V' : '0 V')], ['ENERGY', () => f0(fl.kwh || 0) + ' kWh']];
    return null;
  };
  PR.meter = (R, eq, it) => {
    const net = Object.keys(eq.hands || {}).find((k) => eq.hands[k].kind === 'opt' || eq.hands[k].kind === 'sens');
    const name = eq.type === 'elecmeter' ? 'ELECTRICITY' : eq.type === 'heatmeter' ? 'HEAT METER' : 'WATER METER';
    const pages = PR.pagesOf(eq);
    // A meter with pages is a little wider, for its longer readings.
    const box = Object.assign({ w: 0.22, h: 0.3 }, it);
    if (pages) box.w = Math.max(box.w, 0.3);
    return PR.wallbox(R, eq, box, (A, W, H) => {
      let s = rect(0, 0, W, H, '#eceee9', 'rx="2" stroke="#7d827c" stroke-width=".7"') + T(W / 2, 6, name, 2.8, 'w-pl');
      const pg = () => pages[(eq.page || 0) % pages.length];
      s += lcd(A, 3, 9, W - 6, 9, pages ? () => pg()[1]() : () => { const p = (eq.points ? eq.points() : []).find((x) => x.io === 'AI' || typeof x.get() === 'number'); try { const v = p ? p.get() : null; return v == null ? '—' : (Math.abs(v) >= 100 ? f0(v) : f1(v)) + (p.u ? ' ' + p.u : ''); } catch (e) { return '—'; } }, pages ? 4.1 : undefined);
      if (pages) s += `<text x="4.6" y="11.9" font-size="2" class="w-lcd" data-t="${A.g('pg', () => pg()[0])}">--</text>`;
      s += lamp(A, 6, 23.5, 1.6, 'r', () => (Math.floor(Date.now() / 600) % 2 ? 'on' : '')) + T(W - 3, pages ? 28.4 : 25, eq.id, pages ? 2.6 : 3.2, 'w-pl', 'end');
      if (pages) s += `<circle cx="${W / 2 + 1}" cy="23.5" r="2.3" fill="#3b4246" stroke="#111" stroke-width=".4"/><path d="M${W / 2 + 0.2} 22.3l1.8 1.2 -1.8 1.2z" fill="#d9dedb"/>`;
      const out = net && eq.hand[net] && eq.hand[net] !== '';
      s += rect(W / 2 - 4, H - 3, 8, 3, '#3a3f42');
      s += out ? `<path d="M${W / 2} ${H}c0 6 -8 10 -12 14" stroke="#2b2b2b" stroke-width="1.6" fill="none"/><rect x="${W / 2 - 17}" y="${H + 10}" width="7" height="5" rx="1" fill="#1d6b3a"/>` : `<rect x="${W / 2 - 3.5}" y="${H}" width="7" height="5" rx="1" fill="#1d6b3a"/><path d="M${W / 2} ${H + 5}v30" stroke="#2b2b2b" stroke-width="1.6"/>`;
      if (A.lod === 'close') {
        A.hit({ x: 0, y: 0, w: W, h: H }, { act: 'look:' + eq.id, eq: eq.id, low: true });
        if (pages) A.hit({ x: W / 2 - 4, y: 19.5, w: 10, h: 8 }, { act: 'page:' + eq.id, eq: eq.id });
        if (net) A.hit({ x: W / 2 - 18, y: H - 4, w: 36, h: 20 }, { act: 'opt:' + net + ':' + (out ? '' : eq.hands[net].kind === 'sens' ? 'open' : (eq.hands[net].opts || [])[1] ? eq.hands[net].opts[1][0] : 'unplug'), eq: eq.id, say: out ? 'You push the plug back in.' : 'You pull the bus plug out of the meter.' });
      }
      return s;
    });
  };

  // A sensor's terminal head, close up: two terminals with their cores. Screwdriver lifts a core, jumper lead bridges them.
  function termHead(A, eq, k, x, y, w) {
    const st = eq.hand && eq.hand[k];
    let s = rect(x, y, w, w * 0.8, '#e3e6e0', 'rx="2" stroke="#777" stroke-width=".6"');
    const t1 = x + w * 0.32, t2 = x + w * 0.68, ty = y + w * 0.36;
    s += screw(t1, ty, w * 0.07) + screw(t2, ty, w * 0.07);
    s += T(t1, y + w * 0.16, '1', w * 0.1, 'w-pl') + T(t2, y + w * 0.16, '2', w * 0.1, 'w-pl');
    if (st === 'open') s += `<path d="M${r1(t1)} ${r1(y + w * 0.8)}c-4 6 -10 8 -16 6" stroke="#c8372d" stroke-width="${w * 0.05}" fill="none"/><circle cx="${r1(t1 - 16)}" cy="${r1(y + w * 0.8 + 6)}" r="${w * 0.035}" fill="#d6902e"/><path d="M${r1(t2)} ${r1(ty)}v${r1(w * 0.44 + 10)}" stroke="#1d1d1d" stroke-width="${w * 0.05}"/>`;
    else s += `<path d="M${r1(t1)} ${r1(ty)}v${r1(w * 0.44 + 10)}" stroke="#c8372d" stroke-width="${w * 0.05}"/><path d="M${r1(t2)} ${r1(ty)}v${r1(w * 0.44 + 10)}" stroke="#1d1d1d" stroke-width="${w * 0.05}"/>`;
    if (st === 'short') s += `<path d="M${r1(t1)} ${r1(ty)}q${r1((t2 - t1) / 2)} ${r1(-w * 0.3)} ${r1(t2 - t1)} 0" stroke="#d32f2f" stroke-width="${w * 0.045}" fill="none"/><path d="M${r1(t1 - 1.5)} ${r1(ty - 2)}h3v3h-3zM${r1(t2 - 1.5)} ${r1(ty - 2)}h3v3h-3z" fill="#e53935"/>`;
    if (A.lod === 'close') A.hit({ x, y, w, h: w * 0.8 }, { terms: k, eq: eq.id });
    // The loose core hanging out of it: tap that with the screwdriver to land it again.
    if (A.lod === 'close' && st === 'open') A.hit({ x: t1 - 22, y: y + w * 0.7, w: 26, h: 16 }, { terms: k, eq: eq.id });
    return s;
  }
  PR.termHead = termHead;
  // A temperature sensor in its pocket on a pipe, or on a duct: the head with its label, and the cable away.
  PR.sensor = (R, eq, it) => {
    const close = R.lod === 'close' && R.focus === eq.id, k = Object.keys(eq.hands || {}).find((x) => eq.hands[x].kind === 'sens');
    const sz = close ? 0.16 : 0.1, b = { x0: it.x - sz / 2, x1: it.x + sz / 2, y0: it.y, y1: it.y + sz * 1.1, z0: it.z - 0.04, z1: it.z + 0.04 };
    P.box(R, { x0: it.x - 0.012, x1: it.x + 0.012, y0: it.y - (it.stem || 0.08), y1: it.y, z0: it.z - 0.012, z1: it.z + 0.012 }, { col: '#b9c0c3', shadow: false, dz: 0.01 });
    P.box(R, b, { col: '#e3e6e0', shadow: false, eq, depth: R.dist(b.z1), hit: close ? null : { act: 'kit:' + eq.id }, art: (A, W, H) => {
      let s = rect(0, 0, W, H, '#e8eae4', 'rx="1.5" stroke="#777" stroke-width=".5"');
      if (A.lod === 'close' && k) s += termHead(A, eq, k, 2, 2, W - 4) + T(W / 2, H - 1.2, (OS.Kit && OS.Kit.sensorLabel ? OS.Kit.sensorLabel(eq) : '10k NTC'), 2, 'w-pl');
      else s += T(W / 2, H * 0.6, eq.id.replace(/^AHU-01\./, ''), 2.2, 'w-pl');
      if (A.lod === 'close') A.hit({ x: 0, y: 0, w: W, h: H }, { act: 'look:' + eq.id, eq: eq.id, low: true });
      return s;
    } });
    if (it.cable) P.cable(R, [[it.x, b.y1, it.z], [it.x, it.cable, it.z]], { col: '#ddd', w: 0.01 });
    return b;
  };

  // A valve on a pipe with its actuator: wind the manual override by hand once you press the declutch button.
  PR.actuated = (R, eq, it) => {
    const k = it.k || Object.keys(eq.hands || {}).find((x) => eq.hands[x].kind === 'pos') || 'pos';
    const close = R.lod === 'close' && (R.focus === eq.id || R.focus === it.spot), man = eq.hand && eq.hand[k] != null, pos = posOf(eq, k);
    const x = it.x, y = it.y, z = it.z;
    // The valve body on the pipe.
    P.box(R, { x0: x - 0.07, x1: x + 0.07, y0: y - 0.06, y1: y + 0.06, z0: z - 0.06, z1: z + 0.06 }, { col: '#6d757a', shadow: false, dz: -0.002 });
    P.box(R, { x0: x - 0.015, x1: x + 0.015, y0: y + 0.06, y1: y + 0.14, z0: z - 0.015, z1: z + 0.015 }, { col: '#9aa3a8', shadow: false, dz: -0.003 });
    const b = { x0: x - 0.09, x1: x + 0.09, y0: y + 0.14, y1: y + 0.28, z0: z - 0.06, z1: z + 0.06 };
    P.box(R, b, { col: '#e8e9e3', shadow: false, eq, depth: R.dist(b.z1), hit: close ? null : { act: 'kit:' + eq.id }, art: (A, W, H) => {
      let s = rect(0, 0, W, H, '#ecede7', 'rx="1.5" stroke="#777" stroke-width=".6"') + T(W / 2, 3.6, 'ACTUATOR', 2.2, 'w-pl');
      s += rect(2, 5, W - 4, 2.6, '#bfc4bc', 'rx="1.3"') + `<rect x="2" y="5" height="2.6" rx="1.3" fill="#f0b323" data-w="${A.g('w', () => clamp(posOf(eq, k), 0, 100))}" data-w0="${W - 4}" width="0"/>`;
      const cx = W * 0.62, cy = H * 0.66, rr = H * 0.24, ang = (pos / 100) * 270 - 135;
      s += `<circle cx="${cx}" cy="${cy}" r="${rr}" fill="#3b4246" stroke="#1b1f21" stroke-width=".6"/><g transform="rotate(${ang.toFixed(0)} ${cx} ${cy})"><rect x="${cx - 0.9}" y="${cy - rr}" width="1.8" height="${rr * 0.8}" rx=".6" fill="${man ? '#f0b323' : '#8f999e'}"/></g>`;
      s += `<circle cx="${W * 0.22}" cy="${cy}" r="${H * 0.14}" fill="${man ? '#f0b323' : '#d0d3cc'}" stroke="#555" stroke-width=".5"/>` + T(W * 0.22, cy + H * 0.3, man ? 'MAN' : 'AUTO', 1.8, 'w-pl');
      if (A.lod === 'close') {
        const step = (d) => clamp(Math.round((pos + d) / 25) * 25, 0, 100);
        A.hit({ x: 0, y: H * 0.4, w: W * 0.4, h: H * 0.6 }, { act: man ? `pos:${k}:` : `pos:${k}:${clamp(Math.round(pos / 25) * 25, 0, 100)}`, eq: eq.id, say: man ? 'You press the button: back to the BMS.' : 'You press the declutch button. Now turn the knob.' });
        A.hit({ x: W * 0.4, y: H * 0.35, w: W * 0.3, h: H * 0.65 }, { act: `pos:${k}:${step(-25)}`, eq: eq.id, needMan: k, say: 'You wind it shut a quarter.' });
        A.hit({ x: W * 0.7, y: H * 0.35, w: W * 0.3, h: H * 0.65 }, { act: `pos:${k}:${step(25)}`, eq: eq.id, needMan: k, say: 'You wind it open a quarter.' });
        A.hit({ x: 0, y: 0, w: W, h: H }, { act: 'look:' + eq.id, eq: eq.id, low: true });
      }
      return s;
    } });
    return b;
  };

  // A lever ball valve on a pipe: lever along the pipe is open, across is shut.
  PR.lever = (R, eq, it) => {
    const k = Object.keys(eq.hands || {}).find((x) => eq.hands[x].kind === 'shut' || (eq.hands[x].kind === 'opt' && /drain/.test(x))) || 'shut';
    const close = R.lod === 'close' && R.focus === eq.id, kind = (eq.hands[k] || {}).kind;
    const shut = kind === 'opt' ? eq.hand[k] !== 'open' : !!eq.hand[k];
    const x = it.x, y = it.y, z = it.z, gas = /gas/.test(eq.type) || it.gas;
    P.box(R, { x0: x - 0.06, x1: x + 0.06, y0: y - 0.055, y1: y + 0.055, z0: z - 0.055, z1: z + 0.055 }, { col: gas ? '#b89b2c' : '#8a7a3a', shadow: false, eq, depth: R.dist(z + 0.055), hit: close ? null : { act: 'kit:' + eq.id }, art: (A, W, H) => {
      let s = rect(0, 0, W, H, gas ? '#c4a434' : '#9b8a40', 'rx="2" stroke="#4d4320" stroke-width=".6"') + `<circle cx="${W / 2}" cy="${H * 0.3}" r="${W * 0.16}" fill="#555"/>`;
      if (A.lod === 'close') A.hit({ x: -W * 1.2, y: -H * 0.6, w: W * 3.4, h: H * 1.8 }, { act: kind === 'opt' ? `opt:${k}:${shut ? 'open' : ''}` : 'shut:' + k, eq: eq.id, say: shut ? 'You turn the lever back along the pipe: open.' : 'You turn the lever across the pipe: shut.' });
      return s;
    } });
    // The lever itself.
    const q = R.p(x, y + 0.055, z + 0.055), L = 0.22 * q.s, wv = Math.max(2, 0.028 * q.s);
    R.add(R.dist(z + 0.06), shut ? `<rect x="${r1(q.x - wv / 2)}" y="${r1(q.y - L)}" width="${r1(wv)}" height="${r1(L)}" rx="${r1(wv / 2)}" fill="${gas ? '#f0c23a' : '#d43c2f'}" stroke="#333" stroke-width=".8"/>` : `<rect x="${r1(q.x)}" y="${r1(q.y - wv / 2)}" width="${r1(L)}" height="${r1(wv)}" rx="${r1(wv / 2)}" fill="${gas ? '#f0c23a' : '#d43c2f'}" stroke="#333" stroke-width=".8"/>`);
    // A gas solenoid valve beside it: its coil and the reset knob you pull up after a trip.
    if (eq.type === 'gasvalve' || eq.type === 'kgasvalve') {
      const sx = x + 0.3, sb = { x0: sx - 0.07, x1: sx + 0.07, y0: y - 0.06, y1: y + 0.06, z0: z - 0.06, z1: z + 0.06 };
      P.box(R, sb, { col: '#c4a434', shadow: false, dz: -0.001 });
      P.box(R, { x0: sx - 0.06, x1: sx + 0.06, y0: y + 0.06, y1: y + 0.2, z0: z - 0.05, z1: z + 0.05 }, { col: '#26292b', shadow: false, eq, depth: R.dist(z + 0.05), art: (A, W, H) => {
        let s = rect(0, 0, W, H, '#26292b', 'rx="1.5"') + T(W / 2, H * 0.42, 'SOLENOID', 1.8, 'w-pl lt') + lamp(A, W / 2, H * 0.72, 1.6, 'g', () => (ptv(eq, /OPEN/) ? 'on' : ''));
        s += rect(W / 2 - 2, -4, 4, 4, '#c62828', 'rx="1"');
        const ri = actIdx(eq, /^Reset/);
        if (A.lod === 'close' && ri >= 0) A.hit({ x: W / 2 - 6, y: -8, w: 12, h: 12 }, { act: 'act:' + ri, eq: eq.id, say: 'You pull the reset knob up.' });
        return s;
      }, lod: close ? 'close' : 'room' });
    }
  };

  // The pressurisation unit: a small cabinet of pumps and a break tank, with its expansion vessel beside it.
  PR.pressunit = (R, eq, it) => {
    const b = { x0: it.x, x1: it.x + 0.7, y0: 0, y1: 0.95, z0: it.z, z1: it.z + 0.5 }, close = R.lod === 'close' && R.focus === eq.id;
    P.box(R, b, { col: '#c9cdd0', eq, depth: R.dist(b.z1), hit: close ? null : { act: 'kit:' + eq.id }, art: (A, W, H) => {
      let s = rect(0, 0, W, H, '#cfd3d6', 'rx="1.5" stroke="#7d8286" stroke-width=".7"') + rect(0, 0, W, H, 'url(#pFace)');
      s += rect(5, 6, W - 10, 22, '#2a3134', 'rx="1.5"') + lcd(A, 9, 10, 30, 10, () => f1(eq.B.pu ? eq.B.pu.P : 1.5) + ' bar', 6.6);
      s += lamp(A, W - 22, 15, 2.2, 'g', () => (eq.pump ? 'on' : '')) + lamp(A, W - 12, 15, 2.2, 'r', () => (eq.common ? 'on blink' : ''));
      s += T(W / 2, 37, 'PRESSURISATION UNIT', 3, 'w-pl') + plate(W / 2 - 12, 40, 24, 6, eq.id, 4);
      s += rect(6, 52, W - 12, H - 58, '#3a4044', 'rx="1"');
      for (const px of [W * 0.3, W * 0.66]) s += `<circle cx="${px}" cy="${H - 22}" r="9" fill="#2f5f9e" stroke="#123a66"/><rect x="${px - 3}" y="${H - 42}" width="6" height="12" fill="#b53a2b"/>`;
      if (A.lod === 'close') A.hit({ x: 0, y: 0, w: W, h: H }, { act: 'look:' + eq.id, eq: eq.id, low: true });
      return s;
    } });
    PR.controls(R, eq, b.x0 + 0.2, 1.25, 0.02);
    // The drain cock on its pipe, for letting some water out.
    const di = actIdx(eq, /^Drain/);
    if (close && di >= 0) {
      const q = R.p(b.x1 + 0.12, 0.25, b.z0 + 0.2);
      R.add(R.dist(b.z0 + 0.3), `<circle cx="${r1(q.x)}" cy="${r1(q.y)}" r="${r1(0.035 * q.s)}" fill="#b0892c" stroke="#333"/><rect x="${r1(q.x)}" y="${r1(q.y - 0.008 * q.s)}" width="${r1(0.09 * q.s)}" height="${r1(0.016 * q.s)}" fill="#d43c2f"/>`);
      R.hit([[q.x - 0.06 * q.s, q.y - 0.06 * q.s], [q.x + 0.12 * q.s, q.y - 0.06 * q.s], [q.x + 0.12 * q.s, q.y + 0.06 * q.s], [q.x - 0.06 * q.s, q.y + 0.06 * q.s]], R.dist(b.z0 + 0.3) - 0.01, { act: 'act:' + di, eq: eq.id, say: 'You crack the drain cock open and let some water out.' });
    }
    return b;
  };

  // A pressure transmitter on a bracket, its two impulse lines to the pipes, its own display.
  PR.dpt = (R, eq, it) => {
    const close = R.lod === 'close' && R.focus === eq.id, k = Object.keys(eq.hands || {}).find((x) => eq.hands[x].kind === 'sens');
    const io = R.B.io, t = io && io.termsOf(eq.id).find((x) => x.sig === 'ma'), u = (t && t.units) || '', span = t ? io.rangeText(io.spanOf(t), u) : '';
    const b = PR.wallbox(R, eq, Object.assign({ w: 0.14, h: 0.2, d: 0.08 }, it), (A, W, H) => {
      let s = rect(0, 0, W, H, '#dfe2dc', 'rx="1.5" stroke="#777" stroke-width=".6"') + lcd(A, 1.5, 2, W - 3, 5, () => { const v = OS.Kit && OS.Kit.trueOf ? OS.Kit.trueOf(eq) : null; return v != null ? (Math.abs(v) >= 100 ? f0(v) : f1(v)) + ' ' + u : '--'; }, 3.4);
      s += T(W / 2, 11, 'RANGE ' + span, 1.5, 'w-pl');
      if (A.lod === 'close' && k) s += termHead(A, eq, k, 2.5, 13.5, W - 5);
      if (A.lod === 'close') A.hit({ x: 0, y: 0, w: W, h: H }, { act: 'look:' + eq.id, eq: eq.id, low: true });
      return s;
    });
    if (it.taps) for (const [tx, ty, tz] of it.taps) P.cable(R, [[(b.x0 + b.x1) / 2 + (tx < b.x0 ? -0.03 : 0.03), b.y0, b.z0 + 0.04], [(b.x0 + b.x1) / 2 + (tx < b.x0 ? -0.03 : 0.03), ty + 0.15, b.z0 + 0.04], [tx, ty + 0.06, tz]], { col: '#c87f3a', w: 0.008, dz: -0.002 });
    return b;
  };

  /* ---------- The building around the kit ---------- */
  // A door in a side wall (x = 0 or room width): frame, leaf, push bar and its sign; or in the back wall.
  PR.door = (R, it) => {
    const { p } = R, h = 2.1, col = it.col || '#7f8a8f';
    let s = '';
    if (it.wall === 'back') {
      const b = { x0: it.x, x1: it.x + (it.w || 1.0), y0: 0, y1: h, z0: 0, z1: 0.02 };
      P.box(R, b, { col, shadow: false, edge: false, art: (A, W, H) => rect(-5, -5, W + 10, H + 5, '#5d666b') + rect(0, 0, W, H, col, 'stroke="#454c50" stroke-width="1"') + rect(W * 0.12, H * 0.48, W * 0.76, 4, '#c9ced1', 'rx="2"') + rect(W * 0.3, 18, W * 0.4, 30, '#9fb5bd', 'stroke="#454c50"') + (it.sign ? rect(W / 2 - 28, -24, 56, 14, '#1f8a4c', 'rx="1"') + T(W / 2, -13.5, it.sign, 9, 'w-sign') : ''), hit: { act: it.act } });
      return;
    }
    const x = it.wall === 'left' ? 0 : R.room.w, z0 = it.z, z1 = it.z + (it.w || 1.0);
    s += P.sideQuad(R, x, z0 - 0.06, z1 + 0.06, 0, h + 0.06, '#4c5458');
    s += P.sideQuad(R, x, z0, z1, 0, h, col, 'stroke="#3c4347" stroke-width="1"');
    const pb0 = p(x, 1.0, z0 + 0.1), pb1 = p(x, 1.0, z1 - 0.1);
    s += `<path d="M${P.pt(pb0)}L${P.pt(pb1)}" stroke="#d0d5d7" stroke-width="${r1(Math.max(2, 0.035 * pb0.s))}" stroke-linecap="round"/>`;
    s += P.sideQuad(R, x, z0 + 0.25, z1 - 0.25, 1.45, 1.9, '#9fb5bd', 'stroke="#3c4347" stroke-width="1"');
    if (it.sign) s += P.sideQuad(R, x, z0 + 0.1, z1 - 0.1, h + 0.12, h + 0.36, '#1f8a4c') + (() => { const c = p(x, h + 0.2, (z0 + z1) / 2); return `<text x="${r1(c.x)}" y="${r1(c.y)}" font-size="${r1(0.15 * c.s)}" class="w-sign" text-anchor="middle">${esc(it.sign)}</text>`; })();
    R.add(R.dist(z1) + 40, s);
    const q = [p(x, h, z0), p(x, h, z1), p(x, 0, z1), p(x, 0, z0)];
    const xs = q.map((v) => v.x), ys = q.map((v) => v.y);
    R.hit([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)], [Math.min(...xs), Math.max(...ys)]], R.dist(z1) + 1, { act: it.act, say: it.say });
  };
  // A sign on the back wall: green for safe condition, blue for mandatory, yellow for warning, white for plates.
  PR.sign = (R, it) => {
    const w = it.w || 0.6, h = it.h || 0.22, cols = { green: ['#1f8a4c', '#fff'], blue: ['#1d5fa8', '#fff'], yellow: ['#f2c21a', '#111'], white: ['#f4f4ef', '#222'], red: ['#c62828', '#fff'] }[it.col || 'white'];
    P.box(R, { x0: it.x, x1: it.x + w, y0: it.y, y1: it.y + h, z0: it.z || 0, z1: (it.z || 0) + 0.01 }, { col: cols[0], shadow: false, edge: false, art: (A, W, H) => rect(0, 0, W, H, cols[0], 'rx="1.2"') + (it.lines || [it.text]).map((l, i, a) => T(W / 2, (H * (i + 0.72)) / a.length, l, Math.min((H / a.length) * 0.62, (W / Math.max(4, l.length)) * 1.6), 'w-sign', 'middle', `style="fill:${cols[1]}"`)).join(''), hit: it.act ? { act: it.act } : null });
  };
  // A fire extinguisher on its bracket.
  PR.extinguisher = (R, it) => {
    P.cyl(R, { x: it.x, z: it.z || 0.12, r: 0.08, y0: 0.3, y1: 0.86 }, { col: '#c62828', bands: [[0.62, it.co2 ? '#111' : '#f2f2ec', 0.1]] });
    const q = R.p(it.x, 0.9, (it.z || 0.12) + 0.08);
    R.add(R.dist((it.z || 0.12) + 0.1), `<rect x="${r1(q.x - 0.03 * q.s)}" y="${r1(q.y - 0.02 * q.s)}" width="${r1(0.06 * q.s)}" height="${r1(0.06 * q.s)}" fill="#222"/>`);
  };
  // A manual call point: tap to lift its cover, tap again to operate it with the test key.
  PR.callpoint = (R, it) => {
    if (it.wall) {
      const x = it.wall === 'left' ? 0 : R.room.w, z0 = it.z, z1 = it.z + 0.09, q = [R.p(x, 1.49, z0), R.p(x, 1.49, z1), R.p(x, 1.4, z1), R.p(x, 1.4, z0)];
      R.add(R.dist(z1) + 39, P.sideQuad(R, x, z0, z1, 1.4, 1.49, '#d32f2f', 'stroke="#7a1414" stroke-width="1"') + P.sideQuad(R, x, z0 + 0.016, z1 - 0.016, 1.416, 1.474, '#f4f4ef'));
      const xs = q.map((v) => v.x), ys = q.map((v) => v.y), pad = 14;
      R.hit([[Math.min(...xs) - pad, Math.min(...ys) - pad], [Math.max(...xs) + pad, Math.min(...ys) - pad], [Math.max(...xs) + pad, Math.max(...ys) + pad], [Math.min(...xs) - pad, Math.max(...ys) + pad]], R.dist(z1), { act: 'callpoint:' + it.zone });
      return;
    }
    const b = { x0: it.x, x1: it.x + 0.09, y0: 1.4, y1: 1.49, z0: it.z || 0, z1: (it.z || 0) + 0.05 };
    P.box(R, b, { col: '#d32f2f', shadow: false, art: (A, W, H) => rect(0, 0, W, H, '#d32f2f', 'rx="1"') + rect(1.6, 1.6, W - 3.2, H - 3.2, '#f4f4ef') + `<path d="M2.6 ${H - 2.6}l2-3 1 1.4 2.3-3" stroke="#d32f2f" stroke-width=".7" fill="none"/>`, hit: { act: 'callpoint:' + it.zone } });
    P.text(R, [it.x + 0.045, 1.37, (it.z || 0) + 0.05], 'FIRE ' + it.zone, 0.03);
  };
  // The framed schematic on a plant room wall: tap it to read about the room.
  PR.schematic = (R, it) => {
    P.box(R, { x0: it.x, x1: it.x + 0.9, y0: 1.35, y1: 1.95, z0: 0, z1: 0.02 }, { col: '#2b2b2b', shadow: false, edge: false, art: (A, W, H) => {
      let s = rect(0, 0, W, H, '#2b2b2b') + rect(2.5, 2.5, W - 5, H - 5, '#f3f1e8') + T(W / 2, 9, it.title || 'SCHEMATIC', 3.6, 'w-pl');
      s += `<path d="M10 40h20v-18h22v18h18M10 46h70M24 22v-6M52 22v-6" stroke="#c0392b" stroke-width="1.2" fill="none"/><path d="M10 52h70" stroke="#2e6fb7" stroke-width="1.2"/><circle cx="64" cy="49" r="3.5" fill="none" stroke="#333" stroke-width=".8"/>`;
      return s + T(W - 4, H - 4, 'O&M 4.2', 2.2, 'w-pl', 'end');
    }, hit: { act: 'about' } });
  };
  // A light switch by a door.
  PR.lightswitch = (R, it) => {
    P.box(R, { x0: it.x, x1: it.x + 0.08, y0: 1.2, y1: 1.28, z0: it.z || 0, z1: (it.z || 0) + 0.015 }, { col: '#f2f2ec', shadow: false, art: (A, W, H) => rect(0, 0, W, H, '#f4f4ef', 'rx="1" stroke="#aaa" stroke-width=".4"') + rect(W / 2 - 1.5, 2, 3, H - 4, '#ddd', 'stroke="#999" stroke-width=".3"') });
  };
})(typeof window !== 'undefined' ? window : globalThis);
