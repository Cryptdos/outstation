/* Outstation — rooms as you see them on site. Walk into a plant room and you see the plant itself, drawn as on its
   close-up and live: pumps turning, burners lit, lamps, gauges and displays on the kit. Nothing floats in the air:
   what the BMS thinks is on your laptop. Tap a piece of kit to walk up to it. Offices show what you would notice:
   who is hot or cold, an open window, air from the grilles, your own thermometer. */
(function (G) {
  const OS = G.OS, f0 = OS.f0, f1 = OS.f1, clamp = OS.clamp;
  const T = (x, y, s, cls, extra) => `<text x="${x}" y="${y}" class="${cls || ''}" ${extra || ''}>${s}</text>`;
  const ASPECT = 460 / 560;
  const ST = (OS.Site = {});

  /* ---------- Pieces ---------- */
  // A controller's panel on the wall, door shut: its label, a power lamp and the 230 V sticker.
  function cabinet(B, id, x, y, w, h, G, pre) {
    const ctl = id.replace(/^NET:/, '').replace(/^FCP-/, 'FC-');
    const on = `${pre}pw`, cm = `${pre}cm`;
    G[on] = () => (B.io && B.io.powered(ctl) ? 'on' : '');
    G[cm] = () => { const nd = B.net.node(ctl); return nd && nd.lstatus !== 'down' && B.io.powered(ctl) ? 'on blink' : ''; };
    const big = h > 120;
    return `<g><rect x="${x + w * 0.08}" y="${y}" width="${w * 0.84}" height="${h}" rx="5" fill="#bfc5be" stroke="#7d847c" stroke-width="2.5"/>` +
      `<rect x="${x + w * 0.14}" y="${y + h * 0.06}" width="${w * 0.72}" height="${h * 0.86}" rx="3" fill="#cfd4ce" stroke="#9aa19a"/>` +
      `<rect x="${x + w * 0.2}" y="${y + h * 0.12}" width="${w * 0.6}" height="${big ? 30 : 24}" rx="2" fill="#f4f4ef" stroke="#999"/>${T(x + w / 2, y + h * 0.12 + (big ? 20 : 16), ctl, 'st-np c')}` +
      `<circle cx="${x + w * 0.36}" cy="${y + h * 0.5}" r="6" class="klamp g" data-c="${on}"/><circle cx="${x + w * 0.5}" cy="${y + h * 0.5}" r="6" class="klamp a" data-c="${cm}"/>` +
      `<path d="M${x + w * 0.62} ${y + h * 0.44}l12 20h-24z" fill="#ffd23f" stroke="#333" stroke-width="1.5"/>` +
      `<rect x="${x + w * 0.76}" y="${y + h * 0.42}" width="6" height="${h * 0.2}" rx="3" fill="#555"/></g>`;
  }

  // One piece of kit in its place: its drawing, its plate, and the whole of it a tap target.
  const ZOOM = { boiler: 1.45, elecmeter: 1.2, heatmeter: 1.2, watermeter: 1.2, sensor: 1.15, levelsensor: 1.15, gasvalve: 1.1, isovalve: 1.1 };
  function place(B, id, x, y, w, G, k) {
    const eq = B.eq[id];
    if (!eq) return '';
    const h = w * ASPECT, pre = 's' + k + '_';
    const panel = eq.type === 'netnode' || eq.type === 'fcp';
    let art;
    if (panel) art = cabinet(B, id, x, y, w, h, G, pre);
    else {
      const z = ZOOM[eq.type] || 1, zw = w * z;
      art = OS.Kit.tile(B, eq, x - (zw - w) / 2, y - (zw - w) * ASPECT, zw, G, pre);
      if (z > 1) art = `<clipPath id="stc${k}"><rect x="${x}" y="${y}" width="${w}" height="${h}"/></clipPath><g clip-path="url(#stc${k})">${art}</g>`;
    }
    const label = id.replace(/^NET:/, '');
    const pw = Math.max(44, label.length * 8.5 + 16);
    return `<g class="st-kit" data-eq="${id}" role="button" aria-label="${label}">${art}<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="transparent"/>` +
      `<rect x="${x + w / 2 - pw / 2}" y="${y + h + 4}" width="${pw}" height="20" rx="3" class="st-plate"/>${T(x + w / 2, y + h + 18, label, 'st-pl c')}</g>`;
  }

  /* ---------- Backdrops ---------- */
  const WALLS = {
    plant: ['#5a6157', '#4b5149', '#3b403a'],
    roof: ['#7fb4d8', '#a9cde4', '#596066'],
    riser: ['#8d918a', '#7d8179', '#55594f'],
    reception: ['#d8d2c4', '#c9c1b0', '#7d756a'],
    comms: ['#41484f', '#353b41', '#2a2f34'],
  };
  function backdrop(kind, w, h, floorY) {
    const [a, b, fl] = WALLS[kind] || WALLS.plant;
    let s = `<defs><linearGradient id="stWall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>` +
      `<pattern id="stBlock" width="60" height="30" patternUnits="userSpaceOnUse"><path d="M0 0h60M0 15h60M0 0v15M30 15v15" stroke="rgba(0,0,0,.16)" stroke-width="1.5" fill="none"/></pattern>` +
      `<pattern id="stTile" width="50" height="50" patternUnits="userSpaceOnUse"><path d="M0 0h50v50" stroke="rgba(255,255,255,.07)" fill="none"/></pattern></defs>`;
    s += `<rect width="${w}" height="${h}" fill="url(#stWall)"/>`;
    if (kind === 'plant' || kind === 'riser') s += `<rect width="${w}" height="${floorY}" fill="url(#stBlock)"/>`;
    if (kind === 'roof') s += `<rect y="${floorY - 46}" width="${w}" height="46" fill="#8c9297"/><rect y="${floorY - 50}" width="${w}" height="6" fill="#b5bbbf"/>`;
    s += `<rect y="${floorY}" width="${w}" height="${h - floorY}" fill="${fl}"/><rect y="${floorY}" width="${w}" height="${h - floorY}" fill="url(#stTile)"/><rect y="${floorY}" width="${w}" height="4" fill="rgba(0,0,0,.25)"/>`;
    return s;
  }
  // Pipes, ducts and trays along the back wall, by what the room carries.
  function services(kind, w, y) {
    const P = (yy, col, t) => `<rect x="0" y="${yy}" width="${w}" height="${t}" rx="${t / 2}" fill="${col}"/><rect x="0" y="${yy + 2}" width="${w}" height="${Math.max(2, t / 4)}" fill="rgba(255,255,255,.22)"/>`;
    switch (kind) {
      case 'lthw': return P(y, '#b9442f', 16) + P(y + 24, '#7d2f24', 16) + P(y + 50, '#d8b62c', 8);
      case 'chw': return P(y, '#2f6fae', 18) + P(y + 26, '#24527f', 18);
      case 'dhw': return P(y, '#b9442f', 14) + P(y + 22, '#2f6fae', 14) + P(y + 44, '#7d2f24', 10);
      case 'water': return P(y, '#2f6fae', 16) + P(y + 24, '#4a8fc8', 10);
      case 'air': return `<rect x="0" y="${y}" width="${w}" height="44" fill="#a7aeb3"/><path d="M0 ${y + 22}H${w}" stroke="rgba(0,0,0,.12)" stroke-width="2"/>`;
      case 'elec': return `<rect x="0" y="${y}" width="${w}" height="14" fill="#7c8288"/>${Array.from({ length: Math.ceil(w / 40) }, (_, i) => `<rect x="${i * 40 + 6}" y="${y + 3}" width="26" height="8" fill="#5d6368"/>`).join('')}<path d="M0 ${y + 7}H${w}" stroke="#2a2a2a" stroke-width="3" opacity=".5"/>`;
      default: return '';
    }
  }

  /* ---------- Rooms full of kit ---------- */
  // rows: { y, h, ids: [id or [id, size]] }. Landscape keeps the room's arrangement; a phone stacks the kit in twos.
  function compose(B, cell, spec, portrait) {
    const Gs = {};
    let k = 0, body = '';
    const items = spec.rows.flatMap((r) => r.ids.map((x) => (Array.isArray(x) ? { id: x[0], size: x[1] } : { id: x, size: 1 })).filter((it) => B.eq[it.id]).map((it) => Object.assign(it, { row: r })));
    let W, H, floorY;
    if (!portrait) {
      W = 1000;
      for (const r of spec.rows) {
        const its = items.filter((it) => it.row === r);
        if (!its.length) continue;
        const gap = 26, [pl, pr] = spec.pad || [30, 30], room = W - pl - pr;
        let tw = its.map((it) => (r.h / ASPECT) * it.size);
        const total = tw.reduce((a, b) => a + b, 0) + gap * (its.length - 1);
        const sc = Math.min(1, room / total);
        tw = tw.map((x) => x * sc);
        let x = pl + (room - (tw.reduce((a, b) => a + b, 0) + gap * sc * (its.length - 1))) / 2;
        its.forEach((it, i) => { const y = r.y + (r.h - tw[i] * ASPECT) * (r.align === 'top' ? 0 : 1); body += place(B, it.id, x, y, tw[i], Gs, k++); x += tw[i] + gap * sc; });
      }
      H = Math.max(...spec.rows.map((r) => r.y + r.h)) + 56;
      floorY = spec.floorY || Math.round(H * 0.52);
    } else {
      W = 600;
      let y = 70, col = 0, rowH = 0;
      for (const it of items) {
        const full = it.size >= 1.25, w = full ? 440 : 262;
        if (full && col) { y += rowH + 46; col = 0; rowH = 0; }
        const x = full ? (W - w) / 2 : col ? 318 : 20;
        body += place(B, it.id, x, y, w, Gs, k++);
        rowH = Math.max(rowH, w * ASPECT);
        if (full || col) { y += rowH + 46; col = 0; rowH = 0; } else col = 1;
      }
      if (col) y += rowH + 46;
      H = y + 10;
      floorY = 60;
    }
    let s = backdrop(spec.bg || 'plant', W, H, floorY);
    s += services(spec.svc, W, portrait ? 14 : spec.svcY || 26);
    if (spec.decor && !portrait) s += spec.decor(B, Gs, W, H, floorY, cell);
    s += body;
    if (spec.cp) s += portrait ? callPoint(spec.cp[0], W - 70, 16) : callPoint(spec.cp[0], spec.cp[1], spec.cp[2]);
    return { svg: svgOf(W, H, s), w: W, h: H, G: Gs };
  }
  const svgOf = (W, H, s) => `<svg class="site" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">${OS.Kit.defs()}${s}</svg>`;

  // A fire alarm manual call point on the wall, for its zone: tap to lift the cover, tap again to operate it.
  const callPoint = (zone, x, y) => `<g class="st-kit" data-act="callpoint:${zone}" role="button" aria-label="Fire alarm call point, zone ${zone}"><rect x="${x}" y="${y}" width="44" height="44" rx="4" fill="#d32f2f" stroke="#7a1414" stroke-width="2"/><rect x="${x + 8}" y="${y + 8}" width="28" height="28" rx="2" fill="#f4f4ef"/><path d="M${x + 12} ${y + 30}l8-14 4 6 8-10" stroke="#d32f2f" stroke-width="2.5" fill="none"/>${T(x + 22, y + 58, 'FIRE ' + zone, 'st-cap c')}</g>`;
  ST.callPoint = callPoint;
  // Server racks with their blinking lights, behind the comms room's coolers.
  const racks = (B, Gs, W) => {
    let s = '';
    for (let i = 0; i < 9; i++) {
      const x = 30 + i * 108;
      s += `<rect x="${x}" y="40" width="84" height="230" rx="4" fill="#1d2226" stroke="#0c0f11" stroke-width="2"/>`;
      for (let j = 0; j < 14; j++) s += `<rect x="${x + 8}" y="${50 + j * 15}" width="68" height="11" rx="1.5" fill="#2b3237"/><circle cx="${x + 66}" cy="${55.5 + j * 15}" r="2.2" class="st-led ${(i * 7 + j * 3) % 4 === 0 ? 'b' : (i + j) % 3 === 0 ? 'a' : ''}" style="animation-delay:${((i * 13 + j * 7) % 17) / 10}s"/>`;
    }
    return s;
  };
  // The hot water calorifier: a big lagged vessel with a dial thermometer near the top.
  const calorifier = (B, Gs) => {
    Gs.calT = () => `rotate(${(-120 + clamp(B.dhw.Tt / 90, 0, 1) * 240).toFixed(1)} 150 120)`;
    Gs.calTx = () => f0(B.dhw.Tt) + ' °C';
    return `<g class="st-kit" data-eq="DHW" role="button" aria-label="Calorifier"><rect x="70" y="60" width="160" height="330" rx="70" fill="#c9ced2" stroke="#7d8489" stroke-width="3"/>${[120, 200, 280, 340].map((y) => `<path d="M72 ${y}h156" stroke="#aab0b4" stroke-width="3"/>`).join('')}` +
      `<circle cx="150" cy="120" r="30" fill="#fbfbf7" stroke="#555" stroke-width="3"/><path d="M150 120v-22" stroke="#c62828" stroke-width="3" stroke-linecap="round" data-tr="calT"/><circle cx="150" cy="120" r="4" fill="#333"/>${T(150, 166, '', 'st-pl c', 'data-t="calTx"')}` +
      `<rect x="112" y="398" width="76" height="20" rx="3" class="st-plate"/>${T(150, 412, 'CALORIFIER', 'st-pl c')}</g>`;
  };

  const SPECS = {
    energy: { bg: 'plant', svc: 'lthw', cp: ['B3', 940, 120], rows: [{ y: 96, h: 130, ids: ['NET:OS-01', 'PU-01', 'HM-01', 'DPT-01', 'TT-LTHW', 'GSV-01'] }, { y: 280, h: 200, ids: [['B-01', 1.3], ['B-02', 1.3], 'P1A', 'P1B', 'P2A', 'P2B', 'LTHW'] }] },
    chw: { bg: 'roof', svc: 'chw', svcY: 250, floorY: 300, rows: [{ y: 60, h: 220, ids: [['CH-01', 1.3], ['CH-02', 1.3]] }, { y: 330, h: 150, ids: ['P3A', 'P3B', 'HM-02'] }] },
    ahu: { bg: 'roof', floorY: 380, rows: [{ y: 30, h: 330, ids: [['AHU-01', 1.6]] }, { y: 410, h: 120, ids: ['OAT-01', 'NET:OS-03'] }] },
    dhw: { bg: 'plant', svc: 'dhw', svcY: 20, pad: [270, 30], decor: calorifier, rows: [{ y: 90, h: 130, ids: ['DHW.TT', 'DHW.PV', 'DHW.BV'] }, { y: 280, h: 150, ids: ['P4', 'P5A', 'P5B', 'P6'] }] },
    water: { bg: 'plant', svc: 'water', rows: [{ y: 70, h: 260, ids: [['CWST', 1.3], 'WM-01', 'WTR'] }, { y: 330, h: 150, ids: ['BP-1', 'BP-2'] }] },
    sump: { bg: 'plant', rows: [{ y: 50, h: 400, ids: [['SUMP', 1.4]] }] },
    lv: { bg: 'plant', svc: 'elec', cp: ['B2', 940, 420], rows: [{ y: 60, h: 300, ids: [['LV', 1.35], ['GEN-01', 1.35]] }, { y: 380, h: 110, ids: ['NET:OS-02'] }] },
    comms: { bg: 'comms', decor: racks, rows: [{ y: 150, h: 320, ids: [['AC-1', 1.1], ['AC-2', 1.1]] }, { y: 330, h: 120, ids: ['TT-COMMS'] }] },
    change: { bg: 'plant', svc: 'air', cp: ['B1', 930, 120], rows: [{ y: 90, h: 150, ids: ['AHU-02', 'TT-PIPE'] }, { y: 290, h: 160, ids: ['TH-1', 'TH-2', 'TH-3'] }] },
    bins: { bg: 'plant', svc: 'air', rows: [{ y: 80, h: 360, ids: [['BIN-DOOR', 1.2], 'EF-BIN'] }] },
    dry: { bg: 'plant', rows: [{ y: 60, h: 380, ids: [['DRY', 1.4]] }] },
    fire: { bg: 'reception', pad: [30, 110], cp: ['G', 920, 150], decor: () => `<rect x="900" y="300" width="80" height="200" rx="3" fill="#8a6f4b" stroke="#5a472e" stroke-width="3"/><circle cx="964" cy="404" r="5" fill="#ccc"/>${T(940, 290, 'EXIT', 'st-warn c')}`, rows: [{ y: 50, h: 220, ids: [['FIRE', 1.1], ['KIT', 1.1], 'NET:OS-04'] }, { y: 330, h: 140, ids: ['KEF', 'KSF', 'KGV'] }] },
  };
  // A floor's riser cupboard: its panel and the meters and valves on the risers.
  const core = (n) => ({ bg: 'riser', svc: 'air', svcY: 8, pad: [90, 170], cp: ['L' + n, 26, 120], rows: [{ y: 80, h: 200, ids: [['FCP-' + n, 1.1], 'LTG-' + n, 'LEAK-' + n, 'EM-' + n] }, { y: 330, h: 140, ids: ['WV-' + n, 'HMF-' + n, 'FD-' + n] }], decor: riserPipes });
  function riserPipes(B, Gs, W, H, fy, cell) { const P = (x, col) => `<rect x="${x}" y="0" width="22" height="${H}" fill="${col}"/><rect x="${x + 4}" y="0" width="5" height="${H}" fill="rgba(255,255,255,.2)"/>`; return P(W - 150, '#b9442f') + P(W - 118, '#7d2f24') + P(W - 82, '#2f6fae') + P(W - 50, '#24527f'); }

  /* ---------- The lift motor room ---------- */
  function lifts(B, portrait) {
    const Gs = {}, L = B.lifts, W = portrait ? 600 : 1000, per = portrait ? 2 : 3, cw = portrait ? 270 : 300;
    const rows = Math.ceil(L.cars.length / per), H = 90 + rows * 230;
    let s = backdrop('plant', W, H, 60) + services('elec', W, 14);
    L.cars.forEach((c, i) => {
      const x = (portrait ? 20 : 40) + (i % per) * (cw + (portrait ? 20 : 20)), y = 70 + Math.floor(i / per) * 230;
      const k = 'L' + i;
      Gs[k + 'sp'] = () => (c.state === 'IN SERVICE' && Math.abs(c.pos - c.target) > 0.02 ? 'on' : '');
      Gs[k + 'ok'] = () => (c.state === 'IN SERVICE' ? 'on' : '');
      Gs[k + 'ft'] = () => (c.state === 'OUT OF SERVICE' ? 'on blink' : c.state === 'NO POWER' ? 'on' : '');
      Gs[k + 'st'] = () => (c.state === 'IN SERVICE' ? 'FLOOR ' + Math.round(c.pos - 3) : c.state);
      s += `<g class="st-kit" data-eq="LIFTS" role="button" aria-label="${c.id}"><rect x="${x}" y="${y}" width="${cw}" height="200" rx="6" fill="rgba(0,0,0,.18)"/>` +
        `<rect x="${x + 14}" y="${y + 14}" width="96" height="170" rx="4" fill="#c4cac3" stroke="#7d847c" stroke-width="2"/>${T(x + 62, y + 36, c.id.toUpperCase(), 'st-np c')}` +
        `<circle cx="${x + 44}" cy="${y + 64}" r="7" class="klamp g" data-c="${k}ok"/><circle cx="${x + 80}" cy="${y + 64}" r="7" class="klamp r" data-c="${k}ft"/>` +
        `<rect x="${x + 22}" y="${y + 86}" width="80" height="26" rx="3" fill="#0d1a13"/>${T(x + 62, y + 104, '', 'k-lcd c', `style="font-size:12px" data-t="${k}st"`)}` +
        `<rect x="${x + 128}" y="${y + 110}" width="90" height="64" rx="8" fill="url(#kBlue)" stroke="#1f3d63" stroke-width="2"/>${T(x + 173, y + 147, 'MOTOR', 'k-s c lt')}` +
        `<circle cx="${x + 250}" cy="${y + 120}" r="36" fill="#59636a" stroke="#2b3134" stroke-width="3"/><g class="kspin" data-c="${k}sp" style="transform-origin:${x + 250}px ${y + 120}px">${Array.from({ length: 5 }, (_, j) => `<path d="M${x + 250} ${y + 120}l${(30 * Math.cos((j * 72 * Math.PI) / 180)).toFixed(1)} ${(30 * Math.sin((j * 72 * Math.PI) / 180)).toFixed(1)}" stroke="#aeb5b9" stroke-width="5"/>`).join('')}</g>` +
        `<path d="M${x + 222} ${y + 120}V${y + 200}M${x + 278} ${y + 120}V${y + 200}" stroke="#2b2b2b" stroke-width="3"/></g>`;
    });
    return { svg: svgOf(W, H, s), w: W, h: H, G: Gs };
  }

  /* ---------- An office wing ---------- */
  // Five bays under their FCUs: the ceiling with its lights, grille and access hatch, the window, the desks and
  // the people at them, the room sensor on the column, and your own thermometer.
  function wing(B, cell, portrait) {
    const f = B.floor(cell.floor), zs = cell.focus === 'n' ? f.north : f.south, Gs = {};
    const BW = 200, BH = 600, per = portrait ? 3 : 5, W = per * BW, rows = Math.ceil(zs.length / per), H = rows * BH;
    const sim = B.sim;
    Gs.sky = () => { const hr = sim.hour, d = hr > 7 && hr < 18 ? 1 : hr > 6 && hr < 20 ? 0.5 : 0; return d >= 1 ? '#9fcbe8' : d > 0 ? '#e9a96a' : '#1a2440'; };
    let s = `<defs><linearGradient id="wFloor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6d6a64"/><stop offset="1" stop-color="#55524d"/></linearGradient></defs>`;
    zs.forEach((z, i) => {
      const x = (i % per) * BW, y = Math.floor(i / per) * BH, k = 'z' + i;
      const heat = () => z.fanAct > 0 && z.Qh > 0.05, cool = () => z.fanAct > 0 && z.Qc > 0.05;
      Gs[k + 'lt'] = () => (0.15 + 0.85 * clamp(z.light, 0, 1)).toFixed(2);
      Gs[k + 'air'] = () => (z.fanAct > 0 ? '1' : '');
      Gs[k + 'ac'] = () => (heat() ? '#ff8a4c' : cool() ? '#6cc4ff' : '#e8eef0');
      Gs[k + 'as'] = () => ['', 'slow', '', 'fast'][z.fanAct | 0] || '';
      Gs[k + 'wo'] = () => (z.window ? '1' : '');
      Gs[k + 'wc'] = () => (z.window ? '' : '1');
      Gs[k + 'th'] = () => f1(z.T) + ' °C';
      Gs[k + 'thc'] = () => (z.T > 25 ? '#ff6a4c' : z.T < 19 ? '#5fb8ff' : '#f0f0ea');
      Gs[k + 'hz'] = () => clamp((z.co2 - 1000) / 1600, 0, 0.35).toFixed(2);
      const feel = () => (z.T > 25 ? 'hot' : z.T < 19 ? 'cold' : '');
      // Ceiling: tiles, the light, the supply grille and the FCU's access hatch.
      s += `<rect x="${x}" y="${y}" width="${BW}" height="74" fill="#d9dcd8"/>${[0, 1, 2, 3].map((j) => `<path d="M${x + j * 50} ${y}v74" stroke="#c3c7c2"/>`).join('')}<path d="M${x} ${y + 37}h${BW}" stroke="#c3c7c2"/>`;
      s += `<rect x="${x + 16}" y="${y + 10}" width="60" height="20" rx="2" fill="#fffbe6" data-op="${k}lt"/>`;
      s += `<rect x="${x + 96}" y="${y + 12}" width="86" height="12" rx="2" fill="#5b6066"/>${Array.from({ length: 8 }, (_, j) => `<path d="M${x + 102 + j * 10} ${y + 14}v8" stroke="#2c3034" stroke-width="2"/>`).join('')}`;
      s += `<g data-show="${k}air"><g class="st-air" data-c="${k}as">${[0, 1, 2].map((j) => `<path d="M${x + 110 + j * 28} ${y + 30}l6 8 6-8" stroke="#e8eef0" stroke-width="2.5" fill="none" data-fill="none" style="animation-delay:${j * 0.25}s"/>`).join('')}</g><rect x="${x + 96}" y="${y + 26}" width="86" height="30" fill="transparent"/></g>`;
      s += `<path d="M${x + 110} ${y + 30}" />`;
      // The FCU's access hatch: tap to go up into the ceiling.
      s += `<g class="st-kit" data-eq="${z.id}" role="button" aria-label="${z.id}"><rect x="${x + 22}" y="${y + 40}" width="56" height="28" rx="2" fill="#e6e9e5" stroke="#8d938d" stroke-width="2" stroke-dasharray="5 3"/>${T(x + 50, y + 59, z.id.split('-').pop(), 'st-pl c')}</g>`;
      // Back wall and the window.
      s += `<rect x="${x}" y="${y + 74}" width="${BW}" height="290" fill="#e9e5dc"/><rect x="${x + 28}" y="${y + 104}" width="144" height="180" rx="3" fill="#6f7a80"/>`;
      s += `<rect x="${x + 34}" y="${y + 110}" width="132" height="168" fill="#9fcbe8" data-fill="sky"/>`;
      s += `<g data-show="${k}wc"><rect x="${x + 34}" y="${y + 110}" width="132" height="168" fill="rgba(255,255,255,.12)"/><path d="M${x + 100} ${y + 110}v168" stroke="#6f7a80" stroke-width="5"/></g>`;
      s += `<g data-show="${k}wo"><path d="M${x + 100} ${y + 110}l60 12v144l-60 12z" fill="rgba(220,235,245,.55)" stroke="#5c676d" stroke-width="3"/><path d="M${x + 100} ${y + 110}v168" stroke="#6f7a80" stroke-width="5"/>${T(x + 66, y + 300, 'OPEN', 'st-warn c')}</g>`;
      // The column with the room sensor and its knob.
      if (i % per === 0) s += `<rect x="${x}" y="${y + 74}" width="10" height="290" fill="#d4cfc4"/>`;
      s += `<g class="st-kit" data-eq="${z.id}" role="button" aria-label="${z.id} room sensor"><rect x="${x + 174}" y="${y + 200}" width="22" height="34" rx="4" fill="#fbfbf7" stroke="#999"/><circle cx="${x + 185}" cy="${y + 222}" r="6" fill="#ddd" stroke="#888"/></g>`;
      // Floor, desks and people.
      s += `<rect x="${x}" y="${y + 364}" width="${BW}" height="236" fill="url(#wFloor)"/>`;
      s += `<rect x="${x + 18}" y="${y + 430}" width="164" height="12" rx="2" fill="#c8a777"/><path d="M${x + 26} ${y + 442}v44M${x + 174} ${y + 442}v44" stroke="#8a6f4b" stroke-width="5"/><rect x="${x + 40}" y="${y + 404}" width="40" height="26" rx="2" fill="#2b3134"/><rect x="${x + 116}" y="${y + 404}" width="40" height="26" rx="2" fill="#2b3134"/>`;
      for (let p = 0; p < 4; p++) {
        const px = x + 40 + p * 40, py = y + 470;
        Gs[k + 'p' + p] = () => (p < Math.round(z.people / Math.max(1, z.peak / 4)) && z.people > 0.4 ? '1' : '');
        Gs[k + 'pc' + p] = () => ({ hot: '#e0674c', cold: '#5f9fd6' }[feel()] || '#8a9aa6');
        s += `<g data-show="${k}p${p}"><circle cx="${px}" cy="${py - 26}" r="10" fill="#e2b48f"/><path d="M${px - 14} ${py + 20}q0-34 14-34t14 34z" fill="#8a9aa6" data-fill="${k}pc${p}"/></g>`;
      }
      s += `<rect x="${x}" y="${y + 74}" width="${BW}" height="526" fill="#8c8270" data-op="${k}hz" style="pointer-events:none"/>`;
      // Your thermometer, held up in the bay.
      s += `<rect x="${x + 58}" y="${y + 530}" width="84" height="44" rx="8" fill="#f0b323" stroke="#7a5a10"/><rect x="${x + 64}" y="${y + 538}" width="72" height="22" rx="3" fill="#0d1a13"/>${T(x + 100, y + 554, '', 'k-lcd c', `style="font-size:14px" data-t="${k}th" data-fill="${k}thc"`)}${T(x + 100, y + 586, 'your thermometer', 'st-cap c')}`;
    });
    for (let i = zs.length; i < rows * per; i++) {
      const x = (i % per) * BW, y = Math.floor(i / per) * BH;
      s += `<rect x="${x}" y="${y}" width="${BW}" height="74" fill="#d9dcd8"/><rect x="${x}" y="${y + 74}" width="${BW}" height="290" fill="#e9e5dc"/><rect x="${x}" y="${y + 364}" width="${BW}" height="236" fill="url(#wFloor)"/>`;
      s += `<g class="st-kit" data-act="go:L${cell.floor}-c" role="button" aria-label="To the core"><rect x="${x + 50}" y="${y + 150}" width="100" height="214" rx="3" fill="#8a6f4b" stroke="#5a472e" stroke-width="3"/><circle cx="${x + 136}" cy="${y + 262}" r="5" fill="#ccc"/><rect x="${x + 62}" y="${y + 120}" width="76" height="22" rx="3" class="st-plate"/>${T(x + 100, y + 135, 'TO THE CORE', 'st-pl c')}</g>`;
    }
    return { svg: `<svg class="site" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">${OS.Kit.defs()}${s}</svg>`, w: W, h: H, G: Gs };
  }

  /* ---------- What you notice ---------- */
  // A few lines about what you would see, hear or feel standing here, not what the BMS says.
  function notes(B, cell) {
    const out = [], K = OS.Kit;
    if (cell.view === 'wing') {
      const f = B.floor(cell.floor), zs = cell.focus === 'n' ? f.north : f.south;
      const hot = zs.filter((z) => z.T > 25), cold = zs.filter((z) => z.T < 19), open = zs.filter((z) => z.window), stuffy = zs.filter((z) => z.co2 > 1400);
      if (hot.length) out.push(`People around ${hot.map((z) => z.id.split('-').pop()).join(', ')} are fanning themselves: it is warm there.`);
      if (cold.length) out.push(`People around ${cold.map((z) => z.id.split('-').pop()).join(', ')} have their coats on.`);
      if (open.length) out.push(`A window is open at ${open.map((z) => z.id.split('-').pop()).join(', ')}.`);
      if (stuffy.length) out.push(`It feels stuffy around ${stuffy.map((z) => z.id.split('-').pop()).join(', ')}.`);
      const quiet = zs.filter((z) => !z.fanAct);
      if (quiet.length === zs.length) out.push('No air from any grille: the FCUs are off.');
      else if (quiet.length) out.push(`No air from the grille at ${quiet.map((z) => z.id.split('-').pop()).join(', ')}.`);
      return out;
    }
    const here = Object.values(B.eq).filter((e) => e.loc === cell.id && K.physical(e) && e.type !== 'netnode');
    for (const e of here) {
      if (K.tripped && K.tripped(e)) out.push(`${e.id}: its fault lamp is lit.`);
      else if (e.iso) out.push(`${e.id} is switched off at its isolator.`);
      else if (e.hoa && e.hoa !== 'AUTO') out.push(`${e.id}'s switch is in ${e.hoa}.`);
    }
    if (cell.view === 'comms') out.push(`By your thermometer it is ${f1(B.comms.T)} °C in here.`);
    if (cell.view === 'energy') { const lit = ['B-01', 'B-02'].filter((id) => B.eq[id] && B.eq[id].fire > 0.02); if (lit.length) out.push(`You can hear ${lit.join(' and ')} firing.`); }
    if (cell.view === 'fire' && B.fire.active) out.push(B.fire.silenced ? 'The fire alarm panel is in alarm, sounders silenced.' : 'The sounders are going: the fire alarm is on.');
    return out.slice(0, 6);
  }

  ST.has = (view) => view === 'wing' || view === 'core' || view === 'lifts' || !!SPECS[view];
  ST.render = (B, cell, portrait) => {
    if (cell.view === 'wing') return wing(B, cell, portrait);
    if (cell.view === 'lifts') return lifts(B, portrait);
    if (cell.view === 'core') return compose(B, cell, core(cell.floor), portrait);
    return compose(B, cell, SPECS[cell.view], portrait);
  };
  ST.notes = notes;
})(typeof window !== 'undefined' ? window : globalThis);
