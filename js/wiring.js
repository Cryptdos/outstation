/* Outstation — the wiring bench: wire field devices to an outstation's terminals, set up each input,
   then do the point-to-point checks a commissioning engineer would. No DOM. */
(function (G) {
  const OS = G.OS;
  const { clamp } = OS;

  // The outstation's terminal strip. M terminals are the 0 V common, joined inside to G0.
  const CTRL = [
    ['G', '24 V AC out'], ['G0', '0 V'], ['DC', '+24 V DC out'],
    ['UI1', 'Universal input 1'], ['M1', '0 V (UI1)'], ['UI2', 'Universal input 2'], ['M2', '0 V (UI2)'],
    ['UI3', 'Universal input 3'], ['M3', '0 V (UI3)'], ['UI4', 'Universal input 4'], ['M4', '0 V (UI4)'],
    ['AO1', 'Analogue output 1 (0–10 V)'], ['MA', '0 V (AO1)'],
    ['C1', 'Relay 1 common'], ['NO1', 'Relay 1 normally open'], ['NC1', 'Relay 1 normally closed'],
  ];
  // Field devices and their terminals, labelled as they are on the real thing.
  const DEVICES = [
    { id: 'TS', name: 'Duct temperature sensor (10k NTC)', terms: [['TS.1', '1'], ['TS.2', '2']] },
    { id: 'PT', name: 'Duct pressure transmitter (4–20 mA, 0–500 Pa, loop powered)', terms: [['PT.+', '+'], ['PT.-', '−']] },
    // Numbered the way most actuators are: 1 is the 0 V common (⊥), 2 the 24 V AC (~), 3 the 0–10 V signal in, 5 the feedback out.
    { id: 'VA', name: 'Valve actuator (24 V AC, 0–10 V)', terms: [['VA.1', '1 ⊥'], ['VA.2', '2 ~'], ['VA.3', '3 Y'], ['VA.5', '5 U']] },
    { id: 'FS', name: 'Supply fan starter (24 V AC coil)', terms: [['FS.A1', 'A1'], ['FS.A2', 'A2']] },
    // A changeover contact: C to NC with no air, C to NO once the fan makes enough pressure.
    { id: 'AF', name: 'Air flow switch (volt-free changeover)', terms: [['AF.C', 'C'], ['AF.NC', 'NC'], ['AF.NO', 'NO']] },
  ];
  // The I/O schedule the job was designed to: what each point should be.
  const SCHEDULE = [
    { pt: 'UI1', desc: 'Supply air temperature', want: 'ntc' },
    { pt: 'UI2', desc: 'Duct static pressure', want: 'ma', lo: 0, hi: 500, unit: 'Pa' },
    { pt: 'UI3', desc: 'Valve position feedback', want: 'v', lo: 0, hi: 100, unit: '%' },
    { pt: 'UI4', desc: 'Supply fan air flow', want: 'di' },
    { pt: 'AO1', desc: 'Heating valve command', want: 'ao' },
    { pt: 'DO1', desc: 'Supply fan enable', want: 'do' },
  ];
  const UI_TYPES = { ntc: '10k NTC', v: '0–10 V', ma: '4–20 mA', di: 'Digital (volt-free)' };

  class Wiring {
    constructor() {
      this.wires = []; // [a, b] terminal ids
      this.cfg = { UI1: { type: 'ntc' }, UI2: { type: 'ma', lo: 0, hi: 1000 }, UI3: { type: 'ntc', lo: 0, hi: 100 }, UI4: { type: 'v', lo: 0, hi: 100 } };
      this.ao = 0; // AO1 command, %
      this.do1 = false; // relay 1 command
      this.ductT = 18.4; // what a reference thermometer reads in the duct
      this.pos = 0; // actuator stroke 0..1
      this.fanRun = false;
      this.fanT = 0;
      this.done = {};
      this.t = 0;
    }
    static get CTRL() { return CTRL; }
    static get DEVICES() { return DEVICES; }
    static get SCHEDULE() { return SCHEDULE; }
    static get UI_TYPES() { return UI_TYPES; }
    connect(a, b) {
      if (a === b || this.has(a, b)) return false;
      this.wires.push([a, b]);
      return true;
    }
    has(a, b) { return this.wires.some(([x, y]) => (x === a && y === b) || (x === b && y === a)); }
    remove(i) { this.wires.splice(i, 1); }
    clear() { this.wires = []; }
    // Which terminals are joined: wires, the 0 V commons inside the outstation, and a closed relay contact.
    nets() {
      const parent = {};
      const find = (x) => { while (parent[x] && parent[x] !== x) x = parent[x]; return x; };
      const join = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent[ra] = rb; };
      for (const [id] of CTRL) parent[id] = id;
      for (const d of DEVICES) for (const [id] of d.terms) parent[id] = id;
      for (const m of ['M1', 'M2', 'M3', 'M4', 'MA']) join(m, 'G0');
      for (const [a, b] of this.wires) join(a, b);
      join(this.do1 ? 'NO1' : 'NC1', 'C1');
      return find;
    }
    // What each input actually sees, given the wiring and the way the input is set up.
    step(dt) {
      this.t += dt;
      const f = this.nets();
      const same = (a, b) => f(a) === f(b);
      const zero = (t) => same(t, 'G0');
      // The fan starter: its coil needs 24 V AC on A1 and 0 V on A2.
      const coil = same('FS.A1', 'G') && zero('FS.A2');
      this.fanT = coil ? this.fanT + dt : 0;
      this.fanRun = this.fanT > 1;
      this.duP = this.fanRun ? 250 + 6 * Math.sin(this.t / 7) : 0;
      // The actuator: 24 V AC on 2 (~) and 0 V on 1 (⊥), driven by 0–10 V on Y (3) measured against its own ⊥.
      this.vaPower = same('VA.2', 'G') && zero('VA.1');
      // Supply the wrong way round: it still powers up, but its ⊥ now sits at 24 V AC against the outstation's 0 V,
      // so the signal makes no sense to it and it drives to one end. On site this can also burn out the output.
      this.vaReversed = same('VA.1', 'G') && zero('VA.2');
      const y = this.vaReversed ? 1 : same('VA.3', 'AO1') && zero('VA.1') ? this.ao / 100 : this.vaPower ? 0 : null;
      if ((this.vaPower || this.vaReversed) && y != null) this.pos += clamp(y - this.pos, -dt / 30, dt / 30); // 30 s for a full stroke
      // Transmitter loop: + needs the 24 V DC, − goes to an input set to 4–20 mA (its 250 Ω to 0 V closes the loop).
      this.loopFrom = same('PT.+', 'DC') ? ['UI1', 'UI2', 'UI3', 'UI4'].find((u) => same('PT.-', u)) : null;
      this.read = {};
      for (const u of ['UI1', 'UI2', 'UI3', 'UI4']) this.read[u] = this.readUI(u, f, same, zero);
      // Landing a supply on an input is remembered: on a real job that input may now be dead.
      for (const u of ['UI1', 'UI2', 'UI3', 'UI4']) if (this.read[u].supply) this.zapped = true;
      this.checkAll();
    }
    // An input's raw signal and what the controller makes of it with its current set-up.
    readUI(u, f, same, zero) {
      const c = this.cfg[u];
      const onUI = (t) => same(t, u);
      const toZero = (t) => zero(t);
      let raw = null; // { ohms } | { volts } | { mA } | { closed }
      // A supply landed on the input swamps whatever else is wired to it.
      if (onUI('G') || onUI('DC')) raw = { volts: 24, ac: onUI('G') };
      else if ((onUI('TS.1') && toZero('TS.2')) || (onUI('TS.2') && toZero('TS.1'))) raw = { ohms: OS.ntcOhms(this.ductT) };
      else if (this.loopFrom === u) raw = { loop: 4 + 16 * clamp(this.duP / 500, 0, 1.06) };
      else if (onUI('VA.5') && this.vaPower) raw = { volts: this.pos * 10 };
      else if (onUI('VA.5') && this.vaReversed) raw = { volts: 24, ac: true }; // its feedback rides on the 24 V AC
      else if ((onUI('AF.NO') && toZero('AF.C')) || (onUI('AF.C') && toZero('AF.NO'))) raw = { closed: this.fanRun };
      else if ((onUI('AF.NC') && toZero('AF.C')) || (onUI('AF.C') && toZero('AF.NC'))) raw = { closed: !this.fanRun };

      // How the input interprets it.
      const t = c.type;
      if (!raw) {
        if (t === 'ntc') return { v: -40, text: 'open circuit (−40 °C)', bad: true };
        if (t === 'ma') return { v: null, text: '0.0 mA — below 3.8 mA: loop fault', bad: true };
        if (t === 'di') return { v: false, text: 'open' };
        return { v: this.scale(c, 0), text: '0.00 V' };
      }
      if (raw.ac || raw.volts === 24) return { v: null, text: raw.ac ? '24 V AC on an input — that can damage it' : 'over range: 24 V DC on the input', bad: true, supply: true, ac: !!raw.ac };
      if (t === 'ntc') {
        // An NTC input measures resistance through a 10 kΩ pull-up to 5 V: a closed contact looks like a short,
        // and a voltage driven onto it is turned back into a made-up resistance (or open circuit above 5 V).
        const fromV = (v) => (v >= 4.95 ? Infinity : (10000 * Math.max(v, 0)) / (5 - v));
        const ohms = raw.ohms != null ? raw.ohms : raw.closed ? 0.3 : raw.loop != null ? 250 : raw.volts != null ? fromV(raw.volts) : Infinity;
        const T = !isFinite(ohms) ? -40 : ohms < 50 ? 150 : OS.ntcTemp(ohms);
        return { v: T, text: !isFinite(ohms) ? 'open circuit (−40 °C)' : ohms < 50 ? 'short circuit (150 °C)' : OS.f1(T) + ' °C', bad: !isFinite(ohms) || ohms < 50 };
      }
      if (t === 'v') {
        // A voltage input: a sensor or a contact gives it nothing. A current loop has no 250 Ω to flow through,
        // so the input floats up towards the loop supply and reads over range.
        if (raw.loop != null) return { v: null, text: 'over range: about 22 V — no 250 Ω for the loop', bad: true };
        const volts = raw.volts != null ? raw.volts : 0;
        return { v: this.scale(c, volts / 10), text: volts.toFixed(2) + ' V → ' + OS.f1(this.scale(c, volts / 10)) + ' ' + (SCHEDULE.find((s) => s.pt === u).unit || '%') };
      }
      if (t === 'ma') {
        const mA = raw.loop != null ? raw.loop : raw.volts != null ? raw.volts / 0.25 : 0;
        if (mA < 3.8) return { v: null, text: OS.f1(mA) + ' mA — below 3.8 mA: loop fault', bad: true };
        if (mA > 20.5) return { v: null, text: 'over range (' + OS.f1(Math.min(mA, 99)) + ' mA)', bad: true };
        return { v: this.scale(c, (mA - 4) / 16), text: mA.toFixed(2) + ' mA → ' + OS.f0(this.scale(c, (mA - 4) / 16)) + ' Pa' };
      }
      // Digital: a closed contact pulls the input to 0 V.
      const closed = raw.closed != null ? raw.closed : raw.ohms != null ? raw.ohms < 1000 : false;
      return { v: closed, text: closed ? 'closed' : 'open' };
    }
    // A multimeter across two terminals, everything live. Each terminal's voltage is worked out against 0 V.
    measure(a, b) {
      const f = this.nets();
      const volts = (t) => {
        const v = direct(f(t));
        if (v) return v;
        // No current through the starter coil: each end sits at whatever the other end is on.
        if (f(t) === f('FS.A1')) return direct(f('FS.A2'));
        if (f(t) === f('FS.A2')) return direct(f('FS.A1'));
        return null;
      };
      const direct = (n) => {
        if (n === f('G0')) return { v: 0 };
        if (n === f('G')) return { v: 24, ac: true };
        if (n === f('DC')) return { v: 24 };
        if (n === f('AO1')) return { v: this.ao / 10 };
        for (const u of ['UI1', 'UI2', 'UI3', 'UI4']) {
          if (n !== f(u)) continue;
          const r = this.read[u] || {}, c = this.cfg[u];
          if (r.supply) return { v: 24, ac: r.ac };
          if (c.type === 'ntc') { const T = r.v; return { v: T == null || T <= -39.9 ? 5 : T >= 149.9 ? 0 : (5 * OS.ntcOhms(T)) / (OS.ntcOhms(T) + 10000) }; }
          if (c.type === 'ma') { const m = /([\d.]+) mA/.exec(r.text || ''); return { v: m ? +m[1] * 0.25 : 0 }; }
          if (c.type === 'v') { const m = /([\d.]+) V/.exec(r.text || ''); return { v: m ? +m[1] : 0 }; }
          return { v: r.v === true ? 0 : 24 };
        }
        if (n === f('VA.5') && this.vaPower) return { v: this.pos * 10 };
        if (n === f('PT.-') && this.loopFrom == null && f('PT.+') === f('DC')) return { v: 24 };
        return null; // not connected to anything that sets a voltage
      };
      const va = volts(a), vb = volts(b);
      if (!va || !vb) return { text: 'Not a closed circuit — the meter reads nothing useful (floating).', v: null };
      if (va.ac || vb.ac) return { text: (va.ac && vb.ac ? '0.0' : '24.0') + ' V AC', v: va.ac && vb.ac ? 0 : 24, ac: true };
      const d = va.v - vb.v;
      return { text: d.toFixed(2) + ' V DC', v: d };
    }
    // Things you would notice standing at the rig, without being told why.
    problems() {
      const p = [];
      if (this.inverted) p.push('The fan runs with relay 1 OFF.');
      if (this.vaReversed) p.push('The valve drives fully open whatever AO1 says.');
      if (!this.fanRun && this.cfg.UI4.type === 'di' && this.read.UI4 && this.read.UI4.v === true) p.push('UI4 says air flow with the fan stopped.');
      for (const u of ['UI1', 'UI2', 'UI3', 'UI4']) if (this.read[u] && this.read[u].supply) p.push(u + ' has 24 V ' + (this.read[u].ac ? 'AC' : 'DC') + ' on it. Take that wire off before it does damage.');
      return p;
    }
    scale(c, frac) { return (c.lo || 0) + ((c.hi != null ? c.hi : 100) - (c.lo || 0)) * frac; }
    // The point-to-point checks: each compares what the BMS says with what is really there.
    checkAll() {
      const r = this.read;
      const ok = {};
      ok.UI1 = this.cfg.UI1.type === 'ntc' && r.UI1.v != null && Math.abs(r.UI1.v - this.ductT) < 0.5;
      ok.UI2 = this.cfg.UI2.type === 'ma' && r.UI2.v != null && this.fanRun && Math.abs(r.UI2.v - this.duP) < 10;
      ok.AO1 = this.vaPower && Math.abs(this.pos * 100 - this.ao) < 3 && this.ao > 20 && this.ao < 80;
      ok.UI3 = this.cfg.UI3.type === 'v' && r.UI3.v != null && this.vaPower && Math.abs(r.UI3.v - this.pos * 100) < 3 && this.pos > 0.2;
      ok.DO1 = this.do1 ? this.fanRun : false;
      ok.UI4 = this.cfg.UI4.type === 'di' && this.fanRun && r.UI4.v === true;
      // A check, once passed, stays ticked — unless the fan runs with the relay off (wired to NC).
      if (!this.do1 && this.fanRun) this.inverted = true;
      for (const k in ok) if (ok[k]) this.done[k] = true;
      if (this.inverted) this.done.DO1 = false;
      if (this.do1 === false && !this.fanRun && this.done.DO1) this.inverted = false;
      this.ok = ok;
    }
    get allDone() { return SCHEDULE.every((s) => this.done[s.pt]) && !this.inverted; }
    reset() { this.wires = []; this.done = {}; this.inverted = false; this.pos = 0; this.ao = 0; this.do1 = false; }
  }
  OS.Wiring = Wiring;
})(typeof window !== 'undefined' ? window : globalThis);
