/* Outstation — the I/O layer. Every hardwired BMS point sits on a controller terminal: a universal input (UI),
   an analogue output (AO) or a relay output (DO). This keeps each controller's terminal list and works out what the
   wiring does to a signal: a wire lifted off its terminal, a shorted pair, or two wires landed on each other's
   terminals. Equipment reads its inputs and drives its outputs through eq.io(tag, value). No DOM. */
(function (G) {
  const OS = G.OS;
  const { clamp } = OS;

  // The signals a terminal can carry: which kind of terminal, a name for people, and the device's terminal labels.
  const SIG = {
    ntc: { io: 'UI', fam: 'ohm', name: '10k NTC sensor', dev: ['1', '2'] },
    pot: { io: 'UI', fam: 'ohm', name: 'setpoint knob (10 kΩ pot)', dev: ['1', '2'] },
    ma: { io: 'UI', fam: 'ma', name: '4–20 mA transmitter, loop powered', dev: ['+', '−'] },
    vin: { io: 'UI', fam: 'v', name: '0–10 V signal in', dev: ['Y', '0V'] },
    contact: { io: 'UI', fam: 'sw', name: 'volt-free contact', dev: ['C', 'NO'] },
    pulse: { io: 'UI', fam: 'pulse', name: 'pulse input', dev: ['P', '0V'] },
    ao: { io: 'AO', fam: 'ao', name: '0–10 V output', dev: ['Y', '⊥'] },
    relay: { io: 'DO', fam: 'relay', name: 'relay output, switches 24 V AC', dev: ['A1', 'A2'] },
    mv: { io: 'DO', fam: 'relay', name: 'three relays, one per fan speed', dev: ['L', 'M', 'H'] },
  };
  OS.SIG = SIG;

  // The curves a temperature input can be set up for, and that a sensor can follow. The drawings show 10k NTC
  // thermistors everywhere; a replacement from another range may be a 20k NTC or a PT1000. An input set up for one
  // curve with another kind of sensor on it reads the wrong temperature, often by a long way.
  const nk = (R25, Bc) => ({ ohms: (T) => R25 * Math.exp(Bc * (1 / (T + 273.15) - 1 / 298.15)), temp: (R) => 1 / (Math.log(R / R25) / Bc + 1 / 298.15) - 273.15 });
  const CURVES = {
    '10k': Object.assign({ name: '10k NTC', at21: '12.0 kΩ' }, nk(10000, 3977)),
    '20k': Object.assign({ name: '20k NTC', at21: '24.3 kΩ' }, nk(20000, 4262)),
    pt1000: { name: 'PT1000', at21: '1.08 kΩ', rtd: true, ohms: (T) => 1000 * (1 + 0.00385 * T), temp: (R) => (R / 1000 - 1) / 0.00385 },
  };
  OS.CURVES = CURVES;

  // Which signal a point carries, judged from what its terminals show. Null for software, network and bus points.
  const sigOf = (p, w) => {
    if (p.sig) return p.sig;
    if (p.kind === 'AO') return 'ao';
    if (p.kind === 'DO') return /relay/.test(w) ? 'relay' : null;
    if (p.kind === 'MV') return /relay/.test(w) ? 'mv' : null;
    if (p.kind !== 'AI' && p.kind !== 'DI') return null;
    if (/\(pot\)/.test(w)) return 'pot';
    if (/V AC/.test(w)) return null; // a panel supply monitor, not field wiring
    if (/Ω|circuit/.test(w)) return 'ntc';
    if (/ mA/.test(w)) return 'ma';
    if (/puls/.test(w)) return 'pulse';
    if (/contact/.test(w)) return 'contact';
    if (/\d V\b/.test(w)) return 'vin';
    return null;
  };

  class IO {
    constructor(B) {
      this.B = B;
      this.ctl = {}; // controller id -> { id, terms, n }
      this.list = []; // controllers in display order
      this.byKey = {}; // 'OS-01:UI3' -> terminal
      this.byEq = {}; // eq id -> tag -> terminal (aliases included)
      // The physical wiring. Each point's field cable ends in a core (its id is the point, 'EQ|TAG').
      this.home = {}; // core id -> the terminal the drawings show it on
      this.pos = {}; // core id -> the terminal it is on now, or null when it hangs loose (absent: on its drawn terminal)
      this.on = {}; // terminal key -> the core on it, for terminals a moved core has left or reached (null: empty)
      this.jumps = []; // jumper leads: { id, a, b } between two pins
      this.jx = {}; // what the jumpers do, by terminal: 'short' | 'bridge' | 'bridge:<speed>'
      this.dead = {}; // terminal key -> true: damaged by 24 V AC landed on it
      this.fuse = {}; // controller id -> true: its 24 V fuse has blown
      this.zap = {}; // terminal key -> when the damage happened
      this.via = null; // the multimeter on mA in series: { cid, key }
      this.flift = {}; // core id -> true: lifted off its device's terminal at the field end (still landed at the panel)
      this.fvia = null; // the multimeter on mA between a field-lifted core and its device's terminal: the loop runs through it
      this.mlink = null; // the multimeter on mA straight across two pins: { a, b }
      this.remapped = {}; // core id -> { from, to }: points moved to a spare terminal in the controller's set-up
      this.sensor = {}; // core id -> the kind of sensor fitted, when it is not the 10k NTC the drawings show
      this.span = {}; // core id -> [lo, hi]: a 4–20 mA transmitter's range, when it is not the one the drawings show
      this.field = {}; // core id -> the value at its device end (inputs) or the command (outputs)
      this.fieldT = {}; // core id -> when that value was last seen
      this.busy = false;
      this.any = false; // fast path: nothing touched, every value passes straight through
      this.seq = 0;
      this.ver = 0; // bumps on every change, for views that redraw on change
    }

    /* ---------- Building the terminal lists ---------- */
    build() {
      const B = this.B, om = OS.wire.ma, ov = OS.wire.v010;
      let cap = null;
      // Catch the scaling each point uses on its terminals: the mA range, and the volts for a 0–10 V input.
      OS.wire.ma = (v, lo, hi) => { cap = { ma: [lo, hi] }; return om(v, lo, hi); };
      OS.wire.v010 = (pct) => { cap = { v: pct }; return ov(pct); };
      const later = [];
      // Put one point on the next free terminal of its controller.
      const place = (eq, p) => {
        if (this.byEq[eq.id] && this.byEq[eq.id][p.tag]) return;
        cap = null;
        let w = '';
        try { w = String(p.wire()); } catch (e) { w = ''; }
        const sig = sigOf(p, w);
        if (!sig || p.hw === false) return;
        let val;
        try { val = p.get(); } catch (e) { val = undefined; }
        const t = { ctl: eq.node, eq: eq.id, tag: p.tag, sig, desc: p.desc, units: p.units || '', kind: p.kind, dev: eq.name, also: [] };
        if (sig === 'contact') t.nc = p.nc != null ? !!p.nc : typeof val === 'boolean' && /contact closed/.test(w) !== val;
        if (sig === 'ma') { t.rng = cap && cap.ma ? cap.ma.slice() : [0, 100]; t.rng0 = t.rng.slice(); }
        if (sig === 'vin') t.vs = cap && cap.v > 0.5 && typeof val === 'number' && val > 0 ? val / (cap.v / 10) : 10;
        this.add(this.ctlFor(eq.node), t);
      };
      try {
        for (const id in B.eq) {
          const eq = B.eq[id];
          if (!eq.node || !B.net.node(eq.node)) continue;
          let pts = [];
          try { pts = eq.points(); } catch (e) { continue; }
          for (const p of pts) {
            if (p.alias) {
              // A summary point that is really another part's terminal: place that part's point here, so the
              // terminals stay in plant order (flow next to return), and look it up under both names.
              later.push([eq.id, p.tag, p.alias]);
              const [aid, atag] = p.alias.split('|'), ae = B.eq[aid];
              const ap = ae && ae.points().find((x) => x.tag === atag);
              if (ap && ae.node) place(ae, ap);
              continue;
            }
            place(eq, p);
          }
        }
      } finally {
        OS.wire.ma = om;
        OS.wire.v010 = ov;
      }
      // A summary point on a plant controller that is really another part's terminal.
      for (const [eqId, tag, alias] of later) {
        const [aid, atag] = alias.split('|');
        const t = this.byEq[aid] && this.byEq[aid][atag];
        if (!t) continue;
        (this.byEq[eqId] = this.byEq[eqId] || {})[tag] = t;
        t.also.push(eqId + ' ' + tag);
      }
      // Spare terminals, as any real controller has: plant controllers fill their last I/O module (eight inputs,
      // four outputs or four relays to a module, with at least one spare of each); an FCU controller has its fixed
      // six inputs, two analogue outputs and four relays.
      for (const c of Object.values(this.ctl)) {
        const kind = B.net.node(c.id).kind, up = (n, m, min) => (n ? Math.ceil((n + min) / m) * m : 0);
        const want = kind === 'fcu' ? { UI: 6, AO: 2, DO: 4 } : { UI: up(c.n.UI, 8, 2), AO: up(c.n.AO, 4, 1) || (kind === 'os' ? 4 : 0), DO: up(c.n.DO, 4, 1) };
        for (const k in want) while (c.n[k] < want[k]) this.add(c, { ctl: c.id, spare: true, sig: null, io: k, desc: 'Spare', also: [] }, k);
        const rank = { UI: 0, AO: 1, DO: 2 };
        c.terms.sort((a, b) => rank[a.io] - rank[b.io] || a.num - b.num);
      }
      const order = (id) => {
        const nd = B.net.node(id);
        return nd.kind === 'os' ? +id.slice(3) : nd.kind === 'fc' ? 100 + nd.floor : 200 + nd.floor * 20 + (nd.trunk.wing === 'N' ? 0 : 10) + nd.idx;
      };
      this.list = Object.values(this.ctl).sort((a, b) => order(a.id) - order(b.id));
    }
    ctlFor(id) {
      return this.ctl[id] || (this.ctl[id] = { id, terms: [], n: { UI: 0, AO: 0, DO: 0 } });
    }
    add(c, t, io) {
      io = io || SIG[t.sig].io;
      t.io = io;
      if (t.sig === 'mv') { t.num = c.n.DO + 1; c.n.DO += 3; t.name = `DO${t.num}–${t.num + 2}`; }
      else { t.num = ++c.n[io]; t.name = io + t.num; }
      t.key = c.id + ':' + t.name;
      c.terms.push(t);
      this.byKey[t.key] = t;
      if (t.eq) { (this.byEq[t.eq] = this.byEq[t.eq] || {})[t.tag] = t; this.home[t.eq + '|' + t.tag] = t.key; }
    }
    // The terminal for a point, by 'EQ|TAG', or undefined.
    at(pt) { const [id, tag] = pt.split('|'); return this.byEq[id] && this.byEq[id][tag]; }
    // An equipment's own terminals and those of its parts (AHU-01 also lists AHU-01.SF and so on).
    termsOf(eqId) {
      const out = [], seen = new Set();
      const take = (t) => { if (t && !seen.has(t.key)) { seen.add(t.key); out.push(t); } };
      if (this.byEq[eqId]) Object.values(this.byEq[eqId]).forEach(take);
      for (const id in this.byEq) if (id.startsWith(eqId + '.')) Object.values(this.byEq[id]).forEach(take);
      const rank = { UI: 0, AO: 1, DO: 2 };
      return out.sort((a, b) => (a.ctl < b.ctl ? -1 : a.ctl > b.ctl ? 1 : rank[a.io] - rank[b.io] || a.num - b.num));
    }

    /* ---------- What the wiring does ---------- */
    // The signal on the wire, in the signal's own units: ohms, mA, volts, a closed contact (true), a relay closed.
    // For a temperature, the sensor's own curve gives the ohms (side 'cfg': the curve the input is set up for, to
    // turn what the controller reads back into what is on its terminals).
    raw(t, v, side) {
      switch (t.sig) {
        case 'ntc': {
          const C = CURVES[side === 'cfg' ? this.cfgOf(t) : this.devOf(t)], rtd = side === 'cfg' && C.rtd;
          if (v <= -39.9) return rtd ? 0 : Infinity;
          if (v >= 149.9) return rtd ? Infinity : 0;
          return Math.max(0, C.ohms(v));
        }
        case 'pot': return v >= 3.5 ? Infinity : v <= -3.5 ? 0 : 5000 + (clamp(v, -3, 3) / 3) * 5000;
        case 'ma': { const R = side === 'cfg' ? t.rng : this.spanOf(t); return 4 + (16 * (v - R[0])) / (R[1] - R[0]); }
        case 'vin': return v / t.vs;
        case 'contact': return t.nc ? !v : !!v;
        case 'pulse': return !!v;
        case 'ao': return clamp(+v || 0, 0, 100) / 10;
        case 'relay': return !!v;
        case 'mv': return typeof v === 'boolean' ? (v ? 1 : 0) : v | 0;
      }
      return v;
    }
    // The value a terminal makes of a signal.
    fromRaw(t, r) {
      switch (t.sig) {
        case 'ntc': {
          const C = CURVES[this.cfgOf(t)];
          if (C.rtd) return !isFinite(r) ? 150 : clamp(C.temp(r), -40, 150);
          return !isFinite(r) ? -40 : r < 50 ? 150 : clamp(C.temp(r), -40, 150);
        }
        case 'pot': return !isFinite(r) ? 3 : clamp(((r - 5000) / 5000) * 3, -3, 3);
        case 'ma': return t.rng[0] + ((Math.max(0, r) - 4) / 16) * (t.rng[1] - t.rng[0]);
        case 'vin': return Math.max(0, r) * t.vs;
        case 'contact': return t.nc ? !r : !!r;
        case 'pulse': return !!r;
        case 'ao': return clamp(r * 10, 0, 100);
        case 'relay': return typeof r === 'number' ? r > 0 : !!r;
        case 'mv': return typeof r === 'boolean' ? (r ? 1 : 0) : r | 0;
      }
      return r;
    }
    // A wire off its terminal: an input reads an open circuit, an output's device gets nothing.
    open(t) {
      switch (t.sig) {
        case 'ntc': return CURVES[this.cfgOf(t)].rtd ? 150 : -40; // open: an NTC input reads very cold, a PT1000 one very hot
        case 'pot': return 3; // an open pot reads as the top of the knob's range
        case 'ma': return t.rng[0] - 0.25 * (t.rng[1] - t.rng[0]); // 0 mA: below range
        case 'contact': return this.fromRaw(t, false);
        case 'mv': return 0;
        case 'ao': case 'vin': return 0;
        default: return false;
      }
    }
    // The pair shorted together.
    shorted(t) {
      switch (t.sig) {
        case 'ntc': return CURVES[this.cfgOf(t)].rtd ? -40 : 150;
        case 'pot': return -3;
        case 'ma': return t.rng[0] - 0.25 * (t.rng[1] - t.rng[0]); // shorted at the input, the loop current bypasses the 250 Ω: 0 mA
        case 'contact': return this.fromRaw(t, true);
        default: return this.open(t);
      }
    }
    /* ---------- Pins, cores and power ---------- */
    // The pins a terminal has: an input or analogue output has its signal screw (s) and its 0 V (m); a relay its
    // common (c, fed from the panel's 24 V AC) and its normally open contact (no); a fan speed group a shared
    // common and one contact per speed (l, me, h). The panel itself has G (24 V AC), G0 (0 V) and, on outstations,
    // DC (+24 V DC for loop-powered transmitters).
    pinsOf(t) { return t.sig === 'mv' ? ['c', 'l', 'me', 'h'] : t.io === 'DO' ? ['c', 'no'] : ['s', 'm']; }
    supplies(ctl) { const nd = this.B.net.node(ctl); return nd && nd.kind === 'os' ? ['G', 'G0', 'DC'] : ['G', 'G0']; }
    // What a pin name means: { t, part } for a terminal's screw, { ctl, sup } for a supply terminal, { cid } for a loose core end.
    pin(name) {
      if (!name) return null;
      if (name.startsWith('core:')) { const cid = name.slice(5); return cid in this.home ? { cid, ctl: this.byKey[this.home[cid]].ctl } : null; }
      // At the field end: a core lifted off its device ('fcore:'), and the device's own terminal it came off ('fdev:').
      if (name.startsWith('fcore:')) { const cid = name.slice(6); return cid in this.home ? { fcore: cid, ctl: this.byKey[this.home[cid]].ctl } : null; }
      if (name.startsWith('fdev:')) { const cid = name.slice(5); return cid in this.home ? { fdev: cid, ctl: this.byKey[this.home[cid]].ctl } : null; }
      const dot = name.lastIndexOf('.');
      if (dot > 0) { const t = this.byKey[name.slice(0, dot)]; return t ? { t, part: name.slice(dot + 1), ctl: t.ctl } : null; }
      const i = name.lastIndexOf(':');
      return i > 0 ? { ctl: name.slice(0, i), sup: name.slice(i + 1) } : null;
    }
    pinName(name) {
      const p = this.pin(name);
      if (!p) return name;
      if (p.cid) { const t = this.byKey[this.home[p.cid]]; return `the loose core from ${t.dev}`; }
      if (p.fcore) { const t = this.byKey[this.home[p.fcore]]; return `the core lifted off ${t.dev}`; }
      if (p.fdev) { const t = this.byKey[this.home[p.fdev]]; return `${t.dev}’s own terminal`; }
      if (p.sup) return p.sup;
      const lab = { s: p.t.io === 'AO' ? 'Y' : '', m: '⊥', c: 'C', no: 'NO', l: 'L', me: 'M', h: 'H' }[p.part];
      return p.t.name + (lab ? ' ' + lab : '');
    }
    cidOf(t) { return t && t.eq ? t.eq + '|' + t.tag : null; }
    where(cid) { return cid in this.pos ? this.pos[cid] : this.home[cid]; }
    // The core on a terminal now, or null.
    coreOn(key) {
      if (key in this.on) return this.on[key];
      const c = this.cidOf(this.byKey[key]);
      return c && !(c in this.pos) ? c : null;
    }
    // Is the controller alive? Its own power (outstation supply, floor panel 24 V, FCU isolator) and its fuse.
    powered(ctl) {
      const B = this.B, nd = B.net.node(ctl);
      if (!nd || this.fuse[ctl]) return false;
      if (nd.kind === 'os') return B.net.osPowered(ctl);
      if (nd.kind === 'fc') return !B.net.fcDead(nd.floor);
      if (nd.kind === 'fcu') return !nd.eq.iso && !nd.eq.faults.ctrlDead && B.lv.ok('floors');
      return true;
    }

    /* ---------- What the wiring does ---------- */
    // The value as wired: for an input, what the controller reads; for an output, what the device gets.
    see(eq, tag, v) {
      const m = this.byEq[eq.id], t = m && m[tag];
      if (!t) return v;
      const cid = this.cidOf(t);
      this.field[cid] = v;
      this.fieldT[cid] = this.B.sim.t;
      // Lifted at the device: the controller's end sees an open circuit, and the device gets nothing.
      if (this.flift[cid] && this.fvia !== cid) return this.open(t);
      return t.io === 'UI' ? this.readIn(t, cid, v) : this.drive(t, cid, v);
    }
    // What an input terminal reads, with whatever core is on it.
    readIn(t, cid, v) {
      if (this.dead[t.key]) return this.fromVolts(t, 0); // a damaged input reads 0 V whatever is on it
      if (this.jx[t.key] === 'short' || this.linked(t.key + '.s')) return this.shorted(t);
      const c = this.via && this.via.key === t.key ? this.via.cid : this.coreOn(t.key);
      if (c === cid) return this.mismatched(t) ? this.fromRaw(t, this.raw(t, v)) : v;
      if (!c) return this.open(t);
      return this.carry(t, c);
    }
    // What the device on the end of an output's core gets: the output of whichever terminal the core is on.
    drive(t, cid, v) {
      const at = this.via && this.via.cid === cid ? this.via.key : this.where(cid);
      if (!at) return this.open(t);
      const T = this.byKey[at], j = this.jx[at];
      if (j && j.startsWith('bridge') && SIG[T.sig || (T.io === 'DO' ? 'relay' : 'ao')].fam === SIG[t.sig].fam) return t.sig === 'mv' ? +(j.split(':')[1] || 3) : true;
      if (this.dead[at] || j === 'short' || this.linked(at + '.s')) return this.open(t);
      if (at === t.key) return v;
      if (!T.sig || SIG[T.sig].fam !== SIG[t.sig].fam) return this.open(t);
      const c = this.cidOf(T);
      if (this.fieldT[c] !== this.B.sim.t) this.refresh(c, T);
      return c in this.field ? this.fromRaw(t, this.raw(T, this.field[c])) : this.open(t);
    }
    // An input terminal with another device's core on it: it reads that device, if it can make sense of it.
    carry(t, c) {
      if (this.flift[c] && this.fvia !== c) return this.open(t);
      const D = this.byKey[this.home[c]];
      if (!D || !D.sig || SIG[D.sig].fam !== SIG[t.sig].fam) return this.open(t);
      if (this.fieldT[c] !== this.B.sim.t) this.refresh(c, D);
      return c in this.field ? this.fromRaw(t, this.raw(D, this.field[c])) : this.open(t);
    }
    // The other device may not have been read this second (a pump the BMS is not calling): read it now.
    refresh(c, T) {
      if (this.busy) return;
      this.busy = true;
      try {
        const p = this.pointOf(T), val = p ? p.get() : undefined;
        if (T.io !== 'UI' && val !== undefined) { this.field[c] = val; this.fieldT[c] = this.B.sim.t; }
      } catch (e) { /* leave it */ } finally { this.busy = false; }
    }
    // A voltage on an input's terminals, as that input makes sense of it (for a damaged input: 0 V).
    fromVolts(t, V) {
      switch (t.sig) {
        case 'ntc': case 'pot': return this.fromRaw(t, V >= 4.95 ? Infinity : (10000 * Math.max(V, 0)) / (5 - V));
        case 'ma': return this.fromRaw(t, V / 0.25);
        case 'vin': return this.fromRaw(t, V);
        case 'contact': case 'pulse': return this.fromRaw(t, V < 2);
      }
      return this.open(t);
    }
    // The meter on mA, straight across a terminal's screws, shorts them like a jumper.
    linked(pinA) { const L = this.mlink; if (!L) return false; const k = pinA.slice(0, -2); return (L.a === pinA && this.zeroPin(L.b, k)) || (L.b === pinA && this.zeroPin(L.a, k)); }
    zeroPin(name, key) { const p = this.pin(name); return !!p && ((p.t && p.part === 'm') || p.sup === 'G0') && (!key || p.ctl === this.byKey[key].ctl); }

    /* ---------- Changing the wiring by hand ---------- */
    sync() {
      this.on = {};
      for (const c in this.pos) if (c in this.home) this.on[this.home[c]] = null;
      // Two cores can never share a terminal: one that would land on an occupied terminal hangs loose instead.
      for (const c in this.pos) {
        const k = this.pos[c];
        if (!k) continue;
        const own = this.cidOf(this.byKey[k]);
        if ((own && own !== c && !(own in this.pos)) || this.on[k]) { this.pos[c] = null; continue; }
        this.on[k] = c;
      }
      this.jx = {};
      for (const j of this.jumps) this.jumpEffect(j);
      let typed = Object.keys(this.sensor).length > 0 || Object.keys(this.span).length > 0;
      if (!typed) for (const k in this.byKey) { const t = this.byKey[k]; if (t.cfg || (t.rng0 && (t.rng[0] !== t.rng0[0] || t.rng[1] !== t.rng0[1]))) { typed = true; break; } }
      this.any = Object.keys(this.pos).length > 0 || this.jumps.length > 0 || Object.keys(this.dead).length > 0 || !!this.via || !!this.mlink || typed || Object.keys(this.flift).length > 0 || !!this.fvia;
      if (!this.any) { this.field = {}; this.fieldT = {}; }
      this.ver++;
    }
    // Lift a core off its device's terminal at the field end, or land it again.
    fieldLift(cid, on) {
      if (!(cid in this.home)) return;
      if (on) this.flift[cid] = true; else delete this.flift[cid];
      if (!on && this.fvia === cid) this.fvia = null;
      this.sync();
    }
    // Pull a core out of its terminal: it hangs loose, bare copper showing.
    pull(cid) {
      if (!(cid in this.home) || this.pos[cid] === null) return false;
      this.pos[cid] = null;
      this.sync();
      return true;
    }
    // Push a loose core into an empty terminal of the same controller (its own, or another).
    push(cid, key) {
      const T = this.byKey[key];
      if (!T || !(cid in this.home) || this.byKey[this.home[cid]].ctl !== T.ctl) return false;
      const occ = this.coreOn(key);
      if (occ && occ !== cid) return false;
      if (T.sig === 'mv' || this.byKey[this.home[cid]].sig === 'mv') { if (key !== this.home[cid]) return false; }
      if (key === this.home[cid]) delete this.pos[cid];
      else this.pos[cid] = key;
      this.sync();
      return true;
    }
    // Jumper leads between two pins, and what they do. Returns the jumper's id, or null.
    addJump(a, b) {
      const A = this.pin(a), Bp = this.pin(b);
      if (!A || !Bp || a === b || A.cid || Bp.cid || A.ctl !== Bp.ctl) return null;
      const id = 'j' + ++this.seq;
      this.jumps.push({ id, a, b });
      this.sync();
      this.tick();
      return id;
    }
    dropJump(id) { const n = this.jumps.length; this.jumps = this.jumps.filter((j) => j.id !== id); if (this.jumps.length !== n) this.sync(); }
    // What a pin is joined to inside the panel: 'zero' (0 V), 'ac' (24 V AC), 'dc' (24 V DC), 'in' (an input),
    // 'ao' (an analogue output) or 'out' (a relay's output contact).
    kindOf(name) {
      const p = this.pin(name);
      if (!p || p.cid) return null;
      if (p.sup) return p.sup === 'G0' ? 'zero' : p.sup === 'G' ? 'ac' : 'dc';
      if (p.part === 'm') return 'zero';
      if (p.part === 'c') return 'ac';
      if (p.part === 's') return p.t.io === 'AO' ? 'ao' : 'in';
      return 'out';
    }
    jumpEffect(j) {
      const A = this.pin(j.a), Bp = this.pin(j.b), ka = this.kindOf(j.a), kb = this.kindOf(j.b);
      const both = (x, y) => (ka === x && kb === y) || (ka === y && kb === x);
      const pick = (k) => (ka === k ? A : Bp);
      if (both('in', 'zero') || both('ao', 'zero')) { this.jx[pick(ka === 'zero' ? kb : ka).t.key] = 'short'; return; }
      // Across a relay's common and its contact (or 24 V AC straight onto the contact): the device runs.
      if (both('ac', 'out')) {
        const o = pick('out'), c = pick('ac');
        if (c.t && c.t.key !== o.t.key) return;
        this.jx[o.t.key] = o.t.sig === 'mv' ? 'bridge:' + ({ l: 1, me: 2, h: 3 }[o.part] || 3) : 'bridge';
      }
    }
    // Things that happen once a second: 24 V AC on an input or an analogue output damages it; a dead short across
    // the 24 V supply blows the panel's fuse.
    tick() {
      if (!this.jumps.length) return;
      for (const j of this.jumps) {
        const ka = this.kindOf(j.a), kb = this.kindOf(j.b), A = this.pin(j.a), Bp = this.pin(j.b);
        if (!this.powered(A.ctl)) continue;
        const hot = (k, p) => k === 'ac' || (k === 'out' && this.relayClosed(p.t, p.part));
        if ((hot(ka, A) && kb === 'zero') || (hot(kb, Bp) && ka === 'zero') || (ka === 'dc' && kb === 'zero') || (kb === 'dc' && ka === 'zero')) { this.blow(A.ctl); continue; }
        for (const [k, p, ko] of [[ka, A, kb], [kb, Bp, ka]]) {
          if ((k === 'in' || k === 'ao') && (ko === 'ac' || (ko === 'out' && this.relayClosed((k === ka ? Bp : A).t, (k === ka ? Bp : A).part))) && !this.dead[p.t.key]) {
            this.dead[p.t.key] = true;
            this.zap[p.t.key] = this.B.sim.t;
            this.sync();
            if (this.B.sim.emit) this.B.sim.emit('ioDamage', p.t);
          }
        }
      }
    }
    blow(ctl) {
      if (this.fuse[ctl]) return;
      this.fuse[ctl] = true;
      this.sync();
      if (this.B.sim.emit) this.B.sim.emit('ioFuse', ctl);
    }
    // A new fuse goes in; it blows again straight away if the short is still there.
    fixFuse(ctl) { if (!this.fuse[ctl]) return true; delete this.fuse[ctl]; this.sync(); this.tick(); return !this.fuse[ctl]; }
    // Is a relay output's contact made? (The controller's command, or a jumper across it.)
    relayClosed(t, part) {
      if (!t || t.io !== 'DO') return false;
      const j = this.jx[t.key];
      if (j && j.startsWith('bridge')) return t.sig !== 'mv' || +j.split(':')[1] === { l: 1, me: 2, h: 3 }[part];
      if (!this.powered(t.ctl) || !t.sig) return false;
      const v = this.value(t);
      if (t.sig === 'mv') { const sp = typeof v === 'string' ? ['Off', 'Low', 'Med', 'High'].indexOf(v) : v | 0; return sp > 0 && sp === { l: 1, me: 2, h: 3 }[part]; }
      return !!v;
    }
    // Re-map a point onto a spare terminal of the same kind, in the controller's set-up (the drawings get marked up
    // to match). Used when an input is damaged: move its core to the spare and point the software at the spare.
    remap(a, b) {
      const A = this.byKey[a], S = this.byKey[b];
      if (!A || !S || A === S || A.spare || !S.spare || A.io !== S.io || A.ctl !== S.ctl || A.sig === 'mv') return false;
      const F = ['sig', 'eq', 'tag', 'desc', 'units', 'kind', 'dev', 'also', 'nc', 'rng', 'rng0', 'vs', 'spare', 'cfg'];
      const tmp = {};
      for (const f of F) { tmp[f] = A[f]; A[f] = S[f]; S[f] = tmp[f]; }
      for (const f of F) if (A[f] === undefined) delete A[f];
      const cid = this.cidOf(S);
      this.byEq[S.eq][S.tag] = S;
      for (const al of S.also || []) { const [e, tg] = al.split(' '); if (this.byEq[e]) this.byEq[e][tg] = S; }
      this.home[cid] = b;
      if (this.pos[cid] === b) delete this.pos[cid];
      this.remapped[cid] = { from: (this.remapped[cid] || {}).from || a, to: b };
      this.sync();
      return true;
    }

    /* ---------- The older, simpler ways in (scenarios, the head end list, tests) ---------- */
    lift(key) { const c = this.cidOf(this.byKey[key]); if (c) this.pull(c); }
    short(key) { const t = this.byKey[key]; if (t && t.io === 'UI' && !t.spare && !this.jx[key]) this.addJump(key + '.s', key + '.m'); }
    // Put a terminal's own core back on it (a stranger's core on it comes off first), and take any jumper off it.
    land(key) {
      const t = this.byKey[key], c = this.cidOf(t);
      this.jumps = this.jumps.filter((j) => !(j.a.startsWith(key + '.') || j.b.startsWith(key + '.')));
      if (c) {
        const occ = this.coreOn(key);
        if (occ && occ !== c) this.pos[occ] = null;
        delete this.pos[c];
      }
      this.sync();
    }
    cross(a, b) {
      const ca = this.cidOf(this.byKey[a]), cb = this.cidOf(this.byKey[b]);
      if (a === b || !ca || !cb) return;
      this.pos[ca] = b;
      this.pos[cb] = a;
      this.sync();
    }
    uncross(a) { const ca = this.cidOf(this.byKey[a]), b = ca && this.pos[ca], cb = b && this.cidOf(this.byKey[b]); if (cb && this.pos[cb] === a) { delete this.pos[ca]; delete this.pos[cb]; this.sync(); } }
    // Back as drawn: its own core home, a stranger's core sent home too, no jumper on it. Damage stays.
    asDrawn(key) {
      if (key.startsWith('flift:')) return this.fieldLift(key.slice(6), false);
      if (key.startsWith('jump:')) return this.dropJump(key.slice(5));
      { const c0 = this.byKey[key] && this.cidOf(this.byKey[key]); if (c0 && this.flift[c0]) { delete this.flift[c0]; if (this.fvia === c0) this.fvia = null; } }
      if (key.startsWith('fuse:')) return this.fixFuse(key.slice(5));
      const occ = this.coreOn(key), c = this.cidOf(this.byKey[key]);
      this.jumps = this.jumps.filter((j) => !(j.a.startsWith(key + '.') || j.b.startsWith(key + '.')));
      if (c) delete this.pos[c];
      if (occ && occ !== c) delete this.pos[occ];
      this.sync();
    }
    stateOf(key) {
      const t = this.byKey[key];
      if (!t) return '';
      if (this.dead[key]) return 'dead';
      const j = this.jx[key];
      if (j === 'short') return 'short';
      if (j) return 'bridge';
      const c = this.cidOf(t);
      if (c && c in this.pos) return this.pos[c] ? 'moved' : 'lifted';
      if (key in this.on) return this.on[key] ? 'crossed' : 'lifted';
      return '';
    }
    // By point, for scenarios: lift('LTHW|TR'), cross('TT-LTHW|TF', 'LTHW|TR').
    liftPt(pt) { const t = this.at(pt); if (t) this.lift(t.key); return t; }
    shortPt(pt) { const t = this.at(pt); if (t) this.short(t.key); return t; }
    crossPts(a, b) { const ta = this.at(a), tb = this.at(b); if (ta && tb) this.cross(ta.key, tb.key); return ta && tb; }
    okPt(pt) { const t = this.at(pt); return !t || (!this.stateOf(t.key) && !this.dead[t.key]); }

    /* ---------- Input types ---------- */
    // The curve an input is set up for, and the curve of the sensor on the end of a terminal's own core.
    cfgOf(t) { return (t && t.cfg) || '10k'; }
    devOf(t) { const c = this.cidOf(t); return (c && this.sensor[c]) || '10k'; }
    // Set an input up for a kind of sensor (from the laptop, plugged in at the panel).
    setType(key, k) {
      const t = this.byKey[key];
      if (!t || t.io !== 'UI' || t.sig !== 'ntc' || !CURVES[k]) return false;
      if (k === '10k') delete t.cfg;
      else t.cfg = k;
      this.sync();
      return true;
    }
    // A different kind of sensor fitted on the end of a point's core (scenarios, Break it).
    fitSensor(pt, k) {
      const t = this.at(pt), c = t && this.cidOf(t);
      if (!c || t.sig !== 'ntc' || !CURVES[k]) return false;
      if (k === '10k') delete this.sensor[c];
      else this.sensor[c] = k;
      this.sync();
      return true;
    }
    // A 4–20 mA transmitter's range, and setting an input's scaling to match it (from the laptop).
    spanOf(t) { const c = this.cidOf(t); return (c && this.span[c]) || t.rng0 || t.rng; }
    setRange(key, lo, hi) {
      const t = this.byKey[key];
      if (!t || t.io !== 'UI' || t.sig !== 'ma' || !(hi > lo)) return false;
      t.rng = [lo, hi];
      this.sync();
      return true;
    }
    fitSpan(pt, lo, hi) {
      const t = this.at(pt), c = t && this.cidOf(t);
      if (!c || t.sig !== 'ma' || !(hi > lo)) return false;
      const d = t.rng0 || t.rng;
      if (lo === d[0] && hi === d[1]) delete this.span[c];
      else this.span[c] = [lo, hi];
      this.sync();
      return true;
    }
    rangeText(R, u) { return `${OS.f0(R[0])}–${OS.f0(R[1])} ${u || ''}`.trim(); }
    // Does what is on the terminal follow a different curve or range from the one the input is set up for?
    mismatched(t) {
      if (t.sig === 'ntc') return this.devOf(t) !== this.cfgOf(t);
      if (t.sig === 'ma') { const R = this.spanOf(t); return R[0] !== t.rng[0] || R[1] !== t.rng[1]; }
      return false;
    }
    // Inputs set up for one curve or range with another kind of sensor or transmitter on them.
    mismatches(eqId) {
      const out = [];
      for (const t of eqId ? this.termsOf(eqId) : Object.values(this.byKey)) {
        if (t.io !== 'UI' || t.spare || !this.mismatched(t)) continue;
        if (t.sig === 'ntc') out.push({ t, cid: this.cidOf(t), kind: 'curve', dev: this.devOf(t), cfg: this.cfgOf(t), devName: CURVES[this.devOf(t)].name, cfgName: CURVES[this.cfgOf(t)].name });
        else out.push({ t, cid: this.cidOf(t), kind: 'range', dev: this.spanOf(t), cfg: t.rng, devName: this.rangeText(this.spanOf(t), t.units) + ' transmitter', cfgName: this.rangeText(t.rng, t.units) + ' scaling' });
      }
      return out;
    }
    // Set an input up to match what is fitted (a controls engineer's callout).
    matchUp(m) { return m.kind === 'curve' ? this.setType(m.t.key, m.dev) : this.setRange(m.t.key, m.dev[0], m.dev[1]); }
    // What you would notice looking the kit over: a sensor or transmitter that is not the one the drawings show.
    notes(eqId) {
      const out = [];
      for (const t of this.termsOf(eqId)) {
        if (t.io !== 'UI' || t.spare) continue;
        const what = String(t.desc || t.tag).toLowerCase();
        if (t.sig === 'ntc' && this.devOf(t) !== '10k') out.push(`The ${what} sensor is a replacement. Its label says ${CURVES[this.devOf(t)].name}.`);
        if (t.sig === 'ma' && this.span[this.cidOf(t)]) out.push(`The ${what} transmitter is a replacement. Its label says ${this.rangeText(this.spanOf(t), t.units)} = 4–20 mA.`);
      }
      return out;
    }
    // Every input back on the curve and range the drawings show, with the drawings' sensors fitted.
    resetTypes() {
      this.sensor = {};
      this.span = {};
      for (const k in this.byKey) { const t = this.byKey[k]; delete t.cfg; if (t.rng0) t.rng = t.rng0.slice(); }
      this.sync();
    }
    // Everything not as drawn, in words, for the head end's list.
    changes() {
      const out = [];
      const what = (t) => (t.spare ? 'spare terminal' : `${t.dev} (${t.tag})`);
      for (const c in this.pos) {
        const h = this.byKey[this.home[c]], at = this.pos[c];
        if (!h) continue;
        out.push({ key: h.key, t: h, state: at ? 'moved' : 'lifted', text: at ? `${h.ctl} ${h.name}: its core is on ${this.byKey[at].name} instead — ${what(h)}.` : `${h.ctl} ${h.name}: core lifted off the terminal — ${what(h)}.` });
      }
      for (const j of this.jumps) {
        const p = this.pin(j.a), t = p.t || null;
        out.push({ key: 'jump:' + j.id, t: t || { ctl: p.ctl, name: p.sup, key: p.ctl + ':' + p.sup }, state: 'jumper', text: `${p.ctl}: a jumper lead from ${this.pinName(j.a)} to ${this.pinName(j.b)}.` });
      }
      for (const c in this.flift) { const h = this.byKey[this.home[c]]; if (h) out.push({ key: 'flift:' + c, t: h, state: 'flifted', text: `${h.dev} (${h.tag}): its core is lifted off the device’s terminal at the field end.` }); }
      for (const k in this.dead) { const t = this.byKey[k]; out.push({ key: k, t, state: 'dead', text: `${t.ctl} ${t.name}: damaged — 24 V AC was put on it. It reads 0 V whatever is connected.` }); }
      for (const ctl in this.fuse) out.push({ key: 'fuse:' + ctl, t: { ctl, name: 'F1', key: ctl + ':F1' }, state: 'fuse', text: `${ctl}: the panel’s 24 V fuse has blown. The controller is dead.` });
      return out;
    }

    /* ---------- Readings, for the controller and wiring views ---------- */
    pointOf(t) {
      const eq = t.eq && this.B.eq[t.eq];
      return eq ? eq.points().find((p) => p.tag === t.tag) : null;
    }
    // What the BMS holds for the point: for an input the value it reads, for an output the value it sends.
    value(t) {
      const p = this.pointOf(t);
      if (!p) return undefined;
      try { return p.get(); } catch (e) { return undefined; }
    }
    // What a device on an output terminal is actually getting.
    devValue(t) {
      const v = this.value(t), c = this.cidOf(t);
      if (!this.any || !c) return v;
      return this.drive(t, c, v);
    }
    // A reading in words, as a meter would show it, for a value on this terminal.
    rawText(t, v) {
      if (t.spare) return 'nothing connected';
      if (t.io === 'UI' && t.sig === 'ntc') return this.ohmsText(t);
      if (v === undefined) return '—';
      const r = this.raw(t, typeof v === 'string' ? ['Off', 'Low', 'Med', 'High'].indexOf(v) : v, t.io === 'UI' ? 'cfg' : undefined);
      switch (t.sig) {
        case 'ntc': case 'pot': return !isFinite(r) ? 'OL — open circuit' : r < 50 ? '0 Ω — short circuit' : r >= 1000 ? (r / 1000).toFixed(2) + ' kΩ' : r.toFixed(0) + ' Ω';
        case 'ma': return r < 0.5 ? '0.00 mA — loop open' : r > 21 ? OS.f1(Math.min(r, 99)) + ' mA — over range' : r.toFixed(2) + ' mA';
        case 'vin': case 'ao': return r.toFixed(2) + ' V DC';
        case 'contact': return r ? 'closed — 0 V across it' : 'open — 24 V DC across it';
        case 'pulse': return r ? 'pulsing' : 'no pulses';
        case 'relay': return r ? 'closed — 24 V AC out' : 'open — 0 V AC';
        case 'mv': return r ? ['', 'low', 'medium', 'high'][r] + ' speed relay closed' : 'all three open';
      }
      return String(r);
    }
    // The ohms on a temperature input's terminals now, from whatever sensor is on them, as a meter would read them.
    ohmsText(t) {
      if (this.dead[t.key]) return 'damaged input';
      if (this.jx[t.key] === 'short' || this.linked(t.key + '.s')) return '0 Ω — short circuit';
      const c = this.via && this.via.key === t.key ? this.via.cid : this.coreOn(t.key), D = c && this.byKey[this.home[c]];
      if (!c) return 'OL — open circuit';
      if (!D || !D.sig || SIG[D.sig].fam !== 'ohm') return 'not a sensor';
      const v = this.any && c in this.field ? this.field[c] : this.value(D);
      if (v === undefined) return '—';
      const r = this.raw(D, v);
      return !isFinite(r) ? 'OL — open circuit' : r < 50 ? '0 Ω — short circuit' : r >= 1000 ? (r / 1000).toFixed(2) + ' kΩ' : r.toFixed(0) + ' Ω';
    }
    fmt(t, v) {
      if (v === undefined || v === null) return '—';
      if (typeof v === 'boolean') return v ? 'ON' : 'OFF';
      if (typeof v === 'number') return isFinite(v) ? (Math.abs(v) >= 100 ? OS.f0(v) : OS.f1(v)) + (t.units ? ' ' + t.units : '') : '—';
      return String(v);
    }
    // Everything a row in the I/O list needs.
    row(t) {
      if (t.spare) return { t, state: this.stateOf(t.key), val: '—', term: 'nothing connected', dev: '', bad: false };
      const v = this.value(t), state = this.stateOf(t.key);
      const out = { t, state, val: this.fmt(t, v) };
      if (t.io === 'UI') {
        out.term = this.rawText(t, v);
        out.bad = (t.sig === 'ntc' && (v <= -39.9 || v >= 149.9)) || (t.sig === 'ma' && (v < t.rng[0] - 0.05 * (t.rng[1] - t.rng[0]) || v > t.rng[1] * 1.06));
      } else {
        out.term = this.rawText(t, v);
        const dv = this.devValue(t);
        out.dev = this.rawText(t, dv);
        out.bad = out.dev !== out.term;
      }
      return out;
    }
  }
  OS.IO = IO;
})(typeof window !== 'undefined' ? window : globalThis);
