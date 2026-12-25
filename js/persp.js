/* Outstation — rooms in perspective. A small pinhole camera and the shapes plant rooms are made of: walls, floor,
   ceiling, boxes, cylinders, pipes, ducts, trays and cables. Everything is in metres: x across the room from the left
   wall, y up from the floor, z out from the back wall towards you. Shapes are collected with their distance from the
   eye and drawn far to near, so kit in front hides what is behind it. No DOM here: it builds SVG strings. */
(function (G) {
  const OS = G.OS;
  const P = (OS.Persp = {});
  const r1 = (v) => Math.round(v * 10) / 10;
  const pt = (q) => `${r1(q.x)},${r1(q.y)}`;
  P.pt = pt;

  /* ---------- The camera ---------- */
  // Eye at (x, y, z) looking along −z; f is the focal length in px; (cx, cy) where the eye's level and line fall.
  P.camera = (o) => {
    const c = { W: o.W, H: o.H, f: o.f, x: o.x, y: o.y, z: o.z, cx: o.cx == null ? o.W / 2 : o.cx, cy: o.cy == null ? o.H * 0.47 : o.cy };
    c.p = (x, y, z) => { const d = Math.max(0.06, c.z - z), s = c.f / d; return { x: c.cx + (x - c.x) * s, y: c.cy - (y - c.y) * s, s, d }; };
    return c;
  };
  // Standing in the doorway: the back wall takes `back` of the width, the eye at `eye`.
  P.roomCam = (room, W, H, o = {}) => {
    const fov = ((o.fov || 72) * Math.PI) / 180, f = W / 2 / Math.tan(fov / 2);
    const back = o.back || 0.74;
    const z = (f * room.w) / (back * W);
    return P.camera({ W, H, f, x: o.x == null ? room.w / 2 : o.x, y: o.eye || 1.65, z, cy: H * (o.horizon || 0.47) });
  };
  // Walking up to something: the same lens, closer, so the thing (box b, with what is fixed beside it) fills the view.
  P.nearCam = (room, W, H, b, o = {}) => {
    const fov = ((o.fov || 72) * Math.PI) / 180, f = W / 2 / Math.tan(fov / 2);
    const gw = Math.max(0.3, b.x1 - b.x0), gh = Math.max(0.3, b.y1 - b.y0);
    const s = Math.min((H * (o.fill || 0.66)) / gh, (W * 0.8) / gw, o.maxS || 2400);
    const eye = o.eye == null ? OS.clamp((b.y0 + b.y1) / 2 + 0.1, 0.9, 2.4) : o.eye;
    const zf = b.z1;
    const cy = H * 0.5 - ((b.y0 + b.y1) / 2 - eye) * s * 0;
    return P.camera({ W, H, f, x: (b.x0 + b.x1) / 2, y: eye, z: zf + f / s, cy: cy + ((b.y0 + b.y1) / 2 - eye) * s });
  };

  /* ---------- A scene being drawn ---------- */
  P.scene = (cam, room, B) => {
    const R = { cam, room, B, items: [], defs: [], hits: [], G: {}, n: 0, p: cam.p, ids: {} };
    // Close up, whatever stands between you and the thing you walked over to is behind you now: leave it out.
    R.cull = 0;
    R.add = (d, s) => { if (s && !(d < R.cull)) R.items.push({ d, s, i: R.items.length }); };
    R.def = (id, s) => { if (!R.ids[id]) { R.ids[id] = 1; R.defs.push(s); } };
    R.g = (name, fn) => { const k = 'w' + R.n++ + name; R.G[k] = fn; return k; };
    // A tap target: a polygon on screen, its distance (nearest wins) and what tapping it does.
    // Tap targets are kept inside the picture: a wall's edge running off screen is still tappable where you see it.
    R.hit = (poly, d, h) => { if (!poly || !poly.length || d < R.cull) return; const c = poly.map((q) => [Math.max(0, Math.min(cam.W, q[0])), Math.max(0, Math.min(cam.H, q[1]))]); R.hits.push(Object.assign({ poly: c, d }, h)); };
    R.dist = (z) => cam.z - z;
    R.svg = (extra = '') => {
      R.items.sort((a, b) => b.d - a.d || a.i - b.i);
      return `<svg class="world" viewBox="0 0 ${cam.W} ${cam.H}" width="${cam.W}" height="${cam.H}" xmlns="http://www.w3.org/2000/svg"><defs>${P.DEFS}${R.defs.join('')}</defs>${R.items.map((x) => x.s).join('')}${extra}</svg>`;
    };
    return R;
  };

  // Shared paint: shading overlays that work on any colour underneath, blur for soft shadows, light pools.
  P.DEFS = `<linearGradient id="pCylV" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".45"/><stop offset=".22" stop-color="#000" stop-opacity=".08"/><stop offset=".38" stop-color="#fff" stop-opacity=".28"/><stop offset=".55" stop-color="#fff" stop-opacity=".05"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></linearGradient>
    <linearGradient id="pCylH" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".3"/><stop offset=".3" stop-color="#fff" stop-opacity=".08"/><stop offset=".7" stop-color="#000" stop-opacity=".15"/><stop offset="1" stop-color="#000" stop-opacity=".5"/></linearGradient>
    <linearGradient id="pFace" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".1"/><stop offset="1" stop-color="#000" stop-opacity=".16"/></linearGradient>
    <radialGradient id="pPool"><stop offset="0" stop-color="#fff6dc" stop-opacity=".32"/><stop offset=".5" stop-color="#fff6dc" stop-opacity=".1"/><stop offset="1" stop-color="#fff6dc" stop-opacity="0"/></radialGradient>
    <radialGradient id="pGlow"><stop offset="0" stop-color="#fffbe8" stop-opacity=".9"/><stop offset=".35" stop-color="#fffbe8" stop-opacity=".25"/><stop offset="1" stop-color="#fffbe8" stop-opacity="0"/></radialGradient>
    <radialGradient id="pShadow"><stop offset="0" stop-color="#000" stop-opacity=".5"/><stop offset=".6" stop-color="#000" stop-opacity=".22"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
    <radialGradient id="pVig" cx=".5" cy=".46" r=".75"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".62"/></radialGradient>
    <filter id="pSoft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="7"/></filter>
    <filter id="pSoft2" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2.5"/></filter>`;

  const poly = (qs, attrs) => `<polygon points="${qs.map(pt).join(' ')}" ${attrs}/>`;
  P.poly = poly;
  const shade = (hex, k) => {
    // Lighten (k > 0) or darken (k < 0) a #rrggbb colour.
    const n = parseInt(hex.slice(1), 16), c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k)));
    return '#' + c.map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('');
  };
  P.shade = shade;

  /* ---------- The room: walls, floor, ceiling, light ---------- */
  // style: { wall, floor, ceil, block (true for blockwork), skirting, lights: [[x, z], ...], beams: [z...], sky }
  P.shell = (R, st = {}) => {
    const { p, room, cam } = R, w = room.w, h = room.h, zn = cam.z - 0.3;
    const wall = st.wall || '#b9beb4', floor = st.floor || '#6f786e', ceil = st.ceil || '#3d423f';
    const BL = p(0, 0, 0), BR = p(w, 0, 0), TL = p(0, h, 0), TR = p(w, h, 0);
    let s = '';
    if (st.sky) {
      // Roof: no ceiling, the sky above a parapet.
      s += `<rect x="-4000" y="-4000" width="${cam.W + 8000}" height="${TL.y + 4000}" fill="url(#pSky)"/>`;
      R.def('pSky', `<linearGradient id="pSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${st.sky[0]}"/><stop offset="1" stop-color="${st.sky[1]}"/></linearGradient>`);
    } else s += poly([TL, TR, p(w, h, zn), p(0, h, zn)], `fill="${ceil}"`);
    // Side walls, darker away from the light, then the back wall.
    if (!st.noSides) {
      s += poly([BL, TL, p(0, h, zn), p(0, 0, zn)], `fill="${shade(wall, -0.2)}"`);
      s += poly([BR, TR, p(w, h, zn), p(w, 0, zn)], `fill="${shade(wall, -0.26)}"`);
    }
    s += `<rect x="${r1(TL.x)}" y="${r1(TL.y)}" width="${r1(TR.x - TL.x)}" height="${r1(BL.y - TL.y)}" fill="${wall}"/>`;
    if (st.block !== false) {
      // Blockwork: a pattern on the back wall, courses and joints drawn in perspective on the side walls.
      const s0 = BL.s, bw = 0.44 * s0, bh = 0.225 * s0;
      R.def('pBlk', `<pattern id="pBlk" width="${r1(bw)}" height="${r1(bh * 2)}" patternUnits="userSpaceOnUse" x="${r1(TL.x)}" y="${r1(BL.y)}"><path d="M0 0H${r1(bw)}M0 ${r1(bh)}H${r1(bw)}M0 0V${r1(bh)}M${r1(bw / 2)} ${r1(bh)}V${r1(bh * 2)}" stroke="#000" stroke-opacity=".13" stroke-width="1.1" fill="none"/></pattern>`);
      s += `<rect x="${r1(TL.x)}" y="${r1(TL.y)}" width="${r1(TR.x - TL.x)}" height="${r1(BL.y - TL.y)}" fill="url(#pBlk)"/>`;
      if (!st.noSides) {
        let d = '';
        for (let y = 0; y <= h + 0.01; y += 0.225) {
          for (const x of [0, w]) { const a = p(x, y, 0), b = p(x, y, zn); d += `M${pt(a)}L${pt(b)}`; }
          let k = Math.round(y / 0.225) % 2 ? 0.22 : 0;
          for (let z = k; z < Math.min(zn, 14); z += 0.44) for (const x of [0, w]) { const a = p(x, y, z), b = p(x, Math.min(h, y + 0.225), z); d += `M${pt(a)}L${pt(b)}`; }
        }
        s += `<path d="${d}" stroke="#000" stroke-opacity=".12" stroke-width="1" fill="none"/>`;
      }
    }
    // Skirting where walls meet the floor.
    const sk = 0.1;
    s += `<rect x="${r1(TL.x)}" y="${r1(p(0, sk, 0).y)}" width="${r1(TR.x - TL.x)}" height="${r1(BL.y - p(0, sk, 0).y)}" fill="#000" opacity=".18"/>`;
    if (!st.noSides) for (const x of [0, w]) s += poly([p(x, 0, 0), p(x, sk, 0), p(x, sk, zn), p(x, 0, zn)], 'fill="#000" opacity=".2"');
    // The floor, its joints and a painted walkway.
    s += poly([BL, BR, p(w, 0, zn), p(0, 0, zn)], `fill="${floor}"`);
    let fj = '';
    for (let x = 1; x < w; x += 1.5) fj += `M${pt(p(x, 0, 0))}L${pt(p(x, 0, zn))}`;
    for (let z = 1.5; z < Math.min(zn, 16); z += 1.5) fj += `M${pt(p(0, 0, z))}L${pt(p(w, 0, z))}`;
    s += `<path d="${fj}" stroke="#000" stroke-opacity=".14" stroke-width="1.2" fill="none"/>`;
    if (st.walkway) {
      const [x0, x1] = st.walkway, zz = Math.min(zn, 12);
      for (const x of [x0, x1]) s += poly([p(x - 0.04, 0, st.walkZ || 1.6), p(x + 0.04, 0, st.walkZ || 1.6), p(x + 0.04, 0, zz), p(x - 0.04, 0, zz)], 'fill="#d8b31f" opacity=".75"');
    }
    // Where floor and walls meet, the corners darken.
    s += poly([BL, BR, p(w, 0, 0.35), p(0, 0, 0.35)], 'fill="#000" opacity=".14"');
    // Downstand beams across the ceiling.
    for (const z of st.beams || []) {
      const by = h - 0.4;
      s += poly([p(0, by, z), p(w, by, z), p(w, h, z), p(0, h, z)], `fill="${shade(ceil, 0.12)}"`) + poly([p(0, by, z - 0.35), p(w, by, z - 0.35), p(w, by, z), p(0, by, z)], `fill="${shade(ceil, -0.15)}"`);
    }
    R.add(1e9, s);
    // Light washing down the back wall from the battens nearest it.
    if (!st.sky) for (const [x, z] of (st.lights || []).filter((l) => l[1] < 2.5)) {
      const q = p(x, h - 0.6, 0);
      R.add(1e9 - 1, `<ellipse cx="${r1(q.x)}" cy="${r1(q.y)}" rx="${r1(q.s * 2.2)}" ry="${r1(q.s * 1.4)}" fill="url(#pPool)" opacity="${(0.9 - z * 0.25).toFixed(2)}"/>`);
    }
    // Lights: LED battens under the ceiling, each with its glow and a pool of light on the floor below.
    for (const [x, z, len = 1.2] of st.lights || []) {
      const y = st.lightY || h - 0.05;
      const a = p(x - len / 2, y, z - 0.07), b = p(x + len / 2, y, z - 0.07), c = p(x + len / 2, y, z + 0.07), d = p(x - len / 2, y, z + 0.07);
      const g = p(x, y, z), fl = p(x, 0, z + 0.6);
      R.add(R.dist(z) + 50, `<g data-op="${st.litKey || ''}">` +
        `<ellipse cx="${r1(fl.x)}" cy="${r1(fl.y)}" rx="${r1(fl.s * 2.4)}" ry="${r1(fl.s * 0.9)}" fill="url(#pPool)"/>` +
        `<ellipse cx="${r1(g.x)}" cy="${r1(g.y + g.s * 0.04)}" rx="${r1(g.s * len * 0.95)}" ry="${r1(g.s * 0.5)}" fill="url(#pGlow)"/></g>` +
        poly([a, b, c, d], 'fill="#fffdf2" stroke="#9aa09a" stroke-width="1"'));
    }
  };
  // The darkening at the edges of what you see, drawn over everything.
  P.vignette = (R) => `<rect x="0" y="0" width="${R.cam.W}" height="${R.cam.H}" fill="url(#pVig)" pointer-events="none"/>`;

  /* ---------- Solids ---------- */
  // A box: b = {x0, x1, y0, y1, z0, z1}. o: { col, top, side, art(A) for its front, shadow, hit, edge }.
  P.box = (R, b, o = {}) => {
    const { p, cam } = R, col = o.col || '#9aa1a6';
    const F = [p(b.x0, b.y1, b.z1), p(b.x1, b.y1, b.z1), p(b.x1, b.y0, b.z1), p(b.x0, b.y0, b.z1)];
    let s = '';
    if (o.shadow !== false && b.y0 < 0.05) s += P.shadowSvg(R, b);
    const edge = o.edge === false ? '' : `stroke="${shade(col, -0.45)}" stroke-width="1" stroke-linejoin="round"`;
    if (b.y1 < cam.y) s += poly([p(b.x0, b.y1, b.z0), p(b.x1, b.y1, b.z0), F[1], F[0]], `fill="${o.top || shade(col, 0.18)}" ${edge}`);
    if (b.y0 > cam.y) s += poly([p(b.x0, b.y0, b.z0), p(b.x1, b.y0, b.z0), F[2], F[3]], `fill="${shade(col, -0.35)}" ${edge}`);
    if (cam.x < b.x0) s += poly([p(b.x0, b.y0, b.z0), p(b.x0, b.y1, b.z0), F[0], F[3]], `fill="${o.side || shade(col, -0.28)}" ${edge}`);
    if (cam.x > b.x1) s += poly([p(b.x1, b.y0, b.z0), p(b.x1, b.y1, b.z0), F[1], F[2]], `fill="${o.side || shade(col, -0.28)}" ${edge}`);
    const fw = F[1].x - F[0].x, fh = F[3].y - F[0].y;
    if (o.art) {
      const k = F[0].s / 100, A = P.artCtx(R, F[0].x, F[0].y, k, o.depth == null ? Object.assign({}, o, { depth: R.dist(b.z1) + (o.dz || 0) }) : o);
      const dk = o.eq && !/^(lv|generator|netnode|fcp|fcu)$/.test(o.eq.type) && Object.keys(o.eq.hands || {}).some((x) => o.eq.hands[x].kind === 'iso') ? R.g('dead', () => (Object.keys(o.eq.hands).some((x) => o.eq.hands[x].kind === 'iso' && o.eq.hand[x]) ? 'dead' : '')) : '';
      s += `<g transform="translate(${r1(F[0].x)} ${r1(F[0].y)}) scale(${k.toFixed(4)})"${dk ? ` data-c="${dk}"` : ''}>${o.art(A, (b.x1 - b.x0) * 100, (b.y1 - b.y0) * 100)}</g>`;
    } else s += `<rect x="${r1(F[0].x)}" y="${r1(F[0].y)}" width="${r1(fw)}" height="${r1(fh)}" fill="${col}" ${edge}/><rect x="${r1(F[0].x)}" y="${r1(F[0].y)}" width="${r1(fw)}" height="${r1(fh)}" fill="url(#pFace)"/>`;
    const d = R.dist(b.z1) + (o.dz || 0);
    R.add(d, s);
    if (o.hit) R.hit(P.hull(R, b), d, o.hit);
    return { F, d };
  };
  // The outline on screen of a box, for tapping.
  P.hull = (R, b) => {
    const qs = [];
    for (const x of [b.x0, b.x1]) for (const y of [b.y0, b.y1]) for (const z of [b.z0, b.z1]) qs.push(R.p(x, y, z));
    const x0 = Math.min(...qs.map((q) => q.x)), x1 = Math.max(...qs.map((q) => q.x)), y0 = Math.min(...qs.map((q) => q.y)), y1 = Math.max(...qs.map((q) => q.y));
    return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  };
  // A soft shadow on the floor under something standing on it.
  P.shadowSvg = (R, b, k = 1) => {
    const { p } = R, c = p((b.x0 + b.x1) / 2, 0, (b.z0 + b.z1) / 2), l = p(b.x0 - 0.12, 0, b.z1), rr = p(b.x1 + 0.12, 0, b.z1), f = p(b.x0, 0, b.z1 + 0.18), bk = p(b.x0, 0, b.z0 - 0.1);
    return `<ellipse cx="${r1(c.x)}" cy="${r1((f.y + bk.y) / 2)}" rx="${r1(((rr.x - l.x) / 2) * 1.08 * k)}" ry="${r1(Math.max(3, (f.y - bk.y) / 2 + 4) * k)}" fill="url(#pShadow)"/>`;
  };

  // Drawing on a front face, in centimetres from its top-left corner. A.hit takes a rectangle in centimetres.
  P.artCtx = (R, tx, ty, k, o) => ({
    R, B: R.B, k, lod: o.lod || 'room', eq: o.eq,
    g: (name, fn) => R.g(name, fn),
    hit: (r, h, dd) => R.hit([[tx + r.x * k, ty + r.y * k], [tx + (r.x + r.w) * k, ty + r.y * k], [tx + (r.x + r.w) * k, ty + (r.y + r.h) * k], [tx + r.x * k, ty + (r.y + r.h) * k]], (o.depth != null ? o.depth : 0) - 0.001 - (dd || 0), h),
    at: (x, y) => ({ x: tx + x * k, y: ty + y * k }),
  });

  // A vertical cylinder: c = {x, z, r, y0, y1}. o: { col, bands: [[y, colour, height]], cap, hit }.
  P.cyl = (R, c, o = {}) => {
    const { p, cam } = R, col = o.col || '#a9b0b4';
    const L = p(c.x - c.r, c.y1, c.z), Rr = p(c.x + c.r, c.y0, c.z);
    const ell = (y) => { const m = p(c.x, y, c.z), n = p(c.x, y, c.z + c.r), f = p(c.x, y, c.z - c.r); return { cx: m.x, cy: (n.y + f.y) / 2, rx: c.r * m.s, ry: Math.abs(n.y - f.y) / 2 }; };
    const t = ell(c.y1), bo = ell(c.y0);
    let s = '';
    if (o.shadow !== false && c.y0 < 0.05) s += P.shadowSvg(R, { x0: c.x - c.r, x1: c.x + c.r, z0: c.z - c.r, z1: c.z + c.r }, 0.9);
    const below = bo.cy < cam.cy ? -1 : 1;
    const body = `M${r1(L.x)} ${r1(t.cy)}L${r1(L.x)} ${r1(bo.cy)}A${r1(bo.rx)} ${r1(bo.ry)} 0 0 ${below > 0 ? 0 : 1} ${r1(Rr.x)} ${r1(bo.cy)}L${r1(Rr.x)} ${r1(t.cy)}A${r1(t.rx)} ${r1(t.ry)} 0 0 ${c.y1 < cam.y ? 1 : 0} ${r1(L.x)} ${r1(t.cy)}Z`;
    s += `<path d="${body}" fill="${col}"/>`;
    for (const [y, bc, bh = 0.06] of o.bands || []) {
      const e0 = ell(y - bh / 2), e1 = ell(y + bh / 2);
      s += `<path d="M${r1(e0.cx - e0.rx)} ${r1(e0.cy)}A${r1(e0.rx)} ${r1(e0.ry)} 0 0 0 ${r1(e0.cx + e0.rx)} ${r1(e0.cy)}L${r1(e1.cx + e1.rx)} ${r1(e1.cy)}A${r1(e1.rx)} ${r1(e1.ry)} 0 0 1 ${r1(e1.cx - e1.rx)} ${r1(e1.cy)}Z" fill="${bc}"/>`;
    }
    s += `<path d="${body}" fill="url(#pCylV)"/>`;
    if (c.y1 < cam.y && o.cap !== false) s += `<ellipse cx="${r1(t.cx)}" cy="${r1(t.cy)}" rx="${r1(t.rx)}" ry="${r1(t.ry)}" fill="${o.top || shade(col, 0.15)}" stroke="${shade(col, -0.4)}" stroke-width="1"/>`;
    if (c.y0 > cam.y && o.cap !== false) s += `<ellipse cx="${r1(bo.cx)}" cy="${r1(bo.cy)}" rx="${r1(bo.rx)}" ry="${r1(bo.ry)}" fill="${shade(col, -0.3)}"/>`;
    if (o.art) {
      const m = p(c.x, c.y1, c.z + c.r), k = m.s / 100;
      s += `<g transform="translate(${r1(m.x)} ${r1(m.y)}) scale(${k.toFixed(4)})">${o.art(P.artCtx(R, m.x, m.y, k, o.depth == null ? Object.assign({}, o, { depth: R.dist(c.z + c.r) }) : o))}</g>`;
    }
    const d = R.dist(c.z + c.r) + (o.dz || 0);
    R.add(d, s);
    if (o.hit) R.hit([[L.x, t.cy - t.ry], [Rr.x, t.cy - t.ry], [Rr.x, bo.cy + bo.ry], [L.x, bo.cy + bo.ry]], d, o.hit);
    return { d };
  };
  // A horizontal cylinder along x: c = {x0, x1, y, z, r}.
  P.hcyl = (R, c, o = {}) => {
    const { p, cam } = R, col = o.col || '#a9b0b4';
    const T0 = p(c.x0, c.y + c.r, c.z), B1 = p(c.x1, c.y - c.r, c.z);
    let s = '';
    if (o.legs) for (const x of [c.x0 + 0.2, c.x1 - 0.2]) s += P.legSvg(R, x, c.y - c.r, c.z, col);
    s += `<rect x="${r1(T0.x)}" y="${r1(T0.y)}" width="${r1(B1.x - T0.x)}" height="${r1(B1.y - T0.y)}" fill="${col}"/>`;
    for (const [x, bc, bw = 0.06] of o.bands || []) { const a = p(x - bw / 2, c.y + c.r, c.z), b = p(x + bw / 2, c.y - c.r, c.z); s += `<rect x="${r1(a.x)}" y="${r1(a.y)}" width="${r1(b.x - a.x)}" height="${r1(b.y - a.y)}" fill="${bc}"/>`; }
    s += `<rect x="${r1(T0.x)}" y="${r1(T0.y)}" width="${r1(B1.x - T0.x)}" height="${r1(B1.y - T0.y)}" fill="url(#pCylH)"/>`;
    for (const x of [c.x0, c.x1]) {
      const vis = (x === c.x0 && cam.x < x) || (x === c.x1 && cam.x > x);
      if (!vis) continue;
      const m = p(x, c.y, c.z), n = p(x, c.y, c.z + c.r), f = p(x, c.y, c.z - c.r);
      s += `<ellipse cx="${r1((n.x + f.x) / 2)}" cy="${r1(m.y)}" rx="${r1(Math.abs(n.x - f.x) / 2)}" ry="${r1(c.r * m.s)}" fill="${shade(col, -0.18)}" stroke="${shade(col, -0.45)}" stroke-width="1"/>`;
    }
    const d = R.dist(c.z + c.r) + (o.dz || 0);
    R.add(d, s);
    if (o.hit) R.hit([[T0.x, T0.y], [B1.x, T0.y], [B1.x, B1.y], [T0.x, B1.y]], d, o.hit);
    return { d };
  };
  P.legSvg = (R, x, ytop, z, col) => { const a = R.p(x - 0.03, ytop, z), b = R.p(x + 0.03, 0, z); return `<rect x="${r1(a.x)}" y="${r1(a.y)}" width="${r1(Math.max(2, b.x - a.x))}" height="${r1(b.y - a.y)}" fill="${shade(col || '#777', -0.5)}"/>`; };

  /* ---------- Pipes, ducts, trays and cables ---------- */
  // Colours by service, as the identification bands on lagged pipe.
  P.SVC = {
    lthwF: { band: '#c0392b', bare: '#b5452f', label: 'LTHW F' }, lthwR: { band: '#2e6fb7', bare: '#8c3526', label: 'LTHW R' },
    chwF: { band: '#2aa0d8', bare: '#2f6fae', label: 'CHW F' }, chwR: { band: '#2e6fb7', bare: '#24527f', label: 'CHW R' },
    dhwF: { band: '#e07b2a', bare: '#b55d2a', label: 'HWS' }, dhwR: { band: '#9b59b6', bare: '#8b5a2a', label: 'HWS R' },
    cws: { band: '#2e9e57', bare: '#3d7a52', label: 'CWS' }, mains: { band: '#2e9e57', bare: '#2b6cb3', label: 'MAINS' },
    gas: { band: '#e0b11f', bare: '#d6a81c', label: 'GAS', lag: false }, flue: { band: '#9aa3a8', bare: '#c3c9cc', label: '', lag: false },
    drain: { band: '#333', bare: '#3b3f41', label: '', lag: false }, cond: { band: '#ddd', bare: '#e9ecea', label: '', lag: false },
    trace: { band: '#e07b2a', bare: '#b9bfc2', label: '' },
  };
  // A run of pipe through 3D points. o: { r (m), svc, lag (default by service), arrows }.
  P.pipe = (R, pts, o = {}) => {
    const { p } = R, svc = P.SVC[o.svc] || P.SVC.lthwF, r = o.r || 0.05;
    const lag = o.lag != null ? o.lag : svc.lag !== false;
    const base = lag ? '#c9ced1' : svc.bare, dark = shade(base, -0.45);
    // Cut long runs so each piece sorts by its own distance.
    const segs = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(1, Math.ceil(Math.abs(b[2] - a[2]) / 0.6));
      for (let j = 0; j < n; j++) {
        const t0 = j / n, t1 = (j + 1) / n, A = a.map((v, k) => v + (b[k] - v) * t0), Bp = a.map((v, k) => v + (b[k] - v) * t1);
        segs.push({ A, B: Bp, joint: j === n - 1 && i < pts.length - 2, start: i === 0 && j === 0, len: L / n, from: i, t0 });
      }
    }
    let run = 0;
    for (const sg of segs) {
      const qa = p(...sg.A), qb = p(...sg.B), ra = r * qa.s, rb = r * qb.s;
      let ux = qb.x - qa.x, uy = qb.y - qa.y;
      const ul = Math.hypot(ux, uy) || 1;
      ux /= ul; uy /= ul;
      let nx = -uy, ny = ux;
      if (ny > 0 || (Math.abs(ny) < 0.01 && nx > 0)) { nx = -nx; ny = -ny; }
      const quad = [{ x: qa.x + nx * ra, y: qa.y + ny * ra }, { x: qb.x + nx * rb, y: qb.y + ny * rb }, { x: qb.x - nx * rb, y: qb.y - ny * rb }, { x: qa.x - nx * ra, y: qa.y - ny * ra }];
      let s = poly(quad, `fill="${base}"`);
      s += `<path d="M${r1(qa.x + nx * ra * 0.42)} ${r1(qa.y + ny * ra * 0.42)}L${r1(qb.x + nx * rb * 0.42)} ${r1(qb.y + ny * rb * 0.42)}" stroke="#fff" stroke-opacity=".38" stroke-width="${r1(Math.max(1, (ra + rb) * 0.22))}" stroke-linecap="round"/>`;
      s += `<path d="M${r1(qa.x - nx * ra * 0.6)} ${r1(qa.y - ny * ra * 0.6)}L${r1(qb.x - nx * rb * 0.6)} ${r1(qb.y - ny * rb * 0.6)}" stroke="#000" stroke-opacity=".28" stroke-width="${r1(Math.max(1, (ra + rb) * 0.4))}" stroke-linecap="round"/>`;
      s += `<path d="M${pt(quad[0])}L${pt(quad[1])}M${pt(quad[2])}L${pt(quad[3])}" stroke="${dark}" stroke-width="1" stroke-opacity=".7"/>`;
      // Identification bands every 1.6 m on lagged pipe, with an arrow for the direction of flow.
      if (lag || o.bands) {
        const L = sg.len;
        for (let t = (1.6 - (run % 1.6)) % 1.6; t < L; t += 1.6) {
          const f = t / L, m = sg.A.map((v, k) => v + (sg.B[k] - v) * f), q = p(...m), w2 = 0.07 * q.s, rr = r * q.s * 1.04;
          s += poly([{ x: q.x - ux * w2 + nx * rr, y: q.y - uy * w2 + ny * rr }, { x: q.x + ux * w2 + nx * rr, y: q.y + uy * w2 + ny * rr }, { x: q.x + ux * w2 - nx * rr, y: q.y + uy * w2 - ny * rr }, { x: q.x - ux * w2 - nx * rr, y: q.y - uy * w2 - ny * rr }], `fill="${svc.band}"`);
          if (o.arrows !== false && ul > 30) {
            const ax = q.x + ux * w2 * 3.2, ay = q.y + uy * w2 * 3.2, aw = rr * 0.55;
            s += `<path d="M${r1(ax + nx * aw)} ${r1(ay + ny * aw)}L${r1(ax + ux * aw * 1.6)} ${r1(ay + uy * aw * 1.6)}L${r1(ax - nx * aw)} ${r1(ay - ny * aw)}Z" fill="${svc.band}"/>`;
          }
        }
      }
      // A stencilled label on long level runs of lagged pipe: what it carries, and which way.
      if (lag && svc.label && Math.abs(sg.A[1] - sg.B[1]) < 0.01 && sg.len > 1.1 && !o.noLabel) {
        const m = sg.A.map((v, k) => (v + sg.B[k]) / 2), q = p(...m), fs = r * q.s * 0.95;
        if (fs > 4.5) {
          const ang = (Math.atan2(uy, ux) * 180) / Math.PI, flip = Math.abs(ang) > 90;
          s += `<text x="${r1(q.x)}" y="${r1(q.y + fs * 0.35)}" font-size="${r1(fs)}" class="w-stencil" text-anchor="middle" transform="rotate(${r1(flip ? ang + 180 : ang)} ${r1(q.x)} ${r1(q.y)})">${flip ? '◀ ' + svc.label : svc.label + ' ▶'}</text>`;
        }
      }
      run += sg.len;
      if (sg.joint) { const qj = qb; s += `<circle cx="${r1(qj.x)}" cy="${r1(qj.y)}" r="${r1(r * qj.s * 1.02)}" fill="${base}" stroke="${dark}" stroke-width="1" stroke-opacity=".6"/><circle cx="${r1(qj.x - r * qj.s * 0.3)}" cy="${r1(qj.y - r * qj.s * 0.3)}" r="${r1(r * qj.s * 0.35)}" fill="#fff" opacity=".18"/>`; }
      R.add(Math.min(qa.d, qb.d) + (o.dz || 0), s);
    }
  };
  // A flange or a joint on a pipe at a point, across the run.
  P.ring = (R, at, r, axis = 'x', col = '#6f777b') => {
    const q = R.p(...at), rr = r * q.s;
    const s = axis === 'y' ? `<rect x="${r1(q.x - rr * 1.35)}" y="${r1(q.y - rr * 0.22)}" width="${r1(rr * 2.7)}" height="${r1(rr * 0.44)}" rx="2" fill="${col}"/>` : `<rect x="${r1(q.x - rr * 0.22)}" y="${r1(q.y - rr * 1.35)}" width="${r1(rr * 0.44)}" height="${r1(rr * 2.7)}" rx="2" fill="${col}"/>`;
    R.add(q.d - 0.01, s);
  };
  // A rectangular duct along x, y or z: from a to b (centre line), w across and h high.
  P.duct = (R, a, b, w, h, o = {}) => {
    const bx = { x0: Math.min(a[0], b[0]) - (a[0] === b[0] ? w / 2 : 0), x1: Math.max(a[0], b[0]) + (a[0] === b[0] ? w / 2 : 0), y0: Math.min(a[1], b[1]) - (a[1] === b[1] ? h / 2 : 0), y1: Math.max(a[1], b[1]) + (a[1] === b[1] ? h / 2 : 0), z0: Math.min(a[2], b[2]) - (a[2] === b[2] ? w / 2 : 0), z1: Math.max(a[2], b[2]) + (a[2] === b[2] ? w / 2 : 0) };
    const col = o.col || '#aeb6ba';
    return P.box(R, bx, Object.assign({ col, shadow: false, art: (A, W, H) => {
      let s = `<rect width="${W}" height="${H}" fill="${col}"/><rect width="${W}" height="${H}" fill="url(#pFace)"/>`;
      if (a[0] !== b[0]) for (let x = 120; x < W; x += 120) s += `<path d="M${x} 0V${H}" stroke="#000" stroke-opacity=".2" stroke-width="3"/>`;
      if (a[1] !== b[1]) for (let y = 120; y < H; y += 120) s += `<path d="M0 ${y}H${W}" stroke="#000" stroke-opacity=".2" stroke-width="3"/>`;
      return s + `<rect width="${W}" height="${H}" fill="none" stroke="#000" stroke-opacity=".35" stroke-width="2"/>`;
    } }, o));
  };
  // Cable tray along x at height y, out from the back wall by z: a galvanised ladder with cables in it.
  P.tray = (R, x0, x1, y, z, o = {}) => {
    const { p } = R, wd = o.w || 0.3, d = R.dist(z + wd / 2);
    const f0 = p(x0, y, z + wd / 2), f1 = p(x1, y, z + wd / 2), b0 = p(x0, y, z - wd / 2), b1 = p(x1, y, z - wd / 2), h = 0.06;
    let s = poly([b0, b1, f1, f0], 'fill="#5e6569"');
    // The cables lying in it.
    const cols = o.cables || ['#222', '#3a3a3a', '#7a2d1a', '#1d3d6a', '#3b3b3b'];
    cols.forEach((c, i) => { const zz = z - wd / 2 + (wd * (i + 1)) / (cols.length + 1); const a = p(x0, y + 0.02, zz), b = p(x1, y + 0.02, zz); s += `<path d="M${pt(a)}L${pt(b)}" stroke="${c}" stroke-width="${r1(Math.max(1.2, 0.018 * a.s))}"/>`; });
    const t0 = p(x0, y + h, z + wd / 2), t1 = p(x1, y + h, z + wd / 2);
    s += poly([t0, t1, f1, f0], 'fill="#b9c0c3" stroke="#6c7376" stroke-width="1"');
    for (let x = x0 + 0.6; x < x1; x += 1.2) { const a = p(x, y + h, z + wd / 2), bb = p(x, y - 0.12, z + wd / 2); s += `<path d="M${pt(a)}L${pt(bb)}" stroke="#7b8285" stroke-width="${r1(Math.max(1.5, 0.03 * a.s))}"/>`; }
    R.add(d, s);
  };
  // A cable or flexible conduit through 3D points.
  P.cable = (R, pts, o = {}) => {
    const { p } = R, col = o.col || '#3a3f42', w = o.w || 0.016;
    const qs = pts.map((q) => p(...q));
    let d = `M${pt(qs[0])}`;
    for (let i = 1; i < qs.length; i++) d += `L${pt(qs[i])}`;
    const s = `<path d="${d}" stroke="${col}" stroke-width="${r1(Math.max(1.2, w * qs[0].s))}" fill="none" stroke-linejoin="round" stroke-linecap="round"/>` + (o.conduit ? `<path d="${d}" stroke="#fff" stroke-opacity=".18" stroke-width="${r1(Math.max(0.6, w * qs[0].s * 0.35))}" fill="none" stroke-dasharray="${r1(Math.max(2, w * qs[0].s * 0.5))} ${r1(Math.max(2, w * qs[0].s * 0.5))}"/>` : '');
    R.add(Math.min(...qs.map((q) => q.d)) + (o.dz || 0), s);
  };
  // Text painted or printed on something facing you, at a point, size in metres.
  P.text = (R, at, str, size, o = {}) => {
    const q = R.p(...at);
    const fs = size * q.s;
    if (fs < 4 && !o.always) return;
    R.add(q.d + (o.dz == null ? -0.002 : o.dz), `<text x="${r1(q.x)}" y="${r1(q.y)}" font-size="${r1(fs)}" class="${o.cls || 'w-t'}" text-anchor="${o.anchor || 'middle'}" ${o.attr || ''}>${str}</text>`);
  };
  // A flat thing on a side wall (x = 0 or room.w): a quad between z0..z1 and y0..y1, and what is drawn on it.
  P.sideQuad = (R, x, z0, z1, y0, y1, fill, extra = '') => {
    const { p } = R;
    return poly([p(x, y1, z0), p(x, y1, z1), p(x, y0, z1), p(x, y0, z0)], `fill="${fill}" ${extra}`);
  };
})(typeof window !== 'undefined' ? window : globalThis);
