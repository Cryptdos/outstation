/* Outstation — the multimeter. What a real meter reads with its two probes on points in a control panel: terminal
   screws, the panel's supply terminals, or the bare end of a core that has been pulled out. No DOM.

   The input circuits are built the way most universal inputs are: a resistance input feeds its sensor from 5 V
   through 10 kΩ and reads how the 5 V divides; a digital input wets its contact with 24 V DC through 4.7 kΩ; a
   4–20 mA input reads the loop current across a 250 Ω resistor; a voltage input is high impedance. Relay outputs
   switch the panel's 24 V AC out to a coil or an actuator. Everything is measured against the panel's 0 V (G0). */
(function (G) {
  const OS = G.OS;

  const RPU = 10000, VPU = 5; // resistance input: 10 kΩ pull-up to 5 V
  const RWET = 4700, VWET = 24; // digital input: 24 V DC wetting through 4.7 kΩ
  const RBUR = 250; // 4–20 mA input burden
  const RVIN = 100000; // 0–10 V input
  const COIL = 150; // a starter or relay coil, 24 V AC
  const RY = 100000; // an actuator's 0–10 V signal input
  const WIND = 1.8; // the panel transformer's 24 V winding
  const RAO = 1000; // an analogue output stage, current limited
  const FUSE = 0.44; // the meter's 440 mA fuse
  const par = (a, b) => (!isFinite(a) ? b : !isFinite(b) ? a : (a * b) / (a + b));

  const MODES = [
    { k: 'off', label: 'OFF' },
    { k: 'vac', label: 'V~', unit: 'V', sym: '~' },
    { k: 'vdc', label: 'V⎓', unit: 'V', sym: '⎓' },
    { k: 'ohm', label: 'Ω', unit: 'Ω' },
    { k: 'ma', label: 'mA', unit: 'mA', sym: '⎓' },
  ];

  class Meter {
    constructor(B) {
      this.B = B;
      this.mode = 'vdc';
      this.red = null; // pin names (see IO.pin)
      this.black = null;
      this.fuseOK = true;
      this.popT = -1e9; // when the fuse last blew
      this.seq = 0;
    }
    static get MODES() { return MODES; }
    get io() { return this.B.io; }
    setMode(m) { if (MODES.some((x) => x.k === m)) { this.mode = m; this.apply(); } }
    place(which, pin) { this[which] = pin; this.apply(); }
    clear() { this.red = this.black = null; this.apply(); }
    replaceFuse() { this.fuseOK = true; this.apply(); }

    /* ---------- MS/TP ---------- */
    // The stretch of a floor's MS/TP trunk a pin is on, as a meter finds it: an FCU's plug (MS+, MS−) or a floor
    // controller's trunk port (N±, S±). The trunk is a daisy chain: an FCU unplugged, or with its cable cut, splits
    // it, and the plug in your hand is the end of the cable from upstream. The floor controller's end has its own
    // terminator and the bias resistors; the last FCU carries the end-of-line terminator.
    busOf(p) {
      if (!p || !p.sup || !/^(MS|N|S)[+-]$/.test(p.sup)) return null;
      const net = this.B.net, io = this.io;
      let tr, at, swap = false;
      if (p.sup.startsWith('MS')) {
        const nd = net.node(p.ctl);
        if (!nd || nd.kind !== 'fcu') return null;
        tr = nd.trunk; at = nd.idx;
        swap = nd.eq.hand.net === 'swap' || !!nd.eq.faults.polarity;
      } else {
        tr = net.trunks.find((t) => t.fc === p.ctl && t.wing === p.sup[0]);
        at = -1;
      }
      if (!tr) return null;
      const zs = tr.ids.map((id) => net.node(id).eq), last = zs.length - 1;
      const brk = zs.findIndex((z) => z.hand.net === 'unplug' || z.faults.cableCut);
      let lo = 0, hi = last, fc = true;
      if (brk >= 0) { if (at <= brk) hi = brk - 1; else { lo = brk + 1; fc = false; } }
      const eol = hi === last && !(zs[last].faults.noTerm || zs[last].hand.net === 'noterm');
      const loads = Math.max(0, hi - lo + 1) + (fc ? 1 : 0);
      const sign = (p.sup.endsWith('+') ? 1 : -1) * (swap ? -1 : 1);
      return { trunk: tr.id, key: tr.id + (fc ? ':fc' : ':far'), terms: (fc ? 1 : 0) + (eol ? 1 : 0), loads, biased: fc && io.powered(tr.fc), sign };
    }
    // Across the two wires of a stretch: its terminators (120 Ω each), each transceiver (12 kΩ) and, from the floor
    // controller, the bias resistors (680 Ω to 5 V and to 0 V). About 60 Ω with both terminators, 120 Ω with one.
    busOhms(a, b) {
      if (!a || !b || a.key !== b.key) return Infinity;
      if (a.sign === b.sign) return 0.3;
      return 1 / (a.terms / 120 + a.loads / 12000 + (a.biased ? 1 / 1360 : 0) + 1e-12);
    }

    /* ---------- What is at a pin ---------- */
    // The voltage at a pin against 0 V: { dc, ac } in volts, or { float: true } when nothing sets it.
    volts(name) {
      const io = this.io, p = io.pin(name);
      if (!p) return { float: true };
      const bus = this.busOf(p);
      if (bus) return bus.biased ? { dc: 2.5 + 0.15 * bus.sign, ac: 0 } : { float: true };
      const on = io.powered(p.ctl);
      if (p.sup) return p.sup === 'G0' ? { dc: 0, ac: 0 } : p.sup === 'G' ? { dc: 0, ac: on ? 24.3 : 0 } : { dc: on ? 24.1 : 0, ac: 0 };
      if (p.cid) return this.coreVolts(p.cid);
      if (p.fcore) { const at = io.where(p.fcore); return at ? this.volts(at + (io.byKey[at].io === 'DO' ? '.no' : '.s')) : { float: true }; }
      if (p.fdev) return this.devVolts(p.fdev);
      const t = p.t;
      if (p.part === 'm') return { dc: 0, ac: 0 };
      if (p.part === 'c') return { dc: 0, ac: on ? 24.3 : 0 };
      if (t.io === 'DO') {
        if (io.relayClosed(t, p.part)) return { dc: 0, ac: on ? 24.3 : 0 };
        // Contact open: the terminal sits at whatever the device's other end is on (0 V through its coil).
        return io.coreOn(t.key) && !io.flift[io.coreOn(t.key)] ? { dc: 0, ac: 0 } : { float: true };
      }
      if (t.io === 'AO') {
        if (!on || io.dead[t.key] || io.jx[t.key] === 'short' || !t.sig) return { dc: 0, ac: 0 };
        const c = io.coreOn(t.key), loadV = (10 * RY) / (RY + 50); // a load barely pulls it down
        const v = io.raw(t, io.value(t));
        return { dc: c ? (v * loadV) / 10 : v, ac: 0 };
      }
      return { dc: this.inVolts(t, on), ac: 0 };
    }
    // An input terminal: the voltage its own circuit makes with whatever is on it.
    inVolts(t, on) {
      const io = this.io;
      if (!on || io.dead[t.key] || io.jx[t.key] === 'short') return 0;
      const c = io.via && io.via.key === t.key ? io.via.cid : io.coreOn(t.key);
      const dev = c ? this.device(c) : null;
      const type = t.sig || 'vin'; // a spare is high impedance until it is set up
      if (type === 'ntc' || type === 'pot') {
        if (!dev) return VPU;
        if (dev.V != null) return dev.V;
        if (dev.I != null) return 22.4; // a loop transmitter on a resistance input drags it up towards its supply
        return isFinite(dev.R) ? (VPU * dev.R) / (dev.R + RPU) : VPU;
      }
      if (type === 'contact' || type === 'pulse') {
        if (!dev) return VWET;
        if (dev.V != null) return dev.V;
        if (dev.I != null) return VWET;
        return isFinite(dev.R) ? (VWET * dev.R) / (dev.R + RWET) : VWET;
      }
      if (type === 'ma') {
        if (!dev) return 0;
        if (dev.I != null) return (dev.I * RBUR) / 1000;
        return dev.V != null ? dev.V : 0;
      }
      if (!dev) return 0;
      if (dev.V != null) return dev.V;
      if (dev.I != null) return 23.6; // a current loop with no 250 Ω to flow through: the input floats up to the supply
      return 0;
    }
    // The device on the end of a core: { R } passive, { V } a voltage source, { I } a loop current, in mA.
    device(c, own) {
      const io = this.io, D = io.byKey[io.home[c]];
      if (!D || !D.sig) return null;
      if (!own && io.flift[c] && io.fvia !== c) return null; // lifted off the device at the field end
      const v = this.devVal(c, D), up = io.powered(D.ctl);
      switch (D.sig) {
        case 'ntc': case 'pot': return { R: v === undefined ? Infinity : io.raw(D, v) };
        case 'contact': case 'pulse': return { R: io.raw(D, v) ? 0.3 : Infinity };
        case 'ma': return up ? { I: Math.max(0, io.raw(D, v)) } : { R: Infinity };
        case 'vin': return up ? { V: Math.max(0, io.raw(D, v)) } : { R: Infinity };
        case 'ao': return { R: RY, out: true };
        case 'relay': case 'mv': return { R: COIL, out: true };
      }
      return null;
    }
    // What a device itself is producing: the field side of its core.
    devVal(c, D) {
      const io = this.io;
      if (io.any && c in io.field && D.io === 'UI') return io.field[c];
      if (D.io === 'UI') {
        const p = io.pointOf(D);
        if (!p) return undefined;
        try { const v = p.get(); return io.any && c in io.field ? io.field[c] : v; } catch (e) { return undefined; }
      }
      return io.value(D);
    }
    // The bare end of a core that has been pulled out.
    // A device's own terminal at the field end, with the core lifted off it: what the device does on its own.
    devVolts(c) {
      const io = this.io, D = io.byKey[io.home[c]];
      if (!D) return { float: true };
      const dev = this.device(c, true), up = io.powered(D.ctl);
      if (!dev) return { float: true };
      if (dev.I != null) return { dc: up ? 23.6 : 0, ac: 0 }; // a loop transmitter's − terminal, its + still on 24 V: no current, so it sits near the supply
      if (dev.V != null) return { dc: dev.V, ac: 0 };
      return isFinite(dev.R) ? { dc: 0, ac: 0 } : { float: true }; // passive: tied to its other terminal (0 V) through itself
    }
    coreVolts(c) {
      const io = this.io, at = io.where(c);
      if (at) return this.volts(at + (io.byKey[at].io === 'DO' ? '.no' : '.s'));
      const D = io.byKey[io.home[c]];
      if (!D) return { float: true };
      const up = io.powered(D.ctl);
      if (D.sig === 'ma') return { dc: up ? 23.6 : 0, ac: 0 }; // loop open: the whole supply, less a little, sits on its end
      if (D.sig === 'vin') return { dc: up ? Math.max(0, io.raw(D, this.devVal(c, D))) : 0, ac: 0 };
      if (D.io === 'DO') return { dc: 0, ac: 0 }; // through its coil to 0 V
      return { float: true }; // a sensor, a contact or an actuator input: nothing drives it
    }
    // Resistance from a pin to 0 V, everything dead; 'live' when something drives it.
    rz(name) {
      const io = this.io, p = io.pin(name);
      if (!p || this.busOf(p)) return Infinity;
      const on = io.powered(p.ctl);
      if (p.sup) return p.sup === 'G0' ? 0 : on ? 'live' : p.sup === 'G' ? WIND : Infinity;
      if (p.cid) {
        const at = io.where(p.cid);
        if (at) return this.rz(at + (io.byKey[at].io === 'DO' ? '.no' : '.s'));
        const dev = this.device(p.cid);
        if (!dev) return Infinity;
        return dev.V != null || dev.I != null ? 'live' : dev.R;
      }
      if (p.fcore) { const at = io.where(p.fcore); return at ? this.rz(at + (io.byKey[at].io === 'DO' ? '.no' : '.s')) : Infinity; }
      if (p.fdev) { const dev = this.device(p.fdev, true); if (!dev) return Infinity; return dev.V != null || dev.I != null ? 'live' : dev.R; }
      const t = p.t;
      if (p.part === 'm') return 0;
      if (on) return 'live';
      if (p.part === 'c') return WIND;
      const c = io.coreOn(t.key), dev = c ? this.device(c) : null;
      if (dev && (dev.V != null || dev.I != null)) return 'live';
      const devR = dev ? dev.R : Infinity;
      if (t.io === 'DO') return io.relayClosed(t, p.part) ? par(devR, WIND + 0.2) : devR;
      if (io.jx[t.key] === 'short') return 0.05;
      const rin = io.dead[t.key] ? 18 : t.io === 'AO' ? RAO : { ntc: RPU, pot: RPU, contact: RWET, pulse: RWET, ma: RBUR }[t.sig] || RVIN;
      return par(rin, devR);
    }
    // How hard a pin can push current: its source resistance, or Infinity if it has nothing to push with.
    rs(name) {
      const io = this.io, p = io.pin(name);
      if (!p) return Infinity;
      if (this.busOf(p)) return 680;
      const on = io.powered(p.ctl);
      if (p.sup) return p.sup === 'G0' ? 0 : p.sup === 'G' ? WIND : 0.5;
      if (p.fcore) { const at = io.where(p.fcore); return at ? this.rs(at + (io.byKey[at].io === 'DO' ? '.no' : '.s')) : Infinity; }
      if (p.fdev) { const D = io.byKey[io.home[p.fdev]]; return D && D.sig === 'vin' ? 100 : Infinity; }
      if (p.cid) {
        const at = io.where(p.cid);
        if (at) return this.rs(at + (io.byKey[at].io === 'DO' ? '.no' : '.s'));
        const D = io.byKey[io.home[p.cid]];
        if (D && D.io === 'DO') return COIL;
        if (D && D.sig === 'vin') return 100;
        return Infinity;
      }
      const t = p.t;
      if (p.part === 'm') return 0;
      if (p.part === 'c') return WIND;
      if (t.io === 'DO') return io.relayClosed(t, p.part) ? WIND : io.coreOn(t.key) ? COIL : Infinity;
      if (!on) return Infinity;
      if (t.io === 'AO') return RAO;
      return { ntc: RPU, pot: RPU, contact: RWET, pulse: RWET, ma: RBUR }[t.sig] || RVIN;
    }
    // Two pins joined straight together: the same pin, both 0 V, a jumper, or a made relay contact.
    joined(a, b) {
      if (a === b) return true;
      const io = this.io;
      if (io.jumps.some((j) => (j.a === a && j.b === b) || (j.a === b && j.b === a))) return true;
      const pa = io.pin(a), pb = io.pin(b);
      if (pa && pb && pa.t && pb.t && pa.t === pb.t && pa.t.io === 'DO' && [pa.part, pb.part].includes('c')) return io.relayClosed(pa.t, pa.part === 'c' ? pb.part : pa.part);
      return false;
    }

    /* ---------- The reading ---------- */
    // In mA the meter is a near short between its probes, and changes the circuit: across an input it shorts it;
    // between a loose core and a terminal it closes the circuit through itself.
    apply() {
      const io = this.io;
      if (!io) return;
      const was = JSON.stringify([io.via, io.mlink, io.fvia]);
      io.via = null;
      io.mlink = null;
      io.fvia = null;
      if (this.mode === 'ma' && this.fuseOK && this.red && this.black) {
        const a = io.pin(this.red), b = io.pin(this.black);
        // At the field end, between a lifted core and the terminal it came off: the circuit runs through the meter.
        const fc = a && a.fcore ? a.fcore : b && b.fcore ? b.fcore : null, fd = a && a.fdev ? a.fdev : b && b.fdev ? b.fdev : null;
        if (fc && fc === fd && io.flift[fc]) io.fvia = fc;
        const core = a && a.cid ? [a, b, this.black] : b && b.cid ? [b, a, this.red] : null;
        if (core && core[1] && core[1].t && !io.where(core[0].cid)) {
          const t = core[1].t, D = io.byKey[io.home[core[0].cid]];
          const fit = (D.io === 'DO') === (t.io === 'DO') && ((t.io === 'DO' && ['no', 'l', 'me', 'h'].includes(core[1].part)) || (t.io !== 'DO' && core[1].part === 's'));
          if (fit && !io.coreOn(t.key)) io.via = { cid: core[0].cid, key: t.key };
        } else if (a && b && !a.cid && !b.cid) io.mlink = { a: this.red, b: this.black };
      }
      if (JSON.stringify([io.via, io.mlink, io.fvia]) !== was) io.sync();
    }
    // What the display shows right now: { text, unit, live, ol, beep, flag }.
    read() {
      const m = this.mode, io = this.io;
      if (m === 'off') return { text: '', unit: '' };
      const unit = { vac: 'V~', vdc: 'V⎓', ohm: 'Ω', ma: 'mA' }[m];
      if (!this.red || !this.black || !io) return this.fmt(m, m === 'ohm' ? Infinity : 0, unit, true);
      const a = this.red, b = this.black;
      this.note();
      if (m === 'vdc' || m === 'vac') {
        const va = this.volts(a), vb = this.volts(b);
        if (va.float || vb.float) return this.fmt(m, this.ghost(m === 'vac' ? 0.9 : 0.04), unit);
        return this.fmt(m, m === 'vdc' ? va.dc - vb.dc : Math.abs(va.ac - vb.ac), unit);
      }
      if (m === 'ohm') {
        const ba = this.busOf(io.pin(a)), bb = this.busOf(io.pin(b));
        if (ba || bb) { const R = this.busOhms(ba, bb); return Object.assign(this.fmt(m, R, unit), { beep: R < 30 }); }
        if (this.joined(a, b)) return Object.assign(this.fmt(m, 0.2, unit), { beep: true });
        const ra = this.rz(a), rb = this.rz(b);
        if (ra === 'live' || rb === 'live') {
          // On a powered circuit an ohms reading means nothing: the meter's own test current is swamped.
          const va = this.volts(a), vb = this.volts(b);
          const v = Math.abs((va.dc || 0) - (vb.dc || 0)) + Math.abs((va.ac || 0) - (vb.ac || 0));
          return { text: v > 0.5 ? 'LIVE' : this.fmt(m, 2400 + 900 * Math.sin(this.B.sim.t * 1.7), unit).text, unit, live: true };
        }
        const R = ra + rb;
        return Object.assign(this.fmt(m, R, unit), { beep: R < 30 });
      }
      // mA: the current through the meter.
      if (!this.fuseOK) return this.fmt(m, 0, unit);
      const I = this.amps(a, b);
      if (Math.abs(I.dc) > FUSE || Math.abs(I.ac) > FUSE) {
        this.fuseOK = false;
        this.popT = this.B.sim.t;
        this.apply();
        if (this.B.sim.emit) this.B.sim.emit('meterFuse', this);
        return { text: 'FUSE', unit, flag: 'fuse' };
      }
      return this.fmt(m, I.dc * 1000, unit);
    }
    // Current through the meter on mA, in amps, DC and AC.
    amps(a, b) {
      const io = this.io;
      if (io.fvia) {
        // In series at the field end: whatever the circuit drives through its device now flows through the meter.
        const c = io.fvia, D = io.byKey[io.home[c]], at = io.where(c), T = at && io.byKey[at];
        if (!D || !T) return { dc: 0, ac: 0 };
        const dev = this.device(c, true), on = io.powered(T.ctl);
        if (D.sig === 'ma') return { dc: dev && dev.I != null ? dev.I / 1000 : 0, ac: 0 };
        if (D.io === 'DO') return { dc: 0, ac: io.relayClosed(T, 'no') && on ? 24.3 / COIL : 0 };
        if (!on || !dev) return { dc: 0, ac: 0 };
        if (D.sig === 'contact' || D.sig === 'pulse') return { dc: isFinite(dev.R) ? VWET / (RWET + dev.R) : 0, ac: 0 };
        if (D.sig === 'ntc' || D.sig === 'pot') return { dc: isFinite(dev.R) ? VPU / (RPU + dev.R) : 0, ac: 0 };
        if (D.sig === 'ao') return { dc: io.raw(T, io.value(T)) / RY, ac: 0 };
        return { dc: 0, ac: 0 };
      }
      if (io.via) {
        const D = io.byKey[io.home[io.via.cid]];
        if (D.sig === 'ma') { const dev = this.device(io.via.cid); return { dc: dev && dev.I != null ? dev.I / 1000 : 0, ac: 0 }; }
        if (D.io === 'DO') { const T = io.byKey[io.via.key], on = io.relayClosed(T, 'no'); return { dc: 0, ac: on && io.powered(T.ctl) ? 24.3 / COIL : 0 }; }
        return { dc: 0, ac: 0 };
      }
      const va = this.volts(a), vb = this.volts(b);
      if (va.float || vb.float) return { dc: 0, ac: 0 };
      // A 4–20 mA input shorted by the meter: the loop current goes through the meter instead of the 250 Ω.
      const pa = io.pin(a), pb = io.pin(b);
      for (const [p, q] of [[pa, pb], [pb, pa]]) {
        if (p && p.t && p.part === 's' && p.t.sig === 'ma' && q && (q.part === 'm' || q.sup === 'G0')) {
          const c = io.coreOn(p.t.key), dev = c ? this.device(c) : null;
          if (dev && dev.I != null) return { dc: dev.I / 1000, ac: 0 };
        }
      }
      const R = this.rs(a) + this.rs(b) + 1;
      if (!isFinite(R)) return { dc: 0, ac: 0 };
      let dc = ((va.dc || 0) - (vb.dc || 0)) / R;
      const ac = ((va.ac || 0) - (vb.ac || 0)) / R;
      // An analogue output is current limited.
      if ((pa && pa.t && pa.t.io === 'AO') || (pb && pb.t && pb.t.io === 'AO')) dc = Math.sign(dc) * Math.min(Math.abs(dc), 0.012);
      return { dc, ac };
    }
    ghost(k) { const t = this.B.sim.t; return k * (0.5 + 0.5 * Math.sin(t * 2.3) * Math.sin(t * 0.7)); }
    // The display, auto-ranging like a real 6000-count meter, with the last digit not quite still.
    fmt(m, v, unit, idle) {
      const jit = idle ? 0 : Math.sin(this.B.sim.t * 3.1 + (++this.seq % 3)) * 0.6;
      if (m === 'ohm') {
        if (!isFinite(v) || v > 40e6) return { text: 'OL', unit, ol: true };
        const [d, u] = v < 600 ? [1, 'Ω'] : v < 6e3 ? [3, 'kΩ'] : v < 6e4 ? [2, 'kΩ'] : v < 6e5 ? [1, 'kΩ'] : [3, 'MΩ'];
        const sc = u === 'kΩ' ? v / 1e3 : u === 'MΩ' ? v / 1e6 : v;
        return { text: (sc + (jit * Math.pow(10, -d)) * (sc > 0.5 ? 1 : 0)).toFixed(d), unit: u };
      }
      const a = Math.abs(v);
      const d = a < 6 ? 3 : a < 60 ? 2 : 1;
      if (m === 'ma') { const dd = a < 60 ? 2 : 1; return { text: (v + (a > 0.05 ? jit * Math.pow(10, -dd) : 0)).toFixed(dd), unit }; }
      return { text: (v + (a > 0.05 ? jit * Math.pow(10, -d) : 0)).toFixed(d), unit };
    }
    // Scenarios check what was measured: st['meter:<EQ|TAG>:<mode>'], with ':lift' when the core was out.
    note() {
      const st = this.B.st, io = this.io;
      if (!st || !io) return;
      const a = io.pin(this.red), b = io.pin(this.black);
      if (!a || !b) return;
      const zero = (p) => p.part === 'm' || p.sup === 'G0';
      let cid = null, lift = false;
      for (const [p, q] of [[a, b], [b, a]]) {
        if (p.cid && (zero(q) || (q.t && q.t.key === io.home[p.cid]))) { cid = p.cid; lift = true; }
        else if (p.t && !p.cid && (zero(q) || (q.t === p.t && p.part !== q.part)) && p.part !== 'm') { cid = io.coreOn(p.t.key) || io.cidOf(p.t); lift = !!io.cidOf(p.t) && io.pos[io.cidOf(p.t)] === null; }
      }
      if (cid) st[`meter:${cid}:${this.mode}${lift ? ':lift' : ''}`] = true;
      const ba = this.busOf(a), bb = this.busOf(b);
      if (ba && bb && ba.trunk === bb.trunk) st[`meter:bus:${ba.trunk}:${this.mode}`] = true;
      if ((a.sup === 'G' && b.sup === 'G0') || (a.sup === 'G0' && b.sup === 'G')) st[`meter:${a.ctl}:supply:${this.mode}`] = true;
    }
  }
  OS.Meter = Meter;
})(typeof window !== 'undefined' ? window : globalThis);
