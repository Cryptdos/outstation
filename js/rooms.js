/* Outstation — the places you stand in: plant rooms, offices, cores, the roof. Each is a box in metres with its kit
   placed in it and joined up by pipe, duct, tray and cable, drawn from where you stand: in the doorway, or close up in
   front of one piece of kit. No DOM here. */
(function (G) {
  const OS = G.OS, P = OS.Persp, PR = OS.Props;
  const RM = (OS.Rooms = { places: {} });
  const place = (id, def) => (RM.places[id] = def);

  /* ---------- Building blocks shared by the rooms ---------- */
  const pipe = (R, svc, pts, r, o) => P.pipe(R, pts, Object.assign({ svc, r: r || 0.05 }, o));
  const r1 = (v) => Math.round(v * 10) / 10;
  const { T, rect, lamp, louvres, plate } = PR.h;
  const kit = (R, id, fn, it) => { const eq = R.B.eq[id]; if (!eq) return null; const b = fn(R, eq, it); if (b) { R.reg(id, b); (R.body || (R.body = {}))[id] = b; } return b; };

  /* ---------- B3: the energy centre ---------- */
  place('b3-energy', {
    room: { w: 10.5, d: 7, h: 3.8 }, cam: { back: 0.76, eye: 1.65 },
    style: { wall: '#c3c7bd', floor: '#6c776d', ceil: '#3a3f3b', lights: [[2.6, 1.4], [5.25, 1.4], [7.9, 1.4], [2.6, 3.9], [5.25, 3.9], [7.9, 3.9]], beams: [2.6], walkway: [1.7, 8.9], walkZ: 3.4 },
    title: 'Energy centre',
    build(R) {
      // The cable tray along the back wall; the outstation feeds up into it.
      P.tray(R, 0.4, 10.2, 3.45, 0.22, { w: 0.3 });
      PR.sign(R, { x: 4.1, y: 2.25, w: 0.95, h: 0.26, col: 'white', lines: ['PLANT ROOM B3', 'ENERGY CENTRE'] });
      PR.sign(R, { x: 7.05, y: 2.15, w: 0.62, h: 0.22, col: 'blue', lines: ['EAR DEFENDERS', 'MUST BE WORN'] });
      // Boilers against the back wall, flues straight up through the slab.
      const b1 = kit(R, 'B-01', PR.boiler, { x: 0.75, z: 0.25 }), b2 = kit(R, 'B-02', PR.boiler, { x: 2.55, z: 0.25 });
      // Gas: in through the left wall, through the isolating valve and solenoid, then down to each boiler.
      pipe(R, 'gas', [[0, 2.2, 0.95], [3.55, 2.2, 0.95]], 0.035);
      for (const b of [b1, b2]) if (b) pipe(R, 'gas', [[b.x0 + 0.68, 2.2, 0.95], [b.x0 + 0.68, b.y1, 0.95]], 0.03);
      kit(R, 'GSV-01', PR.lever, { x: 0.3, y: 2.2, z: 0.95, gas: true });
      // Primary flow up from each boiler and along the back at high level into the low loss header.
      const llh = { x: 5.55, z: 0.45, r: 0.17, y0: 0.45, y1: 2.6 };
      for (const b of [b1, b2]) if (b) {
        pipe(R, 'lthwF', [[b.x1 - 0.18, b.y1, b.z0 + 0.12], [b.x1 - 0.18, 3.1, b.z0 + 0.12], [b.x1 - 0.18, 3.1, 0.37]], 0.055);
        pipe(R, 'lthwR', [[b.x0 + 0.18, b.y1, b.z0 + 0.12], [b.x0 + 0.18, 2.75, b.z0 + 0.12], [b.x0 + 0.18, 2.75, 0.62]], 0.055);
      }
      pipe(R, 'lthwF', [[1.47, 3.1, 0.37], [llh.x, 3.1, 0.37], [llh.x, llh.y1, 0.45]], 0.065);
      PR.vessel(R, Object.assign({ legs: true, col: '#c9ced1', label: 'LOW LOSS HEADER', bands: [[2.3, '#c0392b', 0.07], [0.8, '#2e6fb7', 0.07]] }, llh));
      // Primary pumps out in the room: from the bottom of the header along the floor, back up to the boilers.
      const p1a = kit(R, 'P1A', PR.pump, { x: 1.6, z: 2.5 }), p1b = kit(R, 'P1B', PR.pump, { x: 3.3, z: 2.5 });
      const zr = 2.68;
      pipe(R, 'lthwR', [[llh.x, llh.y0, llh.z], [llh.x, 0.25, llh.z], [llh.x, 0.25, 1.6], [1.35, 0.25, 1.6], [1.35, 0.25, zr], [p1a ? p1a.suc[0] : 1.6, 0.25, zr]], 0.06);
      for (const p of [p1a, p1b]) if (p) pipe(R, 'lthwR', [[p.suc[0] - 0.15, 0.25, zr], [p.suc[0] - 0.15, p.suc[1], zr], p.suc], 0.05);
      if (p1b) pipe(R, 'lthwR', [[3.0, 0.25, 1.6], [3.0, 0.25, zr], [p1b.suc[0] - 0.15, 0.25, zr]], 0.06);
      for (const p of [p1a, p1b]) if (p) pipe(R, 'lthwR', [p.dis, [p.dis[0], 2.75, p.dis[2]], [p.dis[0], 2.75, 0.62]], 0.055);
      pipe(R, 'lthwR', [[0.93, 2.75, 0.62], [p1b ? p1b.dis[0] : 3.6, 2.75, 0.62]], 0.06);
      // Secondary pumps: off the top of the header, along the floor to them, then up and away through the right wall.
      const p2a = kit(R, 'P2A', PR.pump, { x: 6.45, z: 2.5 }), p2b = kit(R, 'P2B', PR.pump, { x: 8.15, z: 2.5 });
      pipe(R, 'lthwF', [[llh.x + llh.r, 2.3, llh.z], [6.1, 2.3, llh.z], [6.1, 0.25, llh.z], [6.1, 0.25, zr], [p2b ? p2b.suc[0] - 0.15 : 8, 0.25, zr]], 0.06);
      for (const p of [p2a, p2b]) if (p) { pipe(R, 'lthwF', [[p.suc[0] - 0.15, 0.25, zr], [p.suc[0] - 0.15, p.suc[1], zr], p.suc], 0.05); pipe(R, 'lthwF', [p.dis, [p.dis[0], 2.5, p.dis[2]]], 0.055); }
      pipe(R, 'lthwF', [[p2a ? p2a.dis[0] : 6.7, 2.5, zr], [10.5, 2.5, zr]], 0.07);
      // Secondary return: in through the right wall at high level, down into the bottom of the header.
      pipe(R, 'lthwR', [[10.5, 2.9, 1.25], [5.95, 2.9, 1.25], [5.95, 0.8, 1.25], [5.95, 0.8, llh.z], [llh.x + llh.r, 0.8, llh.z]], 0.07);
      // Across flow and return near the wall: the bypass valve, the flow sensor, the pressure transmitter.
      kit(R, 'LTHW', PR.actuated, { x: 9.75, y: 2.5, z: zr });
      kit(R, 'TT-LTHW', PR.sensor, { x: 9.2, y: 2.58, z: zr, cable: 3.4 });
      kit(R, 'DPT-01', PR.dpt, { x: 8.3, y: 1.3, z: 0.02, taps: [[8.0, 2.5, zr], [8.6, 2.9, 1.25]] });
      kit(R, 'HM-01', PR.meter, { x: 7.65, y: 1.45, z: 0.02 });
      // The outstation on the wall and the room's schematic.
      kit(R, 'NET:OS-01', PR.panel, { x: 6.55, y: 1.0, z: 0.0, tray: 3.45 });
      PR.schematic(R, { x: 3.95, title: 'LTHW PLANT SCHEMATIC' });
      // The pressurisation unit, its expansion vessel and the cold feed, in the right-hand corner.
      kit(R, 'PU-01', PR.pressunit, { x: 8.95, z: 0.1 });
      PR.vessel(R, { x: 10.05, z: 0.4, r: 0.24, y0: 0.05, y1: 1.1, col: '#b8312a', act: 'kit:PU-01', bands: [[0.92, '#d64a3d', 0.04]] });
      R.reg('PU-01', { x0: 9.8, x1: 10.3, y0: 0, y1: 1.1, z0: 0.16, z1: 0.64 });
      pipe(R, 'cws', [[10.05, 1.1, 0.4], [10.05, 1.3, 0.4], [9.6, 1.3, 0.4], [9.6, 0.95, 0.4]], 0.02);
      // Ways out: back to the stairs, and next door to the sump room.
      PR.door(R, { wall: 'left', z: 1.05, w: 0.95, sign: 'EXIT', act: 'exit' });
      PR.callpoint(R, { wall: 'left', z: 2.12, zone: 'B3' });
      PR.extinguisher(R, { x: 0.28, z: 2.35 });
      PR.door(R, { wall: 'right', z: 1.45, w: 0.95, sign: 'SUMP', act: 'go:b3-sump' });
    },
  });


  /* ---------- Shared bits ---------- */
  const LIGHTS = (w, d, n = 3, rows = [1.4, 3.6]) => rows.flatMap((z) => Array.from({ length: n }, (_, i) => [((i + 0.5) * w) / n, z]));
  const PLANT = (w, d, h, o = {}) => Object.assign({ wall: '#c3c7bd', floor: '#6c776d', ceil: '#3a3f3b', lights: LIGHTS(w, d, Math.max(2, Math.round(w / 3.4))), beams: [] }, o);
  const doors = (R, l, r) => { if (l) PR.door(R, Object.assign({ wall: 'left', z: 1.0, w: 0.95 }, l)); if (r) PR.door(R, Object.assign({ wall: 'right', z: 1.0, w: 0.95 }, r)); };

  /* ---------- B3: sump room and hot water ---------- */
  place('b3-sump', {
    room: { w: 6.5, d: 5, h: 3.4 }, cam: { back: 0.78 }, style: PLANT(6.5, 5, 3.4), title: 'Sump room',
    build(R) {
      P.tray(R, 0.3, 6.2, 3.05, 0.2);
      kit(R, 'SUMP', PR.sump, { x: 2.0, z: 1.1 });
      pipe(R, 'drain', [[2.45, 2.6, 0.2], [6.5, 2.6, 0.2]], 0.05);
      pipe(R, 'drain', [[3.15, 2.6, 0.2], [3.15, 2.6, 0.2]], 0.05);
      PR.sign(R, { x: 0.4, y: 2.1, w: 0.9, h: 0.24, col: 'white', lines: ['PLANT ROOM B3', 'SUMP'] });
      PR.sign(R, { x: 4.9, y: 2.05, w: 0.7, h: 0.22, col: 'yellow', lines: ['DEEP PIT', 'KEEP COVER ON'] });
      PR.extinguisher(R, { x: 6.2, z: 2.3 });
      doors(R, { sign: 'ENERGY CTR', act: 'go:b3-energy' }, { sign: 'HOT WATER', act: 'go:b3-dhw' });
    },
    temp: () => 19,
  });
  place('b3-dhw', {
    room: { w: 8.5, d: 6, h: 3.6 }, cam: { back: 0.78 }, style: PLANT(8.5, 6, 3.6), title: 'Hot water plant',
    build(R) {
      const B = R.B;
      P.tray(R, 0.3, 8.2, 3.3, 0.2);
      // The calorifier: a big lagged vessel, its thermometer, the primary coil fed from the boilers.
      const cal = { x: 2.2, z: 1.0, r: 0.62, y0: 0.15, y1: 2.6 };
      PR.vessel(R, Object.assign({ col: '#c9ced2', act: 'kit:DHW', label: 'CALORIFIER', bands: [[2.3, '#e07b2a', 0.06], [0.5, '#9b59b6', 0.06]] }, cal));
      R.reg('DHW', { x0: 1.5, x1: 2.9, y0: 0, y1: 2.6, z0: 0.4, z1: 1.62 });
      kit(R, 'DHW.TT', PR.sensor, { x: 2.2, y: 2.0, z: 1.66, stem: 0.03, cable: 3.3 });
      pipe(R, 'lthwF', [[0, 2.9, 0.5], [1.3, 2.9, 0.5], [1.3, 1.5, 0.5], [1.6, 1.5, 0.7]], 0.045);
      pipe(R, 'lthwR', [[1.6, 0.8, 0.7], [1.0, 0.8, 0.7], [1.0, 0.4, 1.6], [0.6, 0.4, 1.6]], 0.045);
      kit(R, 'DHW.PV', PR.actuated, { x: 1.3, y: 2.25, z: 0.5 });
      kit(R, 'P4', PR.pump, { x: 0.55, z: 2.0, len: 0.7 });
      // Hot water away to the building; the return back through the secondary pumps.
      pipe(R, 'dhwF', [[2.2, 2.6, 1.0], [2.2, 3.05, 1.0], [8.5, 3.05, 1.0]], 0.045);
      const p5a = kit(R, 'P5A', PR.pump, { x: 4.4, z: 2.0, len: 0.75 }), p5b = kit(R, 'P5B', PR.pump, { x: 5.8, z: 2.0, len: 0.75 });
      pipe(R, 'dhwR', [[8.5, 2.7, 1.5], [7.4, 2.7, 1.5], [7.4, 0.3, 1.5], [7.4, 0.3, 2.18], [5.55, 0.3, 2.18]], 0.04);
      for (const pp of [p5a, p5b]) if (pp) { pipe(R, 'dhwR', [[pp.suc[0] - 0.15, 0.3, 2.18], [pp.suc[0] - 0.15, pp.suc[1], 2.18], pp.suc], 0.035); pipe(R, 'dhwR', [pp.dis, [pp.dis[0], 2.4, pp.dis[2]], [pp.dis[0], 2.4, 1.2]], 0.035); }
      pipe(R, 'dhwR', [[4.2, 0.3, 2.18], [4.2, 0.3, 1.0], [2.84, 0.3, 1.0]], 0.04);
      pipe(R, 'dhwR', [[p5a ? p5a.dis[0] : 4.6, 2.4, 1.2], [p5b ? p5b.dis[0] + 0.02 : 6, 2.4, 1.2]], 0.04);
      kit(R, 'DHW.BV', PR.actuated, { x: 7.4, y: 1.3, z: 1.5 });
      kit(R, 'P6', PR.pump, { x: 3.1, z: 0.3, len: 0.6 });
      PR.sign(R, { x: 4.1, y: 2.0, w: 0.9, h: 0.24, col: 'white', lines: ['PLANT ROOM B3', 'HOT WATER'] });
      PR.schematic(R, { x: 5.3, title: 'HWS SCHEMATIC' });
      doors(R, { sign: 'SUMP', act: 'go:b3-sump' }, null);
      void B;
    },
    temp: (B) => 22 + (B.dhw ? (B.dhw.Tt - 55) / 10 : 0),
  });

  /* ---------- B2: switchroom, water, bin store ---------- */
  place('b2-lv', {
    room: { w: 10, d: 6.5, h: 3.6 }, cam: { back: 0.77 }, style: PLANT(10, 6.5, 3.6, { floor: '#5f6560' }), title: 'LV switchroom',
    build(R) {
      P.tray(R, 0.2, 9.8, 3.15, 0.25, { w: 0.45, cables: ['#222', '#1a1a1a', '#333', '#2a2a2a', '#7a2d1a', '#1d3d6a', '#222'] });
      P.tray(R, 0.2, 9.8, 2.75, 0.25, { w: 0.45 });
      const lv = kit(R, 'LV', PR.switchboard, { x: 0.6, z: 0.05 });
      // Rubber matting in front of the board.
      if (lv) R.add(R.dist(1.6), P.poly([R.p(lv.x0, 0.005, lv.z1), R.p(lv.x1, 0.005, lv.z1), R.p(lv.x1, 0.005, lv.z1 + 0.9), R.p(lv.x0, 0.005, lv.z1 + 0.9)], 'fill="#1d2022" opacity=".85"'));
      const gen = kit(R, 'GEN-01', PR.genset, { x: 4.6, z: 0.9 });
      if (gen) P.cyl(R, { x: gen.x0 + 0.5, z: gen.z0 + 0.3, r: 0.09, y0: gen.y1, y1: 3.6 }, { col: '#5d5f60', cap: false, bands: [[gen.y1 + 0.5, '#e9e2c8', 0.4]] });
      kit(R, 'NET:OS-02', PR.panel, { x: 8.4, y: 1.0, z: 0.0, tray: 2.75 });
      PR.sign(R, { x: 4.0, y: 2.35, w: 0.55, h: 0.36, col: 'yellow', lines: ['DANGER', '400 VOLTS'] });
      PR.sign(R, { x: 7.0, y: 2.25, w: 0.9, h: 0.24, col: 'white', lines: ['PLANT ROOM B2', 'LV SWITCHROOM'] });
      PR.callpoint(R, { wall: 'right', z: 2.15, zone: 'B2' });
      PR.extinguisher(R, { x: 9.7, z: 2.5, co2: true });
      doors(R, { sign: 'EXIT', act: 'exit' }, { sign: 'WATER', act: 'go:b2-water' });
    },
    temp: () => 23,
  });
  place('b2-water', {
    room: { w: 9, d: 6, h: 3.6 }, cam: { back: 0.78 }, style: PLANT(9, 6, 3.6), title: 'Water plant',
    build(R) {
      P.tray(R, 0.3, 8.7, 3.3, 0.2);
      kit(R, 'CWST', PR.tank, { x: 0.8, z: 0.2 });
      // The incoming main through the wall: stopcock, meter, up into the tank.
      pipe(R, 'mains', [[0, 0.9, 2.5], [0.7, 0.9, 2.5], [3.6, 0.9, 2.5], [3.6, 2.4, 2.5], [3.6, 2.4, 1.0], [3.2, 2.4, 1.0]], 0.035);
      kit(R, 'WTR', PR.stopcock, { x: 0.5, y: 0.9, z: 2.5 });
      kit(R, 'WM-01', PR.meter, { x: 1.2, y: 1.05, z: 2.45, w: 0.2, h: 0.24 });
      const b1 = kit(R, 'BP-1', PR.pump, { x: 5.0, z: 2.2, len: 0.8 }), b2 = kit(R, 'BP-2', PR.pump, { x: 6.6, z: 2.2, len: 0.8 });
      pipe(R, 'cws', [[3.2, 0.4, 1.4], [4.6, 0.4, 1.4], [4.6, 0.4, 2.38], [6.45, 0.4, 2.38]], 0.045);
      for (const b of [b1, b2]) if (b) { pipe(R, 'cws', [[b.suc[0] - 0.15, 0.4, 2.38], b.suc], 0.04); pipe(R, 'cws', [b.dis, [b.dis[0], 2.8, b.dis[2]], [9, 2.8, b.dis[2]]], 0.04); }
      PR.sign(R, { x: 4.2, y: 2.2, w: 0.9, h: 0.24, col: 'white', lines: ['PLANT ROOM B2', 'BOOSTED COLD WATER'] });
      PR.schematic(R, { x: 5.4, title: 'COLD WATER' });
      doors(R, { sign: 'LV ROOM', act: 'go:b2-lv' }, { sign: 'BIN STORE', act: 'go:b2-bins' });
    },
    temp: () => 16,
  });
  place('b2-bins', {
    room: { w: 7, d: 5, h: 3.2 }, cam: { back: 0.78 }, style: PLANT(7, 5, 3.2, { wall: '#b5b9ae', floor: '#5c625a' }), title: 'Bin store',
    build(R) {
      const B = R.B, door = B.eq['BIN-DOOR'];
      // The bin store door to the ramp, its closer and the wedge someone keeps leaving in it.
      if (door) {
        const wedged = !!door.hand.wedge, close = R.lod === 'close' && R.focus === 'BIN-DOOR';
        const db = { x0: 4.6, x1: 5.8, y0: 0, y1: 2.2, z0: 0, z1: 0.05 };
        P.box(R, db, { col: '#5b5f5a', shadow: false, eq: door, hit: close ? null : { act: 'kit:BIN-DOOR' }, art: (A, W, H) => rect(-6, -6, W + 12, H + 6, '#3a3d39') + (wedged ? rect(0, 0, W, H, '#1e2224') + `<path d="M0 0L${W * 0.55} ${H * 0.06}V${H * 0.94}L0 ${H}Z" fill="#8a6f4b" stroke="#5a472e" stroke-width="1"/>` : rect(0, 0, W, H, '#8a6f4b', 'stroke="#5a472e" stroke-width="1"') + rect(W * 0.1, H * 0.5, W * 0.8, 3, '#c9ced1')) + rect(W * 0.1, -4, W * 0.5, 3, '#333') });
        R.reg('BIN-DOOR', { x0: 4.4, x1: 6.0, y0: 0, y1: 2.3, z0: 0, z1: 0.4 });
        const q = R.p(5.5, 0.03, 0.35);
        R.add(R.dist(0.4), wedged ? `<path d="M${r1(q.x - 0.08 * q.s)} ${r1(q.y)}l${r1(0.16 * q.s)} 0l${r1(-0.16 * q.s)} ${r1(-0.05 * q.s)}z" fill="#d6b35a" stroke="#6b5a2a"/>` : '');
        if (close) R.hit([[R.p(4.6, 2.2, 0.1).x, R.p(4.6, 2.2, 0.1).y], [R.p(5.8, 2.2, 0.1).x, R.p(5.8, 2.2, 0.1).y], [R.p(5.8, 0, 0.4).x, R.p(5.8, 0, 0.4).y], [R.p(4.6, 0, 0.4).x, R.p(4.6, 0, 0.4).y]], R.dist(0.4), { act: 'opt:wedge:' + (wedged ? '' : '1'), eq: 'BIN-DOOR', say: wedged ? 'You kick the wedge out and let the door close.' : 'You wedge the door open, like the cleaners do.' });
      }
      kit(R, 'EF-BIN', PR.fan, { x: 1.2, y: 2.75, z: 0.6, len: 0.8, r: 0.25, ctlY: 1.25, duct: [[[2.0, 2.75, 0.6], [6.4, 2.75, 0.6]]] });
      for (let i = 0; i < 4; i++) P.box(R, { x0: 0.6 + i * 0.85, x1: 1.3 + i * 0.85, y0: 0, y1: 1.05, z0: 1.6, z1: 2.3 }, { col: ['#2b6b3a', '#2b2f33', '#2a5c99', '#2b2f33'][i], art: (A, W, H) => rect(0, 0, W, H, ['#2f7a42', '#2f3439', '#2e66a8', '#2f3439'][i], 'rx="2"') + rect(-3, 0, W + 6, 8, '#222', 'rx="2"') });
      PR.sign(R, { x: 1.5, y: 1.9, w: 0.8, h: 0.22, col: 'white', lines: ['BIN STORE', 'KEEP DOOR SHUT'] });
      doors(R, { sign: 'WATER', act: 'go:b2-water' }, null);
    },
    temp: (B) => (B.bins ? 14 : 14),
  });

  /* ---------- B1: comms room, changing room plant, drying room ---------- */
  place('b1-comms', {
    room: { w: 8, d: 6, h: 3.0 }, cam: { back: 0.78 }, style: PLANT(8, 6, 3.0, { wall: '#a9afb4', floor: '#b9bec2', ceil: '#2d3134' }), title: 'Comms room',
    build(R) {
      // The raised floor: grey tiles in a grid.
      const { p } = R;
      let g = '';
      for (let x = 0.6; x < 8; x += 0.6) g += `M${P.pt(p(x, 0.002, 0))}L${P.pt(p(x, 0.002, 6.5))}`;
      for (let z = 0.6; z < 6.5; z += 0.6) g += `M${P.pt(p(0, 0.002, z))}L${P.pt(p(8, 0.002, z))}`;
      R.add(1e8, `<path d="${g}" stroke="#7d8388" stroke-width="1.2" fill="none"/>`);
      PR.racks(R, 2.1, 6, 0.3);
      kit(R, 'AC-1', PR.crac, { x: 0.25, z: 0.3 });
      kit(R, 'AC-2', PR.crac, { x: 6.5, z: 0.3 });
      kit(R, 'TT-COMMS', PR.sensor, { x: 7.6, y: 1.6, z: 0.02, stem: 0.01 });
      PR.sign(R, { x: 3.0, y: 2.3, w: 1.0, h: 0.22, col: 'white', lines: ['COMMS ROOM', 'AUTHORISED ONLY'] });
      doors(R, { sign: 'PLANT', act: 'go:b1-change' }, null);
    },
    temp: (B) => B.comms.T,
  });
  place('b1-change', {
    room: { w: 9, d: 6, h: 3.4 }, cam: { back: 0.78 }, style: PLANT(9, 6, 3.4), title: 'Changing rooms plant',
    build(R) {
      P.tray(R, 0.3, 8.7, 3.05, 0.2);
      kit(R, 'AHU-02', PR.fan, { x: 1.0, y: 2.6, z: 0.7, len: 1.2, r: 0.32, ctlY: 1.3, duct: [[[2.2, 2.6, 0.7], [9, 2.6, 0.7]], [[0, 2.6, 0.7], [1.0, 2.6, 0.7]]] });
      // The pipe along the ramp wall, its trace heating cable and the three circuits' panels.
      pipe(R, 'cws', [[0, 1.0, 1.6], [9, 1.0, 1.6]], 0.04, { lag: true });
      R.add(R.dist(1.64), (() => { let d = ''; for (let x = 0.2; x < 9; x += 0.25) { const a = R.p(x, 0.96, 1.64), b = R.p(x + 0.125, 1.04, 1.64); d += `M${P.pt(a)}L${P.pt(b)}`; } return `<path d="${d}" stroke="#e07b2a" stroke-width="2" fill="none"/>`; })());
      ['TH-1', 'TH-2', 'TH-3'].forEach((id, i) => kit(R, id, PR.trace, { x: 3.4 + i * 1.05, z: 0.02 }));
      kit(R, 'TT-PIPE', PR.sensor, { x: 7.2, y: 1.06, z: 1.6, stem: 0.02, cable: 3.05 });
      PR.sign(R, { x: 0.4, y: 1.9, w: 0.9, h: 0.24, col: 'white', lines: ['PLANT ROOM B1', 'CHANGING ROOMS'] });
      PR.callpoint(R, { wall: 'right', z: 2.2, zone: 'B1' });
      doors(R, { sign: 'CYCLE STORE', act: 'go:b1-cycle' }, { sign: 'COMMS', act: 'go:b1-comms' });
    },
    temp: () => 18,
  });
  place('b1-cycle', {
    room: { w: 8, d: 5.5, h: 3.0 }, cam: { back: 0.78 }, style: PLANT(8, 5.5, 3.0, { wall: '#c9c6bc', floor: '#5f665e' }), title: 'Cycle store and drying room',
    build(R) {
      const B = R.B, dry = B.eq.DRY;
      kit(R, 'DRY', PR.dryroom, { x: 1.0, z: 0.02 });
      // Panel heaters along the wall, warm when the drying room is on.
      for (let i = 0; i < 3; i++) P.box(R, { x0: 2.0 + i * 1.3, x1: 3.0 + i * 1.3, y0: 0.25, y1: 0.85, z0: 0, z1: 0.1 }, { col: '#d8d4cc', shadow: false, art: (A, W, H) => rect(0, 0, W, H, '#e6e2da', 'rx="1"') + Array.from({ length: 9 }, (_, j) => rect(6 + j * 10, 6, 5, H - 12, '#cfc9be')).join('') + `<rect width="${W}" height="${H}" fill="#ff7a2e" opacity="0" data-op="${A.g('ht', () => (dry && dry.on ? '0.35' : '0'))}"/>` });
      // Bikes on the floor stands and lockers at the side.
      for (let i = 0; i < 5; i++) { const x = 1.6 + i * 0.95, z = 1.3, { p } = R; const a = p(x, 0.35, z), b2 = p(x + 0.9, 0.35, z); R.add(R.dist(z), `<g stroke="#2b2f33" stroke-width="${r1(Math.max(2, 0.03 * a.s))}" fill="none"><circle cx="${r1(a.x)}" cy="${r1(a.y)}" r="${r1(0.33 * a.s)}"/><circle cx="${r1(b2.x)}" cy="${r1(b2.y)}" r="${r1(0.33 * a.s)}"/><path d="M${r1(a.x)} ${r1(a.y)}L${r1((a.x + b2.x) / 2)} ${r1(a.y - 0.35 * a.s)}L${r1(b2.x)} ${r1(b2.y)}M${r1((a.x + b2.x) / 2)} ${r1(a.y - 0.35 * a.s)}l${r1(-0.1 * a.s)} ${r1(-0.15 * a.s)}" stroke="${['#c62828', '#2a74c9', '#2f9e6b', '#e0b11f', '#6b5fb5'][i]}"/></g>`); }
      for (let i = 0; i < 4; i++) P.box(R, { x0: 6.6, x1: 7.9, y0: 0, y1: 1.9, z0: 0.1 + i * 0.45, z1: 0.5 + i * 0.45 }, { col: '#8f9aa3' });
      PR.sign(R, { x: 5.3, y: 2.1, w: 0.9, h: 0.22, col: 'white', lines: ['CYCLE STORE', 'DRYING ROOM'] });
      doors(R, { sign: 'EXIT', act: 'exit' }, { sign: 'PLANT', act: 'go:b1-change' });
      void dry;
    },
    temp: (B) => (B.dry ? B.dry.T || 20 : 20),
  });

  /* ---------- Ground: reception and the café kitchen, the security office, the training room ---------- */
  place('g-fire', {
    room: { w: 12, d: 7, h: 3.4 }, cam: { back: 0.78 }, style: { wall: '#ddd6c8', floor: '#9a917f', ceil: '#e8e6df', block: false, lights: LIGHTS(12, 7, 4), lightY: 3.38 }, title: 'Reception',
    build(R) {
      const B = R.B;
      // The entrance: glass doors in the back wall, the reception desk, the fire panel by the door.
      P.box(R, { x0: 0.6, x1: 3.0, y0: 0, y1: 2.6, z0: 0, z1: 0.04 }, { col: '#5d6b73', shadow: false, art: (A, W, H) => rect(0, 0, W, H, '#7f97a6') + rect(4, 4, W / 2 - 6, H - 8, '#a9c8dc', 'opacity=".75"') + rect(W / 2 + 2, 4, W / 2 - 6, H - 8, '#a9c8dc', 'opacity=".75"') + rect(W / 2 - 1, 0, 2, H, '#3a4246'), hit: { act: 'exit' } });
      PR.sign(R, { x: 1.3, y: 2.7, w: 1.0, h: 0.22, col: 'green', lines: ['WAY OUT'] });
      kit(R, 'FIRE', PR.firepanel, { x: 3.3, z: 0.02 });
      PR.callpoint(R, { x: 4.1, zone: 'G' });
      P.box(R, { x0: 1.2, x1: 4.2, y0: 0, y1: 1.1, z0: 2.6, z1: 3.3 }, { col: '#8a6f4b', art: (A, W, H) => rect(0, 0, W, H, '#7a5f3e') + rect(0, 0, W, 8, '#c8a777') + T(W / 2, H * 0.6, 'HALCYON HOUSE', 9, 'w-sign') });
      PR.person(R, 2.7, 2.2, { col: '#3b5b7a' });
      // The café kitchen: its counter, the hob under the canopy, the extract and supply fans, the gas interlock.
      P.box(R, { x0: 6.2, x1: 11.6, y0: 0, y1: 0.9, z0: 0.05, z1: 0.75 }, { col: '#b9bfc2', art: (A, W, H) => rect(0, 0, W, H, '#c5cbce') + rect(0, 0, W, 5, '#e3e6e8') });
      const kitc = B.eq.KIT;
      // The hob: its gas taps, and a flame if the gas is on and a tap is open.
      P.box(R, { x0: 8.4, x1: 9.6, y0: 0.9, y1: 0.95, z0: 0.1, z1: 0.7 }, { col: '#2b2f33', shadow: false });
      const hq = R.p(9.0, 0.96, 0.4);
      R.add(R.dist(0.7) - 0.01, `<g data-show="${R.g('hob', () => (kitc && B.fire.gasOK !== false && kitc.hand && kitc.hand.tap && B.kit && B.kit.proved ? '1' : ''))}" class="wflame"><ellipse cx="${r1(hq.x)}" cy="${r1(hq.y)}" rx="${r1(0.12 * hq.s)}" ry="${r1(0.03 * hq.s)}" fill="#4aa3ff" opacity=".85"/></g>`);
      if (kitc) {
        const tapOn = !!kitc.hand.tap, close = R.lod === 'close' && R.focus === 'KIT';
        const kq = R.p(8.6, 0.6, 0.76);
        R.add(R.dist(0.76) - 0.01, `<g transform="translate(${r1(kq.x)} ${r1(kq.y)}) scale(${(kq.s / 100).toFixed(4)})">${[0, 1, 2].map((i) => `<circle cx="${i * 14}" cy="0" r="4.5" fill="#222" stroke="#999"/><path d="M${i * 14} 0v-4" stroke="#fff" stroke-width="1.4" transform="rotate(${i === 0 && tapOn ? 90 : 0} ${i * 14} 0)"/>`).join('')}</g>`);
        if (close) R.hit([[kq.x - 0.08 * kq.s, kq.y - 0.08 * kq.s], [kq.x + 0.36 * kq.s, kq.y - 0.08 * kq.s], [kq.x + 0.36 * kq.s, kq.y + 0.08 * kq.s], [kq.x - 0.08 * kq.s, kq.y + 0.08 * kq.s]], R.dist(0.76) - 0.02, { act: 'opt:tap:' + (tapOn ? '' : '1'), eq: 'KIT', say: tapOn ? 'You turn the hob tap off.' : 'You turn a hob tap on and leave it.' });
      }
      P.box(R, { x0: 8.0, x1: 10.0, y0: 2.0, y1: 2.5, z0: 0.0, z1: 1.0 }, { col: '#c9ced1', shadow: false, art: (A, W, H) => rect(0, 0, W, H, '#cfd4d7') + louvres(10, 10, W - 20, H - 20, 5) });
      kit(R, 'KEF', PR.fan, { x: 8.5, y: 2.95, z: 0.5, len: 0.7, r: 0.22, ctlY: 1.6 });
      kit(R, 'KSF', PR.fan, { x: 10.3, y: 2.95, z: 0.5, len: 0.7, r: 0.22, ctlY: 1.6 });
      pipe(R, 'gas', [[12, 2.6, 0.3], [10.3, 2.6, 0.3], [10.3, 0.95, 0.3]], 0.025);
      kit(R, 'KGV', PR.lever, { x: 10.9, y: 2.6, z: 0.3, gas: true });
      if (kitc) { kit(R, 'KIT', PR.gaspanel, { x: 6.5, z: 0.02 }); R.reg('KIT', { x0: 6.4, x1: 9.7, y0: 0.5, y1: 1.8, z0: 0, z1: 0.8 }); }
      kit(R, 'NET:OS-04', PR.panel, { x: 5.0, y: 1.0, z: 0.0, w: 0.6, h: 0.8 });
      doors(R, null, { sign: 'SECURITY', act: 'go:g-head' });
    },
    temp: (B) => (B.zones[0] ? B.zones[0].T : 20),
  });
  place('g-head', {
    room: { w: 7, d: 5, h: 3.0 }, cam: { back: 0.78 }, style: { wall: '#d3d0c6', floor: '#5b6470', ceil: '#e8e6df', block: false, lights: LIGHTS(7, 5, 2), lightY: 2.98 }, title: 'Security office',
    build(R) {
      // The head end: a desk with two screens showing the BMS graphics, the PC under it, the comms cabinet.
      PR.desk(R, 1.6, 0.4, 2.4, { screen: '#173a33' });
      P.box(R, { x0: 1.9, x1: 3.7, y0: 0.82, y1: 1.4, z0: 0.45, z1: 0.5 }, { col: '#1b1f22', shadow: false, art: (A, W, H) => rect(0, 0, W, H, '#151819', 'rx="2"') + rect(3, 3, W / 2 - 4, H - 6, '#0e2a24') + rect(W / 2 + 1, 3, W / 2 - 4, H - 6, '#0e2a24') + `<path d="M8 30h12l6-12 6 18 6-8h14" stroke="#48e3c9" stroke-width="2" fill="none"/>` + rect(W / 2 + 6, 10, 30, 6, '#48e3c9', 'opacity=".6"') + rect(W / 2 + 6, 20, 50, 4, '#9fb3b0', 'opacity=".5"') + rect(W / 2 + 6, 28, 40, 4, '#9fb3b0', 'opacity=".5"'), hit: { act: 'screen:head', say: 'You sit down at the head end.' } });
      kit(R, 'NET:HEAD', (R2, eq, it) => { const b = { x0: it.x, x1: it.x + 0.22, y0: 0, y1: 0.48, z0: it.z, z1: it.z + 0.5 }; P.box(R2, b, { col: '#22272b', hit: { act: 'kit:NET:HEAD' } }); return b; }, { x: 3.7, z: 0.5 });
      P.box(R, { x0: 5.2, x1: 6.3, y0: 0, y1: 1.9, z0: 0.05, z1: 0.75 }, { col: '#26292b', art: (A, W, H) => rect(0, 0, W, H, '#202426') + rect(6, 6, W - 12, H - 12, '#111', 'opacity=".5"') + Array.from({ length: 6 }, (_, j) => rect(10, 20 + j * 20, W - 20, 12, '#2f3539')).join(''), hit: { act: 'kit:NET:SW-01' } });
      R.reg('NET:SW-01', { x0: 5.1, x1: 6.4, y0: 0.4, y1: 1.9, z0: 0, z1: 0.75 });
      R.reg('NET:RTR-01', { x0: 5.1, x1: 6.4, y0: 0.4, y1: 1.9, z0: 0, z1: 0.75 });
      for (let i = 0; i < 4; i++) P.box(R, { x0: 0.4 + (i % 2) * 0.62, x1: 0.98 + (i % 2) * 0.62, y0: 1.5 + Math.floor(i / 2) * 0.4, y1: 1.86 + Math.floor(i / 2) * 0.4, z0: 0, z1: 0.06 }, { col: '#151819', shadow: false, art: (A, W, H) => rect(0, 0, W, H, '#151819') + rect(2, 2, W - 4, H - 4, ['#33424a', '#2b3a33', '#3b3a33', '#2e3540'][i]) });
      PR.sign(R, { x: 4.0, y: 2.3, w: 0.9, h: 0.22, col: 'white', lines: ['SECURITY OFFICE'] });
      doors(R, { sign: 'RECEPTION', act: 'go:g-fire' }, { sign: 'TRAINING', act: 'go:g-train' });
    },
    temp: (B) => (B.zones[0] ? B.zones[0].T : 20),
  });
  place('g-train', {
    room: { w: 8, d: 6, h: 3.0 }, cam: { back: 0.78 }, style: { wall: '#d8d6cc', floor: '#6a6f78', ceil: '#e8e6df', block: false, lights: LIGHTS(8, 6, 3), lightY: 2.98 }, title: 'Training room',
    build(R) {
      // The bench: a board on the wall with the rig on it, and the bench in front.
      P.box(R, { x0: 1.6, x1: 6.4, y0: 0.9, y1: 2.2, z0: 0, z1: 0.04 }, { col: '#e9e7df', shadow: false, art: (A, W, H) => rect(0, 0, W, H, '#ece9df', 'stroke="#8a877d" stroke-width="1"') + rect(20, 12, 70, 90, '#cfd3cc', 'stroke="#777"') + rect(110, 18, 40, 50, '#e8e9e3', 'stroke="#777"') + `<circle cx="210" cy="50" r="28" fill="#5d666b"/>` + rect(270, 20, 90, 60, '#d9ddd6', 'stroke="#777"') + `<path d="M60 102C80 120 160 120 200 80M130 68c20 30 120 40 150 10" stroke="#c8372d" stroke-width="2" fill="none"/>` + T(W / 2, H - 10, 'SIGNAL BENCH · WIRING BOARD', 7, 'w-pl'), hit: { act: 'screen:bench', say: 'You stand at the bench.' } });
      P.box(R, { x0: 1.4, x1: 6.6, y0: 0.85, y1: 0.9, z0: 0.05, z1: 0.9 }, { col: '#c8a777', shadow: false, hit: { act: 'screen:bench', say: 'You stand at the bench.' } });
      for (const x of [1.5, 6.4]) P.box(R, { x0: x, x1: x + 0.08, y0: 0, y1: 0.85, z0: 0.1, z1: 0.85 }, { col: '#5d5144', shadow: false });
      for (let i = 0; i < 4; i++) PR.person(R, 2 + i * 1.3, 3.6, { col: '#4b5560', show: R.g('tp' + i, () => '') });
      PR.sign(R, { x: 0.3, y: 2.3, w: 0.9, h: 0.22, col: 'white', lines: ['TRAINING ROOM'] });
      doors(R, { sign: 'SECURITY', act: 'go:g-head' }, null);
    },
    temp: (B) => (B.zones[0] ? B.zones[0].T : 20),
  });

  // A duct with its name stencilled on and arrows for the way the air goes, shown while its fan runs. a and b are the
  // ends' centres; w × h is its section (w across and deep for a vertical duct).
  function airDuct(R, a, b, w, h, o = {}) {
    const col = o.col || '#b3bbbf', vert = a[1] !== b[1];
    return P.duct(R, a, b, w, vert ? w : h, { col, art: (A, W, H) => {
      let s = `<rect width="${W}" height="${H}" fill="${col}"/><rect width="${W}" height="${H}" fill="url(#pFace)"/>`;
      if (vert) for (let y = 120; y < H; y += 120) s += `<path d="M0 ${y}H${W}" stroke="#000" stroke-opacity=".22" stroke-width="2.5"/>`;
      else if (a[0] !== b[0]) for (let x = 120; x < W; x += 120) s += `<path d="M${x} 0V${H}" stroke="#000" stroke-opacity=".22" stroke-width="2.5"/>`;
      s += `<rect width="${W}" height="${H}" fill="none" stroke="#000" stroke-opacity=".35" stroke-width="1.6"/>`;
      if (o.label && W > 12 && H > 10) {
        const sz = Math.min(W / 7.5, 6.5), cy = vert ? H * 0.5 : H / 2 - ((o.label.length - 1) * sz) / 2 + sz * 0.35;
        o.label.forEach((l, i) => { s += T(W / 2, cy + i * sz * 1.15, l, sz, 'w-stencil'); });
        // Arrows the way the air goes, while it is moving.
        const tri = (x, y, d) => `<path d="${d === 'down' ? `M${x - 3} ${y - 2}h6l-3 4z` : d === 'up' ? `M${x - 3} ${y + 2}h6l-3 -4z` : d === 'left' ? `M${x + 2} ${y - 3}v6l-4 -3z` : `M${x - 2} ${y - 3}v6l4 -3z`}" fill="#2b2f31"/>`;
        let ar = '';
        if (vert) for (const f of [0.18, 0.62, 0.84]) ar += tri(W / 2, H * f, o.dir);
        else for (const f of [0.12, 0.88]) ar += tri(W * f, H / 2, o.dir);
        s += o.run ? `<g data-show="${A.g('air', o.run)}" class="wair">${ar}</g>` : ar;
      }
      return s;
    } });
  }

  /* ---------- The roof ---------- */
  const ROOF = { sky: ['#6fa6d6', '#bcd9ee'], wall: '#9aa1a5', floor: '#6b7073', noSides: false, block: false, lights: [] };
  place('rf-ahu', {
    room: { w: 12, d: 8, h: 1.1 }, cam: { back: 0.8, eye: 2.2 }, style: ROOF, title: 'Roof: air handling unit',
    build(R) {
      kit(R, 'AHU-01', PR.ahu, { x: 1.3, z: 0.4 });
      // Its ducts down through the roof, the outside air sensor in its screen, the outstation in its weatherproof box.
      const B = R.B;
      airDuct(R, [7.0, -0.4, 0.75], [7.0, 2.45, 0.75], 0.6, 0, { label: ['SUPPLY', 'AIR', 'TO L1–8'], dir: 'down', run: () => (B.ahu.sf > 0.08 ? '1' : ''), col: '#b7bfc3' });
      airDuct(R, [7.0, -0.4, 1.65], [7.0, 1.1, 1.65], 0.6, 0, { label: ['EXTRACT', 'AIR'], dir: 'up', run: () => (B.ahu.ef > 0.08 ? '1' : ''), col: '#a9b0b3' });
      kit(R, 'OAT-01', PR.sensor, { x: 10.6, y: 1.5, z: 1.0, stem: 0.6 });
      P.box(R, { x0: 10.45, x1: 10.75, y0: 0, y1: 0.9, z0: 0.95, z1: 1.05 }, { col: '#9aa1a5', shadow: false });
      kit(R, 'NET:OS-03', PR.panel, { x: 9.6, y: 0.9, z: 2.6, w: 0.6, h: 0.8, sub: 'ROOF OUTSTATION' });
      P.box(R, { x0: 9.65, x1: 9.7, y0: 0, y1: 0.9, z0: 2.6, z1: 2.65 }, { col: '#9aa1a5', shadow: false });
      P.box(R, { x0: 10.1, x1: 10.15, y0: 0, y1: 0.9, z0: 2.6, z1: 2.65 }, { col: '#9aa1a5', shadow: false });
      PR.door(R, { wall: 'left', z: 2.0, w: 0.95, sign: 'STAIRS', act: 'exit' });
      PR.door(R, { wall: 'right', z: 2.0, w: 0.95, sign: 'CHILLERS', act: 'go:rf-chw' });
    },
    temp: (B) => B.oat,
  });
  place('rf-chw', {
    room: { w: 11, d: 8, h: 1.1 }, cam: { back: 0.8, eye: 2.6 }, style: ROOF, title: 'Roof: chillers',
    build(R) {
      const c1 = kit(R, 'CH-01', PR.chiller, { x: 0.8, z: 0.4 }), c2 = kit(R, 'CH-02', PR.chiller, { x: 5.2, z: 0.4 });
      const p3a = kit(R, 'P3A', PR.pump, { x: 3.0, z: 3.0, len: 0.8 }), p3b = kit(R, 'P3B', PR.pump, { x: 6.6, z: 3.0, len: 0.8 });
      const zz = 3.18;
      for (const c of [c1, c2]) if (c) { pipe(R, 'chwF', [c.flow, [c.flow[0], 0.6, 2.2], [9.6, 0.6, 2.2]], 0.06); pipe(R, 'chwR', [c.ret, [c.ret[0], 0.35, 2.0], [c.ret[0], 0.35, zz]], 0.06); }
      pipe(R, 'chwR', [[1.5, 0.35, zz], [p3b ? p3b.suc[0] - 0.15 : 6.4, 0.35, zz]], 0.06);
      for (const pp of [p3a, p3b]) if (pp) { pipe(R, 'chwR', [[pp.suc[0] - 0.15, 0.35, zz], pp.suc], 0.05); pipe(R, 'chwR', [pp.dis, [pp.dis[0], 1.2, pp.dis[2]], [11, 1.2, pp.dis[2]]], 0.05); }
      pipe(R, 'chwF', [[9.6, 0.6, 2.2], [9.6, 0.6, 2.6], [11, 0.6, 2.6]], 0.06);
      kit(R, 'HM-02', PR.meter, { x: 9.2, y: 0.95, z: 2.62, w: 0.2, h: 0.26 });
      PR.door(R, { wall: 'left', z: 2.0, w: 0.95, sign: 'AHU', act: 'go:rf-ahu' });
      PR.door(R, { wall: 'right', z: 3.4, w: 0.95, sign: 'LIFT ROOM', act: 'go:rf-lifts' });
    },
    temp: (B) => B.oat,
  });
  place('rf-lifts', {
    room: { w: 10, d: 6, h: 3.2 }, cam: { back: 0.78 }, style: PLANT(10, 6, 3.2, { wall: '#bfc2b9' }), title: 'Lift motor room',
    build(R) {
      const L = R.B.lifts;
      if (!L) return;
      L.cars.forEach((c, i) => {
        const x = 0.5 + (i % 3) * 3.2, z = i < 3 ? 0.4 : 2.6, close = R.lod === 'close' && R.focus === 'LIFTS';
        const run = R.g('lr' + i, () => (c.state === 'IN SERVICE' && Math.abs(c.pos - c.target) > 0.02 ? 'on' : ''));
        P.box(R, { x0: x, x1: x + 1.2, y0: 0, y1: 0.7, z0: z, z1: z + 0.8 }, { col: '#2f5f9e', hit: close ? null : { act: 'kit:LIFTS' }, art: (A, W, H) => rect(0, 0, W, H, '#2f5f9e', 'rx="3"') + T(W / 2, H * 0.6, 'LIFT ' + (i + 1), 12, 'w-sign') });
        P.cyl(R, { x: x + 1.55, z: z + 0.4, r: 0.32, y0: 0.15, y1: 0.85 }, { col: '#59636a' });
        const q = R.p(x + 1.55, 0.5, z + 0.75);
        R.add(R.dist(z + 0.75) - 0.01, `<g transform="translate(${r1(q.x)} ${r1(q.y)}) scale(${(q.s / 100).toFixed(4)})"><g class="wspin" data-c="${run}" style="transform-origin:0px 0px">${[0, 72, 144, 216, 288].map((a) => `<path d="M0 0L${r1(26 * Math.cos((a * Math.PI) / 180))} ${r1(26 * Math.sin((a * Math.PI) / 180))}" stroke="#aeb5b9" stroke-width="5"/>`).join('')}</g></g>`);
        P.box(R, { x0: x + 2.0, x1: x + 2.6, y0: 0, y1: 1.8, z0: z, z1: z + 0.4 }, { col: '#c4cac3', art: (A, W, H) => rect(0, 0, W, H, '#c8cdc6', 'stroke="#7d847c"') + T(W / 2, 12, 'LIFT ' + (i + 1), 7, 'w-pl') + lamp(A, W * 0.3, 26, 4, 'g', () => (c.state === 'IN SERVICE' ? 'on' : '')) + lamp(A, W * 0.7, 26, 4, 'r', () => (c.state !== 'IN SERVICE' ? 'on blink' : '')) + rect(8, 40, W - 16, 14, '#0d1a13') + `<text x="${W / 2}" y="51" font-size="9" class="w-lcd" text-anchor="middle" data-t="${A.g('ls', () => (c.state === 'IN SERVICE' ? 'FLOOR ' + Math.round(c.pos - 3) : c.state))}"></text>` });
        // Each lift's main switch on the wall behind it.
        const ai = PR.actIdx(R.B.eq.LIFTS, new RegExp('Lift ' + (i + 1) + '$'));
        const sb = { x0: x + 2.65, x1: x + 2.85, y0: 1.2, y1: 1.45, z0: z, z1: z + 0.1 };
        P.box(R, sb, { col: '#9aa0a3', shadow: false, art: (A, W, H) => rect(0, 0, W, H, '#8f969a', 'rx="1.5"') + rect(2, 2, W - 4, W - 4, '#f2c200', 'rx="1"') + `<g transform="rotate(${c.off ? 90 : 0} ${W / 2} ${W / 2})"><rect x="${W / 2 - 1.5}" y="3" width="3" height="${W - 6}" rx="1.2" fill="#d62a2a"/></g>` + T(W / 2, H - 2, 'MAIN SW', 2.2, 'w-pl lt') });
        if (close && ai >= 0) R.hit(P.hull(R, sb), R.dist(sb.z1) - 0.01, { act: 'act:' + ai, eq: 'LIFTS', say: c.off ? 'You switch lift ' + (i + 1) + ' back on.' : 'You switch lift ' + (i + 1) + ' off at its main switch.' });
      });
      R.reg('LIFTS', { x0: 0.3, x1: 9.7, y0: 0, y1: 1.9, z0: 0.4, z1: 1.2 });
      PR.door(R, { wall: 'left', z: 1.3, w: 0.95, sign: 'CHILLERS', act: 'go:rf-chw' });
    },
    temp: () => 24,
  });

  /* ---------- The office floors: wings, cores, riser cupboards, ceiling voids, the lift ---------- */
  const FLOORS = 8;
  for (let n = 1; n <= FLOORS; n++) {
    for (const k of ['n', 's']) {
      place(`L${n}-${k}`, {
        room: { w: 15, d: 8, h: 2.8 }, cam: { back: 0.8, eye: 1.6 }, key: 'wing',
        style: { wall: '#e9e5dc', floor: '#6d6a64', ceil: '#dfe2de', block: false, lights: [], noSides: false },
        title: `Level ${n} ${k === 'n' ? 'north' : 'south'} wing`,
        build(R) {
          const B = R.B, f = B.floor(n), zs = k === 'n' ? f.north : f.south;
          PR.ceilGrid(R);
          // Carpet: darker tiles.
          let cd = '';
          for (let x = 0.5; x < 15; x += 0.5) cd += `M${P.pt(R.p(x, 0.001, 0))}L${P.pt(R.p(x, 0.001, 9))}`;
          R.add(1e8 - 1, `<path d="${cd}" stroke="#000" stroke-opacity=".07" stroke-width="1" fill="none"/>`);
          zs.forEach((z, i) => {
            const x0 = i * 3, x1 = x0 + 3;
            PR.window(R, z, x0 + 0.3, x1 - 0.3);
            P.box(R, { x0: x1 - 0.15, x1: x1 + 0.15, y0: 0, y1: 2.8, z0: 0, z1: 0.3 }, { col: '#d9d4c9', shadow: false });
            PR.roomSensor(R, z, x0 + 2.82, 0.31);
            PR.bay(R, z, x0, x1, 2.6);
            PR.desk(R, x0 + 0.5, 1.6, 2.0);
            PR.desk(R, x0 + 0.5, 3.9, 2.0);
            const feel = () => (z.T > 25 ? 'hot' : z.T < 19 ? 'cold' : '');
            for (let j = 0; j < 4; j++) {
              const show = R.g('pp', () => (j < Math.round(z.people / Math.max(1, z.peak / 4)) && z.people > 0.4 ? '1' : ''));
              const col = R.g('pc', () => ({ hot: '#e0674c', cold: '#5f9fd6' }[feel()] || '#8a9aa6'));
              const sayk = j === 0 ? R.g('ps', () => (z.people > 0.4 && feel() ? '1' : '')) : null;
              if (sayk) R.G[sayk + 't'] = () => (feel() === 'hot' ? 'Boiling in here!' : feel() === 'cold' ? 'It\u2019s freezing!' : '');
              PR.person(R, x0 + 0.8 + (j % 2) * 1.2, j < 2 ? 2.55 : 4.85, { show, fill: col, say: sayk });
            }
          });
          // Through to the core.
          PR.door(R, { wall: k === 'n' ? 'right' : 'left', z: 1.0, w: 1.0, sign: 'CORE', act: `go:L${n}-c` });
        },
        temp: (B) => { const f = B.floor(n), zs = k === 'n' ? f.north : f.south; return zs.reduce((a, z) => a + z.T, 0) / zs.length; },
      });
    }
    // The core: lifts, stairs, the riser cupboards and the doors to each wing.
    place(`L${n}-c`, {
      room: { w: 8, d: 6, h: 2.8 }, cam: { back: 0.8 }, key: 'core', title: `Level ${n} core`,
      style: { wall: '#d6d2c8', floor: '#7d7a72', ceil: '#e3e5e1', block: false, lights: LIGHTS(8, 6, 2), lightY: 2.78 },
      build(R) {
        const B = R.B;
        for (const [x, lab] of [[0.5, 'NORTH WING'], [6.5, 'SOUTH WING']]) PR.door(R, { wall: 'back', x, w: 1.0, sign: lab, act: `go:L${n}-${lab[0].toLowerCase()}` });
        for (let i = 0; i < 2; i++) {
          const x = 2.4 + i * 1.8, car = B.lifts && B.lifts.cars[i];
          P.box(R, { x0: x, x1: x + 1.1, y0: 0, y1: 2.15, z0: 0, z1: 0.03 }, { col: '#b9c0c4', shadow: false, art: (A, W, H) => rect(-8, -8, W + 16, H + 8, '#8f969a') + rect(0, 0, W / 2 - 0.5, H, '#c9d0d4', 'stroke="#7d8488"') + rect(W / 2 + 0.5, 0, W / 2 - 0.5, H, '#c9d0d4', 'stroke="#7d8488"') + rect(W / 2 - 18, -28, 36, 16, '#0d1a13') + `<text x="${W / 2}" y="-16" font-size="11" class="w-lcd" text-anchor="middle" data-t="${A.g('lf', () => (car ? (car.state === 'IN SERVICE' ? String(Math.round(car.pos - 3)).replace(/^-/, 'B') : '--') : '--'))}"></text>`, hit: { act: 'place:lift', say: 'You call the lift and step in.' } });
          P.box(R, { x0: x + 1.18, x1: x + 1.26, y0: 1.0, y1: 1.2, z0: 0, z1: 0.02 }, { col: '#c9d0d4', shadow: false, art: (A, W, H) => rect(0, 0, W, H, '#b9c0c4', 'rx="1"') + `<circle cx="${W / 2}" cy="${H * 0.3}" r="2.4" fill="#333"/><circle cx="${W / 2}" cy="${H * 0.7}" r="2.4" fill="#333"/>`, hit: { act: 'place:lift' } });
        }
        PR.door(R, { wall: 'left', z: 1.2, w: 1.0, sign: 'STAIRS', act: 'exit' });
        PR.callpoint(R, { wall: 'left', z: 2.35, zone: 'L' + n });
        PR.door(R, { wall: 'right', z: 0.9, w: 0.9, col: '#a7a291', sign: 'RISER', act: `place:riser:${n}`, say: 'You unlock the riser cupboard.' });
        PR.extinguisher(R, { x: 7.7, z: 2.5 });
        PR.sign(R, { x: 1.85, y: 2.3, w: 0.45, h: 0.22, col: 'white', lines: ['LEVEL ' + n] });
      },
      temp: (B) => B.floor(n).zones.reduce((a, z) => a + z.T, 0) / B.floor(n).zones.length - 0.5,
    });
    // The riser cupboard: pipes up through the slab, the floor's branch with its meter and valve, the panels.
    place(`riser:${n}`, {
      room: { w: 3.8, d: 1.2, h: 2.8 }, cam: { back: 0.8, eye: 1.5 }, key: 'riser', title: `Level ${n} riser`, parent: `L${n}-c`,
      style: { wall: '#b8bcb3', floor: '#5f6560', ceil: '#3a3f3b', lights: [[1.9, 0.6, 0.8]], lightY: 2.75 },
      build(R) {
        const id = (s) => s + '-' + n, B = R.B, run = () => (B.ahu.sf > 0.08 ? '1' : ''), xrun = () => (B.ahu.ef > 0.08 ? '1' : '');
        // The air risers from the roof AHU: supply down, extract up, through the slab at every floor.
        airDuct(R, [0.3, -0.3, 0.27], [0.3, 3.1, 0.27], 0.46, 0, { label: ['SUPPLY', 'AIR'], dir: 'down', run, col: '#b7bfc3' });
        airDuct(R, [0.86, -0.3, 0.25], [0.86, 3.1, 0.25], 0.42, 0, { label: ['EXTRACT', 'AIR'], dir: 'up', run: xrun, col: '#a9b0b3' });
        // The floor's supply branch: forward off the riser, through the fire damper, out through the wall into the ceiling void.
        airDuct(R, [0.3, 2.3, 0.5], [0.3, 2.3, 0.64], 0.3, 0.26, { col: '#b7bfc3' });
        const fd = B.eq[id('FD')];
        if (fd) PR.firedamper(R, fd, { x: 0.4, y: 2.3, z: 0.82 });
        // The extract branch back from the floor, with its own fire damper.
        airDuct(R, [0, 1.92, 0.62], [0.86, 1.92, 0.62], 0.24, 0.22, { label: ['EA'], dir: 'right', run: xrun, col: '#a9b0b3' });
        airDuct(R, [0.86, 1.92, 0.46], [0.86, 1.92, 0.62], 0.24, 0.22, { col: '#a9b0b3' });
        P.box(R, { x0: 0.1, x1: 0.2, y0: 1.8, y1: 2.04, z0: 0.49, z1: 0.75 }, { col: '#7d858a', shadow: false, art: (A, W, H) => rect(0, 0, W, H, '#7d858a', 'stroke="#333" stroke-width=".6"') + T(W / 2, H / 2 + 1, 'FD', 4, 'w-pl lt') });
        // Water risers: LTHW flow and return, CHW flow and return, cold water.
        [['lthwF', 1.35], ['lthwR', 1.52], ['chwF', 1.72], ['chwR', 1.9], ['cws', 2.1]].forEach(([svc, x]) => pipe(R, svc, [[x, -0.2, 0.18], [x, 3.0, 0.18]], svc === 'cws' ? 0.03 : 0.045));
        // The floor's LTHW branch out through the left wall, its heat meter.
        pipe(R, 'lthwF', [[1.35, 1.6, 0.18], [1.35, 1.6, 0.57], [0, 1.6, 0.57]], 0.035);
        kit(R, id('HMF'), PR.meter, { x: 2.32, y: 1.88, z: 0.02, w: 0.2, h: 0.26 });
        P.cable(R, [[2.42, 1.88, 0.03], [2.42, 1.6, 0.03], [1.4, 1.6, 0.2]], { col: '#5a5f62', w: 0.01 });
        // Cold water to the floor through the motorised valve that shuts on a leak.
        pipe(R, 'cws', [[2.1, 0.9, 0.18], [2.1, 0.9, 0.55], [0, 0.9, 0.55]], 0.025);
        kit(R, id('WV'), PR.lever, { x: 1.62, y: 0.9, z: 0.55 });
        const wv = B.eq[id('WV')];
        if (wv) PR.station(R, wv, 1.7, 0.3, 0.02);
        // Leak detection along the floor, its panel on the wall.
        kit(R, id('LEAK'), PR.leak, { x: 2.3, z: 0.02, rope: [[2.35, 0.01, 0.1], [2.35, 0.01, 0.75], [1.2, 0.01, 0.75], [1.2, 0.01, 0.15]] });
        // The electrical side: lighting control, the floor's electricity meter, the floor controller's panel.
        kit(R, id('LTG'), PR.lighting, { x: 2.95, z: 0.02 });
        kit(R, id('EM'), PR.meter, { x: 3.47, y: 1.35, z: 0.02, w: 0.2, h: 0.26 });
        kit(R, id('FCP'), PR.panel, { x: 2.7, y: 0.25, z: 0.0, w: 0.75, h: 0.85, d: 0.2 });
        P.tray(R, 2.6, 3.8, 2.5, 0.12, { w: 0.2 });
      },
      temp: () => 21,
    });
  }
  // The lift car: its buttons take you to any floor.
  place('lift', {
    room: { w: 1.8, d: 1.5, h: 2.4 }, cam: { back: 0.95, eye: 1.55 }, title: 'Lift',
    style: { wall: '#b9c0c4', floor: '#5b6066', ceil: '#d9dcd8', block: false, lights: [[0.9, 0.7, 0.6]], lightY: 2.38 },
    build(R) {
      const stops = [['RF', 'rf-ahu'], ...Array.from({ length: FLOORS }, (_, i) => [String(FLOORS - i), `L${FLOORS - i}-c`]), ['G', 'g-fire'], ['B1', 'b1-change'], ['B2', 'b2-lv'], ['B3', 'b3-energy']];
      P.box(R, { x0: 0.6, x1: 1.2, y0: 0.6, y1: 1.85, z0: 0, z1: 0.02 }, { col: '#9aa1a6', shadow: false, art: (A, W, H) => rect(0, 0, W, H, '#a9b0b4', 'rx="2"') + T(W / 2, 8, 'HALCYON HOUSE', 4, 'w-pl') + stops.map(([l], i) => { const cx = W / 2 + (i % 2 ? 10 : -10), cy = 20 + Math.floor(i / 2) * 14; return `<circle cx="${cx}" cy="${cy}" r="5" fill="#e8ecee" stroke="#555" stroke-width=".8"/>` + T(cx, cy + 1.8, l, 4.6, 'w-pl'); }).join('') });
      const q0 = R.p(0.6, 1.85, 0.02), k = q0.s / 100;
      stops.forEach(([l, to], i) => { const cx = q0.x + (30 + (i % 2 ? 10 : -10)) * k, cy = q0.y + (20 + Math.floor(i / 2) * 14) * k, r = 7 * k; R.hit([[cx - r, cy - r], [cx + r, cy - r], [cx + r, cy + r], [cx - r, cy + r]], R.dist(0.02) - 0.01, { act: 'go:' + to, say: `You press ${l}. The doors close; the doors open.` }); });
    },
  });
  // Up a ladder in the ceiling, over one FCU: the unit, its valves and actuators, controller box, spur and cables.
  RM.voidOf = (B, zid) => {
    const id = 'void:' + zid;
    if (RM.places[id]) return id;
    place(id, {
      room: { w: 3.6, d: 2.6, h: 0.9 }, cam: { back: 0.95, eye: 0.42 }, key: 'void', title: zid + ' above the ceiling', parent: (B.eq[zid] || {}).loc,
      style: { wall: '#3a3d3e', floor: '#d6d9d4', ceil: '#4a4e50', block: false, lights: [], noSides: false },
      build(R) {
        const B2 = R.B, z = B2.eq[zid];
        if (!z) return;
        // Drop rods from the slab, the unit on them.
        const fb = { x0: 1.05, x1: 2.55, y0: 0.25, y1: 0.58, z0: 0.55, z1: 1.25 }, close = R.lod === 'close' && R.focus === zid;
        for (const [x, zz] of [[1.15, 0.65], [2.45, 0.65], [1.15, 1.15], [2.45, 1.15]]) P.box(R, { x0: x - 0.008, x1: x + 0.008, y0: fb.y1, y1: 0.9, z0: zz - 0.008, z1: zz + 0.008 }, { col: '#8a9094', shadow: false });
        const run = R.g('fr', () => ((OS.Kit && OS.Kit.running(z)) ? 'on' : '') + (z.fanAct >= 3 ? ' fast' : z.fanAct === 1 ? ' slow' : ''));
        P.box(R, fb, { col: '#b9c0c3', shadow: false, eq: z, hit: close ? null : { act: 'kit:' + zid }, art: (A, W, H) => {
          let g = rect(0, 0, W, H, '#bcc3c6', 'stroke="#5d666b" stroke-width="1"') + rect(6, 5, 30, H - 10, '#4f585c', 'rx="2"');
          g += `<g class="wspin" data-c="${run}" style="transform-origin:21px ${H / 2}px">${[0, 60, 120, 180, 240, 300].map((a) => `<path d="M21 ${H / 2}l${r1(11 * Math.cos((a * Math.PI) / 180))} ${r1(11 * Math.sin((a * Math.PI) / 180))}" stroke="#c9d0d4" stroke-width="2.6" stroke-linecap="round"/>`).join('')}</g>`;
          g += `<path d="M46 6v${H - 12}M51 6v${H - 12}M56 6v${H - 12}" stroke="#c24a35" stroke-width="2"/><path d="M66 6v${H - 12}M71 6v${H - 12}M76 6v${H - 12}" stroke="#3a78b4" stroke-width="2"/>` + plate(W - 52, 6, 46, 8, zid, 5.5);
          if (A.lod === 'close') A.hit({ x: 0, y: 0, w: W, h: H }, { act: 'look:' + zid, eq: zid, low: true });
          return g;
        } });
        R.reg(zid, { x0: 0.2, x1: 3.3, y0: 0.05, y1: 0.85, z0: 0.4, z1: 1.3 });
        // LTHW and CHW branches in from the left, each through its valve and actuator.
        pipe(R, 'lthwF', [[0, 0.5, 0.75], [1.05, 0.5, 0.75]], 0.02, { arrows: false });
        pipe(R, 'lthwR', [[0, 0.42, 0.85], [1.05, 0.42, 0.85]], 0.02, { arrows: false });
        pipe(R, 'chwF', [[0, 0.34, 1.0], [1.05, 0.34, 1.0]], 0.022, { arrows: false });
        pipe(R, 'chwR', [[0, 0.27, 1.1], [1.05, 0.27, 1.1]], 0.022, { arrows: false });
        PR.actuated(R, z, { x: 0.55, y: 0.5, z: 0.75, k: 'posH', spot: zid });
        PR.actuated(R, z, { x: 0.8, y: 0.34, z: 1.0, k: 'posC', spot: zid });
        // The controller box on the end of the unit: tap it to take the lid off.
        const cb = { x0: 2.6, x1: 2.95, y0: 0.32, y1: 0.55, z0: 0.95, z1: 1.1 };
        P.box(R, cb, { col: '#c7cbc4', shadow: false, art: (A, W, H) => rect(0, 0, W, H, '#cdd1ca', 'rx="1.5" stroke="#8e948e" stroke-width=".6"') + T(W / 2, 5, 'CONTROLLER', 3, 'w-pl') + lamp(A, W * 0.3, 11, 1.8, 'g', () => (B2.io && B2.io.powered(zid) ? 'on' : '')) + lamp(A, W * 0.55, 11, 1.8, 'a', () => (B2.net.localOK(zid) ? 'on blink' : '')) + T(W / 2, H - 3, 'LID: 4 SCREWS', 2.2, 'w-pl'), hit: { act: 'panel:' + zid, say: 'You undo the four screws and lift the controller lid.' } });
        // Its cables: the MS/TP trunk in and out, the room sensor and window contact down through the tiles.
        P.cable(R, [[2.75, 0.55, 1.0], [2.75, 0.75, 1.0], [3.6, 0.75, 1.0]], { col: '#e07b1a', w: 0.012 });
        P.cable(R, [[2.85, 0.55, 1.05], [2.85, 0.8, 1.05], [3.6, 0.8, 0.7]], { col: '#e07b1a', w: 0.012 });
        P.cable(R, [[2.7, 0.32, 1.05], [2.7, 0.02, 1.4]], { col: '#f2f2f2', w: 0.01 });
        P.cable(R, [[2.9, 0.32, 1.05], [3.2, 0.02, 1.5]], { col: '#f2f2f2', w: 0.01 });
        // The fused spur on a drop rod: the unit's isolator.
        PR.controls(R, z, 3.05, 0.4, 1.3, { isoLabel: 'FUSED SPUR' });
        // The floor's fresh air main along the back, from the riser: a spigot with its balancing damper, and a flexible
        // duct into the back of the unit.
        airDuct(R, [0, 0.72, 0.22], [3.6, 0.72, 0.22], 0.3, 0.22, { label: ['FRESH AIR FROM AHU-01'], dir: 'right', run: () => (B2.ahu.sf > 0.08 ? '1' : ''), col: '#b7bfc3' });
        airDuct(R, [1.25, 0.72, 0.37], [1.25, 0.72, 0.45], 0.16, 0.14, { col: '#b7bfc3' });
        P.box(R, { x0: 1.17, x1: 1.33, y0: 0.65, y1: 0.79, z0: 0.43, z1: 0.47 }, { col: '#8a9296', shadow: false, art: (A, W, H) => rect(0, 0, W, H, '#8a9296', 'stroke="#333" stroke-width=".5"') + `<path d="M${W / 2} ${H / 2}l${W * 0.35} ${-H * 0.25}" stroke="#d13a2b" stroke-width="1.6"/>` + T(W / 2, H - 1.5, 'VCD', 2.4, 'w-pl lt') });
        P.cable(R, [[1.25, 0.72, 0.47], [1.25, 0.62, 0.52], [1.25, 0.5, 0.56]], { col: '#c9ced1', w: 0.13 });
        // Underneath: a flexible duct from the unit's outlet down to the diffuser in the ceiling.
        P.box(R, { x0: 1.6, x1: 2.0, y0: 0, y1: 0.05, z0: 0.95, z1: 1.22 }, { col: '#aeb5b8', shadow: false });
        P.cable(R, [[1.8, 0.25, 1.02], [1.8, 0.12, 1.06], [1.8, 0.04, 1.08]], { col: '#c9ced1', w: 0.12 });
        const lit = R.p(1.8, 0.6, 1.0);
        R.add(1e8, `<ellipse cx="${r1(lit.x)}" cy="${r1(lit.y)}" rx="${r1(2.6 * lit.s)}" ry="${r1(1.2 * lit.s)}" fill="url(#pPool)" opacity=".9"/>`);
      },
      temp: (B) => (B.eq[zid] ? B.eq[zid].T + 2 : 22),
    });
    return id;
  };
  /* ---------- Drawing a place ---------- */
  // opts: { W, H, focus: eq id to stand in front of }. Returns the SVG and what to bind and tap.
  RM.has = (id) => !!RM.places[id] || (/^void:/.test(id) && OS.UI && OS.UI.B && !!OS.UI.B.eq[id.slice(5)] && !!RM.voidOf(OS.UI.B, id.slice(5)));
  RM.render = (B, id, opts = {}) => {
    if (!RM.places[id]) RM.has(id);
    const def = RM.places[id];
    if (!def) return null;
    const W = opts.W || 1600, H = opts.H || 1000, room = def.room;
    const make = (cam, lod, focus, cull) => {
      const R = P.scene(cam, room, B);
      R.lod = lod;
      R.focus = focus;
      R.cull = cull || 0;
      R.boxes = {};
      R.reg = (eid, b) => { if (!b) return; const o = R.boxes[eid]; R.boxes[eid] = o ? { x0: Math.min(o.x0, b.x0), x1: Math.max(o.x1, b.x1), y0: Math.min(o.y0, b.y0), y1: Math.max(o.y1, b.y1), z0: Math.min(o.z0, b.z0), z1: Math.max(o.z1, b.z1) } : Object.assign({}, b); };
      if (OS.Kit && OS.Kit.defsInner) R.def('kitdefs', OS.Kit.defsInner());
      P.shell(R, def.style);
      def.build(R);
      return R;
    };
    let R = make(P.roomCam(room, W, H, def.cam), 'room', null);
    let focusBox = null;
    if (opts.focus) {
      const b = R.boxes[opts.focus];
      if (b) {
        // Stand back far enough to see the kit and what is fixed beside it.
        focusBox = { x0: b.x0 - 0.12, x1: b.x1 + 0.12, y0: Math.max(0, b.y0 - 0.08), y1: b.y1 + 0.12, z0: b.z0, z1: b.z1 };
        const cam = P.nearCam(room, W, H, focusBox, { fill: 0.62 });
        R = make(cam, 'close', opts.focus, cam.z - focusBox.z1 - 0.12);
      }
    }
    // Close up to kit wired to the BMS: its terminal box, where the field cores land. On the kit's own body, low on
    // the right; beside it on the wall when the kit is too small to carry one.
    const feq = opts.focus && B.eq[opts.focus];
    if (focusBox && feq && B.io && B.io.termsOf(feq.id).some((x) => !x.spare) && !/^(netnode|fcp|fcu)$/.test(feq.type) && !(feq.hands && feq.hands.sens)) {
      const bb = (R.body && R.body[feq.id]) || focusBox, small = bb.x1 - bb.x0 < 0.45 || bb.y1 - bb.y0 < 0.4;
      const tb = small ? { x0: bb.x1 + 0.05, x1: bb.x1 + 0.23, y0: Math.max(0.3, (bb.y0 + bb.y1) / 2 - 0.08), z0: bb.z0, z1: bb.z0 + 0.05 } : { x0: bb.x1 - 0.27, x1: bb.x1 - 0.07, y0: Math.max(0.18, bb.y0 + 0.12), z0: bb.z1, z1: bb.z1 + 0.05 };
      tb.y1 = tb.y0 + (small ? 0.14 : 0.16);
      P.box(R, tb, { col: '#c9cdc6', shadow: false, depth: R.dist(tb.z1) - 0.05, art: (A, Wc, Hc) => PR.h.rect(0, 0, Wc, Hc, '#cfd3cc', 'rx="1.2" stroke="#6f756f" stroke-width=".6"') + PR.h.T(Wc / 2, Hc * 0.42, 'BMS', 3.6, 'w-pl') + PR.h.T(Wc / 2, Hc * 0.42 + 4, 'TERMINALS', 2.4, 'w-pl') + PR.h.screw(2.5, 2.5, 1) + PR.h.screw(Wc - 2.5, 2.5, 1) + PR.h.screw(2.5, Hc - 2.5, 1) + PR.h.screw(Wc - 2.5, Hc - 2.5, 1), hit: { act: 'field:' + feq.id, say: 'You undo the four screws on its terminal box.' } });
      if (small) P.cable(R, [[(bb.x0 + bb.x1) / 2, bb.y0, bb.z0 + 0.03], [(bb.x0 + bb.x1) / 2, tb.y0 - 0.05, bb.z0 + 0.03], [tb.x0 + 0.04, tb.y0 - 0.05, bb.z0 + 0.03], [tb.x0 + 0.04, tb.y0, bb.z0 + 0.03]], { col: '#5a5f62', w: 0.012 });
    }
    return { svg: R.svg(P.vignette(R)), G: R.G, hits: R.hits, W, H, cam: R.cam, focusBox, boxes: R.boxes, def };
  };
})(typeof window !== 'undefined' ? window : globalThis);
