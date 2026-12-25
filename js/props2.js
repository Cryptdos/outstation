/* Outstation — more kit as it stands in its room: roof plant, switchrooms, panels on walls, tanks, pits, lift machines,
   and the offices, cores and desks people work at. See js/props.js for the way props are drawn. No DOM here. */
(function (G) {
  const OS = G.OS, P = OS.Persp, PR = OS.Props, clamp = OS.clamp, f0 = OS.f0, f1 = OS.f1;
  const { T, rect, lamp, lcd, plate, louvres, warn, spin } = PR.h;
  const r1 = (v) => Math.round(v * 10) / 10;
  const running = (eq) => (OS.Kit && OS.Kit.running ? OS.Kit.running(eq) : false);
  const tripped = (eq) => (OS.Kit && OS.Kit.tripped ? OS.Kit.tripped(eq) : false);
  const isClose = (R, id) => R.lod === 'close' && R.focus === id;

  /* ---------- A kit drawing (js/kit.js) on the face of a box ---------- */
  // crop: the part of the 560 × 460 drawing that is the face. o: { h (m), w, d, y0, col, clip }.
  const mapHit = (eq, h) => {
    const a = h.act || '';
    if (a.startsWith('eq:')) return { act: 'kit:' + a.slice(3) };
    if (a === 'panel') return eq.node ? { act: 'panel:' + eq.node } : null;
    if (a === 'body' || !a) return null;
    return { act: a, eq: eq.id };
  };
  PR.artBox = (R, eq, it, crop, o = {}) => {
    const [ax, ay, aw, ah] = crop, h = o.h || 1, w = o.w || (h * aw) / ah, y0 = it.y != null ? it.y : o.y0 || 0;
    const b = { x0: it.x, x1: it.x + w, y0, y1: y0 + h, z0: it.z || 0, z1: (it.z || 0) + (o.d || 0.3) };
    const close = isClose(R, eq.id) || (o.partOf && isClose(R, o.partOf));
    P.box(R, b, { col: o.col || '#c9cdc6', shadow: o.shadow, eq, depth: R.dist(b.z1), lod: close ? 'close' : 'room', hit: close ? null : { act: 'kit:' + eq.id }, art: (A, W, H) => {
      const sx = W / aw, sy = H / ah;
      const c = { g: (n, fn) => A.g(n, fn), raw: (x) => x, hit: (hh) => { if (!close && !(o.parts && /^eq:/.test(hh.act || ''))) return; const m = mapHit(eq, hh); if (m) A.hit({ x: (hh.x - ax) * sx, y: (hh.y - ay) * sy, w: hh.w * sx, h: hh.h * sy }, m, 0.002); } };
      const id = 'ac' + R.n++;
      let s = o.clip ? `<clipPath id="${id}"><rect x="0" y="0" width="${W}" height="${H}"/></clipPath><g clip-path="url(#${id})">` : '<g>';
      s += `<g transform="scale(${sx.toFixed(4)} ${sy.toFixed(4)}) translate(${-ax} ${-ay})">${OS.Kit.art(eq, c)}</g></g>`;
      if (close) A.hit({ x: 0, y: 0, w: W, h: H }, { act: 'look:' + eq.id, eq: eq.id, low: true });
      return s;
    } });
    return b;
  };

  /* ---------- A push-button station beside kit: its resets and local buttons, labelled ---------- */
  const LAPTOP = /^(Swap|Mode|Override|Start|Stop|Ping|Trace|Switch off Lift|Open window|Close window|Knob|Wave|Test:|Drain)/;
  PR.station = (R, eq, x, y, z, o = {}) => {
    const acts = (eq.actions ? eq.actions() : []).map((a, i) => ({ a, i })).filter(({ a }) => a.show !== false && !LAPTOP.test(a.label) && !(o.skip && o.skip.test(a.label)));
    if (!acts.length) return null;
    const close = isClose(R, eq.id), h = 0.08 + acts.length * 0.07, b = { x0: x, x1: x + 0.2, y0: y, y1: y + h, z0: z, z1: z + 0.08 };
    P.box(R, b, { col: '#d8dad4', shadow: false, eq, depth: R.dist(b.z1), hit: close ? null : { act: 'kit:' + eq.id }, art: (A, W, H) => {
      let s = rect(0, 0, W, H, '#dcded8', 'rx="1.5" stroke="#7d827c" stroke-width=".6"') + T(W / 2, 4.6, eq.id, 3, 'w-pl');
      acts.forEach(({ a, i }, n) => {
        const cy = 10 + n * 7, col = /reset/i.test(a.label) ? '#1f6fd1' : /silence/i.test(a.label) ? '#f0b323' : '#3a9b55';
        s += `<circle cx="5.5" cy="${cy}" r="2.4" fill="${col}" stroke="#111" stroke-width=".5"/>` + T(10, cy + 1.2, a.label.replace(/^Press the /, '').toUpperCase().slice(0, 18), 2.1, 'w-pl', 'start');
        if (close) A.hit({ x: 0, y: cy - 3.4, w: W, h: 6.8 }, { act: 'act:' + i, eq: eq.id, say: 'You press ' + a.label.replace(/^Press the /, 'the ').toLowerCase() + '.' });
      });
      return s;
    } });
    R.reg(eq.id, b);
    return b;
  };

  /* ---------- Roof plant ---------- */
  // An air-cooled chiller: coil banks down its sides, fans on top, its panel at one end.
  PR.chiller = (R, eq, it) => {
    const L = 3.3, b = { x0: it.x, x1: it.x + L, y0: 0.2, y1: 2.1, z0: it.z, z1: it.z + 1.2 }, close = isClose(R, eq.id);
    P.box(R, { x0: b.x0 + 0.05, x1: b.x1 - 0.05, y0: 0, y1: 0.2, z0: b.z0 + 0.05, z1: b.z1 - 0.05 }, { col: '#4a5155', dz: 0.3 });
    P.box(R, b, { col: '#d9dcd7', top: '#c3c7c2', eq, depth: R.dist(b.z1), lod: close ? 'close' : 'room', hit: close ? null : { act: 'kit:' + eq.id }, art: (A, W, H) => {
      let s = rect(0, 0, W, H, '#dadcd6', 'stroke="#80857f" stroke-width="1"');
      s += rect(4, 6, W - 70, H - 12, '#9fa7ab');
      for (let x = 6; x < W - 68; x += 3.2) s += `<path d="M${r1(x)} 7v${H - 14}" stroke="#7f878b" stroke-width=".7"/>`;
      s += rect(W - 62, 6, 58, H - 12, '#e4e6e1', 'stroke="#80857f" stroke-width=".8"') + rect(W - 56, 14, 46, 30, '#26323a', 'rx="2"');
      s += lcd(A, W - 52, 18, 38, 12, () => f1(eq.B.chw.T || 0) + '°C', 8) + lamp(A, W - 44, 38, 2.4, 'g', () => (running(eq) ? 'on' : '')) + lamp(A, W - 30, 38, 2.4, 'r', () => (eq.lockout ? 'on blink' : ''));
      s += plate(W - 54, 52, 42, 9, eq.id, 6) + T(W - 33, 70, 'AIR-COOLED CHILLER', 2.6, 'w-pl') + warn(W - 33, 92, 6);
      s += rect(W - 52, 120, 38, 10, '#fff8d8', 'stroke="#c9b76a" stroke-width=".5"') + T(W - 33, 127, 'SERVICE CALL OUT', 2.4, 'w-pl');
      if (close) {
        A.hit({ x: 0, y: 0, w: W, h: H }, { act: 'look:' + eq.id, eq: eq.id, low: true });
        A.hit({ x: W - 54, y: 52, w: 42, h: 9 }, { act: 'plate:' + eq.id, eq: eq.id });
        A.hit({ x: W - 52, y: 120, w: 38, h: 10 }, { act: 'sticker:' + eq.id, eq: eq.id });
      }
      return s;
    } });
    // Fans on top: you see their blades go round from the walkway.
    for (let i = 0; i < 3; i++) {
      const cx = b.x0 + 0.5 + i * 0.95, cz = (b.z0 + b.z1) / 2, rr = 0.42;
      P.cyl(R, { x: cx, z: cz, r: rr, y0: b.y1, y1: b.y1 + 0.18 }, { col: '#3a4144', shadow: false, dz: -0.01 });
      const m = R.p(cx, b.y1 + 0.18, cz), n = R.p(cx, b.y1 + 0.18, cz + rr), f = R.p(cx, b.y1 + 0.18, cz - rr), rx = rr * m.s, ry = Math.abs(n.y - f.y) / 2;
      if (ry > 2) R.add(R.dist(cz + rr) - 0.012, `<g transform="translate(${r1(m.x)} ${r1((n.y + f.y) / 2)}) scale(${(rx / 50).toFixed(3)} ${(ry / 50).toFixed(3)})"><circle r="48" fill="#15191b"/><g class="wspin" data-c="${R.g('cf', () => (running(eq) ? 'on' : ''))}" style="transform-origin:0px 0px">${[0, 90, 180, 270].map((a) => `<path d="M0 0L${r1(44 * Math.cos((a * Math.PI) / 180))} ${r1(44 * Math.sin((a * Math.PI) / 180))}" stroke="#9aa3a8" stroke-width="13" stroke-linecap="round"/>`).join('')}</g><circle r="7" fill="#555"/></g>`);
    }
    PR.controls(R, eq, b.x1 + 0.15, 0.9, (b.z0 + b.z1) / 2, { post: true });
    return Object.assign(b, { flow: [b.x0 + 0.3, 0.6, b.z1 - 0.15], ret: [b.x0 + 0.7, 0.6, b.z1 - 0.15] });
  };
  // The roof AHU: its drawing as one long casing with doors, and each section something you can walk up to.
  PR.ahu = (R, eq, it) => {
    const crop = [10, 28, 540, 306], h = 2.9, w = (h * crop[2]) / crop[3];
    const b = PR.artBox(R, eq, it, crop, { h, d: 1.7, y0: 0.25, col: '#b9c1c5', parts: true, partOf: null });
    P.box(R, { x0: b.x0 + 0.1, x1: b.x1 - 0.1, y0: 0, y1: 0.25, z0: b.z0 + 0.1, z1: b.z1 - 0.1 }, { col: '#4a5155', dz: 0.3 });
    // Each part gets its own place on the casing, so walking up to it frames that section.
    const sx = w / crop[2], sy = h / crop[3];
    const PARTS = { 'AHU-01.DMP': [20, 38, 52, 290], 'AHU-01.PF': [76, 188, 38, 138], 'AHU-01.BF': [116, 188, 66, 138], 'AHU-01.HR': [190, 36, 92, 294], 'AHU-01.FS': [282, 156, 22, 170], 'AHU-01.HC': [318, 188, 40, 138], 'AHU-01.CC': [356, 188, 40, 138], 'AHU-01.EF': [398, 38, 112, 116], 'AHU-01.SF': [398, 188, 106, 138], 'AHU-01.SAT': [506, 188, 34, 82], 'AHU-01.DSP': [498, 156, 46, 28] };
    for (const id in PARTS) {
      const [px, py, pw, ph] = PARTS[id];
      const pb = { x0: b.x0 + (px - crop[0]) * sx, x1: b.x0 + (px - crop[0] + pw) * sx, y1: b.y1 - (py - crop[1]) * sy, y0: b.y1 - (py - crop[1] + ph) * sy, z0: b.z1 - 0.05, z1: b.z1 };
      R.reg(id, Object.assign({}, pb, { y0: Math.min(pb.y0, 0.7) }));
      const part = R.B.eq[id];
      if (part && isClose(R, id)) PR.sectionControls(R, part, pb);
    }
    PR.controls(R, eq, b.x1 + 1.0, 0.9, b.z1 - 0.2, { post: true });
    PR.station(R, eq, b.x1 + 1.05, 1.4, b.z1 - 0.2);
    return b;
  };
  // Close up at one section of the AHU: what you can do there by hand, fixed to the casing below it.
  PR.sectionControls = (R, eq, pb) => {
    const x = (pb.x0 + pb.x1) / 2 - 0.1, z = pb.z1 + 0.02;
    const hands = eq.hands || {};
    let y = Math.max(0.55, pb.y0 - 0.45);
    for (const k of Object.keys(hands)) {
      const d = hands[k];
      if (d.kind === 'iso') { PR.controls(R, eq, x, y, z); y += 0.3; }
      if (d.kind === 'pos') PR.actuated(R, eq, { x: x + 0.1, y: y + 0.05, z: z + 0.06 });
      if (d.kind === 'toggle' && k === 'block') {
        // Hold a sheet over the filter face, as if it had blocked solid.
        const on = !!eq.hand[k];
        const q0 = R.p(pb.x0 + 0.03, pb.y1 - 0.03, pb.z1 + 0.01), q1 = R.p(pb.x1 - 0.03, pb.y0 + 0.03, pb.z1 + 0.01);
        R.add(R.dist(pb.z1) - 0.01, on ? `<rect x="${r1(q0.x)}" y="${r1(q0.y)}" width="${r1(q1.x - q0.x)}" height="${r1(q1.y - q0.y)}" fill="#e7f1f3" opacity=".7" stroke="#9fb9bf"/>` : '');
        R.hit([[q0.x, q0.y], [q1.x, q0.y], [q1.x, q1.y], [q0.x, q1.y]], R.dist(pb.z1) - 0.01, { act: `opt:${k}:${on ? '' : '1'}`, eq: eq.id, say: on ? 'You take the sheet off the filter face.' : 'You tape a plastic sheet over the filter face.' });
      }
    }
    // A transmitter or sensor in the section: its own head, close enough to read and to get a screwdriver on.
    if (eq.type === 'dpt') PR.dpt(R, eq, { x: x - 0.25, y: Math.max(0.5, pb.y0 - 0.3), z, taps: [] });
    if (eq.type === 'sensor') PR.sensor(R, eq, { x: x - 0.15, y: Math.max(0.6, pb.y0 - 0.2), z: z + 0.04, stem: 0.02 });
    if (eq.type === 'froststat') {
      // The capillary across the coil face: freeze spray here trips it.
      const a = R.p(pb.x0 + 0.02, (pb.y0 + pb.y1) / 2, pb.z1 + 0.02), b = R.p(pb.x1 - 0.02, (pb.y0 + pb.y1) / 2, pb.z1 + 0.02);
      R.add(R.dist(pb.z1) - 0.01, `<path d="M${r1(a.x)} ${r1(a.y)}L${r1(b.x)} ${r1(b.y)}" stroke="#c87f3a" stroke-width="${r1(Math.max(2, 0.01 * a.s))}"/>`);
      R.hit([[a.x, a.y - 30], [b.x, b.y - 30], [b.x, b.y + 30], [a.x, a.y + 30]], R.dist(pb.z1) - 0.02, { act: 'look:' + eq.id, eq: eq.id });
    }
    PR.station(R, eq, x + 0.3, Math.max(0.6, pb.y0 - 0.35), z);
  };
  // A fan on its own: an in-line duct fan on brackets, its motor and its isolator beside it.
  PR.fan = (R, eq, it) => {
    const L = it.len || 0.9, rr = it.r || 0.3, y = it.y || 2.4, x = it.x, z = it.z || 0.6, close = isClose(R, eq.id);
    P.hcyl(R, { x0: x, x1: x + L, y, z, r: rr }, { col: '#b9c1c5', bands: [[x + 0.04, '#7f878b', 0.05], [x + L - 0.04, '#7f878b', 0.05]], hit: close ? null : { act: 'kit:' + eq.id } });
    const m = R.p(x + L / 2, y - rr * 0.1, z + rr);
    R.add(R.dist(z + rr) - 0.01, `<g transform="translate(${r1(m.x)} ${r1(m.y)}) scale(${(m.s / 100).toFixed(4)})"><rect x="-14" y="-10" width="28" height="20" rx="3" fill="#2f5f9e" stroke="#123a66"/><g class="wspin" data-c="${R.g('fs', () => (running(eq) ? 'on' : ''))}" style="transform-origin:0px 0px"><path d="M-7 0h14M0 -7v14" stroke="#9fc3ec" stroke-width="2.5" stroke-linecap="round"/></g>${T(0, 18, eq.id, 4.2, 'w-pl lt')}</g>`);
    if (it.duct) for (const [a, b2] of it.duct) P.duct(R, a, b2, rr * 1.6, rr * 1.6, { col: '#b3bbbf' });
    R.reg(eq.id, { x0: x, x1: x + L, y0: y - rr, y1: y + rr, z0: z - rr, z1: z + rr });
    PR.controls(R, eq, x + L + 0.2, it.ctlY || 1.2, 0.03);
    return { x0: x, x1: x + L, y0: y - rr, y1: y + rr, z0: z - rr, z1: z + rr };
  };

  /* ---------- Panels and kit on the wall ---------- */
  PR.crac = (R, eq, it) => { const b = PR.artBox(R, eq, it, [150, 20, 260, 420], { h: 1.95, d: 0.85, col: '#e3e5e0' }); PR.controls(R, eq, b.x1 + 0.12, 1.0, 0.03); return b; };
  PR.genset = (R, eq, it) => { const b = PR.artBox(R, eq, it, [20, 30, 520, 400], { h: 1.9, d: 1.1, col: '#c2c7c1' }); PR.controls(R, eq, b.x1 + 0.15, 1.0, 0.03); PR.station(R, eq, b.x1 + 0.5, 1.05, 0.03); return b; };
  PR.switchboard = (R, eq, it) => { const b = PR.artBox(R, eq, it, [14, 24, 532, 410], { h: 2.2, d: 0.8, col: '#c4cac3' }); return b; };
  PR.firepanel = (R, eq, it) => PR.artBox(R, eq, it, [60, 20, 440, 440], { h: 0.62, d: 0.12, y0: 1.15, col: '#b3121f' });
  PR.gaspanel = (R, eq, it) => PR.artBox(R, eq, it, [100, 24, 360, 410], { h: 0.56, d: 0.1, y0: 1.2, col: '#e9ebe6' });
  PR.lighting = (R, eq, it) => PR.artBox(R, eq, it, [60, 30, 440, 380], { h: 0.5, d: 0.12, y0: 1.3, col: '#d9ddd6' });
  PR.trace = (R, eq, it) => PR.artBox(R, eq, it, [40, 40, 230, 330], { h: 0.42, d: 0.12, y0: 1.2, col: '#d9ddd6' });
  PR.dryroom = (R, eq, it) => PR.artBox(R, eq, it, [40, 40, 230, 330], { h: 0.5, d: 0.12, y0: 1.2, col: '#d9ddd6' });
  // Leak detection: the alarm panel on the wall and its sensing cable along the floor, where water would go.
  PR.leak = (R, eq, it) => {
    const b = PR.artBox(R, eq, it, [170, 30, 220, 190], { h: 0.26, d: 0.08, y0: 1.3, col: '#e9ebe6' });
    const close = isClose(R, eq.id), wet = !!(eq.floor ? eq.floor.leakWet : (R.B.floor && R.B.floors && R.B.floors.find((f) => f.leak === eq) || {}).leakWet);
    const rope = it.rope || [[b.x0 + 0.1, 0.01, 0.06], [b.x0 + 0.1, 0.01, 0.5], [b.x0 + 1.6, 0.01, 0.5]];
    P.cable(R, [[b.x0 + 0.13, b.y0, b.z0 + 0.04], [b.x0 + 0.13, 0.02, 0.04], ...rope], { col: wet ? '#2a74c9' : '#e8e2c8', w: 0.022 });
    if (close || R.lod === 'room') {
      const q = rope.map((v) => R.p(...v)), xs = q.map((v) => v.x), ys = q.map((v) => v.y);
      R.hit([[Math.min(...xs) - 10, Math.min(...ys) - 14], [Math.max(...xs) + 10, Math.min(...ys) - 14], [Math.max(...xs) + 10, Math.max(...ys) + 14], [Math.min(...xs) - 10, Math.max(...ys) + 14]], R.dist(0.5) - 0.02, close ? { act: 'look:' + eq.id, eq: eq.id, rope: true } : { act: 'kit:' + eq.id });
    }
    R.reg(eq.id, { x0: b.x0 - 0.1, x1: b.x1 + 0.4, y0: 0, y1: b.y1, z0: 0, z1: 0.6 });
    return b;
  };

  /* ---------- Water, tanks, pits ---------- */
  // A sectional cold water tank on its base: pressed panels, a sight tube showing the level, the drain lever.
  PR.tank = (R, eq, it) => {
    const b = { x0: it.x, x1: it.x + 2.4, y0: 0.3, y1: 2.1, z0: it.z, z1: it.z + 1.8 }, close = isClose(R, eq.id);
    P.box(R, { x0: b.x0 + 0.1, x1: b.x1 - 0.1, y0: 0, y1: 0.3, z0: b.z0 + 0.1, z1: b.z1 - 0.1 }, { col: '#5d6569', dz: 0.3 });
    P.box(R, b, { col: '#3a6f86', top: '#2f5f73', eq, depth: R.dist(b.z1), hit: close ? null : { act: 'kit:' + eq.id }, art: (A, W, H) => {
      let s = rect(0, 0, W, H, '#3d7590');
      for (let x = 0; x < W; x += 30) for (let y = 0; y < H; y += 30) s += rect(x + 2, y + 2, 26, 26, '#4a86a2', 'rx="3"') + rect(x + 6, y + 6, 18, 18, '#3f7b97', 'rx="2"');
      s += rect(W - 24, 14, 8, H - 30, '#d8eef7', 'stroke="#2b4f60" stroke-width="1"') + `<rect x="${W - 23}" y="15" width="6" height="${H - 32}" fill="#2a74c9" data-lvl="${A.g('lv', () => { try { const p = eq.points().find((x) => /LVL|LEVEL/.test(x.tag)); return p ? p.get() : 70; } catch (e) { return 70; } })}" data-y0="15" data-h0="${H - 32}"/>`;
      s += plate(20, H - 26, 60, 12, eq.id + ' · COLD WATER STORAGE', 5);
      if (close) A.hit({ x: 0, y: 0, w: W, h: H }, { act: 'look:' + eq.id, eq: eq.id, low: true });
      return s;
    } });
    const dk = Object.keys(eq.hands || {}).find((k) => /drain/.test(k));
    if (dk) PR.lever(R, eq, { x: b.x0 + 0.5, y: 0.18, z: b.z1 + 0.15 });
    return b;
  };
  // A stopcock on the incoming main: a gate valve, its handwheel turned to shut it.
  PR.stopcock = (R, eq, it) => {
    const close = isClose(R, eq.id), k = Object.keys(eq.hands || {}).find((x) => eq.hands[x].kind === 'shut') || 'shut', shut = !!eq.hand[k];
    const b = { x0: it.x - 0.09, x1: it.x + 0.09, y0: it.y - 0.08, y1: it.y + 0.08, z0: it.z - 0.08, z1: it.z + 0.08 };
    P.box(R, b, { col: '#2b6cb3', shadow: false, eq, depth: R.dist(b.z1), hit: close ? null : { act: 'kit:' + eq.id } });
    P.box(R, { x0: it.x - 0.015, x1: it.x + 0.015, y0: b.y1, y1: b.y1 + 0.12, z0: it.z - 0.015, z1: it.z + 0.015 }, { col: '#9aa3a8', shadow: false });
    const q = R.p(it.x, b.y1 + 0.13, it.z), rr = 0.11 * q.s;
    R.add(R.dist(it.z) - 0.02, `<ellipse cx="${r1(q.x)}" cy="${r1(q.y)}" rx="${r1(rr)}" ry="${r1(rr * 0.35)}" fill="none" stroke="#c62828" stroke-width="${r1(Math.max(2, rr * 0.18))}"/><path d="M${r1(q.x - rr)} ${r1(q.y)}h${r1(rr * 2)}" stroke="#c62828" stroke-width="${r1(Math.max(1.5, rr * 0.1))}" transform="rotate(${shut ? 60 : 0} ${r1(q.x)} ${r1(q.y)})"/>`);
    if (close) R.hit([[q.x - rr * 1.3, q.y - rr], [q.x + rr * 1.3, q.y - rr], [q.x + rr * 1.3, q.y + rr * 0.8], [q.x - rr * 1.3, q.y + rr * 0.8]], R.dist(it.z) - 0.03, { act: 'shut:' + k, eq: eq.id, say: shut ? 'You wind the handwheel back open.' : 'You wind the handwheel round until it stops: the main is off.' });
    R.reg(eq.id, { x0: b.x0 - 0.1, x1: b.x1 + 0.1, y0: b.y0, y1: b.y1 + 0.25, z0: b.z0, z1: b.z1 });
    return b;
  };
  // The sump: a pit in the floor with its cover lifted, two pumps in the water, the level transmitter, the panel.
  PR.sump = (R, eq, it) => {
    const B = R.B, s0 = B.sump, x0 = it.x, x1 = it.x + 1.6, z0 = it.z, z1 = it.z + 1.4, close = isClose(R, eq.id);
    const lvl = () => clamp((s0 && s0.level) || 0, 0, 100) / 100;
    const { p } = R;
    const open = [p(x0, 0, z0), p(x1, 0, z0), p(x1, 0, z1), p(x0, 0, z1)], cid = 'pit' + R.n++;
    const dep = 1.6, wy = () => -dep + 0.15 + lvl() * (dep - 0.35);
    // Looking down through the opening: the far wall going down, the side walls, and the water, whose level moves.
    let s = `<clipPath id="${cid}">${P.poly(open, '')}</clipPath>` + P.poly(open, 'fill="#101314"') + `<g clip-path="url(#${cid})">`;
    s += P.poly([p(x0, 0, z0), p(x1, 0, z0), p(x1, -dep, z0), p(x0, -dep, z0)], 'fill="#4a5053"');
    s += P.poly([p(x0, 0, z0), p(x0, 0, z1), p(x0, -dep, z1), p(x0, -dep, z0)], 'fill="#3a3f41"') + P.poly([p(x1, 0, z0), p(x1, 0, z1), p(x1, -dep, z1), p(x1, -dep, z0)], 'fill="#33383a"');
    const wq = (y) => [p(x0, y, z0), p(x1, y, z0), p(x1, y, z1), p(x0, y, z1)];
    s += `<g data-tr="${R.g('sw', () => `translate(0 ${r1(p(x0, wy(), (z0 + z1) / 2).y - p(x0, -dep + 0.15, (z0 + z1) / 2).y)})`)}">${P.poly(wq(-dep + 0.15), 'fill="#2a5f7a" opacity=".88"')}</g></g>`;
    s += P.poly(open, 'fill="none" stroke="#c9b13a" stroke-width="3"');
    R.add(R.dist(z0) - 0.001, s);
    // The cover leaning on the wall behind, chequer plate.
    P.box(R, { x0: x0 + 0.1, x1: x1 - 0.1, y0: 0, y1: 1.1, z0: z0 - 0.08, z1: z0 - 0.04 }, { col: '#8a8f90', shadow: false, art: (A, W, H) => rect(0, 0, W, H, '#8f9496') + Array.from({ length: 40 }, (_, i) => `<path d="M${(i * 13) % W} ${Math.floor(i / 8) * 20 + 6}l4 4" stroke="#6b7072" stroke-width="2"/>`).join('') });
    // The two pumps, their rising mains up out of the pit, and the level transmitter's cable.
    for (const [i, id] of [[0, 'SP-1'], [1, 'SP-2']]) {
      const px = x0 + 0.45 + i * 0.7, pe = B.eq[id];
      PR.pipeKit = PR.pipeKit || 0;
      P.pipe(R, [[px, -1.1, z0 + 0.5], [px, 0.4, z0 + 0.5], [px, 0.4, 0.2], [px, 2.6, 0.2]], { svc: 'drain', r: 0.04 });
      if (pe) {
        const run = R.g('sp' + i, () => (running(pe) ? 'on' : ''));
        const q = p(px, -1.25, z0 + 0.5);
        R.add(R.dist(z0 + 0.5) - 0.01, `<g transform="translate(${r1(q.x)} ${r1(q.y)}) scale(${(q.s / 100).toFixed(4)})"><rect x="-12" y="-18" width="24" height="30" rx="4" fill="#2f5f9e" stroke="#123a66"/><g class="wspin" data-c="${run}" style="transform-origin:0px 0px"><path d="M-6 0h12M0 -6v12" stroke="#9fc3ec" stroke-width="2"/></g>${T(0, 22, id, 5, 'w-pl lt')}</g>`);
      }
    }
    const ls = B.eq['LS-01'];
    if (ls) { P.cable(R, [[x1 - 0.25, -1.2, z0 + 0.3], [x1 - 0.25, 1.1, z0 + 0.3]], { col: '#2b2b2b', w: 0.015 }); R.reg('LS-01', { x0: x1 - 0.45, x1: x1 - 0.05, y0: -0.2, y1: 1.2, z0: z0 + 0.1, z1: z0 + 0.5 }); PR.sensor(R, ls, { x: x1 - 0.25, y: 1.1, z: z0 + 0.3, stem: 0.02 }); }
    const q0 = p(x0, 0, z1), q1 = p(x1, 0, z0);
    R.hit([[q0.x, q1.y - 30], [p(x1, 0, z1).x, q1.y - 30], [p(x1, 0, z1).x, q0.y], [q0.x, q0.y]], R.dist(z1), close ? { act: 'look:' + eq.id, eq: eq.id, low: true } : { act: 'kit:' + eq.id });
    R.reg(eq.id, { x0: x0 - 0.2, x1: x1 + 1.2, y0: 0, y1: 1.8, z0, z1 });
    // The sump control panel on the wall: a lamp for each pump and the high level alarm.
    P.box(R, { x0: x1 + 0.3, x1: x1 + 0.72, y0: 1.1, y1: 1.6, z0: 0, z1: 0.12 }, { col: '#d9ddd6', shadow: false, hit: close ? null : { act: 'kit:' + eq.id }, art: (A, W, H) => {
      let g = rect(0, 0, W, H, '#dcdfd8', 'rx="1.5" stroke="#7d827c" stroke-width=".7"') + plate(6, 4, W - 12, 7, 'SUMP PUMPS', 4.4);
      [['SP-1', 'g'], ['SP-2', 'g']].forEach(([id, c], i) => { const pe = B.eq[id]; g += lamp(A, 11 + i * 14, 20, 2.6, c, () => (pe && running(pe) ? 'on' : '')) + T(11 + i * 14, 27, id, 2.4, 'w-pl'); });
      g += lamp(A, W - 9, 20, 2.6, 'r', () => (s0 && s0.level > 80 ? 'on blink' : '')) + T(W - 9, 27, 'HIGH', 2.4, 'w-pl');
      return g + T(W / 2, H - 4, 'Duty pump changes over on the BMS', 1.8, 'w-pl');
    } });
    // A hose tap on the wall, for running water into the pit.
    const hi = PR.actIdx(eq, /hose/i);
    if (hi >= 0) {
      const q = p(x0 - 0.3, 0.9, 0.05);
      R.add(R.dist(0.06), `<g transform="translate(${r1(q.x)} ${r1(q.y)}) scale(${(q.s / 100).toFixed(4)})"><rect x="-3" y="-12" width="6" height="14" fill="#b0892c"/><rect x="-10" y="-16" width="20" height="5" rx="2" fill="#c62828"/><path d="M0 2c0 30 30 40 60 40" stroke="#2e9e57" stroke-width="5" fill="none"/></g>`);
      if (close) R.hit([[q.x - 0.15 * q.s, q.y - 0.25 * q.s], [q.x + 0.15 * q.s, q.y - 0.25 * q.s], [q.x + 0.15 * q.s, q.y + 0.1 * q.s], [q.x - 0.15 * q.s, q.y + 0.1 * q.s]], R.dist(0.06) - 0.01, { act: 'act:' + hi, eq: eq.id, say: 'You open the hose tap and let water run into the pit.' });
    }
    return { x0, x1, y0: 0, y1: 1.2, z0, z1 };
  };

  /* ---------- Things in rooms that are not plant ---------- */
  // Server racks, front on, with their lights blinking.
  PR.racks = (R, x0, n, z, o = {}) => {
    for (let i = 0; i < n; i++) {
      const x = x0 + i * 0.62;
      P.box(R, { x0: x, x1: x + 0.6, y0: 0, y1: 2.05, z0: z, z1: z + 1.0 }, { col: '#1d2226', art: (A, W, H) => {
        let s = rect(0, 0, W, H, '#1a1f23', 'stroke="#0c0f11" stroke-width="1"');
        for (let j = 0; j < 22; j++) s += rect(4, 6 + j * 8.6, W - 8, 7, '#2b3237', 'rx=".8"') + `<circle cx="${W - 9}" cy="${9.5 + j * 8.6}" r="1.1" class="wled ${(i * 7 + j * 3) % 4 === 0 ? 'b' : (i + j) % 3 === 0 ? 'a' : ''}" style="animation-delay:${((i * 13 + j * 7) % 17) / 10}s"/>`;
        return s;
      } });
    }
  };
  // Desks with their screens, and the people at them.
  PR.desk = (R, x, z, w, o = {}) => {
    P.box(R, { x0: x, x1: x + w, y0: 0.72, y1: 0.75, z0: z, z1: z + 0.8 }, { col: '#c8a777', shadow: false });
    for (const lx of [x + 0.04, x + w - 0.08]) P.box(R, { x0: lx, x1: lx + 0.04, y0: 0, y1: 0.72, z0: z + 0.05, z1: z + 0.75 }, { col: '#5d5144', shadow: false });
    for (let i = 0; i < Math.round(w / 0.8); i++) P.box(R, { x0: x + 0.2 + i * 0.8, x1: x + 0.62 + i * 0.8, y0: 0.8, y1: 1.1, z0: z + 0.1, z1: z + 0.13 }, { col: '#22282c', shadow: false, art: (A, W, H) => rect(0, 0, W, H, '#1c2124', 'rx="1"') + rect(2, 2, W - 4, H - 4, o.screen || '#2d5b7a') });
  };
  PR.person = (R, x, z, o = {}) => {
    const { p } = R, h = 1.25, q = p(x, h, z), b = p(x, 0.45, z), s = q.s;
    const body = o.col || '#8a9aa6';
    let g = `<ellipse cx="${r1(b.x)}" cy="${r1(p(x, 0, z).y)}" rx="${r1(0.25 * s)}" ry="${r1(0.06 * s)}" fill="#000" opacity=".25"/>`;
    g += `<path d="M${r1(b.x - 0.21 * s)} ${r1(b.y)}q0 ${r1(-0.55 * s)} ${r1(0.21 * s)} ${r1(-0.6 * s)}t${r1(0.21 * s)} ${r1(0.6 * s)}z" fill="${body}" ${o.fill ? `data-fill="${o.fill}"` : ''}/>`;
    g += `<circle cx="${r1(q.x)}" cy="${r1(q.y)}" r="${r1(0.11 * s)}" fill="${o.skin || '#e2b48f'}"/>`;
    if (o.say) { const t = p(x + 0.15, h + 0.45, z); g += `<g data-show="${o.say}"><rect x="${r1(t.x)}" y="${r1(t.y - 0.14 * s)}" width="${r1(0.9 * s)}" height="${r1(0.22 * s)}" rx="${r1(0.05 * s)}" fill="#fff" stroke="#333"/><text x="${r1(t.x + 0.45 * s)}" y="${r1(t.y + 0.02 * s)}" font-size="${r1(0.1 * s)}" class="w-a" text-anchor="middle" data-t="${o.say}t"></text></g>`; }
    R.add(R.dist(z), o.show ? `<g data-show="${o.show}">${g}</g>` : g);
  };
})(typeof window !== 'undefined' ? window : globalThis);

