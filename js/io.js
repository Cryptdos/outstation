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
      this.st = {}; // terminal key -> 'lifted' | 'short'
      this.x = {}; // terminal key -> the terminal its wire is crossed with
      this.field = {}; // terminal key -> the value at its device end, for crossed wires
      this.fieldT = {}; // terminal key -> when that value was last seen
      this.busy = false;
      this.any = false; // fast path: nothing touched, every value passes straight through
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
        if (sig === 'ma') t.rng = cap && cap.ma ? cap.ma : [0, 100];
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
      // Spare terminals, as any real controller has.
      for (const c of Object.values(this.ctl)) {
        const kind = B.net.node(c.id).kind;
        const spares = kind === 'os' ? { UI: 2, AO: 1, DO: 1 } : kind === 'fc' ? { UI: 2, DO: 1 } : { UI: 1 };
        for (const k in spares) for (let i = 0; i < spares[k]; i++) this.add(c, { ctl: c.id, spare: true, sig: null, io: k, desc: 'Spare', also: [] }, k);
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
      if (t.eq) (this.byEq[t.eq] = this.byEq[t.eq] || {})[t.tag] = t;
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
    raw(t, v) {
      switch (t.sig) {
        case 'ntc': return v <= -39.9 ? Infinity : v >= 149.9 ? 0 : OS.ntcOhms(v);
        case 'pot': return v >= 3.5 ? Infinity : v <= -3.5 ? 0 : 5000 + (clamp(v, -3, 3) / 3) * 5000;
        case 'ma': return 4 + (16 * (v - t.rng[0])) / (t.rng[1] - t.rng[0]);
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
        case 'ntc': return !isFinite(r) ? -40 : r < 50 ? 150 : OS.ntcTemp(r);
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
        case 'ntc': return -40;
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
        case 'ntc': return 150;
        case 'pot': return -3;
        case 'ma': return t.rng[1] + 0.25 * (t.rng[1] - t.rng[0]); // the full loop current: over range
        case 'contact': return this.fromRaw(t, true);
        default: return this.open(t);
      }
    }
    // The value as wired: for an input, what the controller reads; for an output, what the device gets.
    see(eq, tag, v) {
      const m = this.byEq[eq.id], t = m && m[tag];
      if (!t) return v;
      this.field[t.key] = v;
      this.fieldT[t.key] = this.B.sim.t;
      const s = this.st[t.key];
      if (s === 'lifted') return this.open(t);
      if (s === 'short') return this.shorted(t);
      const xk = this.x[t.key];
      if (xk) {
        const o = this.byKey[xk];
        if (!o.sig || SIG[o.sig].fam !== SIG[t.sig].fam) return this.open(t);
        // The other device may not have been read this second (a pump the BMS is not calling): read it now.
        if (!this.busy && this.fieldT[xk] !== this.B.sim.t) {
          this.busy = true;
          try {
            const p = this.pointOf(o), val = p ? p.get() : undefined;
            if (o.io !== 'UI' && val !== undefined) { this.field[xk] = val; this.fieldT[xk] = this.B.sim.t; }
          } catch (e) { /* leave it */ } finally { this.busy = false; }
        }
        if (!(xk in this.field)) return v;
        return this.fromRaw(t, this.raw(o, this.field[xk]));
      }
      return v;
    }

    /* ---------- Changing the wiring ---------- */
    sync() {
      this.any = Object.keys(this.st).length > 0 || Object.keys(this.x).length > 0;
      if (!this.any) { this.field = {}; this.fieldT = {}; }
    }
    lift(key) { if (this.byKey[key]) { this.st[key] = 'lifted'; this.sync(); } }
    short(key) { const t = this.byKey[key]; if (t && t.io === 'UI' && !t.spare) { this.st[key] = 'short'; this.sync(); } }
    land(key) { delete this.st[key]; this.sync(); }
    cross(a, b) {
      if (a === b || !this.byKey[a] || !this.byKey[b]) return;
      this.uncross(a);
      this.uncross(b);
      this.x[a] = b;
      this.x[b] = a;
      this.sync();
    }
    uncross(a) { const b = this.x[a]; if (b) { delete this.x[b]; delete this.x[a]; } this.sync(); }
    // Back as drawn: on its own terminal, nothing shorted, nothing crossed.
    asDrawn(key) { delete this.st[key]; this.uncross(key); this.sync(); }
    stateOf(key) { return this.st[key] || (this.x[key] ? 'crossed' : ''); }
    // By point, for scenarios: lift('LTHW|TR'), cross('TT-LTHW|TF', 'LTHW|TR').
    liftPt(pt) { const t = this.at(pt); if (t) this.lift(t.key); return t; }
    shortPt(pt) { const t = this.at(pt); if (t) this.short(t.key); return t; }
    crossPts(a, b) { const ta = this.at(a), tb = this.at(b); if (ta && tb) this.cross(ta.key, tb.key); return ta && tb; }
    okPt(pt) { const t = this.at(pt); return !t || !this.stateOf(t.key); }
    // Everything not wired as drawn, in words, for the head end's list.
    changes() {
      const out = [];
      for (const key of new Set([...Object.keys(this.st), ...Object.keys(this.x)])) {
        const t = this.byKey[key];
        if (!t) continue;
        const s = this.stateOf(key);
        const what = t.spare ? 'spare terminal' : `${t.dev} (${t.tag})`;
        const text = s === 'lifted' ? `${t.ctl} ${t.name}: wire lifted off the terminal — ${what}.`
          : s === 'short' ? `${t.ctl} ${t.name}: the pair is shorted together — ${what}.`
            : `${t.ctl} ${t.name}: wire landed on ${this.x[key].split(':')[1]} instead — ${what}.`;
        out.push({ key, t, state: s, text });
      }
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
      const v = this.value(t);
      const s = this.st[t.key];
      if (s) return this.open(t);
      const xk = this.x[t.key];
      if (xk) {
        const o = this.byKey[xk];
        if (!o.sig || SIG[o.sig].fam !== SIG[t.sig].fam) return this.open(t);
        return this.fromRaw(t, this.raw(o, this.value(o)));
      }
      return v;
    }
    // A reading in words, as a meter would show it, for a value on this terminal.
    rawText(t, v) {
      if (t.spare) return 'nothing connected';
      if (v === undefined) return '—';
      const r = this.raw(t, typeof v === 'string' ? ['Off', 'Low', 'Med', 'High'].indexOf(v) : v);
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
