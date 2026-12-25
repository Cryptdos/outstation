/* Outstation — plant models. Toy physics, real control logic. No DOM. */
(function (G) {
  const OS = G.OS;
  const { clamp, map, approach, ramp } = OS;

  // A BMS point as the head end would list it.
  const P = (tag, desc, kind, get, units, wire, extra) =>
    Object.assign({ tag, desc, kind, get, units: units || '', wire: wire || (() => '') }, extra || {});
  OS.P = P;

  /* ---------- Base equipment ---------- */
  class Equip {
    constructor(B, id, name, type, loc, node) {
      Object.assign(this, { B, id, name, type, loc, node: node || null });
      this.faults = {};
      this.ovr = {};
      // What someone has done by hand on site: isolators, manual valve handles, unplugged wires.
      this.hand = {};
      this.hands = {};
      B.eq[id] = this;
    }
    // Switched off by hand, or (for kit that powers a controller) its panel fuse has blown.
    get iso() { return !!this.hand.iso || (!!this.pwrCtl && !!this.B.io && !!this.B.io.fuse[this.pwrCtl]); }
    // Position forced by a manual override on an actuator (0–100), or null when it follows the BMS.
    hpos(k = 'pos') { const v = this.hand[k]; return v === undefined || v === null ? null : v; }
    // What someone has done by hand, in words, for inspections and the head end list.
    handNotes() {
      const out = [], h = this.hand, d = this.hands;
      for (const k in d) {
        const v = h[k];
        if (v === undefined || v === null || v === false) continue;
        const def = d[k];
        if (def.kind === 'iso') out.push(`${def.label} is switched OFF.`);
        else if (def.kind === 'shut') out.push(`${def.label} has been closed by hand.`);
        else if (def.kind === 'pos') out.push(`${def.label}: manual override set to ${v} %. It ignores the BMS.`);
        else if (def.kind === 'sens') out.push(`${def.label}: ${v === 'open' ? 'wires disconnected at the terminals' : 'terminals shorted together'}.`);
        else if (def.kind === 'opt') out.push(`${def.label}: ${(def.opts.find((o) => o[0] === v) || [v, v])[1]}.`);
        else if (def.kind === 'toggle') out.push(def.note || `${def.label} is on.`);
      }
      return out;
    }
    get sim() { return this.B.sim; }
    o(tag, v) { const x = this.ovr[tag]; return x === undefined || x === null ? v : x; }
    // Through the wiring at the controller's terminals (see io.js): for an input, what the controller reads;
    // for an output, what the device gets. With nothing lifted, shorted or crossed, the value passes straight through.
    io(tag, v) { const W = this.B.io; return W && W.any ? W.see(this, tag, v) : v; }
    hasFault() { for (const k in this.faults) if (this.faults[k]) return true; return false; }
    points() { return []; }
    status() { return []; }
    actions() { return []; }
    findings() { return []; }
    inspect() {
      this.sim.stats.inspections++;
      const out = [];
      for (const k in this.faults) if (this.faults[k]) out.push((OS.FAULT_INFO[k] || {}).find || 'Fault: ' + k);
      out.push(...this.findings());
      if (this.B.io) out.push(...this.B.io.notes(this.id));
      out.push(...this.handNotes());
      for (const k in this.ovr) if (this.ovr[k] !== undefined && this.ovr[k] !== null) out.push(`BMS point ${k} is in override (${fmtOvr(this.ovr[k])}).`);
      return out.length ? out : ['Nothing obviously wrong here.'];
    }
    repair() {
      const keys = Object.keys(this.faults).filter((k) => this.faults[k] && (OS.FAULT_INFO[k] || {}).repairable !== false);
      // An input set up for the wrong kind of sensor: a controls engineer sets it up for the one fitted.
      const mm = this.B.io ? this.B.io.mismatches(this.id) : [];
      // Wiring someone has disturbed on this kit: a core off a sensor's terminals, a lead across them, cores lifted or
      // moved at the controller. The engineer puts it back as drawn.
      const put = [];
      for (const k of Object.keys(this.hands || {})) if (this.hands[k].kind === 'sens' && this.hand[k]) { put.push(this.hand[k] === 'short' ? 'took the jumper lead off its terminals' : 'landed the loose core back in its terminal'); delete this.hand[k]; }
      const io = this.B.io;
      if (io) for (const t of io.termsOf(this.id)) {
        const cid = io.cidOf(t);
        const moved = cid && (io.where(cid) !== io.home[cid] || io.flift[cid]), jumped = io.jumps.some((j) => j.a.startsWith(t.key + '.') || j.b.startsWith(t.key + '.'));
        if ((moved || jumped) && !(io.dead && io.dead[t.key])) { io.asDrawn(t.key); put.push(`put ${t.ctl} ${t.name} back as drawn`); }
      }
      if (put.length && !keys.length && !mm.length) { this.sim.stats.repairs++; return { ok: true, text: `The engineer ${put.join(', ')}. Nothing else wrong with ${this.id}.` }; }
      if (!keys.length && !mm.length) {
        this.sim.stats.nff++;
        return { ok: false, text: 'No fault found. The engineer had a look and left — that callout was wasted.' };
      }
      keys.forEach((k) => { this.faults[k] = false; if (this.onRepair) this.onRepair(k); });
      for (const m of mm) this.B.io.matchUp(m);
      this.sim.stats.repairs++;
      const txt = keys.map((k) => (OS.FAULT_INFO[k] || {}).fix || 'Repaired: ' + k);
      if (put.length) txt.push(`The engineer also ${put.join(', ')}.`);
      for (const m of mm) txt.push(`The controls engineer found ${m.t.ctl} ${m.t.name} set up for ${m.kind === 'curve' ? 'a ' : ''}${m.cfgName} with a ${m.devName} on it, and set it up to match.`);
      return { ok: true, text: txt.join(' ') };
    }
  }
  const fmtOvr = (v) => (v === true ? 'ON' : v === false ? 'OFF' : typeof v === 'number' ? OS.f1(v) : String(v));
  OS.Equip = Equip;

  // A part of a bigger unit (an AHU fan, a filter, a sensor) with its own points and faults.
  class Part extends Equip {
    constructor(B, id, name, type, loc, node, def) {
      super(B, id, name, type, loc, node);
      this.def = def || {};
      if (this.def.init) this.def.init(this);
    }
    points() { return this.def.points ? this.def.points(this) : []; }
    status() { return this.def.status ? this.def.status(this) : []; }
    findings() { return this.def.findings ? this.def.findings(this) : []; }
    actions() { return this.def.actions ? this.def.actions(this) : []; }
    repair() { return this.def.repair ? this.def.repair(this) : super.repair(); }
  }
  OS.Part = Part;

  /* ---------- Pumps and duty/standby ---------- */
  class Pump extends Equip {
    constructor(B, id, name, loc, node, o = {}) {
      super(B, id, name, 'pump', loc, node);
      this.vsd = !!o.vsd;
      this.kw = o.kw || 2.2;
      this.group = o.group || 'ess';
      this.hoa = 'AUTO';
      this.cmd = false;
      this.spdCmd = this.vsd ? 60 : 100;
      this.spd = 0;
      this.run = false;
      this.trip = false;
      this._prov = false;
      this.provT = 0;
      this.runT = 0;
      this.hours = o.hours != null ? o.hours : 1000 + Math.floor(B.sim.rng() * 4000);
      this.service = o.service || 'LTHW';
      this.hands = { iso: { kind: 'iso', label: 'Local isolator' } };
    }
    get cmdEff() { return !!this.o('EN', this.cmd); }
    get want() { return this.hoa === 'HAND' || (this.hoa === 'AUTO' && this.io('EN', this.cmdEff)); }
    // What the BMS sees: run status, trip and the panel switch all come in on volt-free contacts.
    get proven() { return this.io('RUN', !!this._prov); }
    get tripSeen() { return this.io('FLT', this.trip); }
    get autoSeen() { return this.io('AUTO', this.hoa === 'AUTO'); }
    update(dt, power) {
      const want = this.want;
      power = power && !this.iso;
      if (want && power && !this.trip) {
        if (this.faults.seized) this.trip = true;
        else if (this.faults.overload && this.runT > 90) this.trip = true;
      }
      this.run = want && power && !this.trip;
      this.runT = this.run ? this.runT + dt : 0;
      const sc = this.io('SPD', this.o('SPD', this.spdCmd));
      const target = this.run ? (this.hoa === 'HAND' ? 100 : this.vsd ? clamp(sc, 0, 100) : 100) : 0;
      this.spd = ramp(this.spd, target, (this.vsd ? 6 : 20) * dt);
      if (this.run) this.hours += dt / 3600;
    }
    get n() { return (this.faults.impeller ? 0.25 : 1) * (this.spd / 100); }
    // Differential pressure switch across the pump, with a short settle time.
    setProven(made, dt) {
      const ok = made && !this.faults.dpsBlocked;
      this.provT = ok ? this.provT + dt : 0;
      this._prov = this.provT > 3;
    }
    get elecKw() { return this.run ? this.kw * (this.vsd ? Math.max(0.06, Math.pow(this.spd / 100, 3)) : 1) : 0; }
    reset() {
      const was = this.trip;
      this.trip = false;
      if (!was) return 'Nothing to reset.';
      return this.faults.seized || this.faults.overload ? 'Overload reset. If something is wrong with the motor it will trip again.' : 'Overload reset.';
    }
    points() {
      const pts = [
        P('EN', 'Enable command', 'DO', () => this.cmdEff, '', () => OS.wire.relay(this.cmdEff), { ovr: 'bool' }),
        P('RUN', 'Run status (DPS proved)', 'DI', () => this.proven, '', () => OS.wire.contact(this.proven)),
        P('FLT', 'Trip / fault', 'DI', () => this.tripSeen, '', () => OS.wire.contact(this.tripSeen)),
        P('AUTO', 'Panel switch in AUTO', 'DI', () => this.autoSeen, '', () => OS.wire.contact(this.autoSeen)),
      ];
      if (this.vsd) pts.splice(1, 0, P('SPD', 'Speed demand to VSD', 'AO', () => this.o('SPD', this.spdCmd), '%', () => OS.wire.v010(this.o('SPD', this.spdCmd)), { ovr: 'pct' }));
      return pts;
    }
    status() {
      return [
        ['Panel switch', this.hoa],
        ['Motor', this.trip ? 'TRIPPED' : this.run ? 'Running' : 'Stopped'],
        ['Flow proved (DPS)', this._prov ? 'Yes' : 'No'],
        this.vsd ? ['Speed', OS.f0(this.spd) + ' %'] : null,
        ['Run hours', OS.f0(this.hours) + ' h'],
      ].filter(Boolean);
    }
    actions() { return this.trip ? [{ label: 'Reset overload', fn: () => this.reset() }] : []; }
    findings() {
      const f = [];
      if (this.hoa !== 'AUTO') f.push(`The panel selector switch is in ${this.hoa}, so the BMS cannot control this pump.`);
      if (this.trip) f.push('The overload / VSD trip is showing. It needs a reset.');
      return f;
    }
  }
  OS.Pump = Pump;

  class DutyStandby extends Equip {
    constructor(B, id, name, a, b, loc, node, o = {}) {
      super(B, id, name, 'ds', loc, node);
      Object.assign(this, { a, b, label: o.label || name, prove: o.prove || 20 });
      this.duty = 0;
      this.fail = [false, false];
      this.wait = [0, 0];
      this.enabled = false;
      this.running = -1;
      this.lastSwapDay = -1;
    }
    // `power` false inhibits fail detection, so a power cut does not latch both pumps as failed.
    update(dt, enable, power = true) {
      const pp = [this.a, this.b];
      this.enabled = !!this.o('EN', enable);
      // Weekly changeover, Monday 06:00, so both pumps get run hours.
      const s = this.sim;
      if (s.day === 0 && s.hour >= 6 && s.hour < 6.1 && this.lastSwapDay !== Math.floor(s.t / 86400) && !this.fail[0] && !this.fail[1]) {
        this.lastSwapDay = Math.floor(s.t / 86400);
        this.duty = 1 - this.duty;
      }
      if (!this.enabled) {
        pp.forEach((p) => (p.cmd = false));
        this.wait = [0, 0];
        this.running = -1;
        return;
      }
      for (let i = 0; i < 2; i++) {
        const p = pp[i];
        if (p.cmd && power) {
          this.wait[i] = p.proven ? 0 : this.wait[i] + dt;
          if (p.tripSeen || this.wait[i] > this.prove) this.fail[i] = true;
        } else this.wait[i] = 0;
      }
      let r = this.duty;
      if (this.fail[r]) r = 1 - r;
      if (this.fail[r]) r = 1 - this.duty; // both failed: keep calling the standby
      pp[0].cmd = r === 0;
      pp[1].cmd = r === 1;
      this.running = r;
    }
    alarms() {
      const A = this.sim.alarms;
      A.set(this.id + ':a', this.fail[0], { text: `${this.a.id} failed to run`, pri: 2, loc: this.loc });
      A.set(this.id + ':b', this.fail[1], { text: `${this.b.id} failed to run`, pri: 2, loc: this.loc });
      A.set(this.id + ':both', this.enabled && this.fail[0] && this.fail[1], { text: `${this.label}: both pumps failed`, pri: 1, loc: this.loc });
      for (const p of [this.a, this.b]) {
        A.set(p.id + ':hoa', !p.autoSeen, { text: `${p.id} panel switch not in AUTO (${p.autoSeen === (p.hoa === 'AUTO') ? p.hoa : 'switch input open'})`, pri: 3, loc: this.loc });
        A.set(p.id + ':trip', p.tripSeen, { text: `${p.id} tripped`, pri: 2, loc: this.loc });
      }
    }
    resetFails() { this.fail = [false, false]; this.wait = [0, 0]; return 'Pump fail latches reset at the BMS.'; }
    swap() { this.duty = 1 - this.duty; this.wait = [0, 0]; return `Duty is now ${[this.a, this.b][this.duty].id}.`; }
    points() {
      return [
        P('EN', 'Pump set enable', 'BV', () => this.enabled, '', OS.wire.soft, { ovr: 'bool' }),
        P('DUTY', 'Duty pump', 'MV', () => [this.a, this.b][this.duty].id, '', OS.wire.soft),
        P('FAIL-A', `${this.a.id} fail latch`, 'BV', () => this.fail[0], '', OS.wire.soft),
        P('FAIL-B', `${this.b.id} fail latch`, 'BV', () => this.fail[1], '', OS.wire.soft),
      ];
    }
    status() {
      return [
        ['Enabled', this.enabled ? 'Yes' : 'No'],
        ['Duty', [this.a, this.b][this.duty].id],
        ['Called to run', this.running < 0 ? 'None' : [this.a, this.b][this.running].id],
        ['Fail latches', (this.fail[0] ? this.a.id + ' ' : '') + (this.fail[1] ? this.b.id : '') || 'None'],
      ];
    }
    actions() {
      return [
        { label: 'Reset pump fails', fn: () => this.resetFails(), show: this.fail[0] || this.fail[1] },
        { label: 'Swap duty', fn: () => this.swap() },
      ];
    }
  }
  OS.DutyStandby = DutyStandby;

  /* ---------- Heating plant ---------- */
  class Boiler extends Equip {
    constructor(B, id, name, loc, node, cap) {
      super(B, id, name, 'boiler', loc, node);
      this.cap = cap;
      this.hoa = 'AUTO';
      this.cmd = false;
      this.sp = 70;
      this.fire = 0;
      this.run = false;
      this.lockout = false;
      this.reason = '';
      this.inhibit = '';
      this.noFlowT = 0;
      this.hours = 5000 + Math.floor(B.sim.rng() * 8000);
      this.starts = 0;
      this.pi = new OS.PI(8, 90, 0, 100);
      this.Q = 0;
      this.atTemp = false;
      this.hands = { iso: { kind: 'iso', label: 'Boiler isolator' } };
    }
    update(dt, c) {
      const want = this.hoa === 'HAND' || (this.hoa === 'AUTO' && this.io('EN', this.o('EN', this.cmd)));
      if (want && this.faults.ignition && !this.lockout && c.power) { this.lockout = true; this.reason = 'Ignition failure'; }
      if (this.run && !c.flow) {
        this.noFlowT += dt;
        if (this.noFlowT > 20) { this.lockout = true; this.reason = 'Overheat — no water flow'; }
      } else this.noFlowT = 0;
      this.inhibit = this.iso ? 'Isolator off' : !c.power ? 'No power' : !c.gasOK ? 'Gas valve closed' : !c.pressOK ? 'Low water pressure' : '';
      const was = this.run;
      this.run = want && !this.lockout && !this.inhibit;
      if (this.run && !was) this.starts++;
      // The setpoint arrives as 0–10 V (0–100 °C). With no signal the boiler sees 0 °C and will not fire.
      const sp = this.hoa === 'HAND' ? 80 : this.io('SP', this.o('SP', this.sp));
      // Burners cannot turn down below about 20 %, so at low load the boiler cycles on its own stat.
      if (this.run && c.T > sp + 2.5) this.atTemp = true;
      if (!this.run || c.T < sp - 2.5) this.atTemp = false;
      let target = this.run && !this.atTemp ? Math.max(20, this.pi.update(sp, c.T, dt, true)) : this.pi.reset(0);
      if (c.T > 86) target = 0; // high limit stat
      this.fire = this.run && !this.atTemp ? ramp(this.fire, target, 4 * dt) : 0;
      this.Q = this.run ? (Math.max(this.fire, 0) / 100) * this.cap : 0;
      if (this.run) this.hours += dt / 3600;
    }
    get runSeen() { return this.io('RUN', this.run); }
    get lockSeen() { return this.io('LOCK', this.lockout); }
    reset() {
      if (!this.lockout) return 'No lockout to reset.';
      this.lockout = false;
      this.reason = '';
      return this.faults.ignition ? 'Lockout reset. The burner tries again…' : 'Lockout reset.';
    }
    points() {
      return [
        P('EN', 'Enable', 'DO', () => !!this.o('EN', this.cmd), '', () => OS.wire.relay(!!this.o('EN', this.cmd)), { ovr: 'bool' }),
        P('SP', 'Flow setpoint to boiler', 'AO', () => this.o('SP', this.sp), '°C', () => OS.wire.v010(this.o('SP', this.sp)), { ovr: 'num', min: 30, max: 85 }),
        P('RUN', 'Burner running', 'DI', () => this.runSeen, '', () => OS.wire.contact(this.runSeen)),
        P('LOCK', 'Lockout', 'DI', () => this.lockSeen, '', () => OS.wire.contact(this.lockSeen)),
        P('FIRE', 'Firing rate', 'AI', () => this.fire, '%', OS.wire.modbus),
      ];
    }
    status() {
      return [
        ['Panel switch', this.hoa],
        ['State', this.lockout ? 'LOCKOUT — ' + this.reason : this.inhibit ? 'Held off — ' + this.inhibit : this.run ? (this.atTemp ? 'At temperature — burner off' : 'Firing') : 'Off'],
        ['Firing rate', OS.f0(this.fire) + ' %'],
        ['Output', OS.f0(this.Q) + ' kW of ' + this.cap],
        ['Efficiency', this.B.lthw ? OS.f0(OS.condEff(this.B.lthw.Tr) * 100) + ' %' + (this.B.lthw.Tr < 55 ? ' (condensing)' : ' (not condensing)') : '—'],
        ['Starts today', this.starts],
      ];
    }
    actions() { return this.lockout ? [{ label: 'Reset lockout', fn: () => this.reset() }] : []; }
    findings() {
      const f = [];
      if (this.hoa !== 'AUTO') f.push(`The boiler switch is in ${this.hoa}.`);
      if (this.lockout) f.push('Lockout lamp lit: ' + this.reason + '.');
      if (this.inhibit) f.push('Boiler is being held off: ' + this.inhibit + '.');
      return f;
    }
  }
  OS.Boiler = Boiler;

  class PressUnit extends Equip {
    constructor(B, id, name, loc, node) {
      super(B, id, name, 'pressunit', loc, node);
      this.base = 1.45;
      this.P = 1.5;
      this.pump = false;
      this.tank = 90;
      this.startsLog = [];
      this.lo = 1.3;
      this.hi = 1.6;
      this.hands = { iso: { kind: 'iso', label: 'Make-up pump isolator' } };
    }
    update(dt, Tavg, mainsWater) {
      const leak = (this.faults.leakSmall ? 0.0006 : 0) + (this.faults.leakBig ? 0.005 : 0);
      const canPump = !this.faults.puPump && this.tank > 4 && !this.iso;
      if (this.P < this.lo && canPump && !this.pump) { this.pump = true; this.startsLog.push(this.sim.t); }
      if (this.P > this.hi || !canPump) this.pump = false;
      this.base += ((this.pump ? 0.004 : 0) - leak) * dt;
      if (this.pump) this.tank -= 0.03 * dt;
      else if (mainsWater) this.tank = Math.min(100, this.tank + 0.04 * dt);
      this.P = clamp(this.base + 0.011 * (Tavg - 20), 0, 3.2);
      if (this.P > 3.0) this.base -= 0.01 * dt; // relief valve lifts
      this.startsLog = this.startsLog.filter((t) => this.sim.t - t < 3600);
    }
    get cycling() { return this.startsLog.length > 5; }
    get Pm() { return this.io('PRESS', this.P); }
    get almSeen() { return this.io('ALM', this.common); }
    // Its volt-free fault contact: open on any fault, and when the unit has no power (isolated).
    get common() { return this.faults.puPump || this.tank < 5 || this.P < 1.0 || this.P > 2.9 || !!this.iso; }
    points() {
      return [
        P('PRESS', 'System pressure', 'AI', () => this.Pm, 'bar', () => OS.wire.ma(this.Pm, 0, 6)),
        P('PUMP', 'Make-up pump running', 'DI', () => this.io('PUMP', this.pump), '', () => OS.wire.contact(this.io('PUMP', this.pump))),
        P('ALM', 'Common alarm', 'DI', () => this.almSeen, '', () => OS.wire.contact(this.almSeen)),
      ];
    }
    status() {
      return [
        ['System pressure', OS.f2(this.P) + ' bar'],
        ['Make-up pump', this.pump ? 'Running' : 'Off'],
        ['Cut in / cut out', this.lo + ' / ' + this.hi + ' bar'],
        ['Starts in last hour', this.startsLog.length],
        ['Break tank', OS.f0(this.tank) + ' %'],
      ];
    }
    actions() { return [{ label: 'Drain off some water', fn: () => { this.base -= 0.35; return 'You open a drain cock and let some water out. Pressure drops about 0.35 bar.'; } }]; }
    findings() {
      const f = [];
      if (this.cycling) f.push('The make-up pump keeps cutting in. Water is being lost from the system somewhere.');
      if (this.tank < 5) f.push('Break tank is empty.');
      return f;
    }
  }
  OS.PressUnit = PressUnit;

  class HeatMeter extends Equip {
    constructor(B, id, name, loc, node, cool) {
      super(B, id, name, 'heatmeter', loc, node);
      Object.assign(this, { cool: !!cool, kw: 0, kwh: 0, bmsKwh: 0, flow: 0, tf: 0, tr: 0, pulse: -99 });
      this.today = 0;
    }
    update(dt, qLps, tf, tr) {
      this.flow = qLps * 3.6;
      this.tf = tf;
      this.tr = tr;
      this.kw = Math.max(0, 4.18 * qLps * (this.cool ? tr - tf : tf - tr));
      const before = Math.floor(this.kwh);
      this.kwh += (this.kw * dt) / 3600;
      this.today += (this.kw * dt) / 3600;
      if (Math.floor(this.kwh) > before) {
        this.pulse = this.sim.t;
        // The BMS counts the pulses it receives: with the pulse wire off it stops counting.
        if (this.io('KWH', true)) this.bmsKwh += Math.floor(this.kwh) - before;
      }
    }
    points() {
      return [
        P('KW', this.cool ? 'Cooling power' : 'Heat power', 'AI', () => this.kw, 'kW', OS.wire.mbus),
        P('KWH', 'Energy total', 'AI', () => this.bmsKwh, 'kWh', () => OS.wire.pulse(this.bmsKwh, 'pulses (1/kWh)')),
        P('FLOW', 'Flow rate', 'AI', () => this.flow, 'm³/h', OS.wire.mbus),
        P('TF', 'Flow temperature', 'AI', () => this.tf, '°C', OS.wire.mbus),
        P('TR', 'Return temperature', 'AI', () => this.tr, '°C', OS.wire.mbus),
      ];
    }
    status() {
      return [
        ['Power', OS.f1(this.kw) + ' kW'],
        ['Flow', OS.f2(this.flow) + ' m³/h'],
        ['ΔT', OS.f1(Math.abs(this.tf - this.tr)) + ' K'],
        ['Today', OS.f0(this.today) + ' kWh'],
        ['Register', OS.f0(this.kwh) + ' kWh'],
      ];
    }
  }
  OS.HeatMeter = HeatMeter;

  class LTHW extends Equip {
    constructor(B) {
      const L = 'b3-energy', N = 'OS-01';
      super(B, 'LTHW', 'LTHW heating control', 'lthw', L, N);
      this.b1 = new Boiler(B, 'B-01', 'Boiler B-01', L, N, 300);
      this.b2 = new Boiler(B, 'B-02', 'Boiler B-02', L, N, 300);
      this.p1a = new Pump(B, 'P1A', 'LTHW primary pump P1A', L, N, { kw: 1.5 });
      this.p1b = new Pump(B, 'P1B', 'LTHW primary pump P1B', L, N, { kw: 1.5 });
      this.p2a = new Pump(B, 'P2A', 'LTHW secondary pump P2A', L, N, { kw: 7.5, vsd: true });
      this.p2b = new Pump(B, 'P2B', 'LTHW secondary pump P2B', L, N, { kw: 7.5, vsd: true });
      this.ds1 = new DutyStandby(B, 'DS-P1', 'Primary pumps duty/standby', this.p1a, this.p1b, L, N, { label: 'LTHW primary pumps' });
      this.ds2 = new DutyStandby(B, 'DS-P2', 'Secondary pumps duty/standby', this.p2a, this.p2b, L, N, { label: 'LTHW secondary pumps' });
      this.pu = new PressUnit(B, 'PU-01', 'Pressurisation unit PU-01', L, N);
      this.hm = new HeatMeter(B, 'HM-01', 'LTHW heat meter HM-01', L, N);
      const self = this;
      this.dpt = new Part(B, 'DPT-01', 'Index circuit DP sensor', 'dpt', L, N, {
        points: () => [P('DP', 'Index circuit differential pressure', 'AI', () => self.dpMeas, 'kPa', () => (self.dpt.faults.dptFail || self.dpt.hand.sens ? '0.00 mA (loop open)' : OS.wire.ma(self.dpMeas, 0, 100)))],
        status: () => [['Reading', OS.f1(self.dpMeas) + ' kPa'], ['Actual', OS.f1(self.dp) + ' kPa'], ['Range', '0–100 kPa = 4–20 mA']],
      });
      this.tft = new Part(B, 'TT-LTHW', 'LTHW flow temperature sensor', 'sensor', L, N, {
        points: () => [P('TF', 'LTHW flow temperature', 'AI', () => self.Tm, '°C', () => OS.wire.ntc(self.Tm))],
        status: () => [['Reading', OS.f1(self.Tm) + ' °C'], ['Actual (thermometer)', OS.f1(self.T) + ' °C']],
      });
      this.tft.hands = { sens: { kind: 'sens', label: 'Sensor wires' } };
      this.dpt.hands = { sens: { kind: 'sens', label: '4–20 mA loop', opts: ['open'] } };
      Object.assign(this, { T: 32, Tr: 30, dp: 0, dpMeas: 0, q: 0, alpha: 0, load: 0, loadShown: 0, sp: 60, dpSp: 60, enable: false });
      Object.assign(this, { lead: 0, lagT: 0, lagOn: false, frost: false, demand: false, runOn: 0, lowT: 0, primaryFlow: false });
      this.pi = new OS.PI(0.25, 30, 30, 100);
      this.pi.reset(30);
      this.hands = { byp: { kind: 'pos', label: 'Bypass valve' } };
    }
    // Weather compensation: the colder it is outside, the hotter the flow. Off, the boilers make 80 °C water all year.
    get comp() { return this.B.eff.wcomp ? clamp(map(this.B.oatSensor, -3, 18, 75, 40), 40, 75) : 80; }
    // What the outstation reads on its flow sensor.
    get Tm() { const h = this.tft.hand.sens; return this.tft.io('TF', h === 'open' ? -40 : h === 'short' ? 150 : this.T); }
    get TrM() { return this.io('TR', this.Tr); }
    // A small pressure-relief bypass, set a quarter open. Wind it fully open and hot flow short-circuits to the return.
    get bypassC() { const h = this.hpos('byp'); return 0.02 * (h == null ? 0.25 : h / 100); }
    control(dt) {
      const B = this.B, oat = B.oatSensor;
      // Start on a real call for heat, then run on for 15 minutes after the last one,
      // so the plant does not cycle every time a valve closes.
      // Summer lockout: no heating above 18 °C outside.
      if (oat < 18 && B.heatDemand(this.spaceDemand)) { this.spaceDemand = true; this.runOn = 900; }
      else if (this.runOn > 0) this.runOn -= dt;
      else this.spaceDemand = false;
      // The hot water calorifier calls for heat all year, and needs hotter water than weather compensation
      // gives on a mild day: while it calls, the boilers can't condense.
      this.dhwCall = !!(B.dhw && B.dhw.call);
      this.demand = this.spaceDemand || this.dhwCall;
      this.frost = oat < 3;
      this.enable = !!this.o('EN', this.demand || this.frost);
      this.sp = this.o('SP', this.demand ? Math.max(this.spaceDemand ? this.comp : 0, this.dhwCall ? B.dhw.primSp : 0) : 40);
      const pw = B.lv.ok('ess');
      this.ds1.update(dt, this.enable, pw);
      this.p1a.update(dt, pw);
      this.p1b.update(dt, pw);
      this.p1a.setProven(this.p1a.n > 0.3, dt);
      this.p1b.setProven(this.p1b.n > 0.3, dt);
      this.primaryFlow = this.p1a.n > 0.3 || this.p1b.n > 0.3;
      const primaryProven = this.p1a.proven || this.p1b.proven;
      const lead = this.lead === 0 ? this.b1 : this.b2;
      const lag = this.lead === 0 ? this.b2 : this.b1;
      lead.cmd = this.enable && primaryProven;
      const struggling = lead.cmd && (!lead.runSeen || lead.fire > 92) && this.Tm < this.sp - 4;
      if (struggling) this.lagT += dt;
      else if (this.Tm > this.sp + 1 || (lead.runSeen && lead.fire < 45)) this.lagT -= 2 * dt;
      this.lagT = clamp(this.lagT, 0, 360);
      if (this.lagT >= 300) this.lagOn = true;
      else if (this.lagT <= 0) this.lagOn = false;
      lag.cmd = this.enable && primaryProven && this.lagOn;
      // Each boiler controls on its own flow sensor; the BMS sensor only drives the lead/lag logic.
      const c = { T: this.T, flow: this.primaryFlow, pressOK: this.pu.P > 0.8, gasOK: B.gasOK, power: pw };
      this.b1.sp = this.b2.sp = Math.min(85, this.sp + 3);
      this.b1.update(dt, c);
      this.b2.update(dt, c);
      // Secondary pumps serve the floors and AHU: only for space heating or frost, not for hot water.
      this.ds2.update(dt, this.enable && (this.spaceDemand || this.frost), pw);
      this.p2a.spdCmd = this.p2b.spdCmd = this.pi.out;
      this.p2a.update(dt, pw);
      this.p2b.update(dt, pw);
    }
    hydraulics(dt) {
      const S = this.B.lthwConductance() + this.bypassC + 0.002; // bypass keeps a minimum flow path
      const na = this.p2a.run ? this.p2a.n : 0, nb = this.p2b.run ? this.p2b.n : 0;
      const n = Math.max(na, nb);
      this.dp = n > 0 ? (160 * n * n) / (1 + 1.8 * S * S) : 0;
      this.q = S * Math.sqrt(this.dp);
      const head = (x) => 160 * x * x - 0.8 * this.q * this.q;
      this.p2a.setProven(na > 0 && head(na) > 15, dt);
      this.p2b.setProven(nb > 0 && head(nb) > 15, dt);
      // Transmitter output is lightly damped (about 3 s), like a real one.
      this.dpMeas = this.dpt.io('DP', this.dpt.faults.dptFail || this.dpt.hand.sens ? -25 : approach(Math.max(this.dpMeas, 0), this.dp + (this.sim.rng() - 0.5) * 0.6, dt, 3));
      const run = this.p2a.run || this.p2b.run;
      if (run) this.pi.update(this.o('DPSP', this.dpSp), Math.max(0, this.dpMeas), dt, true);
      else this.pi.reset(30);
      this.alpha = clamp(Math.sqrt(this.dp / 60), 0, 1.15);
    }
    thermal(dt) {
      const Qb = this.b1.Q + this.b2.Q;
      const loss = 0.12 * (this.T - 16);
      const dhw = this.loadDhw || 0;
      this.T += ((Qb - this.load - dhw - loss) * dt) / 12000;
      this.T = Math.max(this.T, 8);
      // The boilers see two returns mixed: the floors and AHU (secondary pumps), and the calorifier's primary (P4).
      const Trs = this.q > 0.05 ? this.T - this.load / (4.18 * this.q) : this.T - 1.5;
      const qd = this.B.dhw && this.B.dhw.pp.run ? 1.2 * (this.B.dhw.valveAct / 100) : 0;
      const Trd = qd > 0.05 ? this.T - dhw / (4.18 * qd) : this.T;
      const qs = Math.max(this.q, 0.05);
      this.Tr = qd > 0.05 ? (qs * Trs + qd * Trd) / (qs + qd) : Trs;
      this.Tr = clamp(this.Tr, Math.min(this.T, 10), this.T);
      this.hm.update(dt, this.q + qd, this.T, this.Tr);
      this.loadDhw = 0;
      this.pu.update(dt, (this.T + this.Tr) / 2, this.B.water.mainsOK);
      this.loadShown = this.load;
      this.load = 0;
      // Persistent low-temperature alarm.
      this.lowT = this.enable && this.demand && this.Tm < this.sp - 12 ? this.lowT + dt : 0;
    }
    alarms() {
      const A = this.sim.alarms, L = this.loc;
      this.ds1.alarms();
      this.ds2.alarms();
      for (const b of [this.b1, this.b2]) {
        A.set(b.id + ':lock', b.lockSeen, { text: `${b.id} lockout — ${b.lockout ? b.reason || 'fault' : 'lockout input made'}`, pri: 2, loc: L });
        A.set(b.id + ':hoa', b.hoa !== 'AUTO', { text: `${b.id} switch not in AUTO (${b.hoa})`, pri: 3, loc: L });
      }
      A.set('lthw:low', this.lowT > 900, { text: 'LTHW flow temperature low', pri: 2, loc: L });
      A.set('lthw:noheat', this.enable && this.demand && !this.b1.runSeen && !this.b2.runSeen && this.sim.t > this.sim.t0 + 600, { text: 'No boilers running with heat demand', pri: 1, loc: L });
      const pm = this.pu.Pm;
      A.set('pu:low', pm < 1.0, { text: `LTHW system pressure low (${OS.f2(pm)} bar)`, pri: 1, loc: L });
      A.set('pu:high', pm > 2.9, { text: 'LTHW system pressure high', pri: 2, loc: L });
      A.set('pu:cyc', this.pu.cycling, { text: 'Pressurisation unit cycling — possible leak', pri: 3, loc: L });
      // The unit's common alarm with the pressure normal means the unit itself has a fault.
      A.set('pu:flt', this.pu.almSeen && pm >= 1.0 && pm <= 2.9, { text: 'Pressurisation unit fault', pri: 2, loc: L });
      A.set('dpt:flt', this.dpt.faults.dptFail, { text: 'Index DP sensor out of range', pri: 2, loc: L });
    }
    points() {
      return [
        P('EN', 'Heating plant enable', 'BV', () => this.enable, '', OS.wire.soft, { ovr: 'bool' }),
        P('OAT', 'Outside air (for compensation)', 'AI', () => this.B.oatSensor, '°C', OS.wire.net),
        P('SP', 'Flow temperature setpoint', 'AV', () => this.sp, '°C', OS.wire.soft, { ovr: 'num', min: 30, max: 85 }),
        P('TF', 'LTHW flow temperature', 'AI', () => this.Tm, '°C', () => OS.wire.ntc(this.Tm), { alias: 'TT-LTHW|TF' }),
        P('TR', 'LTHW return temperature', 'AI', () => this.TrM, '°C', () => OS.wire.ntc(this.TrM)),
        P('DPSP', 'Index DP setpoint', 'AV', () => this.o('DPSP', this.dpSp), 'kPa', OS.wire.soft, { ovr: 'num', min: 10, max: 100 }),
        P('DP', 'Index DP', 'AI', () => this.dpMeas, 'kPa', () => OS.wire.ma(this.dpMeas, 0, 100), { alias: 'DPT-01|DP' }),
        P('SPD', 'Secondary pump speed (PI out)', 'AO', () => this.pi.out, '%', OS.wire.soft, { hw: false }),
        P('LAG', 'Lag boiler called', 'BV', () => this.lagOn, '', OS.wire.soft),
      ];
    }
    status() {
      return [
        ['Plant enabled', this.enable ? (this.spaceDemand ? 'Yes — heat demand' + (this.dhwCall ? ' + hot water' : '') : this.dhwCall ? 'Yes — hot water only' : 'Yes — frost protection') : 'No'],
        ['Compensated setpoint', this.B.eff.wcomp ? OS.f1(this.sp) + ' °C at ' + OS.f1(this.B.oatSensor) + ' °C outside' : OS.f1(this.sp) + ' °C — weather compensation OFF'],
        ['Flow / return', OS.f1(this.T) + ' / ' + OS.f1(this.Tr) + ' °C'],
        ['Boilers', this.Tr < 55 ? `condensing — ${OS.f0(OS.condEff(this.Tr) * 100)} % efficient` : `not condensing (return above 55 °C) — ${OS.f0(OS.condEff(this.Tr) * 100)} %`],
        ['Heat load', OS.f0(this.loadShown) + ' kW'],
        ['Index DP', OS.f1(this.dp) + ' kPa (sp ' + this.o('DPSP', this.dpSp) + ')'],
        ['Lead boiler', this.lead === 0 ? 'B-01' : 'B-02'],
      ];
    }
    actions() { return [{ label: 'Swap lead boiler', fn: () => { this.lead = 1 - this.lead; return 'Lead boiler is now ' + (this.lead ? 'B-02' : 'B-01') + '.'; } }]; }
  }
  OS.LTHW = LTHW;

  /* ---------- Chilled water ---------- */
  class Chiller extends Equip {
    constructor(B, id, name, loc, node, cap) {
      super(B, id, name, 'chiller', loc, node);
      Object.assign(this, { cap, hoa: 'AUTO', cmd: false, run: false, lockout: false, reason: '', load: 0, Q: 0, kwe: 0, sp: 7, startT: 0, noFlowT: 0, hadPower: true });
      this.pi = new OS.PI(10, 240, 0, 100, true);
      this.hours = 3000 + Math.floor(B.sim.rng() * 5000);
      this.hands = { iso: { kind: 'iso', label: 'Chiller isolator' } };
    }
    update(dt, c) {
      const want = this.hoa === 'HAND' || (this.hoa === 'AUTO' && this.io('EN', this.o('EN', this.cmd)));
      c = Object.assign({}, c, { power: c.power && !this.iso });
      if (!c.power && this.hadPower && this.faults.phaseLatch) { this.lockout = true; this.reason = 'Phase failure relay latched'; }
      this.hadPower = c.power;
      if (want && c.power && this.faults.hpTrip && this.load > 35 && !this.lockout) { this.lockout = true; this.reason = 'High pressure trip'; }
      if (want && c.power && !c.flow) {
        this.noFlowT += dt;
        if (this.noFlowT > 20 && !this.lockout) { this.lockout = true; this.reason = 'Flow switch — no water flow'; }
      } else this.noFlowT = 0;
      this.run = want && !this.lockout && c.power && c.flow;
      this.startT = this.run ? this.startT + dt : 0;
      const target = this.run && this.startT > 45 ? this.pi.update(this.o('SP', this.sp), c.T, dt, true) : this.pi.reset(0);
      this.load = this.run ? ramp(this.load, target, 1.5 * dt) : 0;
      this.Q = (this.load / 100) * this.cap;
      this.kwe = this.run ? 3 + this.Q / 3.1 : 0;
      if (this.run) this.hours += dt / 3600;
    }
    get runSeen() { return this.io('RUN', this.run); }
    get lockSeen() { return this.io('FLT', this.lockout); }
    reset() {
      if (!this.lockout) return 'Nothing to reset.';
      this.lockout = false;
      this.reason = '';
      if (this.faults.phaseLatch) this.faults.phaseLatch = false;
      return this.faults.hpTrip ? 'Reset. It may trip again under load if the fault is still there.' : 'Chiller reset.';
    }
    points() {
      return [
        P('EN', 'Enable', 'DO', () => !!this.o('EN', this.cmd), '', () => OS.wire.relay(!!this.o('EN', this.cmd)), { ovr: 'bool' }),
        P('RUN', 'Compressor running', 'DI', () => this.runSeen, '', () => OS.wire.contact(this.runSeen)),
        P('FLT', 'Fault / lockout', 'DI', () => this.lockSeen, '', () => OS.wire.contact(this.lockSeen)),
        P('LOAD', 'Capacity', 'AI', () => this.load, '%', OS.wire.modbus),
        P('SP', 'Leaving water setpoint', 'AV', () => this.o('SP', this.sp), '°C', OS.wire.modbus, { ovr: 'num', min: 5, max: 14 }),
      ];
    }
    status() {
      return [
        ['Panel switch', this.hoa],
        ['State', this.lockout ? 'LOCKOUT — ' + this.reason : this.run ? (this.startT < 45 ? 'Starting' : 'Running') : 'Off'],
        ['Capacity', OS.f0(this.load) + ' %'],
        ['Cooling', OS.f0(this.Q) + ' kW'],
        ['Electrical', OS.f1(this.kwe) + ' kW'],
      ];
    }
    actions() { return this.lockout ? [{ label: 'Reset chiller', fn: () => this.reset() }] : []; }
    findings() {
      const f = [];
      if (this.hoa !== 'AUTO') f.push(`Chiller switch is in ${this.hoa}.`);
      if (this.lockout) f.push('Controller display: ' + this.reason + '.');
      return f;
    }
  }
  OS.Chiller = Chiller;

  class CHW extends Equip {
    constructor(B) {
      const L = 'rf-chw', N = 'OS-03';
      super(B, 'CHW', 'Chilled water control', 'chw', L, N);
      this.c1 = new Chiller(B, 'CH-01', 'Chiller CH-01', L, N, 250);
      this.c2 = new Chiller(B, 'CH-02', 'Chiller CH-02', L, N, 250);
      this.pa = new Pump(B, 'P3A', 'CHW pump P3A', L, N, { kw: 4, group: 'chw', service: 'CHW' });
      this.pb = new Pump(B, 'P3B', 'CHW pump P3B', L, N, { kw: 4, group: 'chw', service: 'CHW' });
      this.ds = new DutyStandby(B, 'DS-P3', 'CHW pumps duty/standby', this.pa, this.pb, L, N, { label: 'CHW pumps' });
      this.hm = new HeatMeter(B, 'HM-02', 'CHW cooling meter HM-02', L, N, true);
      Object.assign(this, { T: 13, Tr: 13, q: 0, alpha: 0, load: 0, loadShown: 0, enable: false, onT: 0, offT: 0, state: false, lead: 0, lagT: 0, lagOn: false, demand: false });
    }
    control(dt) {
      const B = this.B;
      this.demand = B.coolDemand();
      if (this.demand) { this.onT += dt; this.offT = 0; } else { this.offT += dt; this.onT = 0; }
      if (this.onT > 300) this.state = true;
      if (this.offT > 900) this.state = false;
      this.enable = !!this.o('EN', this.state);
      const pw = B.lv.ok('chw');
      this.ds.update(dt, this.enable, pw);
      this.pa.update(dt, pw);
      this.pb.update(dt, pw);
      this.pa.setProven(this.pa.n > 0.3, dt);
      this.pb.setProven(this.pb.n > 0.3, dt);
      const flow = this.pa.n > 0.3 || this.pb.n > 0.3;
      const proven = this.pa.proven || this.pb.proven;
      const lead = this.lead ? this.c2 : this.c1, lag = this.lead ? this.c1 : this.c2;
      lead.cmd = this.enable && proven;
      const tf = this.Tm;
      if (lead.cmd && (lead.load > 90 || !lead.runSeen) && tf > 10) this.lagT += dt;
      else if (tf < 8 || (lead.runSeen && lead.load < 40)) this.lagT -= 2 * dt;
      this.lagT = clamp(this.lagT, 0, 720);
      if (this.lagT >= 600) this.lagOn = true; else if (this.lagT <= 0) this.lagOn = false;
      // Demand limiting holds the lag chiller off while the building is over its kW limit.
      lag.cmd = this.enable && proven && this.lagOn && B.shed.stage < 1;
      const c = { T: this.T, flow, power: pw };
      this.c1.update(dt, c);
      this.c2.update(dt, c);
    }
    get Tm() { return this.io('TF', this.T); }
    hydraulics() {
      const flow = (this.pa.run && this.pa.n > 0.3) || (this.pb.run && this.pb.n > 0.3);
      this.q = flow ? 9 * Math.max(this.pa.run ? this.pa.n : 0, this.pb.run ? this.pb.n : 0) : 0;
      this.alpha = flow ? 1 : 0;
    }
    thermal(dt) {
      const Qch = this.c1.Q + this.c2.Q;
      const gain = 0.06 * (this.B.oat - this.T) + 0.04 * (20 - this.T);
      this.T += ((this.load + gain - Qch) * dt) / 8000;
      this.T = Math.max(this.T, 4);
      this.Tr = this.q > 0.05 ? this.T + this.load / (4.18 * this.q) : this.T;
      this.hm.update(dt, this.q, this.T, this.Tr);
      this.loadShown = this.load;
      this.load = 0;
    }
    alarms() {
      const A = this.sim.alarms, L = this.loc;
      this.ds.alarms();
      for (const c of [this.c1, this.c2]) {
        A.set(c.id + ':lock', c.lockSeen, { text: `${c.id} lockout — ${c.lockout ? c.reason : 'fault input made'}`, pri: 2, loc: L });
        A.set(c.id + ':hoa', c.hoa !== 'AUTO', { text: `${c.id} switch not in AUTO`, pri: 3, loc: L });
      }
      A.set('chw:high', this.enable && this.Tm > 12 && this.onT > 2400, { text: 'Chilled water temperature high', pri: 2, loc: L });
    }
    points() {
      return [
        P('EN', 'Cooling plant enable', 'BV', () => this.enable, '', OS.wire.soft, { ovr: 'bool' }),
        P('TF', 'CHW flow temperature', 'AI', () => this.Tm, '°C', () => OS.wire.ntc(this.Tm)),
        P('TR', 'CHW return temperature', 'AI', () => this.io('TR', this.Tr), '°C', () => OS.wire.ntc(this.io('TR', this.Tr))),
        P('DEM', 'Cooling demand in building', 'BV', () => this.demand, '', OS.wire.soft),
      ];
    }
    status() {
      return [
        ['Plant enabled', this.enable ? 'Yes' : 'No'],
        ['Demand', this.demand ? 'Yes' : 'No'],
        ['Flow / return', OS.f1(this.T) + ' / ' + OS.f1(this.Tr) + ' °C'],
        ['Cooling load', OS.f0(this.loadShown) + ' kW'],
      ];
    }
  }
  OS.CHW = CHW;

  /* ---------- Air handling unit ---------- */
  class AHU extends Equip {
    constructor(B) {
      const L = 'rf-ahu', N = 'OS-03';
      super(B, 'AHU-01', 'AHU-01 office fresh air', 'ahu', L, N);
      const a = this;
      Object.assign(this, {
        hoa: 'AUTO', mode: 'OFF', stepT: 0, frostTrip: false, fault: '',
        dmp: 0, sf: 0, ef: 0, hv: 0, cv: 0,
        Thc: 6, Tcc: 6, Tsa: 6, Teat: 20, P: 0, Q: 0, fanDP: 0, efDP: 0, dpPanel: 0, dpBag: 0,
        satSp: 19, dspSp: 250, frostSet: 4, seqOut: null, sfProvT: 0, efProvT: 0, sfProven: false, efProven: false, lossT: 0,
        cmd: { dmp: false, sf: false, ef: false, sfSpd: 0, efSpd: 0, hv: 0, cv: 0, hr: 0 }, Qh: 0, Qc: 0, kwe: 0, starts: 0,
        wheel: 0, hrEff: 0, Thr: 6, Qhr: 0, hrRotT: 0, satAct: 19, dspAct: 250, resetT: 0, purge: false,
      });
      this.seq = new OS.PI(1.1, 75, 0, 100);
      this.dsp = new OS.PI(0.09, 25, 30, 100);
      this.dsp.reset(40);
      // Parts people can click on.
      const pt = (id, name, type, def) => new Part(B, id, name, type, L, N, def);
      this.pDmp = pt('AHU-01.DMP', 'Fresh air & exhaust dampers', 'damper', {
        points: () => [
          P('DMP', 'Damper open command', 'DO', () => a.cmd.dmp, '', () => OS.wire.relay(a.cmd.dmp), { ovr: 'bool', owner: a, otag: 'DMP' }),
          P('DMP-ES', 'Damper open end switch', 'DI', () => a.dmpES, '', () => OS.wire.contact(a.dmpES)),
        ],
        status: () => [['Position', OS.f0(a.dmp * 100) + ' % open'], ['Stroke time', '30 s, spring return closed']],
      });
      this.pPF = pt('AHU-01.PF', 'Panel filter (G4)', 'filter', {
        init: (p) => (p.dirt = 0.25),
        points: () => [P('PF-DPS', 'Panel filter dirty (DPS 150 Pa)', 'DI', () => a.pfSeen, '', () => OS.wire.contact(a.pfSeen))],
        status: (p) => [['Pressure drop (gauge)', OS.f0(a.dpPanel) + ' Pa'], ['Switch setting', '150 Pa'], ['Loading', OS.f0(p.dirt * 100) + ' %']],
        findings: (p) => (p.dirt > 1.4 ? ['The panel filter is grey and clogged.'] : []),
        repair: (p) => filterRepair(p, 1.2),
      });
      this.pBF = pt('AHU-01.BF', 'Bag filter (F7)', 'filter', {
        init: (p) => (p.dirt = 0.3),
        points: () => [P('BF-DPS', 'Bag filter dirty (DPS 250 Pa)', 'DI', () => a.bfSeen, '', () => OS.wire.contact(a.bfSeen))],
        status: (p) => [['Pressure drop (gauge)', OS.f0(a.dpBag) + ' Pa'], ['Switch setting', '250 Pa'], ['Loading', OS.f0(p.dirt * 100) + ' %']],
        findings: (p) => (p.dirt > 1.0 ? ['The bag filters are loaded with dirt.'] : []),
        repair: (p) => filterRepair(p, 0.9),
      });
      this.pHR = pt('AHU-01.HR', 'Heat recovery wheel', 'hrwheel', {
        points: () => [
          P('HR-EN', 'Wheel enable', 'DO', () => a.cmd.hr > 0, '', () => OS.wire.relay(a.cmd.hr > 0)),
          P('HR-SPD', 'Wheel speed', 'AO', () => a.cmd.hr, '%', () => OS.wire.v010(a.cmd.hr), { ovr: 'pct', owner: a, otag: 'HR' }),
          P('HR-ROT', 'Wheel rotation sensor', 'DI', () => a.rotSeen, '', () => (a.rotSeen ? 'pulsing 0 V / 24 V as the magnet passes' : 'steady — no pulses')),
          P('HR-T', 'Air off the wheel (supply side)', 'AI', () => a.pHR.io('HR-T', a.Thr), '°C', () => OS.wire.ntc(a.pHR.io('HR-T', a.Thr))),
        ],
        status: () => [
          ['Command', OS.f0(a.cmd.hr) + ' %'],
          ['Drive motor', OS.f0(a.wheel) + ' %' + (a.pHR.faults.hrBelt ? ' — but the wheel is not turning' : '')],
          ['Efficiency now', OS.f0(a.hrEff * 100) + ' %'],
          ['Outside air / air off wheel', OS.f1(B.oat) + ' / ' + OS.f1(a.Thr) + ' °C'],
          [a.Qhr >= 0 ? 'Heat recovered' : 'Cooling recovered', OS.f0(Math.abs(a.Qhr)) + ' kW'],
        ],
      });
      this.pHC = pt('AHU-01.HC', 'LTHW heating coil & valve', 'coil-h', {
        points: () => [
          P('HTG', 'Heating valve', 'AO', () => a.cmd.hv, '%', () => OS.wire.v010(a.cmd.hv), { ovr: 'pct', owner: a, otag: 'HTG' }),
          P('HTG-FB', 'Valve position feedback', 'AI', () => a.pHC.io('HTG-FB', a.hvFbV * 10), '%', () => (a.pHC.io('HTG-FB', a.hvFbV * 10) / 10).toFixed(2) + ' V'),
        ],
        status: () => [['Command', OS.f0(a.cmd.hv) + ' %'], ['Valve actual', OS.f0(a.hv) + ' %'], ['Heat output', OS.f0(a.Qh) + ' kW'], ['Air off coil', OS.f1(a.Thc) + ' °C']],
      });
      this.pCC = pt('AHU-01.CC', 'CHW cooling coil & valve', 'coil-c', {
        points: () => [
          P('CLG', 'Cooling valve', 'AO', () => a.cmd.cv, '%', () => OS.wire.v010(a.cmd.cv), { ovr: 'pct', owner: a, otag: 'CLG' }),
          P('CLG-FB', 'Valve position feedback', 'AI', () => a.pCC.io('CLG-FB', a.cv), '%', () => (a.pCC.io('CLG-FB', a.cv) / 10).toFixed(2) + ' V'),
        ],
        status: () => [['Command', OS.f0(a.cmd.cv) + ' %'], ['Valve actual', OS.f0(a.cv) + ' %'], ['Cooling output', OS.f0(a.Qc) + ' kW'], ['Cooling allowed', a.coolOK ? 'Yes' : 'No — outside air below 12 °C']],
      });
      this.pFS = pt('AHU-01.FS', 'Frost thermostat', 'froststat', {
        points: () => [
          P('FROST', 'Frost stat tripped', 'DI', () => a.frostSeen, '', () => OS.wire.contact(a.frostSeen)),
          P('FROST-T', 'Air off heating coil', 'AI', () => a.pFS.io('FROST-T', a.Thc), '°C', () => OS.wire.ntc(a.pFS.io('FROST-T', a.Thc))),
        ],
        status: () => [['Setting', (a.pFS.faults.frostHigh ? 8 : a.frostSet) + ' °C'], ['Air off coil', OS.f1(a.Thc) + ' °C'], ['State', a.frostTrip ? 'TRIPPED (latched)' : 'Healthy']],
        actions: () => [{ label: 'Reset frost stat', fn: () => a.resetFrost(), show: a.frostTrip }],
      });
      this.pSF = pt('AHU-01.SF', 'Supply fan & VSD', 'fan', {
        points: () => [
          P('SF-EN', 'Supply fan enable (run)', 'DO', () => a.cmd.sf, '', () => OS.wire.relay(a.cmd.sf), { ovr: 'bool', owner: a, otag: 'SFEN' }),
          P('SF-SPD', 'Supply fan speed', 'AO', () => a.cmd.sfSpd, '%', () => OS.wire.v010(a.cmd.sfSpd), { ovr: 'pct', owner: a, otag: 'SFSPD' }),
          P('SF-DPS', 'Supply fan air flow (DPS)', 'DI', () => a.sfSeen, '', () => OS.wire.contact(a.sfSeen)),
        ],
        status: () => [['Motor speed', OS.f0(a.sf) + ' %'], ['Pressure across fan', OS.f0(a.fanDP) + ' Pa'], ['Air flow', OS.f2(a.Q) + ' m³/s'], ['Air flow proved', a.sfProven ? 'Yes' : 'No']],
      });
      this.pEF = pt('AHU-01.EF', 'Extract fan & VSD', 'fan', {
        points: () => [
          P('EF-EN', 'Extract fan enable (run)', 'DO', () => a.cmd.ef, '', () => OS.wire.relay(a.cmd.ef), { ovr: 'bool', owner: a, otag: 'EFEN' }),
          P('EF-SPD', 'Extract fan speed', 'AO', () => a.cmd.efSpd, '%', () => OS.wire.v010(a.cmd.efSpd), { ovr: 'pct', owner: a, otag: 'EFSPD' }),
          P('EF-DPS', 'Extract fan air flow (DPS)', 'DI', () => a.efSeen, '', () => OS.wire.contact(a.efSeen)),
        ],
        status: () => [['Motor speed', OS.f0(a.ef) + ' %'], ['Air flow proved', a.efProven ? 'Yes' : 'No']],
      });
      this.pSAT = pt('AHU-01.SAT', 'Supply air temperature sensor', 'sensor', {
        points: () => [
          P('SAT', 'Supply air temperature', 'AI', () => a.satMeas, '°C', () => OS.wire.ntc(a.satMeas)),
          P('SAT-SP', 'Supply air setpoint', 'AV', () => a.satSpNow, '°C', OS.wire.soft, { ovr: 'num', min: 12, max: 28, owner: a, otag: 'SATSP' }),
        ],
        status: () => [['Reading', OS.f1(a.satMeas) + ' °C'], ['Setpoint', OS.f1(a.satSpNow) + ' °C' + (B.eff.satReset && a.ovr.SATSP == null ? ' (reset by zone demand)' : '')]],
      });
      this.pDSP = pt('AHU-01.DSP', 'Duct static pressure sensor', 'dpt', {
        points: () => [
          P('DSP', 'Supply duct static pressure', 'AI', () => a.dspMeas, 'Pa', () => (a.pDSP.hand.sens ? '0.00 mA (loop open)' : OS.wire.ma(a.dspMeas, 0, 500))),
          P('DSP-SP', 'Static pressure setpoint', 'AV', () => a.dspSpNow, 'Pa', OS.wire.soft, { ovr: 'num', min: 100, max: 450, owner: a, otag: 'DSPSP' }),
        ],
        status: () => [['Reading', OS.f0(a.P) + ' Pa'], ['Setpoint', OS.f0(a.dspSpNow) + ' Pa' + (B.eff.dcv && a.ovr.DSPSP == null ? ' (reset from the floor dampers)' : '')], ['Range', '0–500 Pa = 4–20 mA']],
      });
      const posDef = (label) => ({ pos: { kind: 'pos', label } });
      this.pDmp.hands = posDef('Damper actuator');
      this.pHR.hands = { iso: { kind: 'iso', label: 'Wheel drive isolator' } };
      this.pHC.hands = posDef('Heating valve actuator');
      this.pCC.hands = posDef('Cooling valve actuator');
      this.pSF.hands = { iso: { kind: 'iso', label: 'Supply fan isolator' } };
      this.pEF.hands = { iso: { kind: 'iso', label: 'Extract fan isolator' } };
      this.pSAT.hands = { sens: { kind: 'sens', label: 'Sensor wires' } };
      this.pDSP.hands = { sens: { kind: 'sens', label: '4–20 mA loop', opts: ['open'] } };
      for (const f of [this.pPF, this.pBF]) f.hands = { block: { kind: 'toggle', label: 'Cover the filter face', note: 'Someone has taped plastic sheet over the filter face.' } };
      this.pFS.def.actions = () => [
        { label: 'Reset frost stat', fn: () => a.resetFrost(), show: a.frostTrip },
        { label: 'Test: freeze-spray the capillary', fn: () => { if (a.frostTrip) return 'It is already tripped.'; a.frostTrip = true; return 'You hit the capillary with freeze spray. Click — the frost stat trips and latches.'; }, show: !a.frostTrip },
      ];
      this.pOAT = pt('OAT-01', 'Outside air temperature sensor', 'sensor', {
        points: () => [P('OAT', 'Outside air temperature', 'AI', () => B.oatSensor, '°C', () => OS.wire.ntc(B.oatSensor))],
        status: () => [['Reading', OS.f1(B.oatSensor) + ' °C'], ['Mounted', 'North wall, shaded']],
      });
      this.pOAT.hands = { sens: { kind: 'sens', label: 'Sensor wires' } };
    }
    get satMeas() {
      const h = this.pSAT.hand.sens;
      return this.pSAT.io('SAT', h === 'open' ? -40 : h === 'short' ? 150 : this.Tsa + (this.pSAT.faults.drift ? 4 : 0));
    }
    get dspMeas() { return this.pDSP.io('DSP', this.pDSP.hand.sens ? -125 : this.P); }
    // What the BMS sees on its digital inputs.
    get frostSeen() { return this.pFS.io('FROST', this.frostTrip); }
    get dmpES() { return this.pDmp.io('DMP-ES', this.dmp > 0.95); }
    get sfSeen() { return this.pSF.io('SF-DPS', this.sfProven); }
    get efSeen() { return this.pEF.io('EF-DPS', this.efProven); }
    get pfSeen() { return this.pPF.io('PF-DPS', this.dpPanel > 150); }
    get bfSeen() { return this.pBF.io('BF-DPS', this.dpBag > 250); }
    get eatMeas() { return this.io('EAT', this.Teat); }
    // An actuator switched to 2–10 V also sends 2–10 V feedback, which a 0–10 V input reads 20 % high at the bottom.
    get hvFbV() { return this.pHC.faults.v2to10 ? 2 + (8 * this.hv) / 100 : this.hv / 10; }
    get coolOK() { return this.B.oatSensor > 12; }
    get satSpNow() { return this.o('SATSP', this.satAct); }
    get dspSpNow() { return this.o('DSPSP', this.dspAct); }
    get rotSeen() { return this.pHR.io('HR-ROT', this.pHR.faults.rotStuck ? true : this.wheel > 5 && !this.pHR.faults.hrBelt); }
    // Fan power at the design static pressure with every floor open: the constant-volume baseline.
    get designKw() { return 11 * Math.pow(0.85, 3) + 7.5 * Math.pow(0.765, 3); }
    get running() { return this.mode === 'RUN'; }
    resetFrost() {
      if (!this.frostTrip) return 'Frost stat is not tripped.';
      if (this.Thc < 6) return `Won't reset — the coil is still at ${OS.f1(this.Thc)} °C. Get heat to the coil first.`;
      this.frostTrip = false;
      return 'Frost stat reset. The AHU will restart if it is in its time schedule.';
    }
    resetFault() { const was = this.fault; this.fault = ''; return was ? 'AHU fault latch reset (' + was + ').' : 'No fault latched.'; }
    control(dt) {
      const B = this.B, oat = B.oatSensor;
      const sched = B.inSched('ahu');
      const fire = B.fire.active;
      const power = B.lv.ok('ahu') && B.net.osPowered('OS-03');
      const fsSet = this.pFS.faults.frostHigh ? 8 : this.frostSet;
      if (this.Thc < fsSet && !this.frostTrip) this.frostTrip = true;
      // Night cooling runs the AHU outside its time schedule.
      this.purge = B.purge.active && !sched;
      let want = this.hoa === 'HAND' || (this.hoa === 'AUTO' && !!this.o('EN', sched || this.purge));
      // The BMS knows about a frost trip from the frost stat's contact. The stat also stops the fans by itself, wired
      // into the starter circuits, so with that contact's wire off the BMS just sees the supply fan fail.
      const frostSeen = this.frostSeen;
      this.inhibit = frostSeen ? 'Frost stat tripped' : fire ? 'Fire alarm' : !power ? 'No power' : this.fault ? this.fault : this.hoa === 'OFF' ? 'Panel switch OFF' : '';
      if (this.inhibit) want = false;
      const prev = this.mode;
      switch (this.mode) {
        case 'OFF':
          if (want) this.mode = oat < 5 && this.hoa === 'AUTO' ? 'PREHEAT' : 'DAMPERS';
          break;
        case 'PREHEAT':
          if (!want) this.mode = 'OFF';
          else if (this.stepT > 120) this.mode = 'DAMPERS';
          break;
        case 'DAMPERS':
          if (!want) this.mode = 'OFF';
          else if (this.dmpES) this.mode = 'START_EF';
          else if (this.stepT > 60) { this.fault = 'Dampers failed to open'; this.mode = 'OFF'; }
          break;
        case 'START_EF':
          if (!want) this.mode = 'OFF';
          else if (this.stepT > 10) this.mode = 'START_SF';
          break;
        case 'START_SF':
          if (!want) this.mode = 'OFF';
          else if (this.sfSeen && this.stepT > 5) this.mode = 'RUN';
          else if (this.stepT > 30) { this.fault = 'Supply fan failed to prove air flow'; this.mode = 'OFF'; }
          break;
        case 'RUN':
          if (!want) this.mode = 'OFF';
          else {
            this.lossT = this.sfSeen ? 0 : this.lossT + dt;
            if (this.lossT > 10) { this.fault = 'Supply air flow lost'; this.mode = 'OFF'; }
          }
          break;
      }
      if (this.mode !== prev) {
        this.stepT = 0;
        if (this.mode === 'RUN') {
          this.starts++;
          // Bumpless hand-over: in cold weather start with the wheel turning and some heat on.
          this.seq.preload(oat < 10 ? 80 + 0.1 * this.cmd.hv : 50, this.satSpNow, this.satMeas);
          this.dsp.reset(Math.max(40, this.cmd.sfSpd));
        }
      } else this.stepT += dt;
      const air = ['START_EF', 'START_SF', 'RUN'].includes(this.mode);
      const hand = this.hoa === 'HAND' && !this.inhibit;
      this.cmd.dmp = ['DAMPERS', 'START_EF', 'START_SF', 'RUN'].includes(this.mode) || hand;
      this.cmd.ef = air || hand;
      this.cmd.sf = this.mode === 'START_SF' || this.mode === 'RUN' || hand;
      // Every minute: static pressure reset (trim and respond) and supply air reset.
      this.resetT += dt;
      if (this.resetT >= 60) {
        this.resetT = 0;
        if (B.eff.dcv && this.mode === 'RUN' && !this.purge) {
          let maxD = 0;
          for (const f of B.floors) { const d = f.damperCmd != null ? f.damperCmd : f.damper; if (d > maxD) maxD = d; }
          if (maxD > 0.92) this.dspAct = Math.min(this.dspSp, this.dspAct + 15);
          else if (maxD < 0.8) this.dspAct = Math.max(120, this.dspAct - 10);
        } else this.dspAct = this.dspSp;
        if (B.eff.satReset && this.mode === 'RUN') {
          let h = 0, c = 0, n = 0;
          for (const z of B.zones) { if (!z.occ) continue; n++; if (z.hvCmd > 10) h++; if (z.cvCmd > 10) c++; }
          const target = n ? clamp(19 + (3 * (h - c)) / n, 16, 21) : 19;
          this.satAct = ramp(this.satAct, target, 0.25);
        } else this.satAct = this.satSp;
      }
      let sfSpd = 0;
      if (this.mode === 'RUN') sfSpd = this.purge ? 80 : this.dsp.update(this.dspSpNow, this.dspMeas, dt, true);
      else if (this.mode === 'START_SF') sfSpd = 40;
      if (hand) sfSpd = 80;
      // An output in hand at the controller wins over the sequence (but not the frost stat, the fire alarm or no power).
      this.cmd.dmp = !!this.o('DMP', this.cmd.dmp);
      this.cmd.ef = !!this.o('EFEN', this.cmd.ef);
      this.cmd.sf = !!this.o('SFEN', this.cmd.sf);
      // A fan enabled in hand with the sequence off: its drive runs at its minimum speed.
      if (this.cmd.sf && !sfSpd) sfSpd = 30;
      this.cmd.sfSpd = this.o('SFSPD', sfSpd);
      this.cmd.efSpd = this.o('EFSPD', this.cmd.ef && !this.cmd.sfSpd ? 30 : this.cmd.sfSpd * 0.9);
      let hv = 0, cv = 0, hr = 0;
      if (this.mode === 'RUN' && this.purge) {
        // Night cooling: fans at a fixed speed, coils and wheel off, cool outside air straight in.
        this.seqOut = null;
        this.seq.reset(45);
      } else if (this.mode === 'RUN') {
        // One PI output, four bands: cooling coil | deadband | heat recovery wheel | heating coil.
        const sp = this.satSpNow;
        this.seq.min = this.coolOK ? 0 : 40; // cooling locked out in cold weather
        const u = this.seq.update(sp, this.satMeas, dt, true);
        this.seqOut = u;
        hv = map(u, 75, 100, 0, 100);
        hr = map(u, 50, 75, 0, 100);
        cv = this.coolOK ? map(u, 40, 0, 0, 100) : 0;
        const eat = this.eatMeas;
        if (eat < oat + 1) hr = 0; // nothing worth recovering
        if (cv > 0 && oat > eat + 1) hr = 100; // hot outside: recover the cool extract air first
        if (!B.eff.heatRecovery) hr = 0;
      } else {
        this.seqOut = null;
        this.seq.reset(60);
        if (this.mode === 'PREHEAT' || ((this.mode === 'DAMPERS' || this.mode === 'START_EF' || this.mode === 'START_SF') && oat < 5)) hv = 100;
        else if (oat < 3) hv = 30; // frost protection, plant off
      }
      if (frostSeen) hv = 100; // the BMS also drives the valve open when it sees the frost stat trip
      this.cmd.hv = frostSeen ? 100 : this.o('HTG', hv);
      this.cmd.cv = this.o('CLG', cv);
      this.cmd.hr = frostSeen || !air ? 0 : this.o('HR', hr);
      if (frostSeen || fire || !power) { this.cmd.sf = false; this.cmd.ef = false; this.cmd.dmp = false; }
    }
    physics(dt) {
      const B = this.B, oat = B.oat;
      const power = B.lv.ok('ahu') && B.net.osPowered('OS-03');
      // Dampers: 30 s stroke, spring return. A manual override holds them wherever it is set.
      const dHand = this.pDmp.hpos();
      const frostCut = this.frostTrip; // hard-wired in the starter circuits: fans stop, dampers spring shut
      const dTarget = dHand != null ? dHand / 100 : this.pDmp.io('DMP', this.cmd.dmp) && power && !frostCut && !this.pDmp.faults.dmpStuck ? 1 : 0;
      if (!this.pDmp.faults.dmpStuck || dHand != null) this.dmp = ramp(this.dmp, dTarget, dt / 30);
      // Fans ramp on their VSDs. A local isolator stops them whatever the BMS says.
      const sfT = this.pSF.io('SF-EN', this.cmd.sf) && power && !frostCut && !this.pSF.iso ? this.pSF.io('SF-SPD', this.cmd.sfSpd) : 0;
      const efT = this.pEF.io('EF-EN', this.cmd.ef) && power && !frostCut && !this.pEF.iso ? this.pEF.io('EF-SPD', this.cmd.efSpd) : 0;
      this.sf = ramp(this.sf, sfT, 6 * dt);
      this.ef = ramp(this.ef, efT, 6 * dt);
      // Valves: 0-10 V actuators, 60 s full stroke.
      let hvIn = frostCut ? 100 : this.pHC.io('HTG', this.cmd.hv);
      if (this.pHC.faults.v2to10) hvIn = map(hvIn, 20, 100, 0, 100);
      if (this.pHC.faults.hvSeized) hvIn = this.hv;
      if (this.pHC.hpos() != null) hvIn = this.pHC.hpos();
      const cvIn = this.pCC.hpos() != null ? this.pCC.hpos() : this.pCC.io('CLG', this.cmd.cv);
      this.hv = ramp(this.hv, power || this.pHC.hpos() != null ? hvIn : this.hv, (100 / 35) * dt);
      this.cv = ramp(this.cv, power || this.pCC.hpos() != null ? cvIn : this.cv, (100 / 35) * dt);
      // Air side: square-law system against the fan.
      const S = B.floors.reduce((s, f) => s + f.damperC(), 0) + 0.006;
      const rDmp = 5 / Math.pow(Math.max(0.03, this.dmp), 2) - 5;
      const kf = 3.75 * (1 + this.pPF.dirt + (this.pPF.hand.block ? 6 : 0)) + 7.5 * (1 + this.pBF.dirt + (this.pBF.hand.block ? 6 : 0));
      const n = this.pSF.faults.belt ? 0 : this.sf / 100;
      this.P = n > 0 ? (900 * n * n) / (1 + (9.1 + kf + rDmp) * S * S) : 0;
      this.Q = S * Math.sqrt(this.P);
      this.fanDP = n > 0 ? Math.max(0, 900 * n * n - 10 * this.Q * this.Q) : 0;
      this.efDP = this.ef > 0 && !this.pEF.faults.belt ? 600 * Math.pow(this.ef / 100, 2) : 0;
      this.sfProvT = this.fanDP > 50 ? this.sfProvT + dt : 0;
      this.efProvT = this.efDP > 50 ? this.efProvT + dt : 0;
      this.sfProven = this.sfProvT > 2;
      this.efProven = this.efProvT > 2;
      this.dpPanel = 3.75 * (1 + this.pPF.dirt + (this.pPF.hand.block ? 6 : 0)) * this.Q * this.Q;
      this.dpBag = 7.5 * (1 + this.pBF.dirt + (this.pBF.hand.block ? 6 : 0)) * this.Q * this.Q;
      if (this.Q > 0.5) {
        this.pPF.dirt += this.Q * dt * 1.6e-7;
        this.pBF.dirt += this.Q * dt * 0.9e-7;
      }
      // Heat recovery wheel: the drive ramps at 10 %/s; a snapped belt leaves the wheel standing still.
      this.wheel = ramp(this.wheel, power && !this.pHR.iso && this.pHR.io('HR-EN', this.cmd.hr > 0) ? this.pHR.io('HR-SPD', this.cmd.hr) : 0, 10 * dt);
      const spin = this.pHR.faults.hrBelt ? 0 : this.wheel;
      this.hrEff = this.Q > 0.3 && this.ef > 5 ? (0.75 * (1 - Math.exp(-spin / 40))) / 0.918 : 0;
      this.hrRotT = this.running && this.cmd.hr > 10 && !this.rotSeen ? this.hrRotT + dt : 0;
      // Temperatures.
      const lt = B.lthw, aH = Math.min(1, lt.alpha), Tw = lt.T;
      const Tenc = oat + 2;
      if (this.Q > 0.3) {
        this.Thr = approach(this.Thr, oat + this.hrEff * (this.Teat - oat), dt, 20);
        const Tin = this.Thr;
        // Equal-percentage valve + coil gives a roughly linear heat output against valve position.
        const eps = 0.85 * Math.pow(this.hv / 100, 0.85) * Math.pow(Math.min(1.3, 4 / this.Q), 0.25) * aH;
        const tH = Tin + Math.max(0, Tw - Tin) * eps;
        this.Thc = approach(this.Thc, tH, dt, 25);
        const aC = B.chw.alpha;
        const epsC = 0.8 * Math.pow(this.cv / 100, 0.85) * aC;
        const tC = this.Thc - Math.max(0, this.Thc - B.chw.T) * epsC;
        this.Tcc = approach(this.Tcc, tC, dt, 30);
        this.Tsa = approach(this.Tsa, this.Tcc + 1.2 * Math.pow(this.sf / 100, 2), dt, 12);
        // Water-side loads from the steady-state coil duty.
        this.Qh = 1.206 * this.Q * Math.max(0, Tw - Tin) * eps;
        this.Qc = 1.206 * this.Q * Math.max(0, this.Thc - B.chw.T) * epsC;
        this.Qhr = 1.206 * this.Q * (this.Thr - oat);
      } else {
        this.Thr = approach(this.Thr, Tenc, dt, 300);
        this.Qhr = 0;
        const tH = Tenc + Math.max(0, Tw - Tenc) * 0.5 * (this.hv / 100) * aH;
        this.Thc = approach(this.Thc, tH, dt, 400);
        this.Tcc = approach(this.Tcc, this.Thc, dt, 400);
        this.Tsa = approach(this.Tsa, this.Tcc, dt, 300);
        this.Qh = 4 * (this.hv / 100) * aH * Math.max(0, (Tw - Tenc) / 50);
        this.Qc = 0;
      }
      lt.load += this.Qh;
      B.chw.load += this.Qc;
      this.kwe = 11 * Math.pow(this.sf / 100, 3) + 7.5 * Math.pow(this.ef / 100, 3) + (this.wheel > 1 ? 0.37 : 0);
      let sum = 0, k = 0;
      for (const f of B.floors) for (const z of f.zones) { sum += z.T; k++; }
      this.Teat = sum / k + 0.5 * (this.ef / 100);
    }
    alarms() {
      const A = this.sim.alarms, L = this.loc;
      A.set('ahu:frost', this.frostSeen, { text: 'AHU-01 frost stat tripped', pri: 1, loc: L });
      A.set('ahu:fault', !!this.fault, { text: 'AHU-01 shut down — ' + this.fault, pri: 2, loc: L });
      A.set('ahu:pf', this.pfSeen, { text: 'AHU-01 panel filter dirty', pri: 3, loc: L });
      A.set('ahu:bf', this.bfSeen, { text: 'AHU-01 bag filter dirty', pri: 3, loc: L });
      A.set('ahu:hoa', this.hoa !== 'AUTO', { text: `AHU-01 panel switch not in AUTO (${this.hoa})`, pri: 3, loc: L });
      A.set('ahu:sat', this.running && !this.purge && this.stepT > 1200 && Math.abs(this.satMeas - this.satSpNow) > 3, { text: 'AHU-01 supply air temperature deviation', pri: 3, loc: L });
      A.set('ahu:hr', this.hrRotT > 60, { text: 'AHU-01 heat recovery wheel not rotating', pri: 3, loc: L });
      A.set('ahu:ef', this.running && this.stepT > 30 && !this.efSeen, { text: 'AHU-01 extract fan air flow fail', pri: 2, loc: L });
    }
    points() {
      return [
        P('EN', 'Run enable (time schedule)', 'BV', () => !!this.o('EN', this.B.inSched('ahu')), '', OS.wire.soft, { ovr: 'bool' }),
        P('MODE', 'Start sequence step', 'MV', () => this.modeText, '', OS.wire.soft),
        P('SAT', 'Supply air temperature', 'AI', () => this.satMeas, '°C', () => OS.wire.ntc(this.satMeas), { alias: 'AHU-01.SAT|SAT' }),
        P('SATSP', 'Supply air setpoint', 'AV', () => this.satSpNow, '°C', OS.wire.soft, { ovr: 'num', min: 12, max: 28 }),
        P('SEQ', 'Sequence PI output', 'AV', () => (this.seqOut == null ? NaN : this.seqOut), '%', OS.wire.soft),
        P('HTG', 'Heating valve', 'AO', () => this.cmd.hv, '%', () => OS.wire.v010(this.cmd.hv), { ovr: 'pct', alias: 'AHU-01.HC|HTG' }),
        P('CLG', 'Cooling valve', 'AO', () => this.cmd.cv, '%', () => OS.wire.v010(this.cmd.cv), { ovr: 'pct', alias: 'AHU-01.CC|CLG' }),
        P('HR', 'Heat recovery wheel speed', 'AO', () => this.cmd.hr, '%', () => OS.wire.v010(this.cmd.hr), { ovr: 'pct', alias: 'AHU-01.HR|HR-SPD' }),
        P('DSP', 'Duct static pressure', 'AI', () => this.dspMeas, 'Pa', () => OS.wire.ma(this.dspMeas, 0, 500), { alias: 'AHU-01.DSP|DSP' }),
        P('DSPSP', 'Static pressure setpoint', 'AV', () => this.dspSpNow, 'Pa', OS.wire.soft, { ovr: 'num', min: 100, max: 450 }),
        P('SFSPD', 'Supply fan speed', 'AO', () => this.cmd.sfSpd, '%', () => OS.wire.v010(this.cmd.sfSpd), { ovr: 'pct', alias: 'AHU-01.SF|SF-SPD' }),
        P('FROST', 'Frost stat', 'DI', () => this.frostSeen, '', () => OS.wire.contact(this.frostSeen), { alias: 'AHU-01.FS|FROST' }),
        P('EAT', 'Extract air temperature', 'AI', () => this.eatMeas, '°C', () => OS.wire.ntc(this.eatMeas)),
      ];
    }
    get modeText() {
      return { OFF: this.inhibit ? 'Off — ' + this.inhibit : 'Off', PREHEAT: 'Preheating coil', DAMPERS: 'Opening dampers', START_EF: 'Starting extract fan', START_SF: 'Proving supply fan', RUN: this.purge ? 'Night cooling' : 'Running' }[this.mode];
    }
    status() {
      return [
        ['Panel switch', this.hoa],
        ['Sequence', this.modeText],
        ['Supply air', OS.f1(this.satMeas) + ' °C (sp ' + OS.f1(this.satSpNow) + ')'],
        ['Heat recovery', OS.f0(this.wheel) + ' % · ' + OS.f0(this.Qhr) + ' kW'],
        ['Air flow', OS.f2(this.Q) + ' m³/s'],
        ['Duct static', OS.f0(this.P) + ' Pa (sp ' + OS.f0(this.dspSpNow) + ')'],
      ];
    }
    actions() {
      return [
        { label: 'Reset frost stat', fn: () => this.resetFrost(), show: this.frostTrip },
        { label: 'Reset AHU fault', fn: () => this.resetFault(), show: !!this.fault },
      ];
    }
    findings() {
      const f = [];
      if (this.hoa !== 'AUTO') f.push(`The AHU panel switch is in ${this.hoa}.`);
      if (this.frostTrip) f.push('Frost stat is tripped and latched.');
      if (this.fault) f.push('BMS shut-down latch: ' + this.fault + '.');
      return f;
    }
  }
  function filterRepair(p, limit) {
    if (p.faults.blocked || p.dirt > limit) {
      p.faults.blocked = false;
      p.dirt = 0.12;
      p.sim.stats.repairs++;
      return { ok: true, text: 'New filters fitted. Pressure drop is back to clean.' };
    }
    p.sim.stats.nff++;
    return { ok: false, text: 'The filters had plenty of life left. Changing them early wasted a callout.' };
  }
  OS.AHU = AHU;

  /* ---------- Office floors ---------- */
  // Each FCU serves one zone of the open-plan floor: five along each façade. A zone is
  // 0.4 of the old quarter-floor zone, so every capacity, gain and loss is scaled by SZ.
  const SZ = 0.4;
  OS.SZ = SZ;
  class Zone extends Equip {
    constructor(B, floor, wing, idx, people) {
      const z = wing + (idx + 1);
      const id = `FCU-${floor.n}-${z}`;
      super(B, id, `FCU ${floor.n}-${z}`, 'fcu', `L${floor.n}-${wing === 'N' ? 'n' : 's'}`, id);
      const orient = wing === 'N' ? 'N' : idx === 0 ? 'SW' : idx === 4 ? 'SE' : 'S';
      Object.assign(this, { f: floor, z, wing, idx, corner: idx === 0 || idx === 4, orient, peak: people, mac: idx + 1 });
      Object.assign(this, { T: 19, Ts: 18.6, co2: 460, people: 0, sp: 21, adj: 0, occ: false, fan: 0, fanAct: 0, fanCmd: 0, hvCmd: 0, cvCmd: 0, hv: 0, cv: 0, window: false });
      Object.assign(this, { unoccHeat: false, unoccCool: false, Qh: 0, Qc: 0, q: 0, light: 0, pir: false, presence: false, absentT: 9999, waveT: 0 });
      Object.assign(this, { mode: 'Unoccupied', state: 'Economy', comms: true, lastSp: 21, lastOcc: false, lastStop: false, spH: 14, spC: 28, vent: 0, ventCmd: false });
      // Its program: the standard FCU strategy, as function blocks.
      this.strat = new OS.Strategy(OS.STRATS.fcu, this);
      this.fanKw = 0;
      this.equipKw = 0;
      this.lightKw = 0;
      this.nb = [];
      const comms = [[null, 'Wired normally'], ['unplug', 'Trunk unplugged here'], ['swap', 'A and B swapped'], ['baud', 'Set to 38,400 baud']];
      if (idx === 4) comms.push(['noterm', 'End-of-line terminator removed']);
      this.pwrCtl = this.id;
      this.hands = {
        iso: { kind: 'iso', label: 'FCU isolator (fused spur)' },
        posH: { kind: 'pos', label: 'Heating valve actuator' },
        posC: { kind: 'pos', label: 'Cooling valve actuator' },
        sens: { kind: 'sens', label: 'Room sensor wires' },
        net: { kind: 'opt', label: 'MS/TP connection', opts: comms },
      };
    }
    get label() { return `L${this.f.n} ${this.z}`; }
    get Tmeas() {
      const h = this.hand.sens, f = this.faults;
      return this.io('RT', h === 'open' || f.sensorOpen ? -40 : h === 'short' || f.sensorShort ? 150 : this.T + (f.sensorDrift ? 3.5 : 0) - (f.sensorCold ? 3 : 0));
    }
    get adjSeen() { return this.io('ADJ', this.adj); }
    get winSeen() { return this.io('WIN', this.window); }
    get co2Meas() { return this.io('CO2', this.co2); }
    // The controller runs its strategy (js/logic.js): function blocks from its inputs to its outputs.
    control(dt, comms) {
      const B = this.B, F = this.f, S = this.strat;
      this.comms = comms;
      if (comms) { this.lastOcc = F.occupiedNow(); this.lastSp = B.fcuSp; this.lastStop = F.optStop; }
      S.run(dt);
      // Its outputs, by position in the strategy's list (OS.STRATS.fcu.outs).
      const V = S.v, x = S.slots;
      const off = V[x[0]] !== 0, occ = V[x[1]] !== 0, t = V[x[2]];
      this.occ = occ;
      this.absentT = V[x[3]];
      this.sp = V[x[4]];
      if (!off) { if (occ) { this.spH = V[x[5]]; this.spC = V[x[6]]; } else { this.spH = V[x[7]]; this.spC = V[x[8]]; } }
      this.unoccHeat = V[x[9]] !== 0;
      this.unoccCool = V[x[10]] !== 0;
      this.fan = V[x[11]];
      this.hvCmd = V[x[12]];
      this.cvCmd = V[x[13]];
      this.fanCmd = V[x[14]];
      this.ventCmd = V[x[15]] !== 0;
      // In words, for the head end.
      if (off) {
        this.state = 'Off';
        // Why the program has it off: what actually feeds its OFF block (a fault in the program shows here too).
        this.mode = this.iso ? 'Off — isolator switched off' : S.inVal('OFF', 'a') !== 0 ? 'Off — window open' : S.inVal('OFF', 'b') !== 0 ? 'Off — fire alarm' : this.faults.ctrlDead ? 'Controller dead' : 'Off — no power';
      } else if (occ) {
        const standby = V[x[18]] !== 0, coast = V[x[19]] !== 0, h = V[x[20]], c = V[x[21]];
        const what = h > 0 ? 'heating' : c > 0 ? 'cooling' : 'deadband';
        const early = comms && F.optStart && !B.inSchedFloor(F);
        this.state = coast ? 'Optimum stop' : standby ? 'Standby' : 'Comfort';
        this.mode = early ? (F.optMode === 'cool' ? 'Optimum start · pre-cooling' : 'Optimum start · warming up') : coast ? 'Optimum stop · coasting' : standby ? `Standby (empty) · ${what}` : `Comfort · ${what}`;
      } else {
        this.state = t < 8 ? 'Protection' : 'Economy';
        this.mode = this.unoccHeat ? (t < 9 ? 'Frost protection' : 'Setback heating') : this.unoccCool ? 'Setup cooling' : B.purge.active ? 'Unoccupied · night cooling' : 'Unoccupied';
      }
    }
    physics(dt, q) {
      const B = this.B, sim = B.sim, oat = B.oat;
      if (this.waveT > 0) this.waveT = Math.max(0, this.waveT - dt);
      const pow = B.lv.ok('floors') && !this.iso;
      let hvT = this.io('HTG', this.hvCmd), cvT = this.io('CLG', this.cvCmd);
      if (this.faults.hvStuck) hvT = 0;
      if (this.faults.cvPassing) cvT = Math.max(cvT, 35);
      const mh = this.hpos('posH'), mc = this.hpos('posC');
      if (mh != null) hvT = mh;
      if (mc != null) cvT = mc;
      this.hv = ramp(this.hv, pow || mh != null ? hvT : this.hv, (100 / 90) * dt);
      this.cv = ramp(this.cv, pow || mc != null ? cvT : this.cv, (100 / 90) * dt);
      this.vent = ramp(this.vent, this.io('VENT', this.ventCmd) && pow ? 1 : 0, dt / 40);
      this.fanAct = this.faults.fanFail || !pow ? 0 : this.io('FAN', this.fanCmd);
      const ff = [0.12, 0.55, 0.8, 1][this.fanAct | 0];
      this.people = this.f.vacant ? 0 : this.peak * B.occFrac(this.f.n);
      const lt = B.lthw, ch = B.chw;
      this.Qh = (this.hv / 100) * 0.28 * SZ * Math.max(0, lt.T - this.T) * ff * Math.min(1, lt.alpha);
      this.Qc = (this.cv / 100) * 0.7 * SZ * Math.max(0, this.T - ch.T) * ff * Math.min(1, ch.alpha);
      lt.load += this.Qh;
      ch.load += this.Qc;
      // Fresh air from the AHU arrives at supply temperature; open vents let night air straight in.
      this.q = q;
      const Hv = 1.206 * q;
      const Hvent = 1.206 * 0.25 * this.vent;
      let solar = this.wing === 'N' ? 2.0 * sim.sun('N') : 7.5 * sim.sun(this.orient) * (this.orient === 'S' ? 0.8 : 1);
      if (this.wing === 'N' && this.idx === 0) solar += 1.2 * sim.sun('SW');
      if (this.wing === 'N' && this.idx === 4) solar += 1.2 * sim.sun('SE');
      solar *= SZ;
      const lightKw = 2.0 * SZ * this.light;
      const equip = (this.f.vacant ? 0.3 : 0.5 + 1.6 * B.occFrac(this.f.n)) * SZ;
      const gains = this.people * 0.09 + equip + lightKw + solar * 0.7;
      const Hao = (this.wing === 'N' ? 0.22 : 0.18) * SZ * (this.corner ? 1.35 : 1) * (this.window ? 6 : 1);
      // Open plan: the air mixes with the zones either side.
      let mix = 0;
      for (const o of this.nb) mix += 0.25 * (o.T - this.T);
      // The room's heat balance, kept for the sums an engineer would do (kW, + is heat into the room).
      const bal = this.bal || (this.bal = {});
      bal.people = this.people * 0.09; bal.lights = lightKw; bal.equip = equip; bal.sun = solar * 0.7;
      bal.fresh = Hv * (B.ahu.Tsa - this.T); bal.vent = Hvent * (oat - this.T); bal.fabric = Hao * (oat - this.T);
      bal.slab = 0.8 * SZ * (this.Ts - this.T); bal.mix = mix; bal.heat = this.Qh; bal.cool = this.Qc;
      bal.capC = 0.7 * SZ * Math.max(0, this.T - ch.T) * ff * Math.min(1, ch.alpha); // full cooling valve, at this fan speed
      bal.capH = 0.28 * SZ * Math.max(0, lt.T - this.T) * ff * Math.min(1, lt.alpha);
      bal.capC3 = 0.7 * SZ * Math.max(0, this.T - ch.T) * Math.min(1, ch.alpha); // and on top speed
      bal.cap = 1500 * SZ; // kJ per K: how much heat it takes to warm the room's air and furniture 1 K
      this.T += (dt * (this.Qh - this.Qc + Hv * (B.ahu.Tsa - this.T) + Hvent * (oat - this.T) + gains + 0.8 * SZ * (this.Ts - this.T) + Hao * (oat - this.T) + mix)) / (1500 * SZ);
      this.Ts += (dt * (0.8 * SZ * (this.T - this.Ts) + 0.12 * SZ * (oat - this.Ts) + solar * 0.3)) / (40000 * SZ);
      const qv = q + 0.02 * SZ + (this.window ? 0.12 * SZ : 0) + 0.25 * this.vent;
      this.co2 += (dt * (5 * this.people - qv * (this.co2 - 420))) / (675 * SZ);
      this.fanKw = [0, 0.05, 0.09, 0.14][this.fanAct | 0];
      this.equipKw = equip;
      this.lightKw = lightKw;
    }
    points() {
      return [
        P('RT', 'Room temperature', 'AI', () => this.Tmeas, '°C', () => OS.wire.ntc(this.Tmeas)),
        P('SP', 'Occupied setpoint', 'AV', () => this.sp, '°C', OS.wire.soft, { ovr: 'num', min: 16, max: 28 }),
        P('HTG-SP', 'Heating starts below', 'AV', () => this.spH, '°C', OS.wire.soft),
        P('CLG-SP', 'Cooling starts above', 'AV', () => this.spC, '°C', OS.wire.soft),
        P('ADJ', 'Tenant setpoint knob', 'AI', () => this.adjSeen, 'K', () => (5 + (this.adjSeen / 3) * 5).toFixed(2) + ' kΩ (pot)'),
        P('OCC', 'Occupied (from the head end)', 'BV', () => this.occ, '', () => (this.comms ? OS.wire.net() : 'local default (no comms)')),
        P('MODE', 'Operating mode', 'MV', () => this.state, '', OS.wire.soft),
        P('PIR', 'Presence detector', 'DI', () => this.presence, '', () => OS.wire.contact(this.presence)),
        P('HTG', 'Heating valve', 'AO', () => this.hvCmd, '%', () => OS.wire.v010(this.hvCmd), { ovr: 'pct' }),
        P('CLG', 'Cooling valve', 'AO', () => this.cvCmd, '%', () => OS.wire.v010(this.cvCmd), { ovr: 'pct' }),
        P('FAN', 'Fan speed', 'MV', () => ['Off', 'Low', 'Med', 'High'][this.fanCmd | 0], '', () => 'relay ' + (this.fanCmd | 0) + ' of 3', { ovr: 'fan' }),
        P('WIN', 'Window contact', 'DI', () => this.winSeen, '', () => OS.wire.contact(!this.winSeen)),
        P('VENT', 'Night vent actuator', 'DO', () => this.ventCmd, '', () => OS.wire.relay(this.ventCmd), { ovr: 'bool' }),
        P('CO2', 'CO₂', 'AI', () => this.co2Meas, 'ppm', () => OS.wire.v010((this.co2Meas / 2000) * 100)),
      ];
    }
    status() {
      const nd = this.B.net.node(this.id);
      return [
        ['Mode', this.mode],
        ['Room', OS.f1(this.T) + ' °C (sensor ' + OS.f1(this.Tmeas) + ')'],
        ['Heats below / cools above', OS.f1(this.spH) + ' / ' + OS.f1(this.spC) + ' °C'],
        ['Valves actual', 'heat ' + OS.f0(this.hv) + ' % · cool ' + OS.f0(this.cv) + ' %'],
        ['People', OS.f0(this.people) + (this.presence ? '' : ` (empty ${OS.dur(Math.min(this.absentT, 86400))})`)],
        ['MS/TP', `address ${this.mac} on the ${this.wing === 'N' ? 'north' : 'south'} trunk`],
        ['Comms', (nd ? nd.status.toUpperCase() : '?') + (this.comms ? '' : ' — running on local defaults')],
      ];
    }
    actions() {
      const net = this.B.net;
      return [
        { label: this.window ? 'Close window' : 'Open window', fn: () => { this.window = !this.window; return this.window ? 'Window opened.' : 'Window closed.'; } },
        { label: 'Knob −1 K', fn: () => { this.adj = Math.max(-3, this.adj - 1); return 'Setpoint knob ' + this.adj + ' K'; } },
        { label: 'Knob +1 K', fn: () => { this.adj = Math.min(3, this.adj + 1); return 'Setpoint knob +' + this.adj + ' K'; } },
        { label: 'Wave at the presence detector', fn: () => { this.waveT = 45; return 'You wave at the PIR on the ceiling.'; } },
        { label: 'Ping', fn: () => net.ping(this.id) },
        { label: 'Trace route', fn: () => net.trace(this.id) },
      ];
    }
    findings() {
      const f = [];
      if (this.window) f.push('A window is wide open in this zone.');
      if (Math.abs(this.adj) >= 2) f.push(`Someone has turned the setpoint knob to ${this.adj > 0 ? '+' : ''}${this.adj} K.`);
      if (!this.comms) f.push('The controller comms LED is off. It is not talking to the BMS.');
      return f;
    }
  }
  OS.Zone = Zone;

  class Floor {
    constructor(B, n, o) {
      this.B = B;
      this.n = n;
      this.node = 'FC-' + n;
      this.vacant = !!o.vacant;
      this.tenant = o.tenant || '';
      this.sched = null; // tenant's own hours {on, off, days?}, or null to follow the building FCU schedule
      const r = B.sim.rng;
      this.north = [0, 1, 2, 3, 4].map((i) => new Zone(B, this, 'N', i, Math.round(5 + r() * 3)));
      this.south = [0, 1, 2, 3, 4].map((i) => new Zone(B, this, 'S', i, Math.round(5 + r() * 3)));
      this.zones = [...this.north, ...this.south];
      for (const w of [this.north, this.south]) w.forEach((z, i) => { z.nb = [w[i - 1], w[i + 1]].filter(Boolean); });
      this.damper = 1;
      this.fireDamper = true; // open
      Object.assign(this, { optStart: false, optMode: '', optNeed: 0, optT0: 0, optTs: 0, optReach: 0, optTr: 0, optLog: null, rateH: 3, rateC: 1.5, optStop: false, fights: [], kwFight: 0 });
      const f = this;
      const L = `L${n}-c`, N = this.node;
      this.kw = 0;
      this.kwh = 0;
      this.today = 0;
      this.heatKwh = 0;
      this.coolKwh = 0;
      this.emSeen = { kw: 0, kwh: 0, today: 0 };
      this.hmSeen = { h: 0, c: 0 };
      this.lightMode = 'AUTO';
      this.leakWet = false;
      this.valveOpen = 1;
      this.valveCmdClosed = false;
      this.leakFlow = 0;
      this.leakTest = false;
      this.fcp = new Part(B, 'FCP-' + n, `Level ${n} floor control panel`, 'fcp', L, N, {
        points: () => [
          P('PSU', '24 V AC supply', 'DI', () => !B.net.fcDead(n), '', () => (B.net.fcDead(n) ? '0.0 V AC' : '24.3 V AC')),
          P('TRK-N', 'North trunk FCUs answering', 'AV', () => f.trunkUp('N'), '', OS.wire.soft),
          P('TRK-S', 'South trunk FCUs answering', 'AV', () => f.trunkUp('S'), '', OS.wire.soft),
        ],
        status: () => [
          ['Supply', f.fcp.iso ? 'SWITCHED OFF' : f.fcp.faults.fcDead ? 'NO POWER' : '24.3 V AC'],
          ['Floor controller', B.net.fcDead(n) ? 'DEAD' : !B.net.peerOK(N) ? 'Running · no riser comms' : 'Running'],
          ['Head end sees it', B.net.node(N).status.toUpperCase()],
          ['North trunk', f.trunkUp('N') + ' of 5 FCUs answering'],
          ['South trunk', f.trunkUp('S') + ' of 5 FCUs answering'],
          ['Trunk speed', '76,800 bit/s, BACnet MS/TP'],
        ],
      });
      this.fcp.hands = { iso: { kind: 'iso', label: 'Panel 24 V supply' } };
      this.fcp.pwrCtl = N;
      this.ltg = new Part(B, 'LTG-' + n, `Level ${n} lighting controller`, 'lighting', L, N, {
        points: () => [
          P('MODE', 'Lighting mode', 'MV', () => f.lightMode, '', OS.wire.net),
          P('ON', 'Lights on (any zone)', 'BV', () => f.zones.some((z) => z.light > 0), '', OS.wire.net),
          P('KW', 'Lighting load', 'AI', () => f.zones.reduce((s, z) => s + z.lightKw, 0), 'kW', OS.wire.net),
        ],
        status: () => [['Mode', f.lightMode], ['Schedule', B.inSched('lights') ? 'On' : 'Off'], ['Zones lit', f.zones.filter((z) => z.light > 0).length + ' of 10'], f.ltg.iso ? ['Lighting circuit', 'OFF at the breaker'] : null].filter(Boolean),
        actions: () => [
          { label: 'Mode AUTO', fn: () => { f.lightMode = 'AUTO'; return 'Lighting back on automatic (schedule + PIR).'; } },
          { label: 'Override ON', fn: () => { f.lightMode = 'ON'; return 'Lights forced on.'; } },
          { label: 'Override OFF', fn: () => { f.lightMode = 'OFF'; return 'Lights forced off.'; } },
        ],
        findings: () => (f.lightMode !== 'AUTO' ? [`Lighting controller is in manual override (${f.lightMode}).`] : []),
      });
      this.ltg.hands = { iso: { kind: 'iso', label: 'Lighting circuit breaker' } };
      this.leak = new Part(B, 'LEAK-' + n, `Level ${n} WC leak detection`, 'leak', L, N, {
        points: () => [P('LEAK', 'Leak detected', 'DI', () => f.wetSeen, '', () => OS.wire.contact(f.wetSeen))],
        status: () => [['Cable', f.leak.hand.net ? 'CABLE FAULT — not connected' : f.leakWet ? 'WET' : 'Dry'], ['Water running to leak', OS.f0(f.leakFlow) + ' L/min']],
        actions: () => [
          { label: 'Test: pour water on the cable', fn: () => { f.leakTest = true; f.leakWet = true; return 'You tip a cup of water onto the sensing cable. Watch what the BMS does.'; }, show: !f.leakWet },
          { label: 'Dry cable & reset', fn: () => { if (f.leak.faults.leak) return 'Still wet — the leak is still running.'; f.leakWet = false; f.leakTest = false; return 'Cable dried and leak panel reset.'; }, show: f.leakWet },
        ],
      });
      this.leak.hands = { net: { kind: 'opt', label: 'Sensing cable at the leak panel', opts: [[null, 'Connected'], ['unplug', 'Unplugged']] } };
      this.wv = new Part(B, 'WV-' + n, `Level ${n} water isolation valve`, 'isovalve', L, N, {
        points: () => [
          P('CLOSE', 'Close command', 'DO', () => f.valveCmdClosed, '', () => OS.wire.relay(f.valveCmdClosed), { ovr: 'bool' }),
          P('OPEN-ES', 'Valve open end switch', 'DI', () => f.wv.io('OPEN-ES', f.valveOpen > 0.95), '', () => OS.wire.contact(f.wv.io('OPEN-ES', f.valveOpen > 0.95))),
        ],
        status: () => [['Position', f.valveOpen > 0.95 ? 'Open' : f.valveOpen < 0.05 ? 'Closed' : 'Moving'], ['Auto-isolate on leak', B.autoIsolate ? 'Enabled' : 'Disabled']],
        actions: () => [
          { label: 'Release BMS close', fn: () => { if (f.leakWet) return 'The leak alarm is still active, so the BMS keeps the valve shut.'; f.valveCmdClosed = false; return 'BMS close command released. The valve will reopen if nothing else holds it.'; }, show: f.valveCmdClosed },
        ],
      });
      // The hand lever on the valve: shut it and the floor's WCs and taps lose their water.
      this.wv.hands = { shut: { kind: 'shut', label: 'Water valve (hand lever)' } };
      Object.defineProperty(this.wv, 'manualClosed', { get() { return !!this.hand.shut; }, set(v) { if (v) this.hand.shut = true; else delete this.hand.shut; } });
      this.fd = new Part(B, 'FD-' + n, `Level ${n} supply damper / fire damper`, 'firedamper', L, N, {
        points: () => [
          P('POS', 'Supply damper position', 'AO', () => (f.damperCmd != null ? f.damperCmd : f.damper) * 100, '%', () => OS.wire.v010((f.damperCmd != null ? f.damperCmd : f.damper) * 100)),
          P('OPEN', 'Fire damper open', 'DI', () => f.fdSeen, '', () => OS.wire.contact(f.fdSeen)),
        ],
        status: () => [['Position', OS.f0(f.damper * 100) + ' %'], ['Fire damper', f.fireDamper ? 'Open' : 'CLOSED'], ['Control', B.purge.active ? 'Night cooling: wide open' : B.eff.dcv ? 'CO₂: opens as the floor fills up' : 'Fixed: open when occupied']],
        actions: () => [
          { label: 'Reset fire damper', fn: () => { if (B.fire.active) return 'Cannot reset during a fire alarm.'; if (f.fd.faults.fdStuck) return 'The reset motor runs but the damper blade will not move.'; f.fireDamper = true; return 'Fire damper reset and open.'; }, show: !f.fireDamper },
          { label: 'Drop-test the fire damper', fn: () => { f.fireDamper = false; return 'You pull the fusible-link test release. The fire damper slams shut.'; }, show: f.fireDamper && !B.fire.active },
        ],
      });
      this.fd.hands = { pos: { kind: 'pos', label: 'Supply damper actuator' } };
      // The floor controller polls its meter over Modbus RTU (RS-485, 9600 baud, 8N1), slave address 10 + floor.
      // Power is a 32-bit float in two input registers (function 04, register 30053).
      const fmtV = (v) => (Math.abs(v) > 1e6 || (v !== 0 && Math.abs(v) < 0.001) ? v.toExponential(2) : OS.f1(v));
      this.em = new Part(B, 'EM-' + n, `Level ${n} electricity sub-meter`, 'elecmeter', L, N, {
        points: () => [
          P('KW', 'Power', 'AI', () => f.emSeen.kw, 'kW', () => (f.emReplies ? OS.wire.modbus() : 'no Modbus reply')),
          P('KWH', 'Energy', 'AI', () => f.emSeen.kwh, 'kWh', () => (f.emReplies ? OS.wire.modbus() : 'no Modbus reply')),
        ],
        status: () => {
          const w = OS.f32words(f.kw), sw = f.emSwapped;
          return [
            ['Meter display', OS.f1(f.kw) + ' kW'],
            ['BMS reading', fmtV(f.emSeen.kw) + ' kW' + (f.emReplies ? '' : ' (frozen)')],
            ['Modbus request', `slave ${10 + n}, function 04 read input registers, 30053, 2 registers, CRC`],
            ['Modbus reply', !f.em.hand.net && !f.em.faults.mbAddr && !f.em.faults.mbParity ? `${OS.hex4(w[0])} ${OS.hex4(w[1])} → read ${sw ? 'CDAB (words swapped)' : 'ABCD'} = ${fmtV(sw ? OS.f32swap(f.kw) : f.kw)} kW` : f.em.hand.net ? 'none: cable unplugged' : f.em.faults.mbParity ? 'none: the meter drops every frame (parity error)' : `none: nothing answers at address ${10 + n}`],
            ['Today', OS.f0(f.today) + ' kWh'],
          ];
        },
      });
      this.em.hands = {
        net: { kind: 'opt', label: 'Modbus cable to the meter', opts: [[null, 'Connected'], ['unplug', 'Unplugged']] },
        order: { kind: 'opt', label: 'Float word order at the controller', opts: [[null, 'ABCD (as set up)'], ['flip', 'Flipped']] },
      };
      this.hmf = new Part(B, 'HMF-' + n, `Level ${n} tenant heat meter`, 'heatmeter', L, N, {
        points: () => [
          P('HKWH', 'Heating energy', 'AI', () => f.hmSeen.h, 'kWh', () => (f.hmf.hand.net ? 'no M-Bus reply' : OS.wire.mbus())),
          P('CKWH', 'Cooling energy', 'AI', () => f.hmSeen.c, 'kWh', () => (f.hmf.hand.net ? 'no M-Bus reply' : OS.wire.mbus())),
        ],
        status: () => [['Heating', OS.f0(f.heatKwh) + ' kWh'], ['Cooling', OS.f0(f.coolKwh) + ' kWh'], ['BMS reading', f.hmf.hand.net ? 'Frozen at ' + OS.f0(f.hmSeen.h) + ' kWh' : 'Live']],
      });
      this.hmf.hands = { net: { kind: 'opt', label: 'M-Bus cable to the meter', opts: [[null, 'Connected'], ['unplug', 'Unplugged']] } };
    }
    get label() { return 'Level ' + this.n; }
    // What the floor controller sees on its inputs.
    get wetSeen() { return this.leak.io('LEAK', this.leakWet); }
    get fdSeen() { return this.fd.io('OPEN', this.fireDamper); }
    wing(w) { return w === 'N' || w === 'n' ? this.north : this.south; }
    // FCUs the floor controller can talk to on one trunk (its own view, not the head end's).
    trunkUp(w) { return this.wing(w).filter((z) => this.B.net.localOK(z.id)).length; }
    occupiedNow() {
      if (this.vacant) return false;
      return this.B.inSchedFloor(this) || this.optStart;
    }
    damperC() { return 0.0316 * this.damper; }
    avgT() { return this.zones.reduce((s, z) => s + z.T, 0) / this.zones.length; }
    // Optimum start: work out how long the floor needs to reach setpoint, start that long before
    // opening time, and learn the real warm-up (or cool-down) rate each morning.
    optimumStart(comms) {
      const B = this.B, s = B.sim;
      const times = B.floorTimes(this);
      if (!B.sched.opt || this.vacant || !comms || !times) {
        if (this.optStart) this.optEnd();
        this.optStart = false;
        this.optNeed = 0;
        if (!this.optStart) this.optMode = '';
        return;
      }
      const h = s.hour, T = this.avgT(), sp = B.fcuSp;
      if (h < times.on && h >= times.on - 4) {
        if (!this.optStart) {
          let need = 0, mode = '';
          if (T < sp - 0.5) { mode = 'heat'; need = (sp - 0.5 - T) / (this.rateH * clamp(1 + 0.03 * ((this.oatSeen ?? B.oatSensor) - 5), 0.6, 1.3)); }
          else if (T > sp + 1.5) { mode = 'cool'; need = (T - sp - 1) / this.rateC; }
          this.optNeed = Math.min(need, 3.5);
          this.optMode = mode;
          // While night cooling is running, it is doing the pre-cooling for free: wait for it.
          const waiting = mode === 'cool' && B.purge.active;
          if (mode && !waiting && h >= times.on - this.optNeed) Object.assign(this, { optStart: true, optT0: s.t, optTs: T, optReach: 0, optTr: 0 });
        } else if (!this.optReach && (this.optMode === 'heat' ? T >= sp - 0.5 : T <= sp + 1)) {
          this.optReach = s.t;
          this.optTr = T;
        }
      } else {
        if (this.optStart) this.optEnd();
        this.optNeed = 0;
      }
    }
    optEnd() {
      const s = this.B.sim;
      const until = this.optReach || s.t;
      const hrs = (until - this.optT0) / 3600;
      const T = this.optReach ? this.optTr : this.avgT();
      if (hrs > 0.15) {
        const rate = Math.abs(T - this.optTs) / hrs;
        if (this.optMode === 'heat') this.rateH = clamp(0.7 * this.rateH + 0.3 * rate, 0.6, 5);
        if (this.optMode === 'cool') this.rateC = clamp(0.7 * this.rateC + 0.3 * rate, 0.4, 4);
      }
      this.optLog = { mode: this.optMode, start: this.optT0, reach: this.optReach, open: s.t, rate: this.optMode === 'cool' ? this.rateC : this.rateH };
      this.optStart = false;
    }
    control(dt) {
      const B = this.B, net = B.net;
      // The floor controller runs its own copy of the time schedule, so it carries on when the head end
      // cannot see it. Over the riser it gets the outside temperature and the fire signal from the plant
      // outstations: cut off, it holds the last outside temperature and never hears about a fire.
      const alive = !net.fcDead(this.n);
      this.peer = alive && net.peerOK(this.node);
      if ((this.peer && net.osPowered('OS-03')) || this.oatSeen == null) this.oatSeen = B.oatSensor;
      this.fireCmd = B.fire.bmsFire && this.peer && net.osPowered('OS-04');
      this.optimumStart(alive);
      // Optimum stop: in the last half hour, if the floor is comfortable, let it coast to closing time.
      const times = B.floorTimes(this), h = B.sim.hour, T = this.avgT();
      if (B.eff.optStop && times && !this.vacant && h >= times.off - 0.5 && h < times.off) {
        if (!this.optStop && Math.abs(T - B.fcuSp) < 1) this.optStop = true;
        if (Math.abs(T - B.fcuSp) > 2) this.optStop = false;
      } else this.optStop = false;
      for (const z of this.zones) z.control(dt, net.localOK(z.id));
      // Floor supply damper: CO₂-controlled when demand-controlled ventilation is on.
      if (B.fire.active) this.fireDamper = false;
      let want = 0.1;
      if (this.fdSeen && B.ahu.cmd.sf) {
        if (B.purge.active) want = 1;
        else if (this.occupiedNow() || !alive) {
          if (B.eff.dcv && alive) {
            let c = 0;
            for (const z of this.zones) { const v = z.co2Meas; if (v > c) c = v; }
            want = map(c, 650, 1000, 0.35, 1);
          } else want = 1;
        }
      }
      this.damperCmd = want;
      let field = this.fd.io('POS', want * 100) / 100;
      const dh = this.fd.hpos();
      if (dh != null) field = this.fireDamper ? dh / 100 : 0;
      this.damper = ramp(this.damper, field, dt / 20);
      // Lighting.
      const sch = B.inSched('lights');
      const day = B.sim.daylight();
      for (const z of this.zones) {
        const pir = z.people > 0.5 || this.ltg.faults.pirStuck || (B.sim.hour >= 18 && B.sim.hour < 20 && B.workday && !this.vacant && z.z === 'N4');
        z.pir = pir;
        let on = false;
        if (this.lightMode === 'ON' || this.ltg.faults.ovrStuck) on = true;
        else if (this.lightMode === 'AUTO') on = sch && pir;
        if (!B.lv.ok('floors') || this.ltg.iso) on = false;
        const dim = z.wing === 'N' ? 0.25 : 0.55;
        z.light = on ? clamp(1 - dim * day, 0.35, 1) : 0;
      }
      // Leak detection and auto-isolation.
      if ((this.leak.faults.leak || this.leakTest) && !this.leak.hand.net) this.leakWet = true;
      if (this.wetSeen && B.autoIsolate && alive) this.valveCmdClosed = true;
      const closeV = (this.wv.io('CLOSE', this.valveCmdClosed) && !this.wv.faults.manual) || this.wv.manualClosed;
      this.valveOpen = ramp(this.valveOpen, closeV ? 0 : 1, dt / 15);
      this.wvT = this.valveCmdClosed && this.wv.io('OPEN-ES', this.valveOpen > 0.95) ? (this.wvT || 0) + dt : 0;
      this.leakFlow = this.leak.faults.leak && B.water.boosterOK ? 28 * this.valveOpen : 0;
    }
    physics(dt, share) {
      const q = share / this.zones.length;
      this.zones.forEach((z) => z.physics(dt, q));
      let light = 0, eq = 0, fans = 0, qh = 0, qc = 0;
      for (const z of this.zones) { light += z.lightKw; eq += z.equipKw; fans += z.fanKw; qh += z.Qh; qc += z.Qc; }
      this.kw = this.B.lv.ok('floors') ? light + eq + fans + 0.4 : 0.15;
      this.kwh += (this.kw * dt) / 3600;
      this.today += (this.kw * dt) / 3600;
      this.heatKwh += (qh * dt) / 3600;
      this.coolKwh += (qc * dt) / 3600;
      // What the floor controller reads from its meters. With a bus cable off, it holds the last reading.
      // What the floor controller reads from its meter: nothing at all if the cable is off or the meter's address
      // or parity is wrong (it holds the last reading), nonsense if the float's two words are read the wrong way round.
      const emF = this.em.faults;
      this.emReplies = !this.em.hand.net && !emF.mbAddr && !emF.mbParity;
      this.emSwapped = !!emF.mbSwap !== (this.em.hand.order === 'flip');
      const rd = (v) => (this.emSwapped ? OS.f32swap(v) : v);
      if (this.emReplies || !this.emSeen) this.emSeen = { kw: rd(this.kw), kwh: rd(this.kwh), today: this.today };
      if (!this.hmf.hand.net || !this.hmSeen) this.hmSeen = { h: this.heatKwh, c: this.coolKwh };
      // Neighbours fighting: one heating while the zone next to it cools.
      const fights = [];
      let waste = 0;
      for (const w of [this.north, this.south]) {
        for (let i = 0; i < w.length - 1; i++) {
          const a = w[i], b = w[i + 1];
          if (a.hv > 15 && b.cv > 15) { fights.push([a, b]); waste += Math.min(a.Qh, b.Qc); }
          else if (b.hv > 15 && a.cv > 15) { fights.push([b, a]); waste += Math.min(b.Qh, a.Qc); }
        }
      }
      this.fights = fights;
      this.kwFight = waste;
    }
    alarms() {
      const A = this.B.sim.alarms, L = `L${this.n}-c`;
      A.set('leak:' + this.n, this.wetSeen, { text: `Level ${this.n} WC leak detected`, pri: 1, loc: L });
      A.set('fd:' + this.n, !this.fdSeen && !this.B.fire.active, { text: `Level ${this.n} fire damper closed`, pri: 2, loc: L });
      A.set('wv:' + this.n, this.valveCmdClosed && this.valveOpen > 0.5 && this.wvT > 40, { text: `Level ${this.n} water valve failed to close`, pri: 1, loc: L });
      A.set('leakc:' + this.n, !!this.leak.hand.net, { text: `Level ${this.n} leak detection cable fault`, pri: 2, loc: L });
      A.set('em:' + this.n, !this.emReplies, { text: `Level ${this.n} electricity meter not replying (Modbus)`, pri: 3, loc: L });
      A.set('hmf:' + this.n, !!this.hmf.hand.net, { text: `Level ${this.n} heat meter not replying (M-Bus)`, pri: 3, loc: L });
      for (const z of this.zones) {
        A.set(z.id + ':rt', z.Tmeas < -30 || z.Tmeas > 60, { text: `${z.id} room sensor out of range`, pri: 2, loc: z.loc, node: z.id });
      }
    }
  }
  OS.Floor = Floor;

  /* ---------- Electrical: LV switchroom & generator ---------- */
  class LV extends Equip {
    constructor(B) {
      super(B, 'LV', 'Main LV switchboard', 'lv', 'b2-lv', 'OS-02');
      Object.assign(this, { mains: true, gen: 'STANDBY', genT: 0, fuel: 86, kw: 0, kwh: 0, today: 0, restoreT: 9999, genKw: 0, gas: 0, gasKwh: 0 });
      const lv = this;
      this.genEq = new Part(B, 'GEN-01', 'Standby generator', 'generator', 'b2-lv', 'OS-02', {
        points: () => [
          P('RUN', 'Generator running', 'DI', () => lv.genRunSeen, '', () => OS.wire.contact(lv.genRunSeen)),
          P('FLT', 'Generator fault', 'DI', () => lv.genEq.io('FLT', lv.gen === 'FAULT'), '', () => OS.wire.contact(lv.genEq.io('FLT', lv.gen === 'FAULT'))),
          P('FUEL', 'Fuel level', 'AI', () => lv.genEq.io('FUEL', lv.fuel), '%', () => OS.wire.ma(lv.genEq.io('FUEL', lv.fuel), 0, 100)),
        ],
        status: () => [['State', lv.gen], ['Control switch', lv.genEq.iso ? 'OFF' : 'AUTO'], ['Fuel', OS.f0(lv.fuel) + ' %'], ['Load', OS.f0(lv.genKw) + ' kW']],
        actions: () => [{ label: 'Reset generator', fn: () => { if (lv.gen !== 'FAULT') return 'No fault to reset.'; lv.gen = 'STANDBY'; lv.genT = 0; return lv.genEq.faults.noStart ? 'Reset — but the battery is still flat.' : 'Generator reset to standby.'; }, show: lv.gen === 'FAULT' }],
      });
      this.hands = { iso: { kind: 'iso', label: 'Main incomer breaker' } };
      this.genEq.hands = { iso: { kind: 'iso', label: 'Generator control switch' } };
    }
    get mainsSeen() { return this.io('MAINS', this.mains); }
    get genRunSeen() { return this.genEq.io('RUN', this.gen === 'RUNNING' || this.gen === 'COOLDOWN'); }
    // Which loads have power. Essential loads move to the generator; the rest wait for mains,
    // then come back in a staggered restart.
    ok(group) {
      if (group === 'ess') return this.mains || this.gen === 'RUNNING';
      if (!this.mains) return false;
      const delay = { floors: 30, ahu: 90, chw: 150 }[group] || 0;
      return this.restoreT >= delay;
    }
    update(dt) {
      const was = this.mains;
      this.mains = !this.faults.mainsFail && !this.iso;
      if (!was && this.mains) this.restoreT = 0;
      else this.restoreT = Math.min(this.restoreT + dt, 9999);
      this.genT += dt;
      switch (this.gen) {
        case 'STANDBY': if (!this.mains) { this.gen = 'STARTING'; this.genT = 0; } break;
        case 'STARTING':
          if (this.mains) this.gen = 'STANDBY';
          else if ((this.genEq.faults.noStart || this.genEq.iso) && this.genT > 30) this.gen = 'FAULT';
          else if (!this.genEq.faults.noStart && !this.genEq.iso && this.genT > 12) { this.gen = 'RUNNING'; this.genT = 0; }
          break;
        case 'RUNNING': this.fuel -= dt * 0.0008; if (this.mains) { this.gen = 'COOLDOWN'; this.genT = 0; } break;
        case 'COOLDOWN': if (!this.mains) this.gen = 'RUNNING'; else if (this.genT > 300) this.gen = 'STANDBY'; break;
      }
    }
    meter(dt, kw) {
      this.kw = this.mains ? kw : 0;
      this.genKw = this.gen === 'RUNNING' ? kw : 0;
      this.kwh += (this.kw * dt) / 3600;
      this.today += (this.kw * dt) / 3600;
    }
    alarms() {
      const A = this.sim.alarms, L = this.loc;
      A.set('lv:mains', !this.mainsSeen, { text: 'Mains supply failed', pri: 1, loc: L });
      A.set('lv:gen', this.genRunSeen && this.gen !== 'COOLDOWN', { text: 'Standby generator running', pri: 2, loc: L });
      A.set('lv:genflt', this.genEq.io('FLT', this.gen === 'FAULT'), { text: 'Generator failed to start', pri: 1, loc: L });
      A.set('lv:fuel', this.genEq.io('FUEL', this.fuel) < 25, { text: 'Generator fuel low', pri: 2, loc: L });
    }
    points() {
      return [
        P('MAINS', 'Mains healthy', 'DI', () => this.mainsSeen, '', () => OS.wire.contact(this.mainsSeen)),
        P('KW', 'Incomer power', 'AI', () => this.kw, 'kW', OS.wire.modbus),
        P('KWH', 'Incomer energy', 'AI', () => this.kwh, 'kWh', OS.wire.modbus),
        P('GEN', 'Generator running', 'DI', () => this.genRunSeen, '', () => OS.wire.contact(this.genRunSeen), { alias: 'GEN-01|RUN' }),
      ];
    }
    status() {
      return [['Mains', this.mains ? 'Healthy' : this.iso ? 'OFF — incomer breaker open' : 'FAILED'], ['Generator', this.gen], ['Incomer', OS.f0(this.kw) + ' kW'], ['Today', OS.f0(this.today) + ' kWh']];
    }
  }
  OS.LV = LV;

  /* ---------- Water services ---------- */
  class Water extends Equip {
    constructor(B) {
      const L = 'b2-water', N = 'OS-02';
      super(B, 'WTR', 'Cold water services', 'water', L, N);
      Object.assign(this, { V: 18600, cap: 20000, flow: 0, draw: 0, total: 482113, today: 0, pulse: -99, press: 4.5, nightT: 0, mainsOK: true, boosterOK: true, overflow: false });
      this.bp1 = new Pump(B, 'BP-1', 'Booster pump BP-1', L, N, { kw: 3, service: 'CWS' });
      this.bp2 = new Pump(B, 'BP-2', 'Booster pump BP-2', L, N, { kw: 3, service: 'CWS' });
      const w = this;
      this.tank = new Part(B, 'CWST', 'Cold water storage tanks', 'tank', L, N, {
        points: () => [
          P('LVL', 'Tank level', 'AI', () => w.tank.io('LVL', w.level), '%', () => OS.wire.ma(w.tank.io('LVL', w.level), 0, 100)),
          P('HI', 'High level float', 'DI', () => w.tank.io('HI', w.level > 99), '', () => OS.wire.contact(w.tank.io('HI', w.level > 99))),
          P('LO', 'Low level float', 'DI', () => w.tank.io('LO', w.level < 15), '', () => OS.wire.contact(w.tank.io('LO', w.level < 15))),
        ],
        status: () => [['Level', OS.f0(w.level) + ' %'], ['Stored', OS.f1(w.V / 1000) + ' m³ of 20'], ['Float valve', w.tank.faults.floatStuck ? 'Stuck open' : 'Normal']],
      });
      this.tank.hands = { drain: { kind: 'opt', label: 'Tank drain valve', opts: [[null, 'Shut'], ['open', 'Open']] } };
      this.meterEq = new Part(B, 'WM-01', 'Incoming water meter', 'watermeter', L, N, {
        points: () => [
          P('PULSE', 'Meter pulses (10 L each)', 'DI', () => Math.floor(w.bmsTotal / 10), '', () => (w.meterEq.hand.sens || !w.meterEq.io('PULSE', true) ? 'no pulses: cable off' : OS.wire.pulse(Math.floor(w.bmsTotal / 10), 'pulses'))),
          P('FLOW', 'Flow (calculated)', 'AV', () => w.bmsFlow, 'L/min', OS.wire.soft),
          P('NIGHT', 'Out-of-hours flow alarm', 'BV', () => w.nightT > 1800, '', OS.wire.soft),
        ],
        status: () => [['Flow (meter dial)', OS.f1(w.flow) + ' L/min'], ['Flow (BMS)', OS.f1(w.bmsFlow) + ' L/min'], ['Today', OS.f1(w.today / 1000) + ' m³'], ['Register', OS.f0(w.total / 1000) + ' m³']],
      });
      // Pull the pulse cable and the BMS stops counting: the out-of-hours leak check goes blind.
      this.meterEq.hands = { sens: { kind: 'sens', label: 'Pulse cable from the meter', opts: ['open'] } };
      this.bmsTotal = 0;
      this.bmsFlow = 0;
      this.bmsToday = 0;
      this.hands = { shut: { kind: 'shut', label: 'Incoming main stopcock' } };
    }
    get level() { return (100 * this.V) / this.cap; }
    update(dt) {
      const B = this.B;
      this.mainsOK = !this.faults.mainsOff && !this.hand.shut;
      const people = B.floors.reduce((s, f) => s + f.zones.reduce((a, z) => a + z.people, 0), 0);
      const leak = B.floors.reduce((s, f) => s + f.leakFlow, 0);
      const pw = B.lv.ok('ess');
      // Booster set: duty pump keeps the risers at pressure while there is water to pump.
      const dry = this.V < 0.07 * this.cap;
      this.bp1.cmd = !dry;
      // The set's own controller starts the standby pump if the duty pump trips,
      // is not in auto, or is called but does not run (an isolator off, say).
      this.bpWait = this.bp1.cmd && pw && !this.bp1.run ? (this.bpWait || 0) + dt : 0;
      this.bp1Fail = this.bpWait > 5;
      this.bp2.cmd = !dry && (this.bp1.trip || this.bp1.hoa !== 'AUTO' || this.bp1Fail);
      this.bp1.update(dt, pw);
      this.bp2.update(dt, pw);
      this.bp1.setProven(this.bp1.run, dt);
      this.bp2.setProven(this.bp2.run, dt);
      const pumping = (this.bp1.run || this.bp2.run) && !dry;
      this.boosterOK = pumping;
      this.press = approach(this.press, pumping ? 4.5 : 0.8, dt, 8);
      this.draw = pumping ? people * 0.085 + 0.6 + leak : 0;
      let refill = 0;
      if (this.mainsOK) {
        refill = this.tank.faults.floatStuck ? 160 : clamp(((0.96 * this.cap - this.V) / this.cap) * 900, 0, 160);
      }
      const drain = this.tank.hand.drain ? 120 * Math.min(1, this.V / (0.05 * this.cap)) : 0;
      this.V += ((refill - this.draw - drain) * dt) / 60;
      this.overflow = this.V > this.cap;
      if (this.overflow) this.V = this.cap;
      this.flow = refill;
      const before = Math.floor(this.total / 10);
      this.total += (refill * dt) / 60;
      this.today += (refill * dt) / 60;
      if (Math.floor(this.total / 10) > before) this.pulse = B.sim.t;
      // What the BMS counts from the meter's pulses.
      const counting = !this.meterEq.hand.sens && this.meterEq.io('PULSE', true);
      this.bmsFlow = counting ? refill : 0;
      if (counting) { this.bmsTotal += (refill * dt) / 60; this.bmsToday += (refill * dt) / 60; }
      const h = B.sim.hour;
      this.nightT = h >= 1 && h < 5 && this.bmsFlow > 8 ? this.nightT + dt : h >= 1 && h < 5 ? Math.max(0, this.nightT - dt) : this.nightT > 1800 ? this.nightT : 0;
      if (h >= 7) this.nightT = 0;
      this.V = Math.max(0, this.V);
    }
    alarms() {
      const A = this.sim.alarms, L = this.loc;
      A.set('wtr:lo', this.tank.io('LO', this.level < 15), { text: 'Cold water tank low level', pri: 1, loc: L });
      A.set('wtr:hi', this.tank.io('HI', this.level > 99), { text: 'Cold water tank high level / overflow', pri: 2, loc: L });
      A.set('wtr:night', this.nightT > 1800, { text: 'Out-of-hours water use — possible leak', pri: 2, loc: L });
      A.set('wtr:boost', !this.boosterOK, { text: 'Booster set not running — no water pressure', pri: 1, loc: L });
      A.set('wtr:mains', !this.mainsOK, { text: 'Incoming mains water off', pri: 2, loc: L });
      for (const p of [this.bp1, this.bp2]) A.set(p.id + ':trip', p.tripSeen, { text: `${p.id} tripped`, pri: 2, loc: L });
      A.set('BP-1:fail', this.bp1Fail && !this.bp1.trip, { text: 'BP-1 called but not running — standby pump started', pri: 2, loc: L });
    }
    points() {
      return [
        P('PRESS', 'Booster set pressure', 'AI', () => this.io('PRESS', this.press), 'bar', () => OS.wire.ma(this.io('PRESS', this.press), 0, 10)),
        P('LVL', 'Tank level', 'AI', () => this.tank.io('LVL', this.level), '%', () => OS.wire.ma(this.tank.io('LVL', this.level), 0, 100), { alias: 'CWST|LVL' }),
        P('FLOW', 'Incoming flow', 'AV', () => this.flow, 'L/min', OS.wire.soft),
      ];
    }
    status() { return [['Tank', OS.f0(this.level) + ' %'], ['Incoming', OS.f1(this.flow) + ' L/min'], ['Booster', this.boosterOK ? OS.f1(this.press) + ' bar' : 'STOPPED']]; }
  }
  OS.Water = Water;

  /* ---------- Sump pit ---------- */
  class Sump extends Equip {
    constructor(B) {
      const L = 'b3-sump', N = 'OS-01';
      super(B, 'SUMP', 'Plant room sump pit', 'sump', L, N);
      Object.assign(this, { level: 34, inflow: 12, cap: 1200, duty: 0, storm: 0 });
      this.pa = new Pump(B, 'SP-1', 'Sump pump SP-1', L, N, { kw: 1.1, service: 'drain' });
      this.pb = new Pump(B, 'SP-2', 'Sump pump SP-2', L, N, { kw: 1.1, service: 'drain' });
      const s = this;
      this.sensor = new Part(B, 'LS-01', 'Sump level sensor', 'levelsensor', L, N, {
        points: () => [
          P('LVL', 'Sump level', 'AI', () => s.meas, '%', () => OS.wire.ma(s.meas, 0, 100)),
          P('HI', 'High level float (independent)', 'DI', () => s.sensor.io('HI', s.level > 90), '', () => OS.wire.contact(s.sensor.io('HI', s.level > 90))),
        ],
        status: () => [['Reading', OS.f0(s.meas) + ' %'], ['Actual (dipstick)', OS.f0(s.level) + ' %'], ['Duty start / stop', '60 % / 20 %'], ['Assist start', '80 %']],
      });
      this.sensor.hands = { sens: { kind: 'sens', label: '4–20 mA loop', opts: ['open'] } };
      this.on = [false, false];
    }
    get meas() { return this.sensor.io('LVL', this.sensor.hand.sens ? 0 : this.sensor.faults.stuckLow ? 15 : this.level); }
    update(dt) {
      const B = this.B;
      this.storm = Math.max(0, this.storm - dt * 0.002);
      if (B.sim.rng() < dt * 0.00002) this.storm = 1;
      this.inflow = 10 + 4 * Math.sin(B.sim.t / 5000) + 60 * this.storm + (B.lthw.pu.faults.leakBig ? 20 : 0);
      const m = this.meas;
      const pumps = [this.pa, this.pb];
      const d = this.duty, sb = 1 - d;
      if (m > 60) this.on[d] = true;
      if (m < 20) { this.on[d] = false; this.on[sb] = false; }
      if (m > 80) this.on[sb] = true;
      // If the duty pump trips, the standby takes over.
      if (pumps[d].tripSeen && this.on[d]) this.on[sb] = true;
      pumps[0].cmd = this.on[0];
      pumps[1].cmd = this.on[1];
      const pw = B.lv.ok('ess');
      pumps.forEach((p) => { p.update(dt, pw); p.setProven(p.run, dt); });
      const out = pumps.reduce((s, p) => s + (p.run && !p.faults.impeller ? 110 : 0), 0);
      this.level += ((this.inflow - out) * dt * 100) / 60 / this.cap;
      this.level = clamp(this.level, 0, 100);
    }
    alarms() {
      const A = this.sim.alarms, L = this.loc;
      A.set('sump:hi', this.sensor.io('HI', this.level > 90), { text: 'Sump high level', pri: 1, loc: L });
      A.set('sump:flood', this.level >= 99.5, { text: 'Sump overflowing — plant room flooding', pri: 1, loc: L });
      for (const p of [this.pa, this.pb]) {
        A.set(p.id + ':trip', p.tripSeen, { text: `${p.id} tripped`, pri: 2, loc: L });
        A.set(p.id + ':hoa', !p.autoSeen, { text: `${p.id} switch not in AUTO`, pri: 3, loc: L });
      }
    }
    points() { return [P('LVL', 'Sump level', 'AI', () => this.meas, '%', () => OS.wire.ma(this.meas, 0, 100), { alias: 'LS-01|LVL' })]; }
    status() { return [['Level', OS.f0(this.level) + ' %'], ['Inflow', OS.f0(this.inflow) + ' L/min'], ['Duty pump', this.duty ? 'SP-2' : 'SP-1']]; }
    actions() {
      return [
        { label: 'Swap duty pump', fn: () => { this.duty = 1 - this.duty; return 'Duty is now ' + (this.duty ? 'SP-2' : 'SP-1') + '.'; } },
        { label: 'Test: hose water into the pit', fn: () => { this.level = Math.min(100, this.level + 25); return 'You run a hose into the pit. The level jumps by a quarter. Watch the pumps.'; } },
      ];
    }
  }
  OS.Sump = Sump;

  /* ---------- Domestic hot water: a calorifier heated from the LTHW, with pasteurisation ---------- */
  class DHW extends Equip {
    constructor(B) {
      const L = 'b3-dhw', N = 'OS-01';
      super(B, 'DHW', 'Hot water calorifier', 'dhw', L, N);
      Object.assign(this, { Tt: 64, Tb: 45, Tf: 63, Tr: 58, sp: 65, call: false, valve: 0, valveAct: 0, Qc: 0, draw: 0, qsec: 0, loss: 0, lowRetT: 0, lowCalT: 0, kwh: 0 });
      // Pasteurisation: weekly, Monday 02:00. The whole calorifier must hold 60 °C for an hour.
      this.past = { active: false, start: 0, holdT: 0, last: null, lastOk: true, day: -1, why: '' };
      this.pp = new Pump(B, 'P4', 'DHW primary pump P4', L, N, { kw: 0.37, service: 'LTHW' });
      this.sa = new Pump(B, 'P5A', 'HWS secondary pump P5A', L, N, { kw: 0.25, service: 'HWS' });
      this.sb = new Pump(B, 'P5B', 'HWS secondary pump P5B', L, N, { kw: 0.25, service: 'HWS' });
      this.ds = new DutyStandby(B, 'DS-P5', 'HWS secondary pumps duty/standby', this.sa, this.sb, L, N, { label: 'HWS secondary pumps' });
      this.dp = new Pump(B, 'P6', 'Destratification pump P6', L, N, { kw: 0.12, service: 'HWS' });
      const d = this;
      this.pv = new Part(B, 'DHW.PV', 'Calorifier primary valve (2-port)', 'dhwvalve', L, N, {
        points: () => [P('POS', 'Primary valve position', 'AO', () => d.valve, '%', () => OS.wire.v010(d.valve), { ovr: 'num', min: 0, max: 100 })],
        status: () => [['BMS asks for', OS.f0(d.valve) + ' %'], ['Valve actually at', OS.f0(d.valveAct) + ' %']],
      });
      this.pv.hands = { pos: { kind: 'pos', label: 'Manual override on the actuator' } };
      this.bv = new Part(B, 'DHW.BV', 'HWS return balancing valve', 'balvalve', L, N, {
        points: () => [],
        status: () => [['Handle', d.bv.faults.balShut ? 'turned shut' : d.bv.hpos() == null ? 'as commissioned' : OS.f0(d.bv.hpos()) + ' % open'], ['Circulation', OS.f2(d.qsec) + ' L/s']],
      });
      this.bv.hands = { pos: { kind: 'pos', label: 'Valve handle' } };
      this.ts = new Part(B, 'DHW.TT', 'Calorifier top sensor', 'sensor', L, N, {
        points: () => [P('T', 'Calorifier top', 'AI', () => d.Tmeas, '°C', () => OS.wire.ntc(d.Tmeas))],
        status: () => [['Reads', OS.f1(d.Tmeas) + ' °C'], ['Actual', OS.f1(d.Tt) + ' °C']],
      });
      this.ts.hands = { sens: { kind: 'sens', label: 'Sensor wires' } };
    }
    // What the controller reads on the top sensor.
    get Tmeas() { const h = this.ts.hand.sens; return this.ts.io('T', h === 'open' ? -40 : h === 'short' ? 150 : this.Tt + (this.ts.faults.calDrift ? -6 : 0)); }
    get TbM() { return this.io('T-BOT', this.Tb); }
    get cold() { const se = this.sim.season; return se === 'summer' ? 16 : se === 'winter' ? 8 : 11; }
    get primSp() { return this.past.active ? 82 : 75; }
    startPast() {
      if (this.past.active) return 'Pasteurisation is already running.';
      Object.assign(this.past, { active: true, start: this.sim.t, holdT: 0, why: '' });
      return 'Pasteurisation started: calorifier to 70 °C with the destratification pump running. It has to hold 60 °C top and bottom for an hour.';
    }
    control(dt) {
      const B = this.B, s = this.sim, h = s.hour, P0 = this.past;
      if (s.day === 0 && h >= 2 && h < 2.1 && P0.day !== B.today && !P0.active) { P0.day = B.today; this.startPast(); }
      this.sp = this.o('SP', P0.active ? 70 : 65);
      const t = this.Tmeas;
      // Charge the calorifier on the top sensor: open the primary valve below setpoint − 4 K, close at setpoint.
      // That keeps the stored water above 60 °C. Over 80 °C the high limit shuts it whatever.
      // Pasteurising works to a tighter band, so the destrat pump can pull the bottom up too.
      if (!this.call && t < this.sp - (P0.active ? 2 : 4)) this.call = true;
      if (this.call && t >= this.sp) this.call = false;
      if (t > 80) this.call = false;
      this.valve = this.pv.o('POS', this.call ? 100 : 0);
      this.pp.cmd = this.call;
      this.dp.cmd = P0.active;
      const pw = B.lv.ok('ess');
      this.pp.update(dt, pw);
      this.pp.setProven(this.pp.run, dt);
      this.dp.update(dt, pw);
      this.dp.setProven(this.dp.run, dt);
      // Secondary circulation runs all the time: a loop left to go cold grows legionella.
      this.ds.update(dt, true, pw);
      this.sa.update(dt, pw);
      this.sb.update(dt, pw);
      this.sa.setProven(this.sa.run, dt);
      this.sb.setProven(this.sb.run, dt);
      const hv = this.pv.hpos();
      this.valveAct = ramp(this.valveAct, this.pv.faults.pvStuck ? 0 : hv != null ? hv : this.pv.io('POS', this.valve), dt * 2);
      // Pasteurisation: both sensors at 60 °C or more, continuously, for an hour. Four hours to do it.
      if (P0.active) {
        const ok = t >= 60 && this.TbM >= 60;
        P0.holdT = ok ? P0.holdT + dt : 0;
        if (P0.holdT >= 3600) Object.assign(P0, { active: false, last: s.t, lastOk: true, why: '' });
        else if (s.t - P0.start > 4 * 3600) Object.assign(P0, { active: false, last: s.t, lastOk: false, why: this.TbM < 60 ? 'the bottom of the calorifier never reached 60 °C' : 'it could not hold 60 °C for an hour' });
      }
    }
    thermal(dt) {
      const B = this.B, L = B.lthw, h = this.sim.hour, C = 3135; // each half of a 1500 L calorifier, kJ/K
      // People use hot water at basins and tea points, most at lunchtime.
      const people = B.zones.reduce((a, z) => a + z.people, 0);
      this.draw = people * 0.00015 * (h >= 12 && h < 14 ? 1.8 : 1);
      // Primary coil, part way up the vessel: LTHW through the 2-port valve, if the primary pump runs.
      // Scale on the coil cuts the heat it can pass.
      const UA = (this.faults.scale ? 1.5 : 5) * (this.valveAct / 100), Tcoil = (this.Tt + this.Tb) / 2;
      this.Qc = this.pp.run && L.T > Tcoil ? UA * (L.T - Tcoil) : 0;
      L.loadDhw += this.Qc;
      this.kwh += (this.Qc * dt) / 3600;
      // The coil's heat rises to the top. Below the coil, where the cold feed comes in, the water stays cool.
      let qt = 0.95 * this.Qc - this.draw * 4.18 * (this.Tt - this.Tb);
      let qb = 0.05 * this.Qc - this.draw * 4.18 * (this.Tb - this.cold);
      // Warm water rises fast if the bottom is hotter; otherwise the layers barely mix — unless the destrat pump stirs them.
      const mix = (this.Tb > this.Tt ? 1.5 : 0.03) + (this.dp.run && !this.dp.faults.impeller ? 4 : 0);
      qt += mix * (this.Tb - this.Tt);
      qb -= mix * (this.Tb - this.Tt);
      // Secondary loop: hot water out of the top, round the building, back in through the balancing valve.
      const pumps = (this.sa.run && !this.sa.faults.impeller ? 1 : 0) + (this.sb.run && !this.sb.faults.impeller ? 1 : 0);
      const bvp = this.bv.faults.balShut ? 3 : this.bv.hpos() == null ? 100 : this.bv.hpos();
      this.qsec = pumps ? 0.32 * Math.min(1.3, pumps) * (bvp / 100) : 0;
      this.loss = 0.15 * (this.Tf - 20);
      if (this.qsec > 0.01) {
        this.Tf = approach(this.Tf, this.Tt - 0.5, dt, 60);
        this.Tr = approach(this.Tr, Math.max(22, this.Tf - this.loss / (4.18 * this.qsec)), dt, 180);
        qt -= Math.min(this.loss, 4.18 * this.qsec * (this.Tt - 22));
      } else {
        // No circulation: the pipes cool towards the ceiling void temperature.
        this.Tf = approach(this.Tf, 23, dt, 2400);
        this.Tr = approach(this.Tr, 23, dt, 1500);
      }
      qt -= 0.002 * (this.Tt - 20);
      qb -= 0.002 * (this.Tb - 20);
      this.Tt += (qt * dt) / C;
      this.Tb += (qb * dt) / C;
      this.lowRetT = this.io('HWS-R', this.Tr) < 50 ? this.lowRetT + dt : 0;
      this.lowCalT = this.Tt < 55 ? this.lowCalT + dt : 0;
    }
    alarms() {
      const A = this.sim.alarms, L = this.loc;
      A.set('dhw:ret', this.lowRetT > 600, { text: 'HWS return below 50 °C — legionella risk', pri: 2, loc: L });
      A.set('dhw:cal', this.lowCalT > 1200, { text: 'Calorifier below 55 °C', pri: 2, loc: L });
      A.set('dhw:hi', this.Tt > 80, { text: 'Calorifier over temperature — scald risk', pri: 1, loc: L });
      A.set('dhw:past', this.past.last != null && !this.past.lastOk, { text: 'Pasteurisation failed: ' + (this.past.why || 'did not hold 60 °C'), pri: 2, loc: L });
      this.ds.alarms();
      for (const p of [this.pp, this.sa, this.sb, this.dp]) A.set(p.id + ':trip', p.tripSeen, { text: `${p.id} tripped`, pri: 2, loc: L });
    }
    points() {
      return [
        P('T-TOP', 'Calorifier top (control)', 'AI', () => this.Tmeas, '°C', () => OS.wire.ntc(this.Tmeas), { alias: 'DHW.TT|T' }),
        P('T-BOT', 'Calorifier bottom', 'AI', () => this.TbM, '°C', () => OS.wire.ntc(this.TbM)),
        P('HWS-F', 'HWS flow', 'AI', () => this.io('HWS-F', this.Tf), '°C', () => OS.wire.ntc(this.io('HWS-F', this.Tf))),
        P('HWS-R', 'HWS return', 'AI', () => this.io('HWS-R', this.Tr), '°C', () => OS.wire.ntc(this.io('HWS-R', this.Tr))),
        P('SP', 'Calorifier setpoint', 'AV', () => this.o('SP', this.sp), '°C', OS.wire.soft, { ovr: 'num', min: 40, max: 75 }),
        P('CALL', 'Calling the boilers for heat', 'BV', () => this.call, '', OS.wire.soft),
        P('PAST', 'Pasteurisation running', 'BV', () => this.past.active, '', OS.wire.soft),
      ];
    }
    status() {
      const P0 = this.past;
      return [
        ['Calorifier top / bottom', OS.f1(this.Tt) + ' / ' + OS.f1(this.Tb) + ' °C'],
        ['Setpoint', OS.f0(this.sp) + ' °C' + (P0.active ? ' (pasteurising)' : ' — charges below ' + OS.f0(this.sp - 4) + ' °C')],
        ['Primary valve', OS.f0(this.valveAct) + ' %' + (this.call ? ' — charging, boilers called' : '')],
        ['HWS flow / return', OS.f1(this.Tf) + ' / ' + OS.f1(this.Tr) + ' °C'],
        ['Hot water in use', OS.f1(this.draw * 60) + ' L/min'],
        ['Pasteurisation', P0.active ? `running — held ${OS.f0(P0.holdT / 60)} of 60 min` : P0.last == null ? 'next Monday 02:00' : (P0.lastOk ? 'passed ' : 'FAILED ') + OS.hhmm(P0.last)],
      ];
    }
    actions() {
      return [
        { label: 'Start pasteurisation now', fn: () => this.startPast(), show: !this.past.active },
        { label: 'Stop pasteurisation', fn: () => { this.past.active = false; return 'Pasteurisation stopped before it finished. It does not count.'; }, show: this.past.active },
      ];
    }
  }
  OS.DHW = DHW;

  /* ---------- Comms room: duty/standby close-control cooling on the essential supply ---------- */
  class CracUnit extends Equip {
    constructor(B, id, name, loc, node) {
      super(B, id, name, 'crac', loc, node);
      Object.assign(this, { cmd: false, run: false, Q: 0, kwe: 0, trip: false, reason: '', asc: 0, load: 0, hoa: 'AUTO' });
      this.hands = { iso: { kind: 'iso', label: 'Unit isolator' } };
    }
    // Compressor protection: at least 3 minutes between starts, and a high-pressure trip if the condenser fan has failed.
    update(dt, power, want, demand, Troom) {
      const ok = power && !this.iso;
      if (!ok) { this.run = false; this.asc = 0; }
      const call = this.hoa === 'HAND' || (this.hoa === 'AUTO' && want);
      if (call && ok && !this.trip) {
        if (!this.run) { this.asc += dt; if (this.asc >= 180) this.run = true; }
      } else if (!call || this.trip) { if (this.run) this.asc = 0; this.run = false; }
      if (this.run && this.faults.condFan && this.load > 30) { this.trip = true; this.reason = 'High pressure trip'; this.run = false; this.asc = 0; }
      const cap = 25 * (this.faults.gasLeak ? 0.3 : 1) * (this.faults.filter ? 0.6 : 1);
      this.load = this.run ? ramp(this.load, this.hoa === 'HAND' ? 100 : demand, dt * 4) : 0;
      // A DX coil can't cool the air much below 10 °C: its output falls away as the room gets cold.
      this.Q = (this.load / 100) * cap * clamp((Troom - 8) / 10, 0, 1);
      // Efficiency improves as the room runs warmer: about 3 % per degree.
      const cop = clamp(3 + 0.09 * (Troom - 21), 2.2, 4);
      this.kwe = this.run ? 0.9 + this.Q / cop : (ok ? 0.05 : 0);
    }
    get runSeen() { return this.io('RUN', this.run); }
    get almSeen() { return this.io('ALM', this.trip); }
    reset() { if (!this.trip) return 'Nothing to reset.'; this.trip = false; this.reason = ''; return this.faults.condFan ? 'Reset. If the condenser fan is still dead it will trip again under load.' : 'High pressure trip reset.'; }
    points() {
      return [
        P('EN', 'Enable', 'DO', () => this.cmd, '', () => OS.wire.relay(this.cmd)),
        P('RUN', 'Compressor running', 'DI', () => this.runSeen, '', () => OS.wire.contact(this.runSeen)),
        P('ALM', 'Common alarm', 'DI', () => this.almSeen, '', () => OS.wire.contact(this.almSeen)),
      ];
    }
    status() {
      return [
        ['Panel switch', this.hoa],
        ['State', this.iso ? 'Isolated' : this.trip ? 'TRIPPED — ' + this.reason : this.run ? 'Cooling' : this.cmd ? (this.asc > 0 ? `Waiting — restart timer ${OS.f0(180 - this.asc)} s` : 'Called') : 'Standby'],
        ['Cooling', OS.f1(this.Q) + ' kW of ' + OS.f0(25 * (this.faults.gasLeak ? 0.3 : 1) * (this.faults.filter ? 0.6 : 1))],
        ['Electrical', OS.f1(this.kwe) + ' kW'],
      ];
    }
    actions() { return this.trip ? [{ label: 'Reset high pressure trip', fn: () => this.reset() }] : []; }
    findings() { const f = []; if (this.hoa !== 'AUTO') f.push(`The unit switch is in ${this.hoa}.`); if (this.trip) f.push('Alarm lamp lit: ' + this.reason + '.'); return f; }
  }
  OS.CracUnit = CracUnit;

  class Comms extends Equip {
    constructor(B) {
      const L = 'b1-comms', N = 'OS-02';
      super(B, 'COMMS', 'Comms room cooling control', 'comms', L, N);
      Object.assign(this, { T: 23, sp: 24, it: 18, duty: 0, assist: false, failT: [0, 0], fail: [false, false], lastSwapDay: -1, pi: new OS.PI(14, 240, 0, 100, true), demand: 0, hiT: 0 });
      this.a = new CracUnit(B, 'AC-1', 'Close-control unit AC-1', L, N);
      this.b = new CracUnit(B, 'AC-2', 'Close-control unit AC-2', L, N);
      const c = this;
      this.sensor = new Part(B, 'TT-COMMS', 'Comms room sensor', 'sensor', L, N, {
        points: () => [P('T', 'Comms room temperature', 'AI', () => c.Tmeas, '°C', () => OS.wire.ntc(c.Tmeas))],
        status: () => [['Reads', OS.f1(c.Tmeas) + ' °C'], ['Actual', OS.f1(c.T) + ' °C']],
      });
      this.sensor.hands = { sens: { kind: 'sens', label: 'Sensor wires' } };
    }
    get Tmeas() { const h = this.sensor.hand.sens; return this.sensor.io('T', h === 'open' || this.sensor.faults.openCct ? -40 : h === 'short' ? 150 : this.T); }
    // The 27 °C stat's contact opens when hot, so a broken wire calls both units on: the safe way round.
    get htsSeen() { return this.io('HTS', this.assist); }
    get sensorBad() { const t = this.Tmeas; return t < 0 || t > 60; }
    control(dt) {
      const B = this.B, s = this.sim, pw = B.lv.ok('ess');
      const units = [this.a, this.b];
      // Weekly duty changeover, Tuesday 10:00, so both units share the hours.
      // The old duty unit keeps running for 5 minutes, until the new one is past its restart timer.
      if (s.day === 1 && s.hour >= 10 && s.hour < 10.1 && this.lastSwapDay !== B.today && !this.fail[0] && !this.fail[1]) { this.lastSwapDay = B.today; this.duty = 1 - this.duty; this.overlap = 300; }
      this.overlap = Math.max(0, (this.overlap || 0) - dt);
      // A unit that is called but not cooling for 5 minutes (after its restart timer) is failed: the standby takes over.
      // The BMS only knows what its inputs tell it: the run status and common alarm contacts.
      for (let i = 0; i < 2; i++) {
        const u = units[i], run = u.runSeen;
        this.failT[i] = u.cmd && pw && !run ? this.failT[i] + dt : 0;
        if (u.almSeen || this.failT[i] > 300) this.fail[i] = true;
        if (run) { this.fail[i] = false; this.failT[i] = 0; }
      }
      // High temperature: an independent thermostat brings both units on at 27 °C until 25 °C.
      if (this.T > 27) this.assist = true;
      if (this.T < 25) this.assist = false;
      // If the room sensor fails, cool flat out rather than trust it: the safe default.
      const sp = this.o('SP', this.sp);
      this.demand = this.sensorBad ? 100 : this.pi.update(sp, this.Tmeas, dt);
      const hts = this.htsSeen;
      let d = this.duty;
      if (this.fail[d]) d = 1 - d;
      for (let i = 0; i < 2; i++) {
        const u = units[i];
        u.cmd = i === d || this.overlap > 0 || hts || this.sensorBad || this.fail[1 - i];
        if (this.fail[0] && this.fail[1]) u.cmd = true;
        u.update(dt, pw, u.io('EN', u.cmd), hts || this.sensorBad ? 100 : this.demand, this.T);
      }
    }
    thermal(dt) {
      // The servers run on the UPS, so their heat never stops. The room has little mass: it warms in minutes.
      const Q = this.a.Q + this.b.Q;
      const gain = this.it + 0.15 * (this.B.oat - this.T) + 0.1 * (21 - this.T);
      this.T += ((gain - Q) * dt) / 1500;
      this.hiT = this.T > 27 ? this.hiT + dt : 0;
    }
    alarms() {
      const A = this.sim.alarms, L = this.loc;
      A.set('comms:hi', this.T > 27, { text: 'Comms room high temperature', pri: 2, loc: L });
      A.set('comms:crit', this.T > 32, { text: 'Comms room CRITICAL temperature — servers at risk', pri: 1, loc: L });
      A.set('comms:both', this.fail[0] && this.fail[1], { text: 'Comms room: both cooling units failed', pri: 1, loc: L });
      A.set('comms:sens', this.sensorBad, { text: 'Comms room sensor fault — units running flat out', pri: 2, loc: L });
      A.set('comms:lo', this.T < 15, { text: 'Comms room low temperature — condensation risk', pri: 3, loc: L });
      for (const [i, u] of [this.a, this.b].entries()) A.set(u.id + ':fail', this.fail[i], { text: `${u.id} failed — ${u.trip ? u.reason.toLowerCase() : u.iso ? 'no power at the unit' : 'not cooling'}`, pri: 2, loc: L });
    }
    points() {
      return [
        P('T', 'Comms room temperature', 'AI', () => this.Tmeas, '°C', () => OS.wire.ntc(this.Tmeas), { alias: 'TT-COMMS|T' }),
        P('SP', 'Setpoint', 'AV', () => this.o('SP', this.sp), '°C', OS.wire.soft, { ovr: 'num', min: 18, max: 27 }),
        P('HTS', 'High temperature stat (27 °C)', 'DI', () => this.htsSeen, '', () => OS.wire.contact(!this.htsSeen) + ' (opens hot)'),
        P('IT', 'IT load (from the UPS)', 'AI', () => this.it, 'kW', OS.wire.modbus),
        P('DUTY', 'Duty unit', 'MV', () => (this.duty ? 'AC-2' : 'AC-1'), '', OS.wire.soft),
      ];
    }
    status() {
      return [
        ['Room', OS.f1(this.T) + ' °C (setpoint ' + OS.f1(this.o('SP', this.sp)) + ')'],
        ['IT load', OS.f0(this.it) + ' kW, on the UPS'],
        ['Duty unit', this.duty ? 'AC-2' : 'AC-1'],
        ['High temperature stat', this.assist ? 'MADE — both units on' : this.htsSeen ? 'Normal at the stat, but the BMS sees it made' : 'Normal'],
        ['Fail latches', (this.fail[0] ? 'AC-1 ' : '') + (this.fail[1] ? 'AC-2' : '') || 'None'],
      ];
    }
    actions() {
      return [
        { label: 'Swap duty unit', fn: () => { this.duty = 1 - this.duty; this.overlap = 300; return 'Duty unit is now ' + (this.duty ? 'AC-2' : 'AC-1') + '. Both run for 5 minutes while it changes over.'; } },
        { label: 'Reset unit fails', fn: () => { this.fail = [false, false]; this.failT = [0, 0]; return 'Fail latches reset at the BMS.'; }, show: this.fail[0] || this.fail[1] },
      ];
    }
  }
  OS.Comms = Comms;

  /* ---------- Small rooms: bin store extract, drying room, changing rooms with trace heating ---------- */
  // A simple fan with an isolator and an airflow switch to prove it.
  const smallFan = (B, id, name, loc, node) => {
    const f = new Part(B, id, name, 'fan', loc, node, {
      status: () => [['Fan', f.iso ? 'Isolated' : f.run ? (f.proven ? 'Running, air flow proved' : 'Running, NO air flow') : 'Off']],
    });
    f.hands = { iso: { kind: 'iso', label: 'Fan isolator' } };
    f.run = false; f.flowT = 0; f.proven = false;
    f.step = (dt, want, power) => {
      f.run = want && power && !f.iso && !f.faults.seized;
      f.flowT = f.run && !f.faults.belt ? f.flowT + dt : 0;
      f.proven = f.flowT > 5;
    };
    return f;
  };

  class BinStore extends Equip {
    constructor(B) {
      const L = 'b2-bins', N = 'OS-02';
      super(B, 'BINS', 'Bin store extract control', 'bins', L, N);
      Object.assign(this, { door: false, runOn: 0, failT: 0, failed: false, odour: 0 });
      this.fan = smallFan(B, 'EF-BIN', 'Bin store extract fan', L, N);
      this.doorEq = new Part(B, 'BIN-DOOR', 'Bin store door', 'door', L, N, {
        points: () => [P('DOOR', 'Door open switch', 'DI', () => this.doorEq.io('DOOR', this.door), '', () => OS.wire.contact(!this.doorEq.io('DOOR', this.door)) + ' (opens with the door)')],
        status: () => [['Door', this.door ? 'Open' : 'Shut']],
      });
      this.doorEq.hands = { wedge: { kind: 'toggle', label: 'Door wedged open', note: 'The door has been wedged open.' } };
    }
    update(dt) {
      const B = this.B, h = this.sim.hour;
      // Cleaners and the café bring bins down at lunchtime and in the evening.
      const busy = (h >= 12 && h < 14) || (h >= 18 && h < 20);
      if (!this.door && B.workday && busy && this.sim.rng() < dt / 900) { this.door = true; this.doorT = 40 + this.sim.rng() * 80; }
      if (this.door && !this.doorEq.hand.wedge) { this.doorT -= dt; if (this.doorT <= 0) this.door = false; }
      if (this.doorEq.hand.wedge) this.door = true;
      // Door opens: fan on. It runs on for 15 minutes after the door shuts, and for 10 minutes every hour anyway.
      // The door switch opens with the door, so a broken wire looks like a door left open.
      if (this.doorEq.io('DOOR', this.door)) this.runOn = 900;
      else this.runOn = Math.max(0, this.runOn - dt);
      const purge = (this.sim.t % 3600) < 600;
      this.want = !!this.o('EN', this.runOn > 0 || purge);
      this.fan.step(dt, this.io('EN', this.want), B.lv.ok('ess'));
      const af = this.io('AF', this.fan.proven);
      this.failT = this.want && !af && B.lv.ok('ess') ? this.failT + dt : 0;
      // Latched: the fail alarm stays until the fan next proves air flow.
      if (this.failT > 30) this.failed = true;
      if (af) this.failed = false;
      // Smells build up when the fan is not extracting, and clear when it is.
      this.odour = clamp(this.odour + dt * (this.fan.proven ? -1 / 600 : 1 / 21600), 0, 1);
    }
    alarms() { this.sim.alarms.set('bins:fail', this.failed, { text: 'Bin store extract fan failed (no air flow)', pri: 3, loc: this.loc }); }
    points() {
      return [
        P('EN', 'Fan enable', 'DO', () => this.want, '', () => OS.wire.relay(this.want), { ovr: 'bool' }),
        P('AF', 'Air flow switch', 'DI', () => this.io('AF', this.fan.proven), '', () => OS.wire.contact(this.io('AF', this.fan.proven))),
        P('RUNON', 'Run-on timer', 'AV', () => this.runOn / 60, 'min', OS.wire.soft),
      ];
    }
    status() { return [['Fan', this.fan.run ? (this.fan.proven ? 'Running, air flow proved' : 'Running, NO air flow') : 'Off'], ['Door', this.door ? 'Open' : 'Shut'], ['Run-on left', OS.f0(this.runOn / 60) + ' min']]; }
  }
  OS.BinStore = BinStore;

  class DryingRoom extends Equip {
    constructor(B) {
      const L = 'b1-cycle', N = 'OS-02';
      super(B, 'DRY', 'Drying room heating', 'dryroom', L, N);
      Object.assign(this, { T: 22, sp: 28, on: false, kw: 0, en: false, sched: [[6, 9.5], [16, 19.5]] });
      this.hands = { iso: { kind: 'iso', label: 'Heater isolator' } };
    }
    get inHours() { const h = this.sim.hour; return this.B.workday && this.sched.some(([a, b]) => h >= a && h < b); }
    update(dt) {
      const B = this.B;
      // Heaters on a time schedule, with a thermostat. A stuck thermostat contact keeps them on whatever.
      const want = this.inHours || this.faults.sched24;
      this.en = want;
      // The room thermostat is in the heater circuit; the BMS enables the heaters on its time schedule.
      if (this.T < this.sp - 1) this.on = true;
      if (this.T > this.sp) this.on = false;
      const heat = (this.io('EN', want) && this.on) || this.faults.statStuck;
      this.kw = heat && !this.iso && B.lv.ok('nonEss') ? 6 : 0;
      this.T += ((this.kw - 0.25 * (this.T - 18)) * dt) / 400;
    }
    alarms() { this.sim.alarms.set('dry:hot', this.io('T', this.T) > 38, { text: 'Drying room over temperature', pri: 3, loc: this.loc }); }
    points() {
      return [
        P('T', 'Drying room temperature', 'AI', () => this.io('T', this.T), '°C', () => OS.wire.ntc(this.io('T', this.T))),
        P('EN', 'Heaters enable', 'DO', () => this.en, '', () => OS.wire.relay(this.en)),
        P('SCH', 'Time schedule', 'BV', () => this.inHours, '', OS.wire.soft),
      ];
    }
    status() { return [['Room', OS.f1(this.T) + ' °C (stat ' + this.sp + ' °C)'], ['Heaters', this.kw > 0 ? 'ON, 6 kW' : 'Off'], ['Schedule', 'weekdays 06:00–09:30 and 16:00–19:30']]; }
  }
  OS.DryingRoom = DryingRoom;

  class ChangingRooms extends Equip {
    constructor(B) {
      const L = 'b1-change', N = 'OS-02';
      super(B, 'CHG', 'Changing rooms AHU and trace heating', 'changing', L, N);
      Object.assign(this, { rh: 55, Tsa: 20, heat: 0, fanSpd: 0, showers: 0, Tp: 6, frozenT: 0, frozen: false, thOn: false, en: false });
      this.ahuFan = smallFan(B, 'AHU-02', 'Changing rooms AHU (supply and extract)', L, N);
      // Trace heating on the water pipes that run along the cold ramp wall.
      this.th = [1, 2, 3].map((k) => {
        const c = new Part(B, 'TH-' + k, 'Trace heating circuit ' + k, 'trace', L, N, {
          points: () => [P('OK', 'Circuit healthy', 'DI', () => c.io('OK', !!c.healthy), '', () => OS.wire.contact(c.io('OK', !!c.healthy)))],
          status: () => [['Circuit', c.iso ? 'Switched off at its breaker' : c.faults.thTrip ? 'RCD TRIPPED' : this.thOn ? 'Heating' : 'Off (warm enough)']],
        });
        c.hands = { iso: { kind: 'iso', label: 'Circuit breaker' } };
        return c;
      });
      this.pipe = new Part(B, 'TT-PIPE', 'Pipe surface sensor', 'sensor', L, N, {
        points: () => [P('T', 'Pipe temperature', 'AI', () => this.Tpm, '°C', () => OS.wire.ntc(this.Tpm))],
        status: () => [['Reads', OS.f1(this.Tpm) + ' °C'], ['Actual', OS.f1(this.Tp) + ' °C']],
      });
      this.pipe.hands = { sens: { kind: 'sens', label: 'Sensor wires' } };
    }
    get Tpm() { const h = this.pipe.hand.sens; return this.pipe.io('T', h === 'open' ? -40 : h === 'short' ? 150 : this.Tp); }
    get rhMeas() { return this.io('RH', this.rh); }
    update(dt) {
      const B = this.B, s = this.sim, h = s.hour, oat = B.oatSensor;
      // Cyclists shower in the morning and evening; the AHU boosts its extract when the humidity climbs.
      this.showers = B.workday && ((h >= 7.5 && h < 9.5) || (h >= 17 && h < 18.5)) ? 1 : 0;
      const sched = h >= 6.5 && h < 20.5;
      const boost = this.rhMeas > 70;
      const run = !!this.o('EN', sched || boost);
      this.en = run;
      this.ahuFan.step(dt, this.io('EN', run), B.lv.ok('nonEss'));
      this.fanSpd = this.ahuFan.proven ? (boost ? 100 : 50) : 0;
      this.rh = clamp(this.rh + dt * (this.showers * 0.04 - (this.fanSpd / 100) * 0.05 * (this.rh - 45) / 25 - 0.002 * (this.rh - 50) / 10), 35, 99);
      this.heat = this.ahuFan.proven ? clamp((20 - B.oat) * 5, 0, 100) : 0;
      this.Tsa = this.ahuFan.proven ? Math.max(B.oat, 20 - (this.ahuFan.faults.heater ? 15 : 0)) : B.oat;
      // Trace heating: on below 3 °C outside (an ambient thermostat). Each healthy circuit keeps its pipes above freezing.
      this.thOn = (oat < 3 || this.Tpm < 3) && !this.faults.statStuck;
      const thField = this.io('TH-EN', this.thOn);
      for (const c of this.th) c.healthy = thField && !c.iso && !c.faults.thTrip;
      const lost = this.th.filter((c) => !c.healthy).length;
      const heatK = this.thOn ? 9 * (1 - lost / 3) : 0;
      // The pipes sit in a cold void: they follow the outside air slowly, lifted by the trace heating.
      this.Tp = approach(this.Tp, B.oat + 2 + heatK, dt, 1800);
      this.frozenT = this.Tp < 0.5 ? this.frozenT + dt : Math.max(0, this.frozenT - dt * 4);
      if (this.frozenT > 1800) this.frozen = true;
      if (this.Tp > 3) this.frozen = false;
    }
    alarms() {
      const A = this.sim.alarms, L = this.loc;
      for (const c of this.th) A.set(c.id + ':fail', this.thOn && !c.io('OK', !!c.healthy), { text: `Trace heating circuit ${c.id.slice(3)} fault`, pri: 2, loc: L });
      A.set('chg:pipe', this.Tp < 2, { text: 'Changing room pipework near freezing', pri: 2, loc: L });
      A.set('chg:frozen', this.frozen, { text: 'Changing room water pipe frozen', pri: 1, loc: L });
      A.set('chg:rh', this.rhMeas > 85, { text: 'Changing rooms humidity high', pri: 3, loc: L });
    }
    points() {
      return [
        P('RH', 'Room humidity', 'AI', () => this.rhMeas, '%', () => OS.wire.ma(this.rhMeas, 0, 100)),
        P('SAT', 'Supply air temperature', 'AI', () => this.io('SAT', this.Tsa), '°C', () => OS.wire.ntc(this.io('SAT', this.Tsa))),
        P('EN', 'AHU enable', 'DO', () => this.en, '', () => OS.wire.relay(this.en), { ovr: 'bool' }),
        P('AF', 'AHU air flow', 'DI', () => this.io('AF', this.ahuFan.proven), '', () => OS.wire.contact(this.io('AF', this.ahuFan.proven))),
        P('TH-EN', 'Trace heating enable', 'DO', () => this.thOn, '', () => OS.wire.relay(this.thOn)),
      ];
    }
    status() {
      return [
        ['Humidity', OS.f0(this.rh) + ' %' + (this.rh > 70 ? ' — extract boosted' : '')],
        ['AHU', this.ahuFan.proven ? 'Running ' + this.fanSpd + ' %' : this.ahuFan.run ? 'Running, NO air flow' : 'Off'],
        ['Trace heating', this.thOn ? 'Enabled (cold outside)' : 'Off'],
        ['Pipe temperature', OS.f1(this.Tp) + ' °C' + (this.frozen ? ' — FROZEN' : '')],
      ];
    }
  }
  OS.ChangingRooms = ChangingRooms;

  /* ---------- Café kitchen: ventilation and gas interlock (as in commercial kitchens) ---------- */
  // The gas solenoid only opens with the extract and supply fans proved by their pressure switches, after a
  // short pressure-proving test that catches an appliance tap left open. Any trip latches: a fan failure, the
  // emergency knock-off button, high CO₂ or the fire alarm. Someone has to press reset before gas comes back.
  class Kitchen extends Equip {
    constructor(B) {
      const L = 'g-fire', N = 'OS-04';
      super(B, 'KIT', 'Café kitchen gas interlock panel', 'kitchen', L, N);
      Object.assign(this, { gas: false, trip: '', proving: 0, co2: 450, cooking: false, opened: -1, en: false });
      this.ef = smallFan(B, 'KEF', 'Kitchen canopy extract fan', L, N);
      this.sf = smallFan(B, 'KSF', 'Kitchen supply fan', L, N);
      this.valve = new Part(B, 'KGV', 'Kitchen gas solenoid valve', 'kgasvalve', L, N, {
        points: () => [P('OPEN', 'Kitchen gas valve open', 'DI', () => this.valve.io('OPEN', this.gas), '', () => OS.wire.contact(this.valve.io('OPEN', this.gas)))],
        status: () => [['Valve', this.gas ? 'Open' : this.proving > 0 ? 'Proving…' : 'Closed' + (this.trip ? ' — ' + this.trip : '')]],
      });
      this.hands = {
        estop: { kind: 'toggle', label: 'Emergency gas knock-off button', note: 'The emergency knock-off button has been pressed (twist to release).' },
        tap: { kind: 'toggle', label: 'Hob tap left on', note: 'A hob tap has been left on.' },
      };
    }
    get proved() { return (this.ef.proven || this.ef.faults.psStuck) && this.sf.proven; }
    pressReset() {
      if (this.gas) return 'Gas is already on.';
      const why = this.blocker();
      if (why) return 'Reset refused: ' + why + '.';
      this.trip = '';
      this.proving = 30;
      return 'Reset pressed. The panel proves the gas pipework holds pressure for 30 seconds, then opens the valve.';
    }
    blocker() {
      if (this.hand.estop) return 'the emergency knock-off button is still pressed';
      if (this.B.fire.active) return 'the fire alarm is active';
      if (!this.ef.proven && !this.ef.faults.psStuck) return 'the extract fan is not proved';
      if (!this.sf.proven) return 'the supply fan is not proved';
      if (this.co2 > 2800) return 'CO₂ is still high';
      return '';
    }
    update(dt) {
      const B = this.B, h = this.sim.hour;
      const hours = B.workday && h >= 7 && h < 15.5;
      this.cooking = hours && h >= 7.5 && h < 14.5;
      const pw = B.lv.ok('nonEss');
      // One BMS relay enables both kitchen fans; the interlock panel proves them on its own pressure switches.
      this.en = !!this.o('EN', hours);
      const en = this.io('EN', this.en);
      this.ef.step(dt, en, pw);
      this.sf.step(dt, en, pw);
      // The chef presses "gas on" when they start in the morning, if the panel lets them.
      if (this.cooking && !this.gas && !this.proving && !this.trip && this.opened !== B.today && !this.blocker()) { this.opened = B.today; this.proving = 30; }
      if (this.proving > 0) {
        this.proving -= dt;
        if (this.blocker()) { this.proving = 0; }
        else if (this.proving <= 0) {
          if (this.hand.tap) { this.trip = 'gas proving failed: pressure dropped, an appliance is open'; }
          else this.gas = true;
        }
      }
      // Trips, latched until someone resets.
      if (this.gas) {
        let why = '';
        if (this.hand.estop) why = 'emergency knock-off pressed';
        else if (B.fire.active) why = 'fire alarm';
        else if (!this.proved) why = !this.sf.proven ? 'supply fan failed' : 'extract fan failed';
        else if (this.co2 > 5000) why = 'CO₂ over 5,000 ppm';
        if (why) { this.gas = false; this.trip = why; }
      }
      if (!hours && this.gas) { this.gas = false; } // switched off at the end of the day
      // CO₂ from the gas burners builds up if the canopy is not really extracting (greasy filters, a stuck pressure switch).
      const burning = this.gas && this.cooking;
      const extract = this.ef.run && !this.ef.faults.belt ? (this.ef.faults.grease ? 0.25 : 1) : 0;
      this.co2 = clamp(this.co2 + dt * ((burning ? 6 : 0) - extract * (this.co2 - 450) / 120 - (this.co2 - 450) / 3000), 420, 9000);
    }
    alarms() {
      const A = this.sim.alarms, L = this.loc;
      A.set('kit:trip', !!this.trip, { text: 'Café kitchen gas interlock tripped: ' + this.trip, pri: 2, loc: L });
      const co2 = this.io('CO2', this.co2);
      A.set('kit:co2', co2 > 2800, { text: 'Café kitchen CO₂ high (' + OS.f0(co2) + ' ppm)', pri: co2 > 5000 ? 1 : 2, loc: L });
    }
    points() {
      return [
        P('EF', 'Extract fan proved (pressure switch)', 'DI', () => this.io('EF', this.ef.proven || !!this.ef.faults.psStuck), '', () => OS.wire.contact(this.io('EF', this.ef.proven || !!this.ef.faults.psStuck))),
        P('SF', 'Supply fan proved (pressure switch)', 'DI', () => this.io('SF', this.sf.proven), '', () => OS.wire.contact(this.io('SF', this.sf.proven))),
        P('GAS', 'Gas valve open', 'DI', () => this.io('GAS', this.gas), '', () => OS.wire.contact(this.io('GAS', this.gas)), { alias: 'KGV|OPEN' }),
        P('CO2', 'Kitchen CO₂', 'AI', () => this.io('CO2', this.co2), 'ppm', () => OS.wire.ma(this.io('CO2', this.co2), 0, 10000)),
        P('EN', 'Kitchen fans enable', 'DO', () => this.en, '', () => OS.wire.relay(this.en)),
      ];
    }
    status() {
      return [
        ['Gas', this.gas ? 'ON' : this.proving > 0 ? 'Proving (' + OS.f0(this.proving) + ' s)' : 'OFF' + (this.trip ? ' — tripped: ' + this.trip : '')],
        ['Extract fan', this.ef.proven ? 'Proved' : this.ef.run ? 'Running, not proved' : 'Off'],
        ['Supply fan', this.sf.proven ? 'Proved' : this.sf.run ? 'Running, not proved' : 'Off'],
        ['CO₂', OS.f0(this.co2) + ' ppm (warning 2,800, gas off 5,000)'],
      ];
    }
    actions() { return [{ label: 'Press the gas reset button', fn: () => this.pressReset(), show: !this.gas }]; }
  }
  OS.Kitchen = Kitchen;

  /* ---------- Fire alarm interface ---------- */
  class Fire extends Equip {
    constructor(B) {
      super(B, 'FIRE', 'Fire alarm interface', 'fire', 'g-fire', 'OS-04');
      Object.assign(this, { active: false, zone: null, silenced: false, gasOK: true, t: 0, count: 0 });
      const fi = this;
      this.gas = new Part(B, 'GSV-01', 'Plant room gas solenoid valve', 'gasvalve', 'b3-energy', 'OS-01', {
        points: () => [P('OPEN', 'Gas valve open', 'DI', () => fi.gas.io('OPEN', !!B.gasOK), '', () => OS.wire.contact(fi.gas.io('OPEN', !!B.gasOK)))],
        status: () => [['Valve', fi.gas.hand.shut ? 'CLOSED by hand' : fi.gasOK ? 'Open' : 'CLOSED — manual reset needed']],
        actions: () => [{ label: 'Reset gas valve', fn: () => { if (fi.active) return 'Not while the fire alarm is active.'; fi.gasOK = true; return 'Gas solenoid reset. Boilers can fire again.'; }, show: !fi.gasOK }],
      });
      this.gas.hands = { shut: { kind: 'shut', label: 'Gas valve' } };
      this.hands = { sens: { kind: 'sens', label: 'Fire relay wire into the BMS', opts: ['open'] } };
    }
    // What the BMS believes. The input is fail-safe: the contact opens on fire, so does a broken wire.
    get bmsFire() { return this.io('FIRE', this.active || this.hand.sens === 'open'); }
    trigger(zone) {
      this.active = true;
      this.zone = zone;
      this.silenced = false;
      this.t = this.sim.t;
      this.count++;
      if (zone === 'B3') this.gasOK = false;
      return 'Fire alarm activated in zone ' + zone + '.';
    }
    silence() { if (!this.active) return 'Nothing to silence.'; this.silenced = true; return 'Sounders silenced. The alarm is still active.'; }
    reset() {
      if (!this.active) return 'Panel is already normal.';
      this.active = false;
      this.zone = null;
      // Floor fire dampers reopen on reset unless one is stuck.
      for (const f of this.B.floors) if (!f.fd.faults.fdStuck) f.fireDamper = true;
      return 'Fire panel reset. Plant should restart by itself — check that it does.';
    }
    alarms() {
      const A = this.sim.alarms, L = this.loc;
      A.set('fire:active', this.bmsFire, { text: this.active ? 'FIRE ALARM — zone ' + this.zone : 'FIRE ALARM (BMS input) — zone not known', pri: 1, loc: L });
      A.set('fire:gas', !this.gas.io('OPEN', !!this.B.gasOK), { text: 'Plant room gas valve closed', pri: 1, loc: 'b3-energy', node: 'OS-01' });
    }
    points() {
      return [
        P('FIRE', 'Fire alarm active', 'DI', () => this.bmsFire, '', () => (this.hand.sens === 'open' ? 'open circuit: wire off' : OS.wire.contact(!this.bmsFire) + ' (fail-safe)')),
        P('ZONE', 'Fire zone', 'MV', () => this.zone || '—', '', OS.wire.net),
      ];
    }
    status() { return [['Panel', this.active ? 'FIRE — zone ' + this.zone : 'Normal'], ['Sounders', this.active ? (this.silenced ? 'Silenced' : 'Sounding') : 'Off'], ['BMS fire input', this.bmsFire ? 'FIRE' : 'Normal']]; }
    actions() { return [{ label: 'Silence', fn: () => this.silence(), show: this.active && !this.silenced }, { label: 'Reset panel', fn: () => this.reset(), show: this.active }]; }
  }
  OS.Fire = Fire;

  /* ---------- Lifts ---------- */
  class Lifts extends Equip {
    constructor(B) {
      super(B, 'LIFTS', 'Lift monitoring', 'lifts', 'rf-lifts', 'OS-03');
      const r = B.sim.rng;
      this.cars = [1, 2, 3, 4, 5, 6].map((i) => ({ id: 'Lift ' + i, pos: 3 + Math.floor(r() * 6), target: 3, wait: r() * 20, fault: false, ess: i === 1 || i === 4 }));
    }
    update(dt) {
      const B = this.B, r = B.sim.rng;
      const occ = B.occFrac(1);
      for (const c of this.cars) {
        const power = c.ess ? B.lv.ok('ess') : B.lv.ok('floors');
        c.state = c.fault ? 'OUT OF SERVICE' : c.off ? 'SWITCHED OFF' : !power ? 'NO POWER' : B.fire.active ? 'FIRE RECALL' : 'IN SERVICE';
        if (c.state === 'OUT OF SERVICE' || c.state === 'NO POWER' || c.state === 'SWITCHED OFF') continue;
        if (c.state === 'FIRE RECALL') c.target = 3;
        else if (Math.abs(c.pos - c.target) < 0.02) {
          c.wait -= dt;
          if (c.wait <= 0) {
            const busy = 0.15 + occ;
            c.target = r() < 0.5 ? 3 : r() < 0.15 ? Math.floor(r() * 3) : 4 + Math.floor(r() * 8);
            c.wait = 8 + r() * (40 / busy);
          }
        }
        c.pos = ramp(c.pos, c.target, dt / 2.5);
      }
    }
    alarms() {
      const A = this.sim.alarms;
      // From each lift's "in service" contact: out of service unless it is meant to be (switched off, no power, fire recall).
      this.cars.forEach((c, i) => A.set('lift:' + c.id, !this.io('L' + (i + 1), c.state === 'IN SERVICE') && (c.state === 'IN SERVICE' || c.state === 'OUT OF SERVICE'), { text: c.id + ' out of service', pri: 3, loc: 'rf-lifts' }));
    }
    points() {
      return this.cars.map((c, i) => P('L' + (i + 1), c.id + ' in service', 'DI', () => this.io('L' + (i + 1), c.state === 'IN SERVICE'), '', () => OS.wire.contact(this.io('L' + (i + 1), c.state === 'IN SERVICE'))));
    }
    status() { return this.cars.map((c) => [c.id, c.state + ' · ' + OS.LEVEL_NAMES[Math.round(c.pos)]]); }
    actions() {
      return this.cars.map((c) => ({ label: (c.off ? 'Return ' : 'Switch off ') + c.id, fn: () => { c.off = !c.off; return c.off ? c.id + ' switched off at its controller.' : c.id + ' back in service.'; } }));
    }
    repair() {
      const bad = this.cars.filter((c) => c.fault);
      if (!bad.length) { this.sim.stats.nff++; return { ok: false, text: 'All lifts were working. The lift engineer was not needed.' }; }
      bad.forEach((c) => (c.fault = false));
      this.sim.stats.repairs++;
      return { ok: true, text: 'The lift engineer fixed ' + bad.map((c) => c.id).join(', ') + '.' };
    }
    findings() { return this.cars.filter((c) => c.fault).map((c) => c.id + ' is stopped with its doors locked — controller shows a safety-circuit fault.'); }
  }
  OS.Lifts = Lifts;
  OS.LEVEL_NAMES = ['B3', 'B2', 'B1', 'G', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8'];

  /* ---------- BMS network ---------- */
  class Net {
    constructor(B) {
      this.B = B;
      this.nodes = [
        Net.N('HEAD', 'BMS head end', 'pc', 'g-head'),
        Net.N('SW-01', 'Network switch', 'switch', 'g-head'),
        Net.N('OS-01', 'Outstation OS-01 · energy centre', 'os', 'b3-energy'),
        Net.N('OS-02', 'Outstation OS-02 · LV & water', 'os', 'b2-lv'),
        Net.N('OS-03', 'Outstation OS-03 · roof plant', 'os', 'rf-ahu'),
        Net.N('OS-04', 'Outstation OS-04 · ground', 'os', 'g-fire'),
        Net.N('RTR-01', 'MS/TP router (riser trunk)', 'router', 'g-head', 0),
      ];
      for (let n = 1; n <= 8; n++) this.nodes.push(Net.N('FC-' + n, `Floor controller L${n}`, 'fc', `L${n}-c`, n, { floor: n }));
      this.backbone = this.nodes.slice();
      this.byId = {};
      for (const nd of this.nodes) this.byId[nd.id] = nd;
      this.trunks = [];
      this.packets = []; // recent polls for the UI to animate
      this.acc = 0;
      this.rr = 0;
      this.pollSeq = 0;
      const net = this;
      // Each backbone device gets a clickable part so people can inspect and fix it.
      for (const nd of this.nodes) {
        nd.eq = new Part(B, 'NET:' + nd.id, nd.name, 'netnode', nd.loc, nd.id, {
          points: () => [
            P('STATUS', 'Comms status', 'MV', () => nd.status.toUpperCase(), '', OS.wire.soft),
            P('POLLS', 'Polls sent', 'AV', () => nd.polls, '', OS.wire.soft),
            P('ERR', 'Failed polls', 'AV', () => nd.errors, '', OS.wire.soft),
          ],
          status: () => nd.id === 'HEAD' ? [
            ['Network cable', net.headUp ? 'Connected' : 'UNPLUGGED'],
            ['Devices it can see', net.nodes.filter((x) => x.id !== 'HEAD' && x.status !== 'offline').length + ' of ' + (net.nodes.length - 1)],
          ] : [
            ['Status', nd.status.toUpperCase()],
            ['Last reply', nd.lastOk ? OS.dur(B.sim.t - nd.lastOk) + ' ago' : 'never'],
            ['Error rate', nd.polls ? OS.f0((100 * nd.errors) / nd.polls) + ' %' : '—'],
            nd.mac != null ? ['MS/TP address', nd.id === 'FC-7' && nd.eq.faults.dupAddr ? '6 (!)' : String(nd.mac)] : null,
            nd.kind === 'fc' ? ['FCUs behind it', B.floor(nd.floor).zones.filter((z) => net.commsOK(z.id)).length + ' of 10 answering'] : null,
          ].filter(Boolean),
          actions: () => [{ label: 'Ping', fn: () => net.ping(nd.id) }, { label: 'Trace route', fn: () => net.trace(nd.id) }],
        });
      }
      for (const nd of this.nodes) {
        nd.path = this.path(nd.id);
        if (nd.kind === 'os' || nd.kind === 'router' || nd.kind === 'switch') nd.eq.hands = { iso: { kind: 'iso', label: nd.kind === 'os' ? 'Outstation power' : 'Power supply' } };
        if (nd.kind === 'os') nd.eq.pwrCtl = nd.id;
        if (nd.id === 'HEAD') nd.eq.hands = { net: { kind: 'opt', label: 'Head end PC network cable', opts: [[null, 'Plugged in'], ['unplug', 'Unplugged']] } };
        if (nd.kind === 'fc') {
          const opts = [[null, 'Plugged in'], ['unplug', 'Riser cable unplugged below this floor']];
          if (nd.id === 'FC-8') opts.push(['noterm', 'End-of-line terminator removed']);
          nd.eq.hands = { net: { kind: 'opt', label: 'Riser trunk connection', opts } };
        }
      }
    }
    static N(id, name, kind, loc, mac, extra) {
      return Object.assign({ id, name, kind, loc, mac, status: 'ok', lstatus: 'ok', lastOk: 0, polls: 0, errors: 0, ema: 0, lema: 0, miss: 0, lmiss: 0 }, extra || {});
    }
    // Each floor panel has two MS/TP trunks, one per wing, daisy-chained through five FCU controllers.
    addFloors(floors) {
      for (const f of floors) {
        for (const [w, list] of [['N', f.north], ['S', f.south]]) {
          const tr = { id: `L${f.n}${w}`, fc: 'FC-' + f.n, floor: f.n, wing: w, ids: list.map((z) => z.id), rr: 0, acc: this.B.sim.rng() * 0.5, q: [] };
          this.trunks.push(tr);
          list.forEach((z, i) => {
            const nd = Net.N(z.id, `FCU controller ${z.id}`, 'fcu', z.loc, z.mac, { trunk: tr, idx: i, eq: z, floor: f.n });
            this.nodes.push(nd);
            this.byId[nd.id] = nd;
          });
        }
      }
      for (const nd of this.nodes) if (nd.kind === 'fcu') nd.path = this.path(nd.id);
    }
    node(id) { return this.byId[id]; }
    // Path from the head end to a node, as a list of node ids.
    path(id) {
      const nd = this.byId[id];
      if (nd && nd.kind === 'fcu') return [...this.path(nd.trunk.fc), ...nd.trunk.ids.slice(0, nd.idx + 1)];
      if (id === 'HEAD') return ['HEAD'];
      if (id === 'SW-01') return ['HEAD', 'SW-01'];
      if (id.startsWith('OS-') || id === 'RTR-01') return ['HEAD', 'SW-01', id];
      const n = +id.split('-')[1];
      const p = ['HEAD', 'SW-01', 'RTR-01'];
      for (let k = 1; k <= n; k++) p.push('FC-' + k);
      return p;
    }
    fcDead(n) { const p = this.B.eq['FCP-' + n]; return !!(p && (p.faults.fcDead || p.iso)); }
    down(nd) { return nd.eq.faults.portDead || nd.eq.faults.osDead || nd.eq.iso; }
    // How far along its path a packet gets before something stops it.
    reach(id) {
      const p = this.byId[id].path;
      for (let i = 1; i < p.length; i++) {
        const nd = this.byId[p[i]];
        if ((nd.kind === 'os' || nd.kind === 'router' || nd.kind === 'switch') && this.down(nd)) return i - 1;
        if (nd.kind === 'fc' && (nd.eq.faults.cut || nd.eq.hand.net === 'unplug')) return i - 1;
        if (nd.kind === 'fcu') {
          if (nd.idx === 0 && this.fcDead(nd.floor)) return i - 1; // no router, no trunk
          if (nd.eq.faults.cableCut || nd.eq.hand.net === 'unplug') return i - 1;
        }
      }
      return p.length - 1;
    }
    // A device that is there but does not answer.
    silent(nd) {
      if (nd.kind === 'fc') return this.fcDead(nd.floor);
      if (nd.kind === 'fcu') { const f = nd.eq.faults, h = nd.eq.hand; return !!(f.ctrlDead || f.polarity || f.baud || nd.eq.iso || h.net === 'swap' || h.net === 'baud'); }
      return false;
    }
    riserQ(id) {
      let k = 1;
      if (this.byId['FC-8'].eq.faults.noTerm || this.byId['FC-8'].eq.hand.net === 'noterm') k *= 0.5;
      if (this.byId['FC-7'].eq.faults.dupAddr && (id === 'FC-6' || id === 'FC-7')) k *= 0.3;
      return k;
    }
    quality(id, local) {
      const nd = this.byId[id];
      let q = 0.999;
      if (nd.kind === 'fc' || nd.kind === 'router') q *= this.riserQ(id);
      if (nd.kind === 'fcu') {
        const tr = nd.trunk, s = tr.state || this.trunkState(tr);
        if (!local) q *= this.riserQ(tr.fc);
        if (s.noTerm) q *= 0.8 - 0.07 * nd.idx;
        if (s.baud >= 0 && s.baud !== nd.idx) q *= 0.75;
        if (s.dup.includes(nd.idx)) q *= 0.3;
      }
      return q;
    }
    // Faults on a floor trunk that affect every device on it.
    trunkState(tr) {
      const zs = tr.ids.map((i) => this.byId[i].eq);
      const last = zs[zs.length - 1];
      const s = { noTerm: !!(last.faults.noTerm || last.hand.net === 'noterm'), baud: zs.findIndex((z) => z.faults.baud || z.hand.net === 'baud'), dup: [] };
      zs.forEach((z, i) => { if (z.faults.macDup) s.dup.push(i, i > 0 ? i - 1 : 1); });
      tr.state = s;
      return s;
    }
    get headUp() { return this.byId.HEAD.eq.hand.net !== 'unplug'; }
    // Can the floor controller talk to this FCU over its own trunk? The head end is not in this loop.
    localReach(nd) {
      if (this.fcDead(nd.floor)) return false;
      for (let k = 0; k <= nd.idx; k++) {
        const z = this.byId[nd.trunk.ids[k]].eq;
        if (z.faults.cableCut || z.hand.net === 'unplug') return false;
      }
      return true;
    }
    poll(nd, bb) {
      const sim = this.B.sim;
      const p = nd.path, head = this.headUp, r = head ? this.reach(nd.id) : 0;
      const ok = head && r === p.length - 1 && !this.silent(nd) && sim.rng() < this.quality(nd.id);
      nd.polls++;
      if (ok) { nd.lastOk = sim.t; nd.miss = 0; } else { nd.errors++; nd.miss++; }
      nd.ema += ((ok ? 0 : 1) - nd.ema) * 0.06;
      if (nd.kind === 'fcu') {
        const lok = this.localReach(nd) && !this.silent(nd) && sim.rng() < this.quality(nd.id, true);
        nd.lmiss = lok ? 0 : nd.lmiss + 1;
        nd.lema = (nd.lema || 0) + ((lok ? 0 : 1) - (nd.lema || 0)) * 0.06;
        nd.lstatus = nd.lmiss >= 10 ? 'offline' : nd.lema > 0.2 ? 'flaky' : 'ok';
      }
      this.packets.push({ n: ++this.pollSeq, to: nd.id, path: p, reach: ok ? p.length - 1 : Math.min(r, p.length - 1), ok, t: sim.t, bb });
      if (this.packets.length > 120) this.packets.splice(0, this.packets.length - 120);
    }
    osPowered(id) { const e = this.byId[id].eq; return !e.faults.osDead && !e.iso; }
    // Seen by the head end (what the operator sees).
    commsOK(id) { const nd = this.byId[id]; return !nd || nd.status !== 'offline'; }
    // An FCU is supervised by its floor controller. It drops to its own defaults only when that link fails.
    localOK(id) { const nd = this.byId[id]; return !nd || nd.kind !== 'fcu' || nd.lmiss < 10; }
    // A floor controller can swap data with the plant outstations (outside temperature, fire signal).
    peerOK(id) { const nd = this.byId[id]; return !nd || (this.reach(id) === nd.path.length - 1 && !this.silent(nd)); }
    update(dt) {
      this.acc += dt;
      // The head end polls the backbone devices in turn, one every 0.5 s.
      const list = this.backbone;
      while (this.acc >= 0.5) {
        this.acc -= 0.5;
        const nd = list[1 + (this.rr++ % (list.length - 1))];
        this.poll(nd, true);
      }
      // Each floor trunk is polled through its router at the same time, one FCU every 0.5 s.
      for (const tr of this.trunks) {
        this.trunkState(tr);
        tr.acc += dt;
        let k = 0;
        while (tr.acc >= 0.5) {
          tr.acc -= 0.5;
          if (k++ < 2) this.poll(this.byId[tr.ids[tr.rr++ % tr.ids.length]], false);
        }
      }
      for (const nd of this.nodes) {
        if (nd.id === 'HEAD') { nd.status = 'ok'; continue; }
        const lost = nd.kind === 'fcu' ? nd.miss >= 10 : nd.miss >= 12;
        nd.status = lost ? 'offline' : nd.ema > 0.2 ? 'flaky' : 'ok';
      }
    }
    short(p) {
      // HEAD → SW-01 → RTR-01 → FC-1 → … → FC-6 → FCU-6-N1 → FCU-6-N2
      const fcs = p.filter((x) => x.startsWith('FC-'));
      if (fcs.length <= 3) return p;
      const i0 = p.indexOf(fcs[0]), i1 = p.indexOf(fcs[fcs.length - 1]);
      return [...p.slice(0, i0 + 1), '…', ...p.slice(i1)];
    }
    ping(id) {
      if (!this.headUp) return 'Ping failed: the head end has no network connection.';
      const nd = this.byId[id], p = nd.path, r = this.reach(id);
      const ok = r === p.length - 1 && !this.silent(nd) && this.B.sim.rng() < this.quality(id);
      return ok ? `Reply from ${id}.` : r < p.length - 1 || this.silent(nd) ? `No reply from ${id}.` : `Reply lost from ${id} (intermittent).`;
    }
    trace(id) {
      if (!this.headUp) return 'Trace failed at the first hop: the head end PC has no network connection.';
      const nd = this.byId[id], p = nd.path, r = this.reach(id);
      if (r === p.length - 1) return this.silent(nd) ? `Packets reach ${id}, but it never answers.` : 'Route OK: ' + this.short(p).join(' → ') + '.';
      return 'Packets get as far as ' + p[r] + ' and stop before ' + p[r + 1] + '.';
    }
    alarms() {
      const A = this.B.sim.alarms;
      for (const nd of this.nodes) {
        if (nd.id === 'HEAD' || nd.id === 'SW-01') continue;
        if (nd.kind === 'fcu') {
          // Only report an FCU if its floor controller is talking; otherwise that alarm covers it.
          const fcUp = this.byId[nd.trunk.fc].status !== 'offline' && !this.fcDead(nd.floor);
          A.set('net:' + nd.id, nd.status === 'offline' && fcUp, { text: `${nd.id} comms lost`, pri: 2, loc: nd.loc });
          A.set('neti:' + nd.id, nd.status === 'flaky' && fcUp, { text: `${nd.id} intermittent comms (${OS.f0(nd.ema * 100)} % errors)`, pri: 3, loc: nd.loc });
          continue;
        }
        const behind = nd.kind === 'fc' ? ' (and the 10 FCUs on its trunks)' : '';
        A.set('net:' + nd.id, nd.status === 'offline', { text: `${nd.id} comms lost${behind}`, pri: nd.kind === 'os' ? 1 : 2, loc: nd.loc });
        A.set('neti:' + nd.id, nd.status === 'flaky', { text: `${nd.id} intermittent comms (${OS.f0(nd.ema * 100)} % errors)`, pri: 3, loc: nd.loc });
      }
    }
  }
  OS.Net = Net;
})(typeof window !== 'undefined' ? window : globalThis);
