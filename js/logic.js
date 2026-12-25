/* Outstation — controller logic as function blocks. A strategy is a list of blocks; each block's inputs are linked
   to other blocks' outputs (a link written '!ID' is inverted) or set to a constant, and the blocks run in order once
   a second. The FCU controllers run theirs for real: the strategy view shows exactly what drives the valves and
   fan, and a change made there changes what the FCU does. No DOM. */
(function (G) {
  const OS = G.OS;
  const num = (v) => (typeof v === 'number' ? (isFinite(v) ? v : 0) : v ? 1 : 0);
  const on = (v) => !!v;

  // The block library: a name, the input pins with what an unlinked pin counts as, settings people can change
  // (p, with words for each), and what the block does.
  // The block library: words, input pins (with what an unlinked pin counts as) and the settings people can change.
  // What each block does is in Strategy.run below, one case per kind of block, so the controllers run quickly.
  const LIB = {
    ui: { c: 0, name: 'Hardware input', ins: {} },
    nv: { c: 0, name: 'Network value', ins: {} },
    sys: { c: 0, name: 'Controller status', ins: {} },
    add: { c: 1, name: 'Add', ins: { a: 0, b: 0, c: 0 } },
    sub: { c: 2, name: 'Subtract', ins: { a: 0, b: 0 } },
    max: { c: 3, name: 'Highest of', ins: { a: 0, b: 0 } },
    and: { c: 4, name: 'AND', ins: { a: true, b: true, c: true, d: true } },
    or: { c: 5, name: 'OR', ins: { a: false, b: false, c: false } },
    gt: { c: 6, name: 'Greater than', ins: { a: 0, b: 0 } },
    lt: { c: 7, name: 'Less than', ins: { a: 0, b: 0 } },
    sel: { c: 8, name: 'Switch', ins: { s: false, a: 0, b: 0 } },
    // Off, day or night: picks which value goes out.
    msel: { c: 9, name: 'Mode switch', ins: { off: false, occ: false, day: 0, night: 0 } },
    // Counts seconds while its input is true, and drops back to zero when it goes false.
    tmr: { c: 10, name: 'Run timer', ins: { a: false } },
    // A PI loop. Reverse acting (heating): more output the further the measured value falls below setpoint.
    // Direct acting (cooling): more output the further it rises above. Disabled or reset, it sits at its minimum.
    pid: { c: 11, name: 'PI loop', ins: { sp: 0, pv: 0, en: true, rst: false }, p: { kp: ['Proportional gain', 1, 0, 200], ti: ['Integral time, s', 60, 30, 3600], act: ['Action', ['rev', 'dir']] } },
    // A latch with a differential: on past a limit, off again only once the value is back past the limit by the differential.
    hys: { c: 12, name: 'Latch with differential', ins: { pv: 0, lim: 0, en: true, rst: false }, p: { diff: ['Differential, K', 0.5, 0, 10], dir: ['Comes on', ['below', 'above']] } },
    // Three fan speeds from a demand, with a gap between each step up and step down so it does not hunt.
    stg: { c: 13, name: 'Fan speed stager', ins: { d: 0, min: 1, en: true, pre: 0 }, p: { up2: ['Up to medium above, %', 5, 0, 100], up3: ['Up to high above, %', 5, 0, 100], dn3: ['Back to medium below, %', 5, 0, 100], dn2: ['Back to low below, %', 5, 0, 100] } },
    // A value the head end can see and override (an analogue value point), and the hardware outputs.
    avo: { c: 14, name: 'BMS point', ins: { a: 0 } },
    ao: { c: 14, name: 'Hardware output', ins: { a: 0 } },
    mvo: { c: 14, name: 'Hardware output', ins: { a: 0 } },
    dout: { c: 15, name: 'Hardware output', ins: { a: false } },
  };
  for (const k in LIB) LIB[k].pins = Object.keys(LIB[k].ins);
  OS.FB = LIB;

  // The blocks that remember something between runs.
  const PID = (s, p, sp, pv, en, rst, dt) => {
    const P = s.pi || (s.pi = new OS.PI(p.kp, p.ti, 0, 100, p.act === 'dir'));
    P.kp = p.kp; P.ti = p.ti; P.reverse = p.act === 'dir';
    return en === 0 || rst !== 0 ? P.reset() : P.update(sp, pv, dt, true);
  };
  const HYS = (s, p, pv, lim, en, rst) => {
    if (en !== 0) {
      const d = p.diff;
      if (p.dir === 'below') { if (pv < lim) s.on = true; if (pv > lim + d) s.on = false; }
      else { if (pv > lim) s.on = true; if (pv < lim - d) s.on = false; }
      if (rst !== 0) s.on = false;
    }
    return s.on ? 1 : 0;
  };
  const STG = (s, p, d, mn, en, pre) => {
    if (en === 0) return (s.f = pre);
    let f = s.f || 0;
    if (f < mn) f = mn;
    if (d > 0 && f === 0) f = 1;
    if (f === 1 && d > p.up2) f = 2;
    else if (f === 2 && d > p.up3) f = 3;
    else if (f === 3 && d < p.dn3) f = 2;
    else if (f === 2 && d < p.dn2) f = 1;
    else if (f === 1 && d === 0 && mn === 0) f = 0;
    return (s.f = f);
  };
  // Where the page allows it, each strategy's blocks are turned into one plain function, so 80 FCUs cost about the
  // same as hand-written code. Some sandboxed pages forbid that; then the blocks are interpreted (a little slower).
  let GEN = true;
  try { GEN = new Function('return 1')() === 1; } catch (e) { GEN = false; }
  const compiled = new Map();

  // One controller's copy of a strategy: its own blocks, settings and state. Every block's output sits in one
  // typed array (true is 1), and each input is an index into it or a constant, so 80 FCUs run quickly.
  const BOOL = { and: 1, or: 1, gt: 1, lt: 1, hys: 1, dout: 1 };
  class Strategy {
    constructor(def, ctx) {
      this.def = def;
      this.ctx = ctx;
      this.edits = {}; // 'BLOCK.pin' -> link or constant, 'BLOCK:param' -> value: changes from the standard strategy
      this.build();
    }
    build() {
      const keep = {};
      if (this.blocks) for (const b of this.blocks) keep[b.id] = b.s;
      const D = this.def.blocks, n = D.length;
      this.ix = null;
      this.blocks = [];
      this.by = {};
      this.v = this.v && this.v.length === n ? this.v : new Float64Array(n);
      this.tc = new Uint8Array(n);
      this.np = new Uint8Array(n);
      this.src = new Int32Array(n * 4).fill(-1);
      this.neg = new Uint8Array(n * 4);
      this.k = new Float64Array(n * 4);
      this.isB = new Uint8Array(n);
      D.forEach((d, j) => {
        const L = LIB[d.type];
        const p = {};
        for (const k in L.p || {}) p[k] = d.p && d.p[k] !== undefined ? d.p[k] : L.p[k][1];
        for (const k in p) { const e = this.edits[d.id + ':' + k]; if (e !== undefined) p[k] = e; }
        const b = { id: d.id, j, def: d, L, p, s: keep[d.id] || {}, linked: [] };
        this.blocks.push(b);
        this.by[d.id] = b;
        this.tc[j] = L.c;
        this.np[j] = L.pins.length;
        this.isB[j] = BOOL[d.type] ? 1 : 0;
      });
      // The outputs the controller's own code reads every second, by position (see def.outs).
      this.slots = Int32Array.from((this.def.outs || []).map((id) => (this.by[id] ? this.by[id].j : 0)));
      // Resolve each input to a block (or a constant), once, so running is quick.
      for (const b of this.blocks) {
        b.L.pins.forEach((pin, q) => {
          const key = b.id + '.' + pin, at = b.j * 4 + q;
          let v = key in this.edits ? this.edits[key] : b.def.in && pin in b.def.in ? b.def.in[pin] : undefined;
          let src = null, neg = false;
          if (typeof v === 'string') {
            neg = v[0] === '!';
            src = this.by[neg ? v.slice(1) : v] || null;
            v = undefined;
          }
          this.src[at] = src ? src.j : -1;
          this.neg[at] = neg ? 1 : 0;
          const k = v === undefined || v === null ? b.L.ins[pin] : v;
          this.k[at] = typeof k === 'boolean' ? (k ? 1 : 0) : k;
          b.linked[q] = (v !== undefined && v !== null) || !!src;
        });
      }
      this.R = this.blocks.map((b) => b.def.read || null);
      this.S = this.blocks.map((b) => b.s);
      this.P = this.blocks.map((b) => b.p);
      this.T = this.blocks.map((b) => b.def.tag || '');
      this.I = this.blocks.map((b) => b.def.init || 0);
      this.fn = GEN ? this.compile() : null;
    }
    // The strategy as one function: a line per block, in order.
    compile() {
      const L = [];
      const n = this.blocks.length;
      for (let j = 0; j < n; j++) {
        const at = j * 4, m = this.np[j];
        const a = [0, 1, 2, 3].map((q) => {
          if (q >= m) return '0';
          const s = this.src[at + q];
          return s < 0 ? '(' + this.k[at + q] + ')' : this.neg[at + q] ? '(1-v[' + s + '])' : 'v[' + s + ']';
        });
        switch (this.tc[j]) {
          case 0: L.push(`r=R[${j}](c);if(typeof r==='boolean'){B[${j}]=1;v[${j}]=r?1:0}else v[${j}]=+r;`); break;
          case 1: L.push(`v[${j}]=${a[0]}+${a[1]}+${a[2]};`); break;
          case 2: L.push(`v[${j}]=${a[0]}-${a[1]};`); break;
          case 3: L.push(`t=${a[0]};u=${a[1]};v[${j}]=t>u?t:u;`); break;
          case 4: L.push(`v[${j}]=${a[0]}!==0&&${a[1]}!==0&&${a[2]}!==0&&${a[3]}!==0?1:0;`); break;
          case 5: L.push(`v[${j}]=${a[0]}!==0||${a[1]}!==0||${a[2]}!==0?1:0;`); break;
          case 6: L.push(`v[${j}]=${a[0]}>${a[1]}?1:0;`); break;
          case 7: L.push(`v[${j}]=${a[0]}<${a[1]}?1:0;`); break;
          case 8: L.push(`v[${j}]=${a[0]}!==0?${a[1]}:${a[2]};`); break;
          case 9: L.push(`v[${j}]=${a[0]}!==0?0:${a[1]}!==0?${a[2]}:${a[3]};`); break;
          case 10: L.push(`s=S[${j}];v[${j}]=s.t=${a[0]}!==0?(s.t===undefined?I[${j}]:s.t)+dt:0;`); break;
          case 11: L.push(`v[${j}]=PID(S[${j}],P[${j}],${a[0]},${a[1]},${a[2]},${a[3]},dt);`); break;
          case 12: L.push(`v[${j}]=HYS(S[${j}],P[${j}],${a[0]},${a[1]},${a[2]},${a[3]});`); break;
          case 13: L.push(`v[${j}]=STG(S[${j}],P[${j}],${a[0]},${a[1]},${a[2]},${a[3]});`); break;
          case 14: L.push(`v[${j}]=+c.o(T[${j}],${a[0]});`); break;
          case 15: L.push(this.T[j] ? `v[${j}]=c.o(T[${j}],${a[0]}!==0)?1:0;` : `v[${j}]=${a[0]}!==0?1:0;`); break;
        }
      }
      const body = 'let r,s,t,u;\n' + L.join('\n');
      let fn = compiled.get(body);
      if (!fn) {
        try { fn = new Function('v', 'c', 'R', 'S', 'P', 'T', 'I', 'B', 'dt', 'PID', 'HYS', 'STG', body); } catch (e) { GEN = false; return null; }
        compiled.set(body, fn);
      }
      return fn;
    }
    run(dt) {
      if (this.fn) { this.fn(this.v, this.ctx, this.R, this.S, this.P, this.T, this.I, this.isB, dt, PID, HYS, STG); return; }
      this.interpret(dt);
    }
    // The same, block by block, for pages where generated code is not allowed.
    interpret(dt) {
      const c = this.ctx, bl = this.blocks, v = this.v, src = this.src, neg = this.neg, K = this.k, tc = this.tc, np = this.np;
      for (let j = 0, n = bl.length; j < n; j++) {
        const at = j * 4, m = np[j];
        let a0 = 0, a1 = 0, a2 = 0, a3 = 0, s;
        if (m > 0) { s = src[at]; a0 = s < 0 ? K[at] : neg[at] ? 1 - v[s] : v[s]; }
        if (m > 1) { s = src[at + 1]; a1 = s < 0 ? K[at + 1] : neg[at + 1] ? 1 - v[s] : v[s]; }
        if (m > 2) { s = src[at + 2]; a2 = s < 0 ? K[at + 2] : neg[at + 2] ? 1 - v[s] : v[s]; }
        if (m > 3) { s = src[at + 3]; a3 = s < 0 ? K[at + 3] : neg[at + 3] ? 1 - v[s] : v[s]; }
        let o = 0;
        switch (tc[j]) {
          case 0: { const r = bl[j].def.read(c); if (typeof r === 'boolean') { this.isB[j] = 1; o = r ? 1 : 0; } else o = +r; break; }
          case 1: o = a0 + a1 + a2; break;
          case 2: o = a0 - a1; break;
          case 3: o = a0 > a1 ? a0 : a1; break;
          case 4: o = a0 !== 0 && a1 !== 0 && a2 !== 0 && a3 !== 0 ? 1 : 0; break;
          case 5: o = a0 !== 0 || a1 !== 0 || a2 !== 0 ? 1 : 0; break;
          case 6: o = a0 > a1 ? 1 : 0; break;
          case 7: o = a0 < a1 ? 1 : 0; break;
          case 8: o = a0 !== 0 ? a1 : a2; break;
          case 9: o = a0 !== 0 ? 0 : a1 !== 0 ? a2 : a3; break;
          case 10: { const b = bl[j]; o = b.s.t = a0 !== 0 ? (b.s.t === undefined ? b.def.init || 0 : b.s.t) + dt : 0; break; }
          case 11: o = PID(bl[j].s, bl[j].p, a0, a1, a2, a3, dt); break;
          case 12: o = HYS(bl[j].s, bl[j].p, a0, a1, a2, a3); break;
          case 13: o = STG(bl[j].s, bl[j].p, a0, a1, a2, a3); break;
          case 14: o = +c.o(bl[j].def.tag, a0); break;
          case 15: o = bl[j].def.tag ? (c.o(bl[j].def.tag, a0 !== 0) ? 1 : 0) : a0 !== 0 ? 1 : 0; break;
        }
        v[j] = o;
      }
    }
    // Block id -> position in the output array, for code that reads a lot of outputs every second.
    index() { this.ix = {}; for (const b of this.blocks) this.ix[b.id] = b.j; return this.ix; }
    // A block's output: true or false for a logic block, a number otherwise.
    out(id) { const b = this.by[id]; if (!b) return undefined; const o = this.v[b.j]; return this.isB[b.j] ? o !== 0 : o; }
    // Changes from the standard strategy.
    link(id, pin, to) { this.edits[id + '.' + pin] = to; this.build(); }
    unlink(id, pin) { this.edits[id + '.' + pin] = null; this.build(); }
    setParam(id, k, v) { this.edits[id + ':' + k] = v; this.build(); }
    get changed() { return Object.keys(this.edits).length; }
    // Download the standard strategy again: settings back to standard, and the controller restarts from cold.
    standard() { this.edits = {}; this.blocks = null; this.v = null; this.build(); }
    // What an input is linked to now, for the view: { src, neg, k, linked }.
    pinOf(id, pin) {
      const b = this.by[id];
      const q = b ? b.L.pins.indexOf(pin) : -1;
      if (q < 0) return null;
      const at = b.j * 4 + q, s = this.src[at];
      return { src: s >= 0 ? this.blocks[s].id : null, neg: !!this.neg[at], k: this.k[at], linked: b.linked[q] };
    }
    // The value going into a pin now (after any inversion), as a number.
    inVal(id, pin) {
      const b = this.by[id], q = b ? b.L.pins.indexOf(pin) : -1;
      if (q < 0) return 0;
      const at = b.j * 4 + q, s = this.src[at];
      return s < 0 ? this.k[at] : this.neg[at] ? 1 - this.v[s] : this.v[s];
    }
    stdPin(id, pin) { const d = this.def.blocks.find((x) => x.id === id); return d && d.in ? d.in[pin] : undefined; }
  }
  OS.Strategy = Strategy;
  OS.Strategy.canCompile = () => GEN;

  /* ---------- The FCU controller's strategy ---------- */
  // Each block: where it sits in the view, what it reads, its words. Inputs on the left, outputs on the right.
  const X = [30, 300, 570, 840, 1110, 1380];
  const fcu = {
    name: 'FCU controller strategy',
    w: 1600, h: 980,
    // Read by Zone.control every second, in this order.
    outs: ['OFF', 'OCC', 'RT', 'TMR', 'SP', 'SPH', 'SPC', 'FLO', 'SUP', 'UHT', 'UCL', 'STG', 'AO1', 'AO2', 'FAN', 'DO4', 'WIN', 'FIR', 'STB', 'OST', 'HPI', 'CPI'],
    regions: [
      [X[0] - 14, 'Inputs: wired and from the network'], [X[1] - 14, 'Setpoint and mode'], [X[2] - 14, 'Standby and dead band'],
      [X[3] - 14, 'Day: PI loops'], [X[4] - 14, 'Night: setback and fan'], [X[5] - 14, 'Outputs'],
    ],
    blocks: [
      // Wired inputs.
      { id: 'RT', type: 'ui', x: X[0], y: 30, t: 'UI1 Room temperature', u: '°C', read: (z) => z.Tmeas, help: 'The room sensor, a 10k thermistor, wired to UI1.' },
      { id: 'ADJ', type: 'ui', x: X[0], y: 78, t: 'UI2 Setpoint knob', u: 'K', read: (z) => z.adjSeen, help: 'The tenant\u2019s ±3 K knob on the room sensor: a 10 kΩ potentiometer on UI2.' },
      { id: 'PIR', type: 'ui', x: X[0], y: 126, t: 'UI3 Presence detector', read: (z) => (z.presence = z.io('PIR', z.people > 0.5 || z.waveT > 0 || !!z.f.ltg.faults.pirStuck)), help: 'A PIR contact: closed while someone is moving about in the zone.' },
      { id: 'WIN', type: 'ui', x: X[0], y: 174, t: 'UI4 Window contact', read: (z) => z.winSeen, help: 'A window contact, closed while the window is shut. A broken wire reads as an open window.' },
      { id: 'CO2', type: 'ui', x: X[0], y: 222, t: 'UI5 CO₂', u: 'ppm', read: (z) => z.co2Meas, help: 'A 0–10 V CO₂ sensor. This controller does not use it: the floor controller reads it over the network to set the floor\u2019s fresh air damper.' },
      { id: 'PWR', type: 'sys', x: X[0], y: 286, t: 'Controller running', read: (z) => z.B.lv.ok('floors') && !z.faults.ctrlDead && !z.iso, help: 'The controller has power and is running its program.' },
      // Network values from the floor controller, with their values for when that link is lost.
      { id: 'COM', type: 'nv', x: X[0], y: 350, t: 'Floor controller link', read: (z) => z.comms, help: 'Whether the floor controller is talking to this FCU over the MS/TP trunk. Every network value below falls back to its default when it is not.' },
      { id: 'OCC', type: 'nv', x: X[0], y: 398, t: 'Occupied', read: (z) => (z.comms ? z.f.occupiedNow() : true), help: 'Occupied from the floor\u2019s time schedule or optimum start. Default with no link: occupied, so a lost link never leaves anyone cold.' },
      { id: 'BSP', type: 'nv', x: X[0], y: 446, t: 'Building setpoint', u: '°C', read: (z) => (z.comms ? z.B.fcuSp : 21), help: 'The building setpoint from the head end. Default with no link: 21 °C.' },
      { id: 'HRS', type: 'nv', x: X[0], y: 494, t: 'Office hours', read: (z) => z.comms && z.B.inSchedFloor(z.f), help: 'Inside the floor\u2019s office hours (not optimum start). Default: no.' },
      { id: 'SBE', type: 'nv', x: X[0], y: 542, t: 'Standby allowed', read: (z) => !!z.B.eff.standby, help: 'The head end\u2019s standby strategy switch.' },
      { id: 'OST', type: 'nv', x: X[0], y: 590, t: 'Optimum stop', read: (z) => z.comms && !!z.f.optStop, help: 'The last half hour of the day, when the floor is allowed to coast to closing time. Default: no.' },
      { id: 'SHD', type: 'nv', x: X[0], y: 638, t: 'Demand limiting', read: (z) => z.B.shed.stage >= 2, help: 'Demand limiting at stage 2: cool one degree later to cut the building\u2019s peak.' },
      { id: 'FIR', type: 'nv', x: X[0], y: 686, t: 'Fire alarm', read: (z) => z.comms && !!z.f.fireCmd, help: 'The fire alarm, passed down from the plant outstations. Default with no link: no fire — which is why a lost riser is dangerous.' },
      { id: 'PRG', type: 'nv', x: X[0], y: 734, t: 'Night cooling', read: (z) => !!z.B.purge.active, help: 'Night cooling is running: the AHU is flushing the floors with cool outside air.' },
      { id: 'SBK', type: 'nv', x: X[0], y: 782, t: 'Night setback', u: '°C', read: (z) => z.B.eff.setback, help: 'The temperature the floors may fall to at night before heating comes on.' },
      { id: 'SUP', type: 'nv', x: X[0], y: 830, t: 'Night setup', u: '°C', read: (z) => z.B.eff.setup, help: 'The temperature the floors may rise to at night before cooling comes on.' },
      // Setpoint and mode.
      { id: 'ADD1', type: 'add', x: X[1], y: 30, t: 'Setpoint + knob', u: '°C', in: { a: 'BSP', b: 'ADJ' }, help: 'The building setpoint plus the tenant\u2019s knob.' },
      { id: 'SP', type: 'avo', x: X[1], y: 120, t: 'SP Occupied setpoint', u: '°C', tag: 'SP', in: { a: 'ADD1' }, help: 'The setpoint the loops work to. It is a BMS point, so the head end can override it.' },
      { id: 'OFF', type: 'or', x: X[1], y: 196, t: 'Must be off', in: { a: 'WIN', b: 'FIR', c: '!PWR' }, help: 'Off with a window open, in a fire alarm, or without power. The little circle on a pin means that input is inverted.' },
      { id: 'OCR', type: 'and', x: X[1], y: 300, t: 'Day mode', in: { a: 'OCC', b: '!OFF' }, help: 'Occupied and allowed to run: the PI loops work.' },
      { id: 'UNO', type: 'and', x: X[1], y: 404, t: 'Night mode', in: { a: '!OCC', b: '!OFF' }, help: 'Unoccupied and allowed to run: setback and setup only.' },
      { id: 'VNT', type: 'and', x: X[1], y: 508, t: 'Open night vents', in: { a: 'COM', b: 'PRG', c: '!OFF', d: '!OCC' }, help: 'Night cooling, at night, with the link up: open the high-level vents.' },
      // Standby and dead band.
      { id: 'EA', type: 'and', x: X[2], y: 30, t: 'Empty in office hours', in: { a: '!PIR', b: 'HRS' }, help: 'Nobody moving, during office hours.' },
      { id: 'TMR', type: 'tmr', x: X[2], y: 134, t: 'Empty for', u: 's', init: 9999, in: { a: 'EA' }, help: 'How long the zone has been empty. It starts from a long time ago, so a zone nobody is in goes to standby straight away.' },
      { id: 'T20', type: 'gt', x: X[2], y: 202, t: 'Empty 20 minutes', in: { a: 'TMR', b: 1200 }, help: 'Empty for more than 1,200 seconds.' },
      { id: 'STB', type: 'and', x: X[2], y: 288, t: 'Standby', in: { a: 'HRS', b: 'SBE', c: 'T20' }, help: 'Office hours, standby allowed, and empty for 20 minutes: widen the dead band and let the fan stop.' },
      { id: 'DBS', type: 'sel', x: X[2], y: 410, t: 'Dead band: standby or comfort', u: 'K', in: { s: 'STB', a: 2, b: 0.5 }, help: 'Half the gap between heating and cooling: 0.5 K in comfort, 2 K in standby.' },
      { id: 'DBF', type: 'sel', x: X[2], y: 514, t: 'Dead band: coasting', u: 'K', in: { s: 'OST', a: 1.5, b: 'DBS' }, help: 'Coasting at the end of the day: 1.5 K.' },
      { id: 'SHK', type: 'sel', x: X[2], y: 618, t: 'Demand limit offset', u: 'K', in: { s: 'SHD', a: 1, b: 0 }, help: 'One degree more before cooling comes on, while demand limiting.' },
      // Day: PI loops.
      { id: 'SPH', type: 'sub', x: X[3], y: 30, t: 'Heats below', u: '°C', in: { a: 'SP', b: 'DBF' }, help: 'Setpoint minus the dead band.' },
      { id: 'SPC', type: 'add', x: X[3], y: 116, t: 'Cools above', u: '°C', in: { a: 'SP', b: 'DBF', c: 'SHK' }, help: 'Setpoint plus the dead band, plus the demand limit offset.' },
      { id: 'HRST', type: 'gt', x: X[3], y: 220, t: 'Room above setpoint', in: { a: 'RT', b: 'SP' }, help: 'Above setpoint: hold the heating loop at zero, so heating and cooling never fight.' },
      { id: 'CRST', type: 'lt', x: X[3], y: 306, t: 'Room below setpoint', in: { a: 'RT', b: 'SP' }, help: 'Below setpoint: hold the cooling loop at zero.' },
      { id: 'HPI', type: 'pid', x: X[3], y: 392, t: 'Heating PI', u: '%', in: { sp: 'SPH', pv: 'RT', en: 'OCR', rst: 'HRST' }, p: { kp: 25, ti: 600, act: 'rev' }, help: 'Opens the heating valve the further the room is below its heating setpoint, and keeps opening it while the error lasts (the integral).' },
      { id: 'CPI', type: 'pid', x: X[3], y: 514, t: 'Cooling PI', u: '%', in: { sp: 'SPC', pv: 'RT', en: 'OCR', rst: 'CRST' }, p: { kp: 25, ti: 600, act: 'dir' }, help: 'Opens the cooling valve the further the room is above its cooling setpoint.' },
      { id: 'DMD', type: 'max', x: X[3], y: 636, t: 'Biggest demand', u: '%', in: { a: 'HPI', b: 'CPI' }, help: 'Whichever loop is asking for more: it sets the fan speed.' },
      { id: 'SOC', type: 'or', x: X[3], y: 722, t: 'Standby or coasting', in: { a: 'STB', b: 'OST' }, help: 'Either one lets the fan stop in the dead band.' },
      { id: 'MNF', type: 'sel', x: X[3], y: 808, t: 'Fan minimum speed', in: { s: 'SOC', a: 0, b: 1 }, help: 'Low speed all day in comfort, for fresh air movement; off in the dead band in standby.' },
      // Night: setback, setup and the fan.
      { id: 'FLO', type: 'max', x: X[4], y: 30, t: 'Heat below at night', u: '°C', in: { a: 'SBK', b: 8 }, help: 'The night setback, but never below 8 °C: frost protection.' },
      { id: 'UHT', type: 'hys', x: X[4], y: 116, t: 'Setback heating', in: { pv: 'RT', lim: 'FLO', en: 'UNO' }, p: { diff: 1.5, dir: 'below' }, help: 'Heat at night below the setback, until the room is 1.5 K above it.' },
      { id: 'UCL', type: 'hys', x: X[4], y: 238, t: 'Setup cooling', in: { pv: 'RT', lim: 'SUP', en: 'UNO', rst: 'PRG' }, p: { diff: 1.5, dir: 'above' }, help: 'Cool at night above the setup, until 1.5 K below it. Never while night cooling is doing the job for free.' },
      { id: 'UHV', type: 'sel', x: X[4], y: 360, t: 'Night heating valve', u: '%', in: { s: 'UHT', a: 100, b: 0 }, help: 'Fully open or shut.' },
      { id: 'UCC', type: 'and', x: X[4], y: 464, t: 'Night cooling allowed', in: { a: 'UCL', b: '!UHT' }, help: 'Cooling, but never at the same time as heating.' },
      { id: 'UCV', type: 'sel', x: X[4], y: 568, t: 'Night cooling valve', u: '%', in: { s: 'UCC', a: 100, b: 0 }, help: 'Fully open or shut.' },
      { id: 'UOR', type: 'or', x: X[4], y: 672, t: 'Night heat or cool', in: { a: 'UHT', b: 'UCL' }, help: '' },
      { id: 'UFN', type: 'sel', x: X[4], y: 758, t: 'Night fan speed', in: { s: 'UOR', a: 2, b: 0 }, help: 'Medium speed while heating or cooling at night.' },
      { id: 'PRE', type: 'sel', x: X[4], y: 862, t: 'Fan when not in day mode', in: { s: 'OFF', a: 0, b: 'UFN' }, help: 'Off when the FCU must be off, otherwise the night speed.' },
      { id: 'STG', type: 'stg', x: X[5], y: 520, t: 'Fan speed stager', in: { d: 'DMD', min: 'MNF', en: 'OCR', pre: 'PRE' }, p: { up2: 40, up3: 75, dn3: 60, dn2: 28 }, help: 'Day: steps the fan up with the demand and back down with a gap, so it does not hunt between speeds. Otherwise it follows the night speed.' },
      // Outputs.
      { id: 'HVM', type: 'msel', x: X[5], y: 30, t: 'Heating valve: off, day or night', u: '%', in: { off: 'OFF', occ: 'OCC', day: 'HPI', night: 'UHV' }, help: '' },
      { id: 'CVM', type: 'msel', x: X[5], y: 152, t: 'Cooling valve: off, day or night', u: '%', in: { off: 'OFF', occ: 'OCC', day: 'CPI', night: 'UCV' }, help: '' },
      { id: 'AO1', type: 'ao', x: X[5], y: 290, t: 'AO1 Heating valve', u: '%', tag: 'HTG', in: { a: 'HVM' }, help: '0–10 V to the heating valve actuator. The head end can override it.' },
      { id: 'AO2', type: 'ao', x: X[5], y: 356, t: 'AO2 Cooling valve', u: '%', tag: 'CLG', in: { a: 'CVM' }, help: '0–10 V to the cooling valve actuator.' },
      { id: 'FAN', type: 'mvo', x: X[5], y: 658, t: 'DO1–3 Fan speed', tag: 'FAN', in: { a: 'STG' }, help: 'Three relays: low, medium and high speed.' },
      { id: 'DO4', type: 'dout', x: X[5], y: 422, t: 'DO4 Night vents', tag: 'VENT', in: { a: 'VNT' }, help: 'A relay to the motorised high-level vent.' },
    ],
  };
  OS.STRATS = { fcu };
})(typeof window !== 'undefined' ? window : globalThis);
