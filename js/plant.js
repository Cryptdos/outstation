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
      B.eq[id] = this;
    }
    get sim() { return this.B.sim; }
    o(tag, v) { const x = this.ovr[tag]; return x === undefined || x === null ? v : x; }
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
      for (const k in this.ovr) if (this.ovr[k] !== undefined && this.ovr[k] !== null) out.push(`BMS point ${k} is in override (${fmtOvr(this.ovr[k])}).`);
      return out.length ? out : ['Nothing obviously wrong here.'];
    }
    repair() {
      const keys = Object.keys(this.faults).filter((k) => this.faults[k] && (OS.FAULT_INFO[k] || {}).repairable !== false);
      if (!keys.length) {
        this.sim.stats.nff++;
        return { ok: false, text: 'No fault found. The engineer had a look and left — that callout was wasted.' };
      }
      keys.forEach((k) => { this.faults[k] = false; if (this.onRepair) this.onRepair(k); });
      this.sim.stats.repairs++;
      return { ok: true, text: keys.map((k) => (OS.FAULT_INFO[k] || {}).fix || 'Repaired: ' + k).join(' ') };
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
      this.proven = false;
      this.provT = 0;
      this.runT = 0;
      this.hours = o.hours != null ? o.hours : 1000 + Math.floor(B.sim.rng() * 4000);
      this.service = o.service || 'LTHW';
    }
    get cmdEff() { return !!this.o('EN', this.cmd); }
    get want() { return this.hoa === 'HAND' || (this.hoa === 'AUTO' && this.cmdEff); }
    update(dt, power) {
      const want = this.want;
      if (want && power && !this.trip) {
        if (this.faults.seized) this.trip = true;
        else if (this.faults.overload && this.runT > 90) this.trip = true;
      }
      this.run = want && power && !this.trip;
      this.runT = this.run ? this.runT + dt : 0;
      const sc = this.o('SPD', this.spdCmd);
      const target = this.run ? (this.hoa === 'HAND' ? 100 : this.vsd ? clamp(sc, 0, 100) : 100) : 0;
      this.spd = ramp(this.spd, target, (this.vsd ? 6 : 20) * dt);
      if (this.run) this.hours += dt / 3600;
    }
    get n() { return (this.faults.impeller ? 0.25 : 1) * (this.spd / 100); }
    // Differential pressure switch across the pump, with a short settle time.
    setProven(made, dt) {
      const ok = made && !this.faults.dpsBlocked;
      this.provT = ok ? this.provT + dt : 0;
      this.proven = this.provT > 3;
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
        P('FLT', 'Trip / fault', 'DI', () => this.trip, '', () => OS.wire.contact(this.trip)),
        P('AUTO', 'Panel switch in AUTO', 'DI', () => this.hoa === 'AUTO', '', () => OS.wire.contact(this.hoa === 'AUTO')),
      ];
      if (this.vsd) pts.splice(1, 0, P('SPD', 'Speed demand to VSD', 'AO', () => this.o('SPD', this.spdCmd), '%', () => OS.wire.v010(this.o('SPD', this.spdCmd)), { ovr: 'pct' }));
      return pts;
    }
    status() {
      return [
        ['Panel switch', this.hoa],
        ['Motor', this.trip ? 'TRIPPED' : this.run ? 'Running' : 'Stopped'],
        ['Flow proved (DPS)', this.proven ? 'Yes' : 'No'],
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
          if (p.trip || this.wait[i] > this.prove) this.fail[i] = true;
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
        A.set(p.id + ':hoa', p.hoa !== 'AUTO', { text: `${p.id} panel switch not in AUTO (${p.hoa})`, pri: 3, loc: this.loc });
        A.set(p.id + ':trip', p.trip, { text: `${p.id} tripped`, pri: 2, loc: this.loc });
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
    }
    update(dt, c) {
      const want = this.hoa === 'HAND' || (this.hoa === 'AUTO' && this.o('EN', this.cmd));
      if (want && this.faults.ignition && !this.lockout && c.power) { this.lockout = true; this.reason = 'Ignition failure'; }
      if (this.run && !c.flow) {
        this.noFlowT += dt;
        if (this.noFlowT > 20) { this.lockout = true; this.reason = 'Overheat — no water flow'; }
      } else this.noFlowT = 0;
      this.inhibit = !c.power ? 'No power' : !c.gasOK ? 'Gas valve closed' : !c.pressOK ? 'Low water pressure' : '';
      const was = this.run;
      this.run = want && !this.lockout && !this.inhibit;
      if (this.run && !was) this.starts++;
      const sp = this.hoa === 'HAND' ? 80 : this.o('SP', this.sp);
      // Burners cannot turn down below about 20 %, so at low load the boiler cycles on its own stat.
      if (this.run && c.T > sp + 2.5) this.atTemp = true;
      if (!this.run || c.T < sp - 2.5) this.atTemp = false;
      let target = this.run && !this.atTemp ? Math.max(20, this.pi.update(sp, c.T, dt, true)) : this.pi.reset(0);
      if (c.T > 86) target = 0; // high limit stat
      this.fire = this.run && !this.atTemp ? ramp(this.fire, target, 4 * dt) : 0;
      this.Q = this.run ? (Math.max(this.fire, 0) / 100) * this.cap : 0;
      if (this.run) this.hours += dt / 3600;
    }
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
        P('RUN', 'Burner running', 'DI', () => this.run && this.fire > 0, '', () => OS.wire.contact(this.run)),
        P('LOCK', 'Lockout', 'DI', () => this.lockout, '', () => OS.wire.contact(this.lockout)),
        P('FIRE', 'Firing rate', 'AI', () => this.fire, '%', OS.wire.modbus),
      ];
    }
    status() {
      return [
        ['Panel switch', this.hoa],
        ['State', this.lockout ? 'LOCKOUT — ' + this.reason : this.inhibit ? 'Held off — ' + this.inhibit : this.run ? (this.atTemp ? 'At temperature — burner off' : 'Firing') : 'Off'],
        ['Firing rate', OS.f0(this.fire) + ' %'],
        ['Output', OS.f0(this.Q) + ' kW of ' + this.cap],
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
    }
    update(dt, Tavg, mainsWater) {
      const leak = (this.faults.leakSmall ? 0.0006 : 0) + (this.faults.leakBig ? 0.005 : 0);
      const canPump = !this.faults.puPump && this.tank > 4;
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
    get common() { return this.faults.puPump || this.tank < 5 || this.P < 1.0 || this.P > 2.9; }
    points() {
      return [
        P('PRESS', 'System pressure', 'AI', () => this.P, 'bar', () => OS.wire.ma(this.P, 0, 6)),
        P('PUMP', 'Make-up pump running', 'DI', () => this.pump, '', () => OS.wire.contact(this.pump)),
        P('ALM', 'Common alarm', 'DI', () => this.common, '', () => OS.wire.contact(this.common)),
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
      Object.assign(this, { cool: !!cool, kw: 0, kwh: 0, flow: 0, tf: 0, tr: 0, pulse: -99 });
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
      if (Math.floor(this.kwh) > before) this.pulse = this.sim.t;
    }
    points() {
      return [
        P('KW', this.cool ? 'Cooling power' : 'Heat power', 'AI', () => this.kw, 'kW', OS.wire.mbus),
        P('KWH', 'Energy total', 'AI', () => this.kwh, 'kWh', () => OS.wire.pulse(Math.floor(this.kwh), 'pulses (1/kWh)')),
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
        points: () => [P('DP', 'Index circuit differential pressure', 'AI', () => self.dpMeas, 'kPa', () => (self.dpt.faults.dptFail ? '0.00 mA (wire break)' : OS.wire.ma(self.dpMeas, 0, 100)))],
        status: () => [['Reading', OS.f1(self.dpMeas) + ' kPa'], ['Actual', OS.f1(self.dp) + ' kPa'], ['Range', '0–100 kPa = 4–20 mA']],
      });
      this.tft = new Part(B, 'TT-LTHW', 'LTHW flow temperature sensor', 'sensor', L, N, {
        points: () => [P('TF', 'LTHW flow temperature', 'AI', () => self.T, '°C', () => OS.wire.ntc(self.T))],
        status: () => [['Reading', OS.f1(self.T) + ' °C']],
      });
      Object.assign(this, { T: 32, Tr: 30, dp: 0, dpMeas: 0, q: 0, alpha: 0, load: 0, loadShown: 0, sp: 60, dpSp: 60, enable: false });
      Object.assign(this, { lead: 0, lagT: 0, lagOn: false, frost: false, demand: false, runOn: 0, lowT: 0, primaryFlow: false });
      this.pi = new OS.PI(0.25, 30, 30, 100);
      this.pi.reset(30);
    }
    get comp() { return clamp(map(this.B.oatSensor, -3, 18, 80, 50), 45, 80); }
    control(dt) {
      const B = this.B, oat = B.oatSensor;
      // Start on a real call for heat, then run on for 15 minutes after the last one,
      // so the plant does not cycle every time a valve closes.
      // Summer lockout: no heating above 18 °C outside.
      if (oat < 18 && B.heatDemand(this.demand)) { this.demand = true; this.runOn = 900; }
      else if (this.runOn > 0) this.runOn -= dt;
      else this.demand = false;
      this.frost = oat < 3;
      this.enable = !!this.o('EN', this.demand || this.frost);
      this.sp = this.o('SP', this.demand ? this.comp : 40);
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
      const struggling = lead.cmd && (!lead.run || lead.fire > 92) && this.T < this.sp - 4;
      if (struggling) this.lagT += dt;
      else if (this.T > this.sp + 1 || (lead.run && lead.fire < 45)) this.lagT -= 2 * dt;
      this.lagT = clamp(this.lagT, 0, 360);
      if (this.lagT >= 300) this.lagOn = true;
      else if (this.lagT <= 0) this.lagOn = false;
      lag.cmd = this.enable && primaryProven && this.lagOn;
      const c = { T: this.T, flow: this.primaryFlow, pressOK: this.pu.P > 0.8, gasOK: B.fire.gasOK, power: pw };
      this.b1.sp = this.b2.sp = Math.min(85, this.sp + 3);
      this.b1.update(dt, c);
      this.b2.update(dt, c);
      this.ds2.update(dt, this.enable, pw);
      this.p2a.spdCmd = this.p2b.spdCmd = this.pi.out;
      this.p2a.update(dt, pw);
      this.p2b.update(dt, pw);
    }
    hydraulics(dt) {
      const S = this.B.lthwConductance() + 0.02; // bypass keeps a minimum flow path
      const na = this.p2a.run ? this.p2a.n : 0, nb = this.p2b.run ? this.p2b.n : 0;
      const n = Math.max(na, nb);
      this.dp = n > 0 ? (160 * n * n) / (1 + 1.8 * S * S) : 0;
      this.q = S * Math.sqrt(this.dp);
      const head = (x) => 160 * x * x - 0.8 * this.q * this.q;
      this.p2a.setProven(na > 0 && head(na) > 15, dt);
      this.p2b.setProven(nb > 0 && head(nb) > 15, dt);
      // Transmitter output is lightly damped (about 3 s), like a real one.
      this.dpMeas = this.dpt.faults.dptFail ? -25 : approach(this.dpMeas, this.dp + (this.sim.rng() - 0.5) * 0.6, dt, 3);
      const run = this.p2a.run || this.p2b.run;
      if (run) this.pi.update(this.o('DPSP', this.dpSp), Math.max(0, this.dpMeas), dt, true);
      else this.pi.reset(30);
      this.alpha = clamp(Math.sqrt(this.dp / 60), 0, 1.15);
    }
    thermal(dt) {
      const Qb = this.b1.Q + this.b2.Q;
      const loss = 0.12 * (this.T - 16);
      this.T += ((Qb - this.load - loss) * dt) / 12000;
      this.T = Math.max(this.T, 8);
      this.Tr = this.q > 0.05 ? this.T - this.load / (4.18 * this.q) : this.T - 1.5;
      this.Tr = clamp(this.Tr, Math.min(this.T, 10), this.T);
      this.hm.update(dt, this.q, this.T, this.Tr);
      this.pu.update(dt, (this.T + this.Tr) / 2, this.B.water.mainsOK);
      this.loadShown = this.load;
      this.load = 0;
      // Persistent low-temperature alarm.
      this.lowT = this.enable && this.demand && this.T < this.sp - 12 ? this.lowT + dt : 0;
    }
    alarms() {
      const A = this.sim.alarms, L = this.loc;
      this.ds1.alarms();
      this.ds2.alarms();
      for (const b of [this.b1, this.b2]) {
        A.set(b.id + ':lock', b.lockout, { text: `${b.id} lockout — ${b.reason || 'fault'}`, pri: 2, loc: L });
        A.set(b.id + ':hoa', b.hoa !== 'AUTO', { text: `${b.id} switch not in AUTO (${b.hoa})`, pri: 3, loc: L });
      }
      A.set('lthw:low', this.lowT > 900, { text: 'LTHW flow temperature low', pri: 2, loc: L });
      A.set('lthw:noheat', this.enable && this.demand && !this.b1.run && !this.b2.run && this.sim.t > this.sim.t0 + 600, { text: 'No boilers running with heat demand', pri: 1, loc: L });
      A.set('pu:low', this.pu.P < 1.0, { text: `LTHW system pressure low (${OS.f2(this.pu.P)} bar)`, pri: 1, loc: L });
      A.set('pu:high', this.pu.P > 2.9, { text: 'LTHW system pressure high', pri: 2, loc: L });
      A.set('pu:cyc', this.pu.cycling, { text: 'Pressurisation unit cycling — possible leak', pri: 3, loc: L });
      A.set('pu:flt', this.pu.faults.puPump, { text: 'Pressurisation unit fault', pri: 2, loc: L });
      A.set('dpt:flt', this.dpt.faults.dptFail, { text: 'Index DP sensor out of range', pri: 2, loc: L });
    }
    points() {
      return [
        P('EN', 'Heating plant enable', 'BV', () => this.enable, '', OS.wire.soft, { ovr: 'bool' }),
        P('OAT', 'Outside air (for compensation)', 'AI', () => this.B.oatSensor, '°C', OS.wire.net),
        P('SP', 'Flow temperature setpoint', 'AV', () => this.sp, '°C', OS.wire.soft, { ovr: 'num', min: 30, max: 85 }),
        P('TF', 'LTHW flow temperature', 'AI', () => this.T, '°C', () => OS.wire.ntc(this.T)),
        P('TR', 'LTHW return temperature', 'AI', () => this.Tr, '°C', () => OS.wire.ntc(this.Tr)),
        P('DPSP', 'Index DP setpoint', 'AV', () => this.o('DPSP', this.dpSp), 'kPa', OS.wire.soft, { ovr: 'num', min: 10, max: 100 }),
        P('DP', 'Index DP', 'AI', () => this.dpMeas, 'kPa', () => OS.wire.ma(this.dpMeas, 0, 100)),
        P('SPD', 'Secondary pump speed (PI out)', 'AO', () => this.pi.out, '%', () => OS.wire.v010(this.pi.out)),
        P('LAG', 'Lag boiler called', 'BV', () => this.lagOn, '', OS.wire.soft),
      ];
    }
    status() {
      return [
        ['Plant enabled', this.enable ? (this.demand ? 'Yes — heat demand' : 'Yes — frost protection') : 'No'],
        ['Compensated setpoint', OS.f1(this.sp) + ' °C at ' + OS.f1(this.B.oatSensor) + ' °C outside'],
        ['Flow / return', OS.f1(this.T) + ' / ' + OS.f1(this.Tr) + ' °C'],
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
    }
    update(dt, c) {
      const want = this.hoa === 'HAND' || (this.hoa === 'AUTO' && this.o('EN', this.cmd));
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
        P('RUN', 'Compressor running', 'DI', () => this.run && this.load > 0, '', () => OS.wire.contact(this.run)),
        P('FLT', 'Fault / lockout', 'DI', () => this.lockout, '', () => OS.wire.contact(this.lockout)),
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
      if (lead.cmd && (lead.load > 90 || !lead.run) && this.T > 10) this.lagT += dt;
      else if (this.T < 8 || (lead.run && lead.load < 40)) this.lagT -= 2 * dt;
      this.lagT = clamp(this.lagT, 0, 720);
      if (this.lagT >= 600) this.lagOn = true; else if (this.lagT <= 0) this.lagOn = false;
      lag.cmd = this.enable && proven && this.lagOn;
      const c = { T: this.T, flow, power: pw };
      this.c1.update(dt, c);
      this.c2.update(dt, c);
    }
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
        A.set(c.id + ':lock', c.lockout, { text: `${c.id} lockout — ${c.reason}`, pri: 2, loc: L });
        A.set(c.id + ':hoa', c.hoa !== 'AUTO', { text: `${c.id} switch not in AUTO`, pri: 3, loc: L });
      }
      A.set('chw:high', this.enable && this.T > 12 && this.onT > 2400, { text: 'Chilled water temperature high', pri: 2, loc: L });
    }
    points() {
      return [
        P('EN', 'Cooling plant enable', 'BV', () => this.enable, '', OS.wire.soft, { ovr: 'bool' }),
        P('TF', 'CHW flow temperature', 'AI', () => this.T, '°C', () => OS.wire.ntc(this.T)),
        P('TR', 'CHW return temperature', 'AI', () => this.Tr, '°C', () => OS.wire.ntc(this.Tr)),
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
        cmd: { dmp: false, sf: false, ef: false, sfSpd: 0, efSpd: 0, hv: 0, cv: 0 }, Qh: 0, Qc: 0, kwe: 0, starts: 0,
      });
      this.seq = new OS.PI(1.1, 75, 0, 100);
      this.dsp = new OS.PI(0.09, 25, 30, 100);
      this.dsp.reset(40);
      // Parts people can click on.
      const pt = (id, name, type, def) => new Part(B, id, name, type, L, N, def);
      this.pDmp = pt('AHU-01.DMP', 'Fresh air & exhaust dampers', 'damper', {
        points: () => [
          P('DMP', 'Damper open command', 'DO', () => a.cmd.dmp, '', () => OS.wire.relay(a.cmd.dmp)),
          P('DMP-ES', 'Damper open end switch', 'DI', () => a.dmp > 0.95, '', () => OS.wire.contact(a.dmp > 0.95)),
        ],
        status: () => [['Position', OS.f0(a.dmp * 100) + ' % open'], ['Stroke time', '30 s, spring return closed']],
      });
      this.pPF = pt('AHU-01.PF', 'Panel filter (G4)', 'filter', {
        init: (p) => (p.dirt = 0.25),
        points: () => [P('PF-DPS', 'Panel filter dirty (DPS 150 Pa)', 'DI', () => a.dpPanel > 150, '', () => OS.wire.contact(a.dpPanel > 150))],
        status: (p) => [['Pressure drop (gauge)', OS.f0(a.dpPanel) + ' Pa'], ['Switch setting', '150 Pa'], ['Loading', OS.f0(p.dirt * 100) + ' %']],
        findings: (p) => (p.dirt > 1.4 ? ['The panel filter is grey and clogged.'] : []),
        repair: (p) => filterRepair(p, 1.2),
      });
      this.pBF = pt('AHU-01.BF', 'Bag filter (F7)', 'filter', {
        init: (p) => (p.dirt = 0.3),
        points: () => [P('BF-DPS', 'Bag filter dirty (DPS 250 Pa)', 'DI', () => a.dpBag > 250, '', () => OS.wire.contact(a.dpBag > 250))],
        status: (p) => [['Pressure drop (gauge)', OS.f0(a.dpBag) + ' Pa'], ['Switch setting', '250 Pa'], ['Loading', OS.f0(p.dirt * 100) + ' %']],
        findings: (p) => (p.dirt > 1.0 ? ['The bag filters are loaded with dirt.'] : []),
        repair: (p) => filterRepair(p, 0.9),
      });
      this.pHC = pt('AHU-01.HC', 'LTHW heating coil & valve', 'coil-h', {
        points: () => [
          P('HTG', 'Heating valve', 'AO', () => a.cmd.hv, '%', () => OS.wire.v010(a.cmd.hv), { ovr: 'pct', owner: a, otag: 'HTG' }),
          P('HTG-FB', 'Valve position feedback', 'AI', () => a.hvFbV * 10, '%', () => a.hvFbV.toFixed(2) + ' V'),
        ],
        status: () => [['Command', OS.f0(a.cmd.hv) + ' %'], ['Valve actual', OS.f0(a.hv) + ' %'], ['Heat output', OS.f0(a.Qh) + ' kW'], ['Air off coil', OS.f1(a.Thc) + ' °C']],
      });
      this.pCC = pt('AHU-01.CC', 'CHW cooling coil & valve', 'coil-c', {
        points: () => [
          P('CLG', 'Cooling valve', 'AO', () => a.cmd.cv, '%', () => OS.wire.v010(a.cmd.cv), { ovr: 'pct', owner: a, otag: 'CLG' }),
          P('CLG-FB', 'Valve position feedback', 'AI', () => a.cv, '%', () => (a.cv / 10).toFixed(2) + ' V'),
        ],
        status: () => [['Command', OS.f0(a.cmd.cv) + ' %'], ['Valve actual', OS.f0(a.cv) + ' %'], ['Cooling output', OS.f0(a.Qc) + ' kW'], ['Cooling allowed', a.coolOK ? 'Yes' : 'No — outside air below 12 °C']],
      });
      this.pFS = pt('AHU-01.FS', 'Frost thermostat', 'froststat', {
        points: () => [
          P('FROST', 'Frost stat tripped', 'DI', () => a.frostTrip, '', () => OS.wire.contact(a.frostTrip)),
          P('FROST-T', 'Air off heating coil', 'AI', () => a.Thc, '°C', () => OS.wire.ntc(a.Thc)),
        ],
        status: () => [['Setting', (a.pFS.faults.frostHigh ? 8 : a.frostSet) + ' °C'], ['Air off coil', OS.f1(a.Thc) + ' °C'], ['State', a.frostTrip ? 'TRIPPED (latched)' : 'Healthy']],
        actions: () => [{ label: 'Reset frost stat', fn: () => a.resetFrost(), show: a.frostTrip }],
      });
      this.pSF = pt('AHU-01.SF', 'Supply fan & VSD', 'fan', {
        points: () => [
          P('SF-EN', 'Supply fan enable', 'DO', () => a.cmd.sf, '', () => OS.wire.relay(a.cmd.sf)),
          P('SF-SPD', 'Supply fan speed', 'AO', () => a.cmd.sfSpd, '%', () => OS.wire.v010(a.cmd.sfSpd), { ovr: 'pct', owner: a, otag: 'SFSPD' }),
          P('SF-DPS', 'Supply fan air flow (DPS)', 'DI', () => a.sfProven, '', () => OS.wire.contact(a.sfProven)),
        ],
        status: () => [['Motor speed', OS.f0(a.sf) + ' %'], ['Pressure across fan', OS.f0(a.fanDP) + ' Pa'], ['Air flow', OS.f2(a.Q) + ' m³/s'], ['Air flow proved', a.sfProven ? 'Yes' : 'No']],
      });
      this.pEF = pt('AHU-01.EF', 'Extract fan & VSD', 'fan', {
        points: () => [
          P('EF-EN', 'Extract fan enable', 'DO', () => a.cmd.ef, '', () => OS.wire.relay(a.cmd.ef)),
          P('EF-SPD', 'Extract fan speed', 'AO', () => a.cmd.efSpd, '%', () => OS.wire.v010(a.cmd.efSpd)),
          P('EF-DPS', 'Extract fan air flow (DPS)', 'DI', () => a.efProven, '', () => OS.wire.contact(a.efProven)),
        ],
        status: () => [['Motor speed', OS.f0(a.ef) + ' %'], ['Air flow proved', a.efProven ? 'Yes' : 'No']],
      });
      this.pSAT = pt('AHU-01.SAT', 'Supply air temperature sensor', 'sensor', {
        points: () => [
          P('SAT', 'Supply air temperature', 'AI', () => a.satMeas, '°C', () => OS.wire.ntc(a.satMeas)),
          P('SAT-SP', 'Supply air setpoint', 'AV', () => a.o('SATSP', a.satSp), '°C', OS.wire.soft, { ovr: 'num', min: 12, max: 28, owner: a, otag: 'SATSP' }),
        ],
        status: () => [['Reading', OS.f1(a.satMeas) + ' °C'], ['Setpoint', OS.f1(a.o('SATSP', a.satSp)) + ' °C']],
      });
      this.pDSP = pt('AHU-01.DSP', 'Duct static pressure sensor', 'dpt', {
        points: () => [
          P('DSP', 'Supply duct static pressure', 'AI', () => a.P, 'Pa', () => OS.wire.ma(a.P, 0, 500)),
          P('DSP-SP', 'Static pressure setpoint', 'AV', () => a.o('DSPSP', a.dspSp), 'Pa', OS.wire.soft, { ovr: 'num', min: 100, max: 450, owner: a, otag: 'DSPSP' }),
        ],
        status: () => [['Reading', OS.f0(a.P) + ' Pa'], ['Setpoint', a.o('DSPSP', a.dspSp) + ' Pa'], ['Range', '0–500 Pa = 4–20 mA']],
      });
      this.pOAT = pt('OAT-01', 'Outside air temperature sensor', 'sensor', {
        points: () => [P('OAT', 'Outside air temperature', 'AI', () => B.oatSensor, '°C', () => OS.wire.ntc(B.oatSensor))],
        status: () => [['Reading', OS.f1(B.oatSensor) + ' °C'], ['Mounted', 'North wall, shaded']],
      });
    }
    get satMeas() { return this.Tsa + (this.pSAT.faults.drift ? 4 : 0); }
    // An actuator switched to 2–10 V also sends 2–10 V feedback, which a 0–10 V input reads 20 % high at the bottom.
    get hvFbV() { return this.pHC.faults.v2to10 ? 2 + (8 * this.hv) / 100 : this.hv / 10; }
    get coolOK() { return this.B.oatSensor > 12; }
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
      let want = this.hoa === 'HAND' || (this.hoa === 'AUTO' && !!this.o('EN', sched));
      this.inhibit = this.frostTrip ? 'Frost stat tripped' : fire ? 'Fire alarm' : !power ? 'No power' : this.fault ? this.fault : this.hoa === 'OFF' ? 'Panel switch OFF' : '';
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
          else if (this.dmp > 0.95) this.mode = 'START_EF';
          else if (this.stepT > 60) { this.fault = 'Dampers failed to open'; this.mode = 'OFF'; }
          break;
        case 'START_EF':
          if (!want) this.mode = 'OFF';
          else if (this.stepT > 10) this.mode = 'START_SF';
          break;
        case 'START_SF':
          if (!want) this.mode = 'OFF';
          else if (this.sfProven && this.stepT > 5) this.mode = 'RUN';
          else if (this.stepT > 30) { this.fault = 'Supply fan failed to prove air flow'; this.mode = 'OFF'; }
          break;
        case 'RUN':
          if (!want) this.mode = 'OFF';
          else {
            this.lossT = this.sfProven ? 0 : this.lossT + dt;
            if (this.lossT > 10) { this.fault = 'Supply air flow lost'; this.mode = 'OFF'; }
          }
          break;
      }
      if (this.mode !== prev) {
        this.stepT = 0;
        if (this.mode === 'RUN') {
          this.starts++;
          // Bumpless hand-over from the preheat/start valve position.
          this.seq.preload(55 + 0.45 * this.cmd.hv, this.o('SATSP', this.satSp), this.satMeas);
          this.dsp.reset(Math.max(40, this.cmd.sfSpd));
        }
      } else this.stepT += dt;
      const air = ['START_EF', 'START_SF', 'RUN'].includes(this.mode);
      const hand = this.hoa === 'HAND' && !this.inhibit;
      this.cmd.dmp = ['DAMPERS', 'START_EF', 'START_SF', 'RUN'].includes(this.mode) || hand;
      this.cmd.ef = air || hand;
      this.cmd.sf = this.mode === 'START_SF' || this.mode === 'RUN' || hand;
      let sfSpd = 0;
      if (this.mode === 'RUN') sfSpd = this.dsp.update(this.o('DSPSP', this.dspSp), this.P, dt, true);
      else if (this.mode === 'START_SF') sfSpd = 40;
      if (hand) sfSpd = 80;
      this.cmd.sfSpd = this.o('SFSPD', sfSpd);
      this.cmd.efSpd = this.cmd.sfSpd * 0.9;
      let hv = 0, cv = 0;
      if (this.mode === 'RUN') {
        const sp = this.o('SATSP', this.satSp);
        this.seq.min = this.coolOK ? 0 : 45; // cooling locked out in cold weather
        const u = this.seq.update(sp, this.satMeas, dt, true);
        this.seqOut = u;
        hv = map(u, 55, 100, 0, 100);
        cv = this.coolOK ? map(u, 45, 0, 0, 100) : 0;
      } else {
        this.seqOut = null;
        this.seq.reset(60);
        if (this.mode === 'PREHEAT' || ((this.mode === 'DAMPERS' || this.mode === 'START_EF' || this.mode === 'START_SF') && oat < 5)) hv = 100;
        else if (oat < 3) hv = 30; // frost protection, plant off
      }
      if (this.frostTrip) hv = 100; // hard-wired: valve drives open on frost trip
      this.cmd.hv = this.frostTrip ? 100 : this.o('HTG', hv);
      this.cmd.cv = this.o('CLG', cv);
      if (this.frostTrip || fire || !power) { this.cmd.sf = false; this.cmd.ef = false; this.cmd.dmp = false; }
    }
    physics(dt) {
      const B = this.B, oat = B.oat;
      const power = B.lv.ok('ahu') && B.net.osPowered('OS-03');
      // Dampers: 30 s stroke, spring return.
      const dTarget = this.cmd.dmp && power && !this.pDmp.faults.dmpStuck ? 1 : 0;
      this.dmp = ramp(this.dmp, dTarget, dt / 30);
      // Fans ramp on their VSDs.
      const sfT = this.cmd.sf && power ? this.cmd.sfSpd : 0;
      const efT = this.cmd.ef && power ? this.cmd.efSpd : 0;
      this.sf = ramp(this.sf, sfT, 6 * dt);
      this.ef = ramp(this.ef, efT, 6 * dt);
      // Valves: 0-10 V actuators, 60 s full stroke.
      let hvIn = this.cmd.hv;
      if (this.pHC.faults.v2to10) hvIn = map(hvIn, 20, 100, 0, 100);
      if (this.pHC.faults.hvSeized) hvIn = this.hv;
      this.hv = ramp(this.hv, power ? hvIn : this.hv, (100 / 35) * dt);
      this.cv = ramp(this.cv, power ? this.cmd.cv : this.cv, (100 / 35) * dt);
      // Air side: square-law system against the fan.
      const S = B.floors.reduce((s, f) => s + f.damperC(), 0) + 0.006;
      const rDmp = 5 / Math.pow(Math.max(0.03, this.dmp), 2) - 5;
      const kf = 3.75 * (1 + this.pPF.dirt) + 7.5 * (1 + this.pBF.dirt);
      const n = this.pSF.faults.belt ? 0 : this.sf / 100;
      this.P = n > 0 ? (900 * n * n) / (1 + (9.1 + kf + rDmp) * S * S) : 0;
      this.Q = S * Math.sqrt(this.P);
      this.fanDP = n > 0 ? Math.max(0, 900 * n * n - 10 * this.Q * this.Q) : 0;
      this.efDP = this.ef > 0 && !this.pEF.faults.belt ? 600 * Math.pow(this.ef / 100, 2) : 0;
      this.sfProvT = this.fanDP > 50 ? this.sfProvT + dt : 0;
      this.efProvT = this.efDP > 50 ? this.efProvT + dt : 0;
      this.sfProven = this.sfProvT > 2;
      this.efProven = this.efProvT > 2;
      this.dpPanel = 3.75 * (1 + this.pPF.dirt) * this.Q * this.Q;
      this.dpBag = 7.5 * (1 + this.pBF.dirt) * this.Q * this.Q;
      if (this.Q > 0.5) {
        this.pPF.dirt += this.Q * dt * 1.6e-7;
        this.pBF.dirt += this.Q * dt * 0.9e-7;
      }
      // Temperatures.
      const lt = B.lthw, aH = Math.min(1, lt.alpha), Tw = lt.T;
      const Tenc = oat + 2;
      if (this.Q > 0.3) {
        // Equal-percentage valve + coil gives a roughly linear heat output against valve position.
        const eps = 0.85 * Math.pow(this.hv / 100, 0.85) * Math.pow(Math.min(1.3, 4 / this.Q), 0.25) * aH;
        const tH = oat + Math.max(0, Tw - oat) * eps;
        this.Thc = approach(this.Thc, tH, dt, 25);
        const aC = B.chw.alpha;
        const epsC = 0.8 * Math.pow(this.cv / 100, 0.85) * aC;
        const tC = this.Thc - Math.max(0, this.Thc - B.chw.T) * epsC;
        this.Tcc = approach(this.Tcc, tC, dt, 30);
        this.Tsa = approach(this.Tsa, this.Tcc + 1.2 * Math.pow(this.sf / 100, 2), dt, 12);
        // Water-side loads from the steady-state coil duty.
        this.Qh = 1.206 * this.Q * Math.max(0, Tw - oat) * eps;
        this.Qc = 1.206 * this.Q * Math.max(0, this.Thc - B.chw.T) * epsC;
      } else {
        const tH = Tenc + Math.max(0, Tw - Tenc) * 0.5 * (this.hv / 100) * aH;
        this.Thc = approach(this.Thc, tH, dt, 400);
        this.Tcc = approach(this.Tcc, this.Thc, dt, 400);
        this.Tsa = approach(this.Tsa, this.Tcc, dt, 300);
        this.Qh = 4 * (this.hv / 100) * aH * Math.max(0, (Tw - Tenc) / 50);
        this.Qc = 0;
      }
      lt.load += this.Qh;
      B.chw.load += this.Qc;
      this.kwe = 11 * Math.pow(this.sf / 100, 3) + 7.5 * Math.pow(this.ef / 100, 3);
      let sum = 0, k = 0;
      for (const f of B.floors) for (const z of f.zones) { sum += z.T; k++; }
      this.Teat = sum / k;
    }
    alarms() {
      const A = this.sim.alarms, L = this.loc;
      A.set('ahu:frost', this.frostTrip, { text: 'AHU-01 frost stat tripped', pri: 1, loc: L });
      A.set('ahu:fault', !!this.fault, { text: 'AHU-01 shut down — ' + this.fault, pri: 2, loc: L });
      A.set('ahu:pf', this.dpPanel > 150, { text: 'AHU-01 panel filter dirty', pri: 3, loc: L });
      A.set('ahu:bf', this.dpBag > 250, { text: 'AHU-01 bag filter dirty', pri: 3, loc: L });
      A.set('ahu:hoa', this.hoa !== 'AUTO', { text: `AHU-01 panel switch not in AUTO (${this.hoa})`, pri: 3, loc: L });
      A.set('ahu:sat', this.running && this.stepT > 1200 && Math.abs(this.satMeas - this.o('SATSP', this.satSp)) > 3, { text: 'AHU-01 supply air temperature deviation', pri: 3, loc: L });
      A.set('ahu:ef', this.running && this.stepT > 30 && !this.efProven, { text: 'AHU-01 extract fan air flow fail', pri: 2, loc: L });
    }
    points() {
      return [
        P('EN', 'AHU time schedule / enable', 'BV', () => !!this.o('EN', this.B.inSched('ahu')), '', OS.wire.soft, { ovr: 'bool' }),
        P('MODE', 'Start sequence step', 'MV', () => this.modeText, '', OS.wire.soft),
        P('SAT', 'Supply air temperature', 'AI', () => this.satMeas, '°C', () => OS.wire.ntc(this.satMeas)),
        P('SATSP', 'Supply air setpoint', 'AV', () => this.o('SATSP', this.satSp), '°C', OS.wire.soft, { ovr: 'num', min: 12, max: 28 }),
        P('SEQ', 'Sequence PI output', 'AV', () => (this.seqOut == null ? NaN : this.seqOut), '%', OS.wire.soft),
        P('HTG', 'Heating valve', 'AO', () => this.cmd.hv, '%', () => OS.wire.v010(this.cmd.hv), { ovr: 'pct' }),
        P('CLG', 'Cooling valve', 'AO', () => this.cmd.cv, '%', () => OS.wire.v010(this.cmd.cv), { ovr: 'pct' }),
        P('DSP', 'Duct static pressure', 'AI', () => this.P, 'Pa', () => OS.wire.ma(this.P, 0, 500)),
        P('SFSPD', 'Supply fan speed', 'AO', () => this.cmd.sfSpd, '%', () => OS.wire.v010(this.cmd.sfSpd), { ovr: 'pct' }),
        P('FROST', 'Frost stat', 'DI', () => this.frostTrip, '', () => OS.wire.contact(this.frostTrip)),
        P('EAT', 'Extract air temperature', 'AI', () => this.Teat, '°C', () => OS.wire.ntc(this.Teat)),
      ];
    }
    get modeText() {
      return { OFF: this.inhibit ? 'Off — ' + this.inhibit : 'Off', PREHEAT: 'Preheating coil', DAMPERS: 'Opening dampers', START_EF: 'Starting extract fan', START_SF: 'Proving supply fan', RUN: 'Running' }[this.mode];
    }
    status() {
      return [
        ['Panel switch', this.hoa],
        ['Sequence', this.modeText],
        ['Supply air', OS.f1(this.satMeas) + ' °C (sp ' + OS.f1(this.o('SATSP', this.satSp)) + ')'],
        ['Air flow', OS.f2(this.Q) + ' m³/s'],
        ['Duct static', OS.f0(this.P) + ' Pa (sp ' + this.o('DSPSP', this.dspSp) + ')'],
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
  class Zone extends Equip {
    constructor(B, floor, z, people) {
      super(B, `FCU-${floor.n}-${z}`, `FCU ${floor.n}-${z}`, 'fcu', `L${floor.n}-${z[0] === 'N' ? 'n' : 's'}`, floor.node);
      Object.assign(this, { f: floor, z, orient: z[0] === 'N' ? 'N' : z === 'SE' ? 'SE' : 'SW', peak: people });
      Object.assign(this, { T: 19, Ts: 18.6, co2: 460, people: 0, sp: 21, adj: 0, occ: false, fan: 0, fanAct: 0, hvCmd: 0, cvCmd: 0, hv: 0, cv: 0, window: false });
      Object.assign(this, { unoccHeat: false, Qh: 0, Qc: 0, light: 0, pir: false, mode: 'Off', comms: true, lastSp: 21, lastOcc: false });
      this.hp = new OS.PI(25, 600, 0, 100);
      this.cp = new OS.PI(25, 600, 0, 100, true);
      this.fanKw = 0;
    }
    get label() { return `L${this.f.n} ${this.z}`; }
    get Tmeas() {
      if (this.faults.sensorOpen) return -40;
      if (this.faults.sensorShort) return 150;
      return this.T + (this.faults.sensorDrift ? 3.5 : 0);
    }
    control(dt, comms) {
      const B = this.B;
      this.comms = comms;
      // With comms, the controller follows the head end. Without, it falls back to its local defaults.
      if (comms) { this.lastOcc = this.f.occupiedNow(); this.lastSp = B.fcuSp; }
      const occ = comms ? this.lastOcc : true;
      const fireStop = B.fire.active && comms;
      this.occ = occ;
      this.sp = this.o('SP', (comms ? this.lastSp : 21) + this.adj);
      let hv = 0, cv = 0, fan = 0;
      const t = this.Tmeas;
      const off = this.window || fireStop || !B.lv.ok('floors') || this.faults.ctrlDead;
      if (off) {
        this.mode = this.window ? 'Off — window open' : fireStop ? 'Off — fire alarm' : this.faults.ctrlDead ? 'Controller dead' : 'Off — no power';
        this.hp.reset(); this.cp.reset();
      } else if (occ) {
        let h = this.hp.update(this.sp - 0.5, t, dt, true);
        let c = this.cp.update(this.sp + 0.5, t, dt, true);
        if (t < this.sp) { this.cp.reset(); c = 0; }
        if (t > this.sp) { this.hp.reset(); h = 0; }
        hv = h; cv = c;
        const d = Math.max(h, c);
        if (this.fan === 0) this.fan = 1;
        if (this.fan === 1 && d > 40) this.fan = 2;
        else if (this.fan === 2 && d > 75) this.fan = 3;
        else if (this.fan === 3 && d < 60) this.fan = 2;
        else if (this.fan === 2 && d < 28) this.fan = 1;
        fan = this.fan;
        this.mode = h > 0 ? 'Heating' : c > 0 ? 'Cooling' : 'Deadband';
      } else {
        if (t < 13.5) this.unoccHeat = true;
        if (t > 15.5) this.unoccHeat = false;
        hv = this.unoccHeat ? 100 : 0;
        fan = this.unoccHeat ? 2 : 0;
        this.mode = this.unoccHeat ? 'Night set-back heating' : 'Unoccupied';
        this.hp.reset(); this.cp.reset();
      }
      if (!occ || off) this.fan = fan;
      this.hvCmd = this.o('HTG', hv);
      this.cvCmd = this.o('CLG', cv);
      this.fanCmd = this.o('FAN', fan);
    }
    physics(dt) {
      const B = this.B, sim = B.sim, oat = B.oat;
      const pow = B.lv.ok('floors');
      let hvT = this.hvCmd, cvT = this.cvCmd;
      if (this.faults.hvStuck) hvT = 0;
      if (this.faults.cvPassing) cvT = Math.max(cvT, 35);
      this.hv = ramp(this.hv, pow ? hvT : this.hv, (100 / 90) * dt);
      this.cv = ramp(this.cv, pow ? cvT : this.cv, (100 / 90) * dt);
      this.fanAct = this.faults.fanFail || !pow ? 0 : this.fanCmd;
      const ff = [0.12, 0.55, 0.8, 1][this.fanAct | 0];
      this.people = this.f.vacant ? 0 : this.peak * B.occFrac(this.f.n);
      const lt = B.lthw, ch = B.chw;
      this.Qh = (this.hv / 100) * 0.28 * Math.max(0, lt.T - this.T) * ff * Math.min(1, lt.alpha);
      this.Qc = (this.cv / 100) * 0.7 * Math.max(0, this.T - ch.T) * ff * Math.min(1, ch.alpha);
      lt.load += this.Qh;
      ch.load += this.Qc;
      // Fresh air from the AHU arrives at supply temperature.
      const q = B.ahu.Q > 0 ? (B.ahu.Q * this.f.damperC()) / (B.floors.reduce((s, f) => s + f.damperC(), 0) + 0.006) / 4 : 0;
      this.q = q;
      const Hv = 1.206 * q;
      const sun = sim.sun(this.orient);
      const solar = (this.orient === 'N' ? 2.0 : 7.5) * sun;
      const lightKw = 2.0 * this.light;
      const equip = this.f.vacant ? 0.3 : 0.5 + 1.6 * B.occFrac(this.f.n);
      const gains = this.people * 0.09 + equip + lightKw + solar * 0.7;
      const Hao = (this.orient === 'N' ? 0.22 : 0.18) * (this.window ? 6 : 1);
      this.T += (dt * (this.Qh - this.Qc + Hv * (B.ahu.Tsa - this.T) + gains + 0.8 * (this.Ts - this.T) + Hao * (oat - this.T))) / 1500;
      this.Ts += (dt * (0.8 * (this.T - this.Ts) + 0.12 * (oat - this.Ts) + solar * 0.3)) / 40000;
      const qv = q + 0.02 + (this.window ? 0.12 : 0);
      this.co2 += (dt * (5 * this.people - qv * (this.co2 - 420))) / 675;
      this.fanKw = [0, 0.12, 0.22, 0.35][this.fanAct | 0];
      this.equipKw = equip;
      this.lightKw = lightKw;
    }
    points() {
      return [
        P('RT', 'Room temperature', 'AI', () => this.Tmeas, '°C', () => OS.wire.ntc(this.Tmeas)),
        P('SP', 'Active setpoint', 'AV', () => this.sp, '°C', OS.wire.soft, { ovr: 'num', min: 16, max: 28 }),
        P('ADJ', 'Tenant setpoint knob', 'AI', () => this.adj, 'K', () => (5 + (this.adj / 3) * 5).toFixed(2) + ' kΩ (pot)'),
        P('OCC', 'Occupied mode', 'BV', () => this.occ, '', () => (this.comms ? OS.wire.net() : 'local default (no comms)')),
        P('HTG', 'Heating valve', 'AO', () => this.hvCmd, '%', () => OS.wire.v010(this.hvCmd), { ovr: 'pct' }),
        P('CLG', 'Cooling valve', 'AO', () => this.cvCmd, '%', () => OS.wire.v010(this.cvCmd), { ovr: 'pct' }),
        P('FAN', 'Fan speed', 'MV', () => ['Off', 'Low', 'Med', 'High'][this.fanCmd | 0], '', () => 'relay ' + (this.fanCmd | 0) + ' of 3', { ovr: 'fan' }),
        P('WIN', 'Window contact', 'DI', () => this.window, '', () => OS.wire.contact(!this.window)),
        P('CO2', 'CO₂', 'AI', () => this.co2, 'ppm', () => OS.wire.v010((this.co2 / 2000) * 100)),
      ];
    }
    status() {
      return [
        ['Mode', this.mode],
        ['Room', OS.f1(this.T) + ' °C (sensor ' + OS.f1(this.Tmeas) + ')'],
        ['Setpoint', OS.f1(this.sp) + ' °C' + (this.adj ? ` (knob ${this.adj > 0 ? '+' : ''}${this.adj})` : '')],
        ['Valves actual', 'heat ' + OS.f0(this.hv) + ' % · cool ' + OS.f0(this.cv) + ' %'],
        ['People', OS.f0(this.people)],
        ['Comms', this.comms ? 'OK' : 'LOST — running on local defaults'],
      ];
    }
    actions() {
      return [
        { label: this.window ? 'Close window' : 'Open window', fn: () => { this.window = !this.window; return this.window ? 'Window opened.' : 'Window closed.'; } },
        { label: 'Knob −1 K', fn: () => { this.adj = Math.max(-3, this.adj - 1); return 'Setpoint knob ' + this.adj + ' K'; } },
        { label: 'Knob +1 K', fn: () => { this.adj = Math.min(3, this.adj + 1); return 'Setpoint knob +' + this.adj + ' K'; } },
      ];
    }
    findings() {
      const f = [];
      if (this.window) f.push('A window is wide open in this zone.');
      if (Math.abs(this.adj) >= 2) f.push(`Someone has turned the setpoint knob to ${this.adj > 0 ? '+' : ''}${this.adj} K.`);
      if (!this.comms) f.push('Controller comms LED is off — it is not talking to the BMS.');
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
      const r = B.sim.rng;
      this.zones = ['NW', 'NE', 'SW', 'SE'].map((z) => new Zone(B, this, z, Math.round(14 + r() * 6)));
      this.damper = 1;
      this.fireDamper = true; // open
      this.optStart = false;
      const f = this;
      const L = `L${n}-c`, N = this.node;
      this.kw = 0;
      this.kwh = 0;
      this.today = 0;
      this.heatKwh = 0;
      this.coolKwh = 0;
      this.lightMode = 'AUTO';
      this.leakWet = false;
      this.valveOpen = 1;
      this.valveCmdClosed = false;
      this.leakFlow = 0;
      this.ltg = new Part(B, 'LTG-' + n, `Level ${n} lighting controller`, 'lighting', L, N, {
        points: () => [
          P('MODE', 'Lighting mode', 'MV', () => f.lightMode, '', OS.wire.net),
          P('ON', 'Lights on (any zone)', 'BV', () => f.zones.some((z) => z.light > 0), '', OS.wire.net),
          P('KW', 'Lighting load', 'AI', () => f.zones.reduce((s, z) => s + z.lightKw, 0), 'kW', OS.wire.net),
        ],
        status: () => [['Mode', f.lightMode], ['Schedule', B.inSched('lights') ? 'On' : 'Off'], ['Zones lit', f.zones.filter((z) => z.light > 0).length + ' of 4']],
        actions: () => [
          { label: 'Mode AUTO', fn: () => { f.lightMode = 'AUTO'; return 'Lighting back on automatic (schedule + PIR).'; } },
          { label: 'Override ON', fn: () => { f.lightMode = 'ON'; return 'Lights forced on.'; } },
          { label: 'Override OFF', fn: () => { f.lightMode = 'OFF'; return 'Lights forced off.'; } },
        ],
        findings: () => (f.lightMode !== 'AUTO' ? [`Lighting controller is in manual override (${f.lightMode}).`] : []),
      });
      this.leak = new Part(B, 'LEAK-' + n, `Level ${n} WC leak detection`, 'leak', L, N, {
        points: () => [P('LEAK', 'Leak detected', 'DI', () => f.leakWet, '', () => OS.wire.contact(f.leakWet))],
        status: () => [['Cable', f.leakWet ? 'WET' : 'Dry'], ['Water running to leak', OS.f0(f.leakFlow) + ' L/min']],
        actions: () => [{ label: 'Dry cable & reset', fn: () => { if (f.leak.faults.leak) return 'Still wet — the leak is still running.'; f.leakWet = false; return 'Cable dried and leak panel reset.'; }, show: f.leakWet }],
      });
      this.wv = new Part(B, 'WV-' + n, `Level ${n} water isolation valve`, 'isovalve', L, N, {
        points: () => [
          P('CLOSE', 'Close command', 'DO', () => f.valveCmdClosed, '', () => OS.wire.relay(f.valveCmdClosed), { ovr: 'bool' }),
          P('OPEN-ES', 'Valve open end switch', 'DI', () => f.valveOpen > 0.95, '', () => OS.wire.contact(f.valveOpen > 0.95)),
        ],
        status: () => [['Position', f.valveOpen > 0.95 ? 'Open' : f.valveOpen < 0.05 ? 'Closed' : 'Moving'], ['Auto-isolate on leak', B.autoIsolate ? 'Enabled' : 'Disabled']],
        actions: () => [
          { label: 'Close by hand', fn: () => { f.wv.manualClosed = true; return 'Valve closed with the hand lever.'; }, show: !f.wv.manualClosed },
          { label: 'Open by hand', fn: () => { f.wv.manualClosed = false; return 'Valve lever back to open.'; }, show: !!f.wv.manualClosed },
          { label: 'Release BMS close', fn: () => { if (f.leakWet) return 'The leak alarm is still active, so the BMS keeps the valve shut.'; f.valveCmdClosed = false; return 'BMS close command released. The valve will reopen if nothing else holds it.'; }, show: f.valveCmdClosed },
        ],
      });
      this.fd = new Part(B, 'FD-' + n, `Level ${n} supply damper / fire damper`, 'firedamper', L, N, {
        points: () => [
          P('OPEN', 'Damper open', 'DI', () => f.damper > 0.95, '', () => OS.wire.contact(f.damper > 0.95)),
        ],
        status: () => [['Position', OS.f0(f.damper * 100) + ' %'], ['Fire damper', f.fireDamper ? 'Open' : 'CLOSED']],
        actions: () => [{ label: 'Reset fire damper', fn: () => { if (B.fire.active) return 'Cannot reset during a fire alarm.'; if (f.fd.faults.fdStuck) return 'The reset motor runs but the damper blade will not move.'; f.fireDamper = true; return 'Fire damper reset and open.'; }, show: !f.fireDamper }],
      });
      this.em = new Part(B, 'EM-' + n, `Level ${n} electricity sub-meter`, 'elecmeter', L, N, {
        points: () => [
          P('KW', 'Power', 'AI', () => f.kw, 'kW', OS.wire.modbus),
          P('KWH', 'Energy', 'AI', () => f.kwh, 'kWh', OS.wire.modbus),
        ],
        status: () => [['Power', OS.f1(f.kw) + ' kW'], ['Today', OS.f0(f.today) + ' kWh']],
      });
      this.hmf = new Part(B, 'HMF-' + n, `Level ${n} tenant heat meter`, 'heatmeter', L, N, {
        points: () => [
          P('HKWH', 'Heating energy', 'AI', () => f.heatKwh, 'kWh', OS.wire.mbus),
          P('CKWH', 'Cooling energy', 'AI', () => f.coolKwh, 'kWh', OS.wire.mbus),
        ],
        status: () => [['Heating', OS.f0(f.heatKwh) + ' kWh'], ['Cooling', OS.f0(f.coolKwh) + ' kWh']],
      });
    }
    get label() { return 'Level ' + this.n; }
    occupiedNow() {
      const B = this.B;
      if (this.vacant) return false;
      return B.inSched('fcu') || this.optStart;
    }
    damperC() { return 0.0316 * this.damper; }
    avgT() { return this.zones.reduce((s, z) => s + z.T, 0) / 4; }
    control(dt) {
      const B = this.B;
      const comms = B.net.commsOK(this.node);
      // Optimum start: bring the floor on early if it is cold, so it is warm for 07:00.
      const s = B.sim, on = B.sched.fcu.on;
      if (B.sched.opt && comms && s.weekday && s.hour < on && s.hour > on - 3 && !this.vacant) {
        const need = (B.fcuSp - this.avgT()) / 2.2; // hours to warm at ~2.2 K/h
        this.optStart = s.hour >= on - Math.max(0, need);
      } else if (!(s.hour < on)) this.optStart = false;
      this.zones.forEach((z) => z.control(dt, comms));
      // Floor supply damper: open while the floor is occupied and the AHU runs.
      if (B.fire.active) this.fireDamper = false;
      const want = this.fireDamper && (this.occupiedNow() || !comms) && B.ahu.cmd.sf;
      this.damper = ramp(this.damper, want ? 1 : 0.1, dt / 20);
      // Lighting.
      const sch = B.inSched('lights');
      const day = B.sim.daylight();
      for (const z of this.zones) {
        const pir = z.people > 0.5 || this.ltg.faults.pirStuck || (B.sim.hour >= 18 && B.sim.hour < 20 && B.sim.weekday && !this.vacant && z.z === 'NE');
        z.pir = pir;
        let on = false;
        if (this.lightMode === 'ON' || this.ltg.faults.ovrStuck) on = true;
        else if (this.lightMode === 'AUTO') on = sch && pir;
        if (!B.lv.ok('floors')) on = false;
        const dim = z.orient === 'N' ? 0.25 : 0.55;
        z.light = on ? clamp(1 - dim * day, 0.35, 1) : 0;
      }
      // Leak detection and auto-isolation.
      if (this.leak.faults.leak) this.leakWet = true;
      if (this.leakWet && B.autoIsolate && comms) this.valveCmdClosed = true;
      const closeV = (this.valveCmdClosed && !this.wv.faults.manual) || this.wv.manualClosed;
      this.valveOpen = ramp(this.valveOpen, closeV ? 0 : 1, dt / 15);
      this.wvT = this.valveCmdClosed && this.valveOpen > 0.5 ? (this.wvT || 0) + dt : 0;
      this.leakFlow = this.leak.faults.leak && B.water.boosterOK ? 28 * this.valveOpen : 0;
    }
    physics(dt) {
      this.zones.forEach((z) => z.physics(dt));
      const light = this.zones.reduce((s, z) => s + z.lightKw, 0);
      const eq = this.zones.reduce((s, z) => s + z.equipKw, 0);
      const fans = this.zones.reduce((s, z) => s + z.fanKw, 0);
      this.kw = this.B.lv.ok('floors') ? light + eq + fans + 0.4 : 0.15;
      this.kwh += (this.kw * dt) / 3600;
      this.today += (this.kw * dt) / 3600;
      this.heatKwh += (this.zones.reduce((s, z) => s + z.Qh, 0) * dt) / 3600;
      this.coolKwh += (this.zones.reduce((s, z) => s + z.Qc, 0) * dt) / 3600;
    }
    alarms() {
      const A = this.B.sim.alarms, L = `L${this.n}-c`;
      A.set('leak:' + this.n, this.leakWet, { text: `Level ${this.n} WC leak detected`, pri: 1, loc: L });
      A.set('fd:' + this.n, !this.fireDamper && !this.B.fire.active, { text: `Level ${this.n} fire damper closed`, pri: 2, loc: L });
      A.set('wv:' + this.n, this.valveCmdClosed && this.valveOpen > 0.5 && this.wvT > 40, { text: `Level ${this.n} water valve failed to close`, pri: 1, loc: L });
      for (const z of this.zones) {
        const zl = z.loc;
        A.set(z.id + ':rt', z.Tmeas < -30 || z.Tmeas > 60, { text: `${z.id} room sensor out of range`, pri: 2, loc: zl });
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
          P('RUN', 'Generator running', 'DI', () => lv.gen === 'RUNNING' || lv.gen === 'COOLDOWN', '', () => OS.wire.contact(lv.gen === 'RUNNING')),
          P('FLT', 'Generator fault', 'DI', () => lv.gen === 'FAULT', '', () => OS.wire.contact(lv.gen === 'FAULT')),
          P('FUEL', 'Fuel level', 'AI', () => lv.fuel, '%', () => OS.wire.ma(lv.fuel, 0, 100)),
        ],
        status: () => [['State', lv.gen], ['Fuel', OS.f0(lv.fuel) + ' %'], ['Load', OS.f0(lv.genKw) + ' kW']],
        actions: () => [{ label: 'Reset generator', fn: () => { if (lv.gen !== 'FAULT') return 'No fault to reset.'; lv.gen = 'STANDBY'; lv.genT = 0; return lv.genEq.faults.noStart ? 'Reset — but the battery is still flat.' : 'Generator reset to standby.'; }, show: lv.gen === 'FAULT' }],
      });
    }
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
      this.mains = !this.faults.mainsFail;
      if (!was && this.mains) this.restoreT = 0;
      else this.restoreT = Math.min(this.restoreT + dt, 9999);
      this.genT += dt;
      switch (this.gen) {
        case 'STANDBY': if (!this.mains) { this.gen = 'STARTING'; this.genT = 0; } break;
        case 'STARTING':
          if (this.mains) this.gen = 'STANDBY';
          else if (this.genEq.faults.noStart && this.genT > 30) this.gen = 'FAULT';
          else if (!this.genEq.faults.noStart && this.genT > 12) { this.gen = 'RUNNING'; this.genT = 0; }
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
      A.set('lv:mains', !this.mains, { text: 'Mains supply failed', pri: 1, loc: L });
      A.set('lv:gen', this.gen === 'RUNNING', { text: 'Standby generator running', pri: 2, loc: L });
      A.set('lv:genflt', this.gen === 'FAULT', { text: 'Generator failed to start', pri: 1, loc: L });
      A.set('lv:fuel', this.fuel < 25, { text: 'Generator fuel low', pri: 2, loc: L });
    }
    points() {
      return [
        P('MAINS', 'Mains healthy', 'DI', () => this.mains, '', () => OS.wire.contact(this.mains)),
        P('KW', 'Incomer power', 'AI', () => this.kw, 'kW', OS.wire.modbus),
        P('KWH', 'Incomer energy', 'AI', () => this.kwh, 'kWh', OS.wire.modbus),
        P('GEN', 'Generator running', 'DI', () => this.gen === 'RUNNING', '', () => OS.wire.contact(this.gen === 'RUNNING')),
      ];
    }
    status() {
      return [['Mains', this.mains ? 'Healthy' : 'FAILED'], ['Generator', this.gen], ['Incomer', OS.f0(this.kw) + ' kW'], ['Today', OS.f0(this.today) + ' kWh']];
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
          P('LVL', 'Tank level', 'AI', () => w.level, '%', () => OS.wire.ma(w.level, 0, 100)),
          P('HI', 'High level float', 'DI', () => w.level > 99, '', () => OS.wire.contact(w.level > 99)),
          P('LO', 'Low level float', 'DI', () => w.level < 15, '', () => OS.wire.contact(w.level < 15)),
        ],
        status: () => [['Level', OS.f0(w.level) + ' %'], ['Stored', OS.f1(w.V / 1000) + ' m³ of 20'], ['Float valve', w.tank.faults.floatStuck ? 'Stuck open' : 'Normal']],
      });
      this.meterEq = new Part(B, 'WM-01', 'Incoming water meter', 'watermeter', L, N, {
        points: () => [
          P('PULSE', 'Meter pulses (10 L each)', 'DI', () => Math.floor(w.total / 10), '', () => OS.wire.pulse(Math.floor(w.total / 10), 'pulses')),
          P('FLOW', 'Flow (calculated)', 'AV', () => w.flow, 'L/min', OS.wire.soft),
          P('NIGHT', 'Out-of-hours flow alarm', 'BV', () => w.nightT > 1800, '', OS.wire.soft),
        ],
        status: () => [['Flow', OS.f1(w.flow) + ' L/min'], ['Today', OS.f1(w.today / 1000) + ' m³'], ['Register', OS.f0(w.total / 1000) + ' m³']],
      });
    }
    get level() { return (100 * this.V) / this.cap; }
    update(dt) {
      const B = this.B;
      this.mainsOK = !this.faults.mainsOff;
      const people = B.floors.reduce((s, f) => s + f.zones.reduce((a, z) => a + z.people, 0), 0);
      const leak = B.floors.reduce((s, f) => s + f.leakFlow, 0);
      const pw = B.lv.ok('ess');
      // Booster set: duty pump keeps the risers at pressure while there is water to pump.
      const dry = this.V < 0.07 * this.cap;
      this.bp1.cmd = !dry;
      this.bp2.cmd = !dry && (this.bp1.trip || this.bp1.hoa !== 'AUTO');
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
      this.V += ((refill - this.draw) * dt) / 60;
      this.overflow = this.V > this.cap;
      if (this.overflow) this.V = this.cap;
      this.flow = refill;
      const before = Math.floor(this.total / 10);
      this.total += (refill * dt) / 60;
      this.today += (refill * dt) / 60;
      if (Math.floor(this.total / 10) > before) this.pulse = B.sim.t;
      const h = B.sim.hour;
      this.nightT = h >= 1 && h < 5 && this.flow > 8 ? this.nightT + dt : h >= 1 && h < 5 ? Math.max(0, this.nightT - dt) : this.nightT > 1800 ? this.nightT : 0;
      if (h >= 7) this.nightT = 0;
      this.V = Math.max(0, this.V);
    }
    alarms() {
      const A = this.sim.alarms, L = this.loc;
      A.set('wtr:lo', this.level < 15, { text: 'Cold water tank low level', pri: 1, loc: L });
      A.set('wtr:hi', this.level > 99, { text: 'Cold water tank high level / overflow', pri: 2, loc: L });
      A.set('wtr:night', this.nightT > 1800, { text: 'Out-of-hours water use — possible leak', pri: 2, loc: L });
      A.set('wtr:boost', !this.boosterOK, { text: 'Booster set not running — no water pressure', pri: 1, loc: L });
      A.set('wtr:mains', !this.mainsOK, { text: 'Incoming mains water off', pri: 2, loc: L });
      for (const p of [this.bp1, this.bp2]) A.set(p.id + ':trip', p.trip, { text: `${p.id} tripped`, pri: 2, loc: L });
    }
    points() {
      return [
        P('PRESS', 'Booster set pressure', 'AI', () => this.press, 'bar', () => OS.wire.ma(this.press, 0, 10)),
        P('LVL', 'Tank level', 'AI', () => this.level, '%', () => OS.wire.ma(this.level, 0, 100)),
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
          P('HI', 'High level float (independent)', 'DI', () => s.level > 90, '', () => OS.wire.contact(s.level > 90)),
        ],
        status: () => [['Reading', OS.f0(s.meas) + ' %'], ['Actual (dipstick)', OS.f0(s.level) + ' %'], ['Duty start / stop', '60 % / 20 %'], ['Assist start', '80 %']],
      });
      this.on = [false, false];
    }
    get meas() { return this.sensor.faults.stuckLow ? 15 : this.level; }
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
      if (pumps[d].trip && this.on[d]) this.on[sb] = true;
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
      A.set('sump:hi', this.level > 90, { text: 'Sump high level', pri: 1, loc: L });
      A.set('sump:flood', this.level >= 99.5, { text: 'Sump overflowing — plant room flooding', pri: 1, loc: L });
      for (const p of [this.pa, this.pb]) {
        A.set(p.id + ':trip', p.trip, { text: `${p.id} tripped`, pri: 2, loc: L });
        A.set(p.id + ':hoa', p.hoa !== 'AUTO', { text: `${p.id} switch not in AUTO`, pri: 3, loc: L });
      }
    }
    points() { return [P('LVL', 'Sump level', 'AI', () => this.meas, '%', () => OS.wire.ma(this.meas, 0, 100))]; }
    status() { return [['Level', OS.f0(this.level) + ' %'], ['Inflow', OS.f0(this.inflow) + ' L/min'], ['Duty pump', this.duty ? 'SP-2' : 'SP-1']]; }
    actions() { return [{ label: 'Swap duty pump', fn: () => { this.duty = 1 - this.duty; return 'Duty is now ' + (this.duty ? 'SP-2' : 'SP-1') + '.'; } }]; }
  }
  OS.Sump = Sump;

  /* ---------- Fire alarm interface ---------- */
  class Fire extends Equip {
    constructor(B) {
      super(B, 'FIRE', 'Fire alarm interface', 'fire', 'g-fire', 'OS-04');
      Object.assign(this, { active: false, zone: null, silenced: false, gasOK: true, t: 0, count: 0 });
      const fi = this;
      this.gas = new Part(B, 'GSV-01', 'Plant room gas solenoid valve', 'gasvalve', 'b3-energy', 'OS-01', {
        points: () => [P('OPEN', 'Gas valve open', 'DI', () => fi.gasOK, '', () => OS.wire.contact(fi.gasOK))],
        status: () => [['Valve', fi.gasOK ? 'Open' : 'CLOSED — manual reset needed']],
        actions: () => [{ label: 'Reset gas valve', fn: () => { if (fi.active) return 'Not while the fire alarm is active.'; fi.gasOK = true; return 'Gas solenoid reset. Boilers can fire again.'; }, show: !fi.gasOK }],
      });
    }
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
      A.set('fire:active', this.active, { text: 'FIRE ALARM — zone ' + this.zone, pri: 1, loc: L });
      A.set('fire:gas', !this.gasOK, { text: 'Plant room gas valve closed', pri: 1, loc: 'b3-energy' });
    }
    points() {
      return [
        P('FIRE', 'Fire alarm active', 'DI', () => this.active, '', () => OS.wire.contact(!this.active) + ' (fail-safe)'),
        P('ZONE', 'Fire zone', 'MV', () => this.zone || '—', '', OS.wire.net),
      ];
    }
    status() { return [['Panel', this.active ? 'FIRE — zone ' + this.zone : 'Normal'], ['Sounders', this.active ? (this.silenced ? 'Silenced' : 'Sounding') : 'Off']]; }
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
        c.state = c.fault ? 'OUT OF SERVICE' : !power ? 'NO POWER' : B.fire.active ? 'FIRE RECALL' : 'IN SERVICE';
        if (c.state === 'OUT OF SERVICE' || c.state === 'NO POWER') continue;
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
      for (const c of this.cars) A.set('lift:' + c.id, c.fault, { text: c.id + ' out of service', pri: 3, loc: 'rf-lifts' });
    }
    points() {
      return this.cars.map((c, i) => P('L' + (i + 1), c.id + ' in service', 'DI', () => c.state === 'IN SERVICE', '', () => OS.wire.contact(c.state === 'IN SERVICE')));
    }
    status() { return this.cars.map((c) => [c.id, c.state + ' · ' + OS.LEVEL_NAMES[Math.round(c.pos)]]); }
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
      const N = (id, name, kind, loc, mac) => ({ id, name, kind, loc, mac, status: 'ok', lastOk: 0, polls: 0, errors: 0, ema: 0 });
      this.nodes = [
        N('HEAD', 'BMS head end', 'pc', 'g-head'),
        N('SW-01', 'Network switch', 'switch', 'g-head'),
        N('OS-01', 'Outstation OS-01 · energy centre', 'os', 'b3-energy'),
        N('OS-02', 'Outstation OS-02 · LV & water', 'os', 'b2-lv'),
        N('OS-03', 'Outstation OS-03 · roof plant', 'os', 'rf-ahu'),
        N('OS-04', 'Outstation OS-04 · ground', 'os', 'g-fire'),
        N('RTR-01', 'MS/TP router (riser trunk)', 'router', 'g-head', 0),
      ];
      for (let n = 1; n <= 8; n++) this.nodes.push(N('FC-' + n, `Floor controller L${n}`, 'fc', `L${n}-c`, n));
      this.byId = {};
      for (const nd of this.nodes) this.byId[nd.id] = nd;
      this.packets = []; // recent polls for the UI to animate
      this.acc = 0;
      this.rr = 0;
      this.pollSeq = 0;
      const net = this;
      // Each node gets a clickable part so people can inspect and fix it.
      for (const nd of this.nodes) {
        nd.eq = new Part(B, 'NET:' + nd.id, nd.name, 'netnode', nd.loc, nd.id, {
          points: () => [
            P('STATUS', 'Comms status', 'MV', () => nd.status.toUpperCase(), '', OS.wire.soft),
            P('POLLS', 'Polls sent', 'AV', () => nd.polls, '', OS.wire.soft),
            P('ERR', 'Failed polls', 'AV', () => nd.errors, '', OS.wire.soft),
          ],
          status: () => [
            ['Status', nd.status.toUpperCase()],
            ['Last reply', nd.lastOk ? OS.dur(B.sim.t - nd.lastOk) + ' ago' : 'never'],
            ['Error rate', nd.polls ? OS.f0((100 * nd.errors) / nd.polls) + ' %' : '—'],
            nd.mac != null ? ['MS/TP address', nd.id === 'FC-7' && nd.eq.faults.dupAddr ? '6 (!)' : String(nd.mac)] : null,
          ].filter(Boolean),
          actions: () => [{ label: 'Ping', fn: () => net.ping(nd.id) }, { label: 'Trace route', fn: () => net.trace(nd.id) }],
        });
      }
    }
    node(id) { return this.byId[id]; }
    // Path from the head end to a node, as a list of node ids.
    path(id) {
      if (id === 'HEAD') return ['HEAD'];
      if (id === 'SW-01') return ['HEAD', 'SW-01'];
      if (id.startsWith('OS-') || id === 'RTR-01') return ['HEAD', 'SW-01', id];
      const n = +id.split('-')[1];
      const p = ['HEAD', 'SW-01', 'RTR-01'];
      for (let k = 1; k <= n; k++) p.push('FC-' + k);
      return p;
    }
    // How far along its path a packet gets before something stops it.
    reach(id) {
      const p = this.path(id);
      for (let i = 1; i < p.length; i++) {
        const nd = this.byId[p[i]];
        if (nd.kind === 'os' && (nd.eq.faults.portDead || nd.eq.faults.osDead)) return i - 1;
        if (nd.kind === 'fc' && nd.eq.faults.cut) return i - 1;
      }
      return p.length - 1;
    }
    quality(id) {
      const nd = this.byId[id];
      let q = 0.999;
      if (nd.kind === 'fc' || nd.kind === 'router') {
        if (this.byId['FC-8'].eq.faults.noTerm) q *= 0.5;
        if (this.byId['FC-7'].eq.faults.dupAddr && (id === 'FC-6' || id === 'FC-7')) q *= 0.3;
      }
      return q;
    }
    osPowered(id) { return !this.byId[id].eq.faults.osDead; }
    commsOK(id) { const nd = this.byId[id]; return nd.status !== 'offline'; }
    update(dt) {
      const sim = this.B.sim;
      this.acc += dt;
      // Poll one node every 0.5 s, round robin (head end scanning its devices).
      while (this.acc >= 0.5) {
        this.acc -= 0.5;
        const list = this.nodes.filter((n) => n.id !== 'HEAD');
        const nd = list[this.rr++ % list.length];
        const p = this.path(nd.id);
        const r = this.reach(nd.id);
        const ok = r === p.length - 1 && sim.rng() < this.quality(nd.id);
        nd.polls++;
        if (ok) nd.lastOk = sim.t; else nd.errors++;
        nd.ema += ((ok ? 0 : 1) - nd.ema) * 0.06;
        this.packets.push({ n: ++this.pollSeq, to: nd.id, path: p, reach: ok ? p.length - 1 : Math.min(r, p.length - 1), ok, t: sim.t });
        if (this.packets.length > 60) this.packets.splice(0, this.packets.length - 60);
      }
      const head = this.byId.HEAD;
      head.lastOk = sim.t;
      for (const nd of this.nodes) {
        if (nd.id === 'HEAD') { nd.status = 'ok'; continue; }
        const since = sim.t - nd.lastOk;
        nd.status = since > 90 ? 'offline' : nd.ema > 0.2 ? 'flaky' : 'ok';
      }
    }
    ping(id) {
      const p = this.path(id), r = this.reach(id);
      const ok = r === p.length - 1 && this.B.sim.rng() < this.quality(id);
      return ok ? `Reply from ${id}.` : r < p.length - 1 ? `No reply from ${id}.` : `Reply lost from ${id} (intermittent).`;
    }
    trace(id) {
      const p = this.path(id), r = this.reach(id);
      if (r === p.length - 1) return 'Route OK: ' + p.join(' → ') + '.';
      return 'Packets get as far as ' + p[r] + ' and stop before ' + p[r + 1] + '.';
    }
    alarms() {
      const A = this.B.sim.alarms;
      for (const nd of this.nodes) {
        if (nd.id === 'HEAD' || nd.id === 'SW-01') continue;
        A.set('net:' + nd.id, nd.status === 'offline', { text: `${nd.id} comms lost`, pri: nd.kind === 'os' ? 1 : 2, loc: nd.loc });
        A.set('neti:' + nd.id, nd.status === 'flaky', { text: `${nd.id} intermittent comms (${OS.f0(nd.ema * 100)} % errors)`, pri: 3, loc: nd.loc });
      }
    }
  }
  OS.Net = Net;
})(typeof window !== 'undefined' ? window : globalThis);