(function (G) {
  const OS = G.OS, P = OS.Persp, PR = OS.Props, clamp = OS.clamp, f1 = OS.f1;
  const { T, rect, lamp, plate } = PR.h;
  const r1 = (v) => Math.round(v * 10) / 10;
  const isClose = (R, id) => R.lod === 'close' && R.focus === id;
  /* ---------- Offices ---------- */
  // A window in the façade (the back wall): the sky outside, and its opening vent, pushed out when open.
  PR.window = (R, z, x0, x1, o = {}) => {
    const B = R.B, { p } = R, y0 = 0.85, y1 = 2.55;
    const sky = R.g('sky', () => { const hr = B.sim.hour, d = hr > 7 && hr < 18 ? 1 : hr > 6 && hr < 20 ? 0.5 : 0; return d >= 1 ? '#9fcbe8' : d > 0 ? '#e9a96a' : '#1a2440'; });
    P.box(R, { x0, x1, y0, y1, z0: 0, z1: 0.02 }, { col: '#6f7a80', shadow: false, edge: false, art: (A, W, H) => {
      let g = rect(0, 0, W, H, '#5f6a70') + `<rect x="4" y="4" width="${W - 8}" height="${H - 8}" fill="#9fcbe8" data-fill="${sky}"/>` + rect(4, 4, W - 8, H - 8, '#fff', 'opacity=".1"');
      g += `<path d="M${W / 2} 4v${H - 8}M4 ${H * 0.32}h${W - 8}" stroke="#5f6a70" stroke-width="5"/>`;
      g += `<g data-show="${A.g('wo', () => (z.window ? '1' : ''))}"><path d="M${W / 2 + 3} 4h${W / 2 - 7}v${H * 0.32 - 4}h${-(W / 2 - 7)}z" fill="#c9dce6" opacity=".7" stroke="#3c464b" stroke-width="2"/>${T(W * 0.75, H * 0.2, 'OPEN', 8, 'w-pl')}</g>`;
      g += rect(W * 0.72, H * 0.33, 10, 4, '#d8dde0');
      return g;
    } });
    const wi = PR.actIdx(z, /window/i);
    if (wi >= 0) { const q0 = p(x0 + (x1 - x0) / 2, y1, 0.02), q1 = p(x1, y0 + (y1 - y0) * 0.6, 0.02); R.hit([[q0.x, q0.y], [q1.x, q0.y], [q1.x, q1.y], [q0.x, q1.y]], R.dist(0.02) - 0.01, { act: 'act:' + wi, eq: z.id, say: z.window ? 'You pull the window shut.' : 'You push the window open.' }); }
  };
  // The ceiling over one bay: grid, a light, the supply grille with its air, the PIR and the FCU's access hatch.
  PR.bay = (R, z, x0, x1, zc, o = {}) => {
    const { p } = R, h = R.room.h, xc = (x0 + x1) / 2;
    const heat = () => z.fanAct > 0 && z.Qh > 0.05, cool = () => z.fanAct > 0 && z.Qc > 0.05;
    // Light panel.
    const lt = R.g('lt', () => (0.25 + 0.75 * clamp(z.light, 0, 1)).toFixed(2));
    const L = [p(xc - 0.9, h, zc + 0.6), p(xc - 0.3, h, zc + 0.6), p(xc - 0.3, h, zc + 1.8), p(xc - 0.9, h, zc + 1.8)];
    R.add(R.dist(zc + 1.8) + 30, P.poly(L, 'fill="#fffbe6" stroke="#b9bdb6" stroke-width="1"') + `<g data-op="${lt}">${P.poly(L, 'fill="#fffdf0"')}</g>`);
    // Linear supply grille and its air: warm orange, cool blue, still when the fan is off.
    const G0 = [p(xc + 0.1, h, zc + 0.1), p(xc + 1.3, h, zc + 0.1), p(xc + 1.3, h, zc + 0.26), p(xc + 0.1, h, zc + 0.26)];
    let a = P.poly(G0, 'fill="#5b6066" stroke="#2c3034" stroke-width="1"');
    const ac = R.g('ac', () => (heat() ? '#ff8a4c' : cool() ? '#6cc4ff' : '#e8eef0')), as = R.g('as', () => ['', 'slow', '', 'fast'][z.fanAct | 0] || ''), ao = R.g('ao', () => (z.fanAct > 0 ? '1' : ''));
    const m = p(xc + 0.7, h - 0.05, zc + 0.18), s0 = m.s;
    a += `<g data-show="${ao}"><g class="wair" data-c="${as}">${[-0.4, 0, 0.4].map((dx, j) => `<path d="M${r1(m.x + dx * s0 - 0.08 * s0)} ${r1(m.y + 0.05 * s0)}l${r1(0.08 * s0)} ${r1(0.1 * s0)} ${r1(0.08 * s0)} ${r1(-0.1 * s0)}" stroke="#e8eef0" data-fill="none" fill="none" stroke-width="${r1(Math.max(1.5, 0.025 * s0))}" style="animation-delay:${j * 0.25}s" data-c2="${ac}"/>`).join('')}</g></g>`;
    R.add(R.dist(zc + 0.3) + 29, a.replace(/data-c2="([^"]+)"/g, 'data-fill="$1" '));
    // The access hatch to the FCU, its tile outlined: tap it to go up the ladder into the ceiling.
    const H0 = [p(xc - 0.3, h, zc - 0.7), p(xc + 0.3, h, zc - 0.7), p(xc + 0.3, h, zc - 0.1), p(xc - 0.3, h, zc - 0.1)];
    R.add(R.dist(zc - 0.1) + 28, P.poly(H0, 'fill="#e6e9e5" stroke="#8d938d" stroke-width="1.5" stroke-dasharray="5 3"'));
    const xs = H0.map((v) => v.x), ys = H0.map((v) => v.y);
    R.hit([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)], [Math.min(...xs), Math.max(...ys)]], R.dist(zc), { act: 'place:void:' + z.id, say: 'You put the ladder up, lift the tile and look into the ceiling.' });
    // The presence detector.
    const pq = p(xc - 0.6, h, zc - 0.4), pr = Math.max(3, 0.06 * pq.s);
    R.add(R.dist(zc - 0.4) + 27, `<ellipse cx="${r1(pq.x)}" cy="${r1(pq.y)}" rx="${r1(pr)}" ry="${r1(pr * 0.45)}" fill="#f4f4ef" stroke="#999"/>`);
    const wv = PR.actIdx(z, /Wave/);
    if (wv >= 0) R.hit([[pq.x - pr * 2, pq.y - pr * 1.5], [pq.x + pr * 2, pq.y - pr * 1.5], [pq.x + pr * 2, pq.y + pr * 1.5], [pq.x - pr * 2, pq.y + pr * 1.5]], R.dist(zc - 0.4) - 0.01, { act: 'act:' + wv, eq: z.id, say: 'You wave your arms at the presence detector.' });
  };
  // The ceiling grid over the whole office.
  PR.ceilGrid = (R) => {
    const { p, room } = R, h = room.h, zn = Math.min(R.cam.z - 0.5, 12);
    let d = '';
    for (let x = 0.6; x < room.w; x += 0.6) d += `M${P.pt(p(x, h, 0))}L${P.pt(p(x, h, zn))}`;
    for (let z = 0.6; z < zn; z += 0.6) d += `M${P.pt(p(0, h, z))}L${P.pt(p(room.w, h, z))}`;
    R.add(1e8, `<path d="${d}" stroke="#b5b9b2" stroke-width="1.2" fill="none"/>`);
  };
  // The room sensor on a column: a white box with its setpoint knob. Close up, turn the knob either way.
  PR.roomSensor = (R, z, x, zz) => {
    const id = 'rs:' + z.id, close = isClose(R, id);
    const b = { x0: x - 0.045, x1: x + 0.045, y0: 1.42, y1: 1.54, z0: zz, z1: zz + 0.025 };
    P.box(R, b, { col: '#f4f4ef', shadow: false, hit: close ? null : { act: 'spot:' + id, say: 'You look at the room sensor on the column.' }, art: (A, W, H) => {
      let g = rect(0, 0, W, H, '#fbfbf7', 'rx="1.5" stroke="#999" stroke-width=".4"');
      for (let i = 0; i < 3; i++) g += `<path d="M2 ${2 + i * 1.8}h${W - 4}" stroke="#d6d6cc" stroke-width=".8"/>`;
      g += `<circle cx="${W / 2}" cy="${H * 0.64}" r="2.6" fill="#e4e4dc" stroke="#888" stroke-width=".4"/><path d="M${W / 2} ${H * 0.64}l0 -2.2" stroke="#333" stroke-width=".5" transform="rotate(${clamp(z.adj || 0, -3, 3) * 30} ${W / 2} ${H * 0.64})"/>`;
      g += T(W / 2, H - 1, OS.Kit && OS.Kit.sensorLabel ? '' : '', 1.4, 'w-pl') + T(1.6, H * 0.68, '−', 2, 'w-pl', 'start') + T(W - 1.6, H * 0.68, '+', 2, 'w-pl', 'end');
      if (close) {
        const dn = PR.actIdx(z, /Knob −/), up = PR.actIdx(z, /Knob \+/);
        if (dn >= 0) A.hit({ x: 0, y: 0, w: W / 2, h: H }, { act: 'act:' + dn, eq: z.id, say: 'You turn the knob down a notch.' });
        if (up >= 0) A.hit({ x: W / 2, y: 0, w: W / 2, h: H }, { act: 'act:' + up, eq: z.id, say: 'You turn the knob up a notch.' });
      }
      return g;
    } });
    R.reg(id, { x0: x - 0.13, x1: x + 0.13, y0: 1.36, y1: 1.6, z0: zz, z1: zz + 0.03 });
  };
  /* ---------- A fire damper in its duct, with its test switch ---------- */
  PR.firedamper = (R, eq, it) => {
    const close = isClose(R, eq.id), x = it.x, y = it.y, z = it.z;
    P.duct(R, [x - 0.4, y, z], [x + 0.5, y, z], 0.4, 0.35, { col: '#b3bbbf' });
    PR.actuated(R, eq, { x: x + 0.05, y: y + 0.08, z: z + 0.25 });
    PR.station(R, eq, x + 0.55, y - 0.5, z);
    R.reg(eq.id, { x0: x - 0.45, x1: x + 0.8, y0: y - 0.55, y1: y + 0.5, z0: z - 0.2, z1: z + 0.32 });
    void close;
  };
})(typeof window !== 'undefined' ? window : globalThis);
