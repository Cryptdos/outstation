/* Outstation — the building: layout, schedules, step order, metering, tickets, trends. No DOM. */
(function (G) {
  const OS = G.OS;
  const { clamp } = OS;

  // Made-up tenants. Level 7 is empty and to let.
  const TENANTS = { 1: 'Lumen & Co', 2: 'Pinecone Studio', 3: 'Arden Mutual', 4: 'Kite Analytics', 5: 'Moorland Architects', 6: 'Fernway Clinic', 7: 'To let', 8: 'Harbourline Capital' };

  // The cutaway, top to bottom. Each cell is a room in the side-on view.
  const LAYOUT = [
    {
      lv: 'RF', name: 'Roof', cells: [
        { id: 'rf-ahu', title: 'AHU-01', sub: 'Office fresh air', view: 'ahu', icon: 'ahu' },
        { id: 'rf-chw', title: 'Chillers', sub: 'CH-01 · CH-02', view: 'chw', icon: 'chiller' },
        { id: 'rf-lifts', title: 'Lift motor room', sub: 'Lifts 1–6', view: 'lifts', icon: 'lift' },
      ],
    },
  ];
  for (let n = 8; n >= 1; n--) {
    LAYOUT.push({
      lv: 'L' + n, name: 'Level ' + n, floor: n, cells: [
        { id: `L${n}-n`, title: 'North wing', sub: TENANTS[n], view: 'floor', floor: n, focus: 'n', icon: 'office' },
        { id: `L${n}-c`, title: 'Core', sub: 'Riser · WCs', view: 'floor', floor: n, focus: 'c', icon: 'core' },
        { id: `L${n}-s`, title: 'South wing', sub: TENANTS[n], view: 'floor', floor: n, focus: 's', icon: 'office' },
      ],
    });
  }
  LAYOUT.push(
    {
      lv: 'G', name: 'Ground', cells: [
        { id: 'g-fire', title: 'Reception', sub: 'Fire alarm panel', view: 'fire', icon: 'reception' },
        { id: 'g-head', title: 'Security office', sub: 'BMS head end', view: 'head', icon: 'headend' },
        { id: 'g-train', title: 'Training room', sub: 'Signal bench', view: 'bench', icon: 'bench' },
      ],
    },
    {
      lv: 'B1', name: 'Basement 1', below: true, cells: [
        { id: 'b1-cycle', title: 'Cycle store', sub: 'Lockers · drying room', locked: true, icon: 'cycle' },
        { id: 'b1-change', title: 'Changing rooms', sub: 'AHU · trace heating', locked: true, icon: 'shower' },
        { id: 'b1-comms', title: 'Comms room', sub: 'Critical cooling', locked: true, icon: 'rack' },
      ],
    },
    {
      lv: 'B2', name: 'Basement 2', below: true, cells: [
        { id: 'b2-lv', title: 'LV switchroom', sub: 'Incomer · generator', view: 'lv', icon: 'lv' },
        { id: 'b2-water', title: 'Water services', sub: 'Tanks · booster set', view: 'water', icon: 'water' },
        { id: 'b2-bins', title: 'Bin store', sub: 'Extract fan', locked: true, icon: 'bins' },
      ],
    },
    {
      lv: 'B3', name: 'Basement 3', below: true, cells: [
        { id: 'b3-energy', title: 'Energy centre', sub: 'Boilers · LTHW', view: 'energy', icon: 'boiler' },
        { id: 'b3-sump', title: 'Sump pit', sub: 'Drainage pumps', view: 'sump', icon: 'sump' },
        { id: 'b3-dhw', title: 'Hot water plant', sub: 'Calorifiers', locked: true, icon: 'dhw' },
      ],
    }
  );
  OS.LAYOUT = LAYOUT;
  OS.TENANTS = TENANTS;

  class Building {
    constructor(opts = {}) {
      this.sim = new OS.Sim();
      this.sim.reset(opts);
      this.eq = {};
      this.name = 'Halcyon House';
      this.sched = { ahu: { on: 7, off: 19 }, fcu: { on: 7, off: 19 }, lights: { on: 7, off: 20 }, opt: true };
      this.fcuSp = 21;
      this.autoIsolate = true;
      this.alarmAcc = 0;
      this.kw = 0;
      this.mechKw = 0;
      this.gasKw = 0;
      this.gasM3 = 18734;
      this.net = new OS.Net(this);
      this.lv = new OS.LV(this);
      this.fire = new OS.Fire(this);
      this.water = new OS.Water(this);
      this.floors = [];
      for (let n = 1; n <= 8; n++) this.floors.push(new OS.Floor(this, n, { vacant: n === 7, tenant: TENANTS[n] }));
      this.lthw = new OS.LTHW(this);
      this.chw = new OS.CHW(this);
      this.ahu = new OS.AHU(this);
      this.sump = new OS.Sump(this);
      this.lifts = new OS.Lifts(this);
      this.bench = OS.Bench ? new OS.Bench() : null;
      this.zones = [];
      this.floors.forEach((f) => f.zones.forEach((z) => this.zones.push(z)));
      this.setupTickets();
      this.setupTrends();
      this.seedState();
    }

    get oat() { return this.sim.oat; }
    get oatSensor() { return this.ahu && this.ahu.pOAT.faults.oatFault ? 24 + (this.sim.hour > 12 ? 1 : 0) : this.sim.oat; }
    floor(n) { return this.floors[n - 1]; }

    inSched(name) {
      const s = this.sched[name], sim = this.sim;
      if (!sim.weekday) return false;
      const h = sim.hour;
      return h >= s.on && h < s.off;
    }
    occFrac() {
      const sim = this.sim;
      if (!sim.weekday) return 0;
      if (this.evac > 0.999) return 0;
      const h = sim.hour;
      const r = (a, b, x) => clamp((x - a) / (b - a), 0, 1);
      let f = r(7.3, 9.1, h) - r(16.8, 18.9, h);
      if (h > 12 && h < 14) f *= 1 - 0.3 * Math.sin((Math.PI * (h - 12)) / 2);
      return clamp(f, 0, 1) * (1 - (this.evac || 0));
    }
    // Heat demand: a valve over 5 % starts the plant; anything over 1 % keeps it wanted.
    heatDemand(keep) {
      const th = keep ? 1 : 5;
      if (this.ahu.cmd.hv > th) return true;
      for (const z of this.zones) if (z.hvCmd > th) return true;
      return false;
    }
    coolDemand() {
      if (this.ahu.cmd.cv > 5) return true;
      for (const z of this.zones) if (z.cvCmd > 10) return true;
      return false;
    }
    // Total hydraulic conductance of the open heating valves (L/s per √kPa).
    lthwConductance() {
      let S = 0.232 * (this.ahu.hv / 100);
      for (const z of this.zones) S += 0.018 * (z.hv / 100);
      return S;
    }

    // A plausible starting state for the season and hour, then let it settle.
    seedState() {
      const s = this.sim;
      const oat = s.oat;
      const occ = this.inSched('fcu');
      for (const z of this.zones) {
        const base = occ ? 20.6 : s.season === 'summer' ? 23 : 17.5 + (oat > 8 ? 1.5 : 0);
        z.T = base + (s.rng() - 0.5) * 1.2;
        z.Ts = z.T - 0.4;
      }
      this.lthw.T = s.season === 'summer' ? 24 : occ ? 62 : 34;
      this.chw.T = s.season === 'summer' ? (occ ? 8 : 15) : 14;
      this.ahu.Thc = this.ahu.Tcc = this.ahu.Tsa = Math.max(oat + 6, 10);
    }
    // Run the building forward quietly so it arrives at the start time in a believable state.
    prewarm(seconds, dt = 4) {
      const s = this.sim;
      const target = s.t;
      s.t = target - seconds;
      const keep = s.timeline;
      s.timeline = [];
      while (s.t < target) this.step(dt, true);
      s.t = target;
      s.t0 = target;
      s.timeline = keep;
      s.alarms = new OS.Alarms(s);
      s.tickets.open = [];
      s.tickets.closed = [];
      s.tickets.rules.forEach((r) => { r.on = 0; r.off = 0; r.ticket = null; });
      for (const k in s.stats) s.stats[k] = 0;
      this.floors.forEach((f) => { f.today = 0; });
      this.lv.today = 0;
      this.water.today = 0;
      this.lthw.hm.today = 0;
      this.chw.hm.today = 0;
      this.lthw.b1.starts = this.lthw.b2.starts = 0;
      this.alarms();
    }

    step(dt, quiet) {
      const s = this.sim;
      // Everyone leaves on a fire alarm, and drifts back in over 20 minutes after the reset.
      this.evac = OS.ramp(this.evac || 0, this.fire.active ? 1 : 0, dt / (this.fire.active ? 300 : 1200));
      this.lv.update(dt);
      this.net.update(dt);
      for (const f of this.floors) f.control(dt);
      this.ahu.control(dt);
      this.lthw.control(dt);
      this.chw.control(dt);
      this.water.update(dt);
      this.sump.update(dt);
      this.lthw.hydraulics(dt);
      this.chw.hydraulics(dt);
      this.ahu.physics(dt);
      for (const f of this.floors) f.physics(dt);
      this.lthw.thermal(dt);
      this.chw.thermal(dt);
      this.lifts.update(dt);
      this.meters(dt);
      if (!quiet) {
        this.comfortCalc(dt);
        this.alarmAcc += dt;
        if (this.alarmAcc >= 2) { this.alarmAcc = 0; this.alarms(); }
        s.tickets.update(dt);
      }
      s.trends.update(dt);
      s.step(dt);
    }

    meters(dt) {
      const L = this.lthw, C = this.chw, A = this.ahu, W = this.water, S = this.sump;
      const pumps = [L.p1a, L.p1b, L.p2a, L.p2b, C.pa, C.pb, W.bp1, W.bp2, S.pa, S.pb].reduce((s, p) => s + p.elecKw, 0);
      const boilers = (L.b1.run ? 0.4 : 0) + (L.b2.run ? 0.4 : 0);
      const lifts = this.lifts.cars.reduce((s, c) => s + (c.state === 'IN SERVICE' || c.state === 'FIRE RECALL' ? (Math.abs(c.pos - c.target) > 0.02 ? 7 : 0.5) : 0.1), 0);
      this.mechKw = pumps + boilers + C.c1.kwe + C.c2.kwe + A.kwe + lifts;
      const floors = this.floors.reduce((s, f) => s + f.kw, 0);
      this.kw = this.mechKw + floors + 22;
      this.lv.meter(dt, this.kw);
      this.gasKw = (L.b1.Q + L.b2.Q) / 0.9;
      this.gasM3 += (this.gasKw * dt) / 3600 / 10.55;
      const st = this.sim.stats;
      st.kwh += (this.kw * dt) / 3600;
      st.gasKwh += (this.gasKw * dt) / 3600;
      st.waterL += (W.flow * dt) / 60;
    }

    comfortCalc(dt) {
      const st = this.sim.stats;
      let ok = 0, all = 0;
      for (const z of this.zones) {
        if (z.people < 2) continue;
        all++;
        const sp = this.fcuSp + z.adj;
        if (Math.abs(z.T - sp) <= 1.5 && z.co2 < 1400) ok++;
      }
      this.comfortNow = all ? (100 * ok) / all : null;
      st.comfortOk += ok * dt;
      st.comfortAll += all * dt;
    }
    get comfort() {
      const st = this.sim.stats;
      return st.comfortAll > 0 ? (100 * st.comfortOk) / st.comfortAll : this.comfortNow;
    }

    alarms() {
      this.lthw.alarms();
      this.chw.alarms();
      this.ahu.alarms();
      this.floors.forEach((f) => f.alarms());
      this.lv.alarms();
      this.water.alarms();
      this.sump.alarms();
      this.fire.alarms();
      this.lifts.alarms();
      this.net.alarms();
      const n = this.overrides().length;
      this.sim.alarms.set('ovr', n > 0, { text: `${n} BMS point${n > 1 ? 's' : ''} left in override`, pri: 3, loc: 'g-head' });
    }

    setupTickets() {
      const T = this.sim.tickets;
      for (const f of this.floors) {
        for (const side of ['n', 's']) {
          const zs = f.zones.filter((z) => (side === 'n' ? z.z[0] === 'N' : z.z[0] === 'S'));
          const wing = side === 'n' ? 'north' : 'south';
          const loc = `L${f.n}-${side}`;
          T.rule({
            id: `cold-${loc}`, loc, from: f.tenant, persist: 900,
            title: `Too cold on Level ${f.n} (${wing} side)`,
            text: () => `"It's freezing in here. People are sitting in their coats." — ${f.tenant}`,
            test: () => zs.some((z) => z.people > 2 && z.T < this.fcuSp + z.adj - 2),
          });
          T.rule({
            id: `hot-${loc}`, loc, from: f.tenant, persist: 900,
            title: `Too hot on Level ${f.n} (${wing} side)`,
            text: () => `"It's roasting by the windows and we can't concentrate." — ${f.tenant}`,
            test: () => zs.some((z) => z.people > 2 && z.T > this.fcuSp + z.adj + 2.5),
          });
          T.rule({
            id: `stuffy-${loc}`, loc, from: f.tenant, persist: 1200,
            title: `Stuffy air on Level ${f.n} (${wing} side)`,
            text: () => `"The air is really stuffy and people are getting headaches." — ${f.tenant}`,
            test: () => zs.some((z) => z.people > 2 && z.co2 > 1400),
          });
        }
        T.rule({
          id: `lights-${f.n}`, loc: `L${f.n}-c`, from: 'Security', persist: 1800, clear: 300,
          title: `Lights left on at Level ${f.n}`,
          text: '"Night patrol: the whole floor is lit up and there is nobody here."',
          test: () => (this.sim.hour >= 21 || this.sim.hour < 6) && f.zones.some((z) => z.light > 0),
        });
        T.rule({
          id: `drip-${f.n}`, loc: `L${f.n}-c`, from: f.n > 1 ? TENANTS[f.n - 1] : 'Reception', persist: 600, clear: 300,
          title: `Water coming through the ceiling below Level ${f.n}`,
          text: '"There is water dripping through the ceiling tiles onto our desks!"',
          test: () => f.leakFlow > 2,
        });
      }
      T.rule({ id: 'nowater', loc: 'b2-water', from: 'Cleaners', persist: 300, title: 'No water in the toilets', text: '"None of the taps or toilets work on any floor."', test: () => !this.water.boosterOK && this.sim.hour > 6 && this.sim.hour < 21 });
      T.rule({ id: 'flood', loc: 'b3-sump', from: 'Facilities', persist: 120, title: 'Water on the plant room floor', text: '"There is water across the floor of the basement 3 plant room."', test: () => this.sump.level >= 99 });
      T.rule({ id: 'lift', loc: 'rf-lifts', from: 'Reception', persist: 300, title: 'Lift out of service', text: '"One of the lifts has stopped working and people are queuing."', test: () => this.lifts.cars.some((c) => c.fault) });
      T.rule({ id: 'power', loc: 'b2-lv', from: 'Everyone', persist: 30, clear: 60, title: 'Power cut', text: '"Most of the lights and computers have gone off!"', test: () => !this.lv.mains });
    }

    setupTrends() {
      const T = this.sim.trends, L = this.lthw, A = this.ahu, C = this.chw;
      T.add('oat', 'Outside air', '°C', () => this.oat);
      T.add('lthw.T', 'LTHW flow', '°C', () => L.T);
      T.add('lthw.Tr', 'LTHW return', '°C', () => L.Tr);
      T.add('lthw.sp', 'LTHW setpoint', '°C', () => L.sp);
      T.add('lthw.dp', 'Index DP', 'kPa', () => L.dp);
      T.add('lthw.dpsp', 'Index DP setpoint', 'kPa', () => L.o('DPSP', L.dpSp));
      T.add('lthw.spd', 'Secondary pump speed', '%', () => Math.max(L.p2a.spd, L.p2b.spd));
      T.add('lthw.kw', 'Heat load', 'kW', () => L.hm.kw);
      T.add('b1.fire', 'B-01 firing', '%', () => L.b1.fire);
      T.add('b2.fire', 'B-02 firing', '%', () => L.b2.fire);
      T.add('pu.P', 'System pressure', 'bar', () => L.pu.P);
      T.add('chw.T', 'CHW flow', '°C', () => C.T);
      T.add('chw.kw', 'Cooling load', 'kW', () => C.hm.kw);
      T.add('ahu.sat', 'Supply air', '°C', () => A.satMeas);
      T.add('ahu.satsp', 'Supply air setpoint', '°C', () => A.o('SATSP', A.satSp));
      T.add('ahu.thc', 'Air off heating coil', '°C', () => A.Thc);
      T.add('ahu.hv', 'AHU heating valve', '%', () => A.cmd.hv);
      T.add('ahu.cv', 'AHU cooling valve', '%', () => A.cmd.cv);
      T.add('ahu.P', 'Duct static pressure', 'Pa', () => A.P);
      T.add('ahu.dspsp', 'Static pressure setpoint', 'Pa', () => A.o('DSPSP', A.dspSp));
      T.add('ahu.sf', 'Supply fan speed', '%', () => A.sf);
      T.add('ahu.pf', 'Panel filter DP', 'Pa', () => A.dpPanel);
      T.add('ahu.bf', 'Bag filter DP', 'Pa', () => A.dpBag);
      T.add('kw', 'Incomer', 'kW', () => this.lv.kw);
      T.add('gas', 'Gas', 'kW', () => this.gasKw);
      T.add('water.flow', 'Incoming water', 'L/min', () => this.water.flow);
      T.add('water.lvl', 'Tank level', '%', () => this.water.level);
      T.add('sump.lvl', 'Sump level', '%', () => this.sump.level);
      for (const z of this.zones) {
        T.add(`${z.id}.T`, `${z.label} room`, '°C', () => z.T);
        T.add(`${z.id}.sp`, `${z.label} setpoint`, '°C', () => z.sp);
        T.add(`${z.id}.hv`, `${z.label} heating valve`, '%', () => z.hvCmd);
        T.add(`${z.id}.cv`, `${z.label} cooling valve`, '%', () => z.cvCmd);
        T.add(`${z.id}.co2`, `${z.label} CO₂`, 'ppm', () => z.co2);
      }
      for (const f of this.floors) T.add(`L${f.n}.kw`, `Level ${f.n} power`, 'kW', () => f.kw);
    }

    // Every BMS point currently forced from the head end.
    overrides() {
      const out = [];
      for (const id in this.eq) {
        const e = this.eq[id];
        for (const k in e.ovr) if (e.ovr[k] !== undefined && e.ovr[k] !== null) out.push({ id, name: e.name, tag: k, v: e.ovr[k] });
      }
      return out;
    }
    // Status summary for a cell in the overview.
    cellAlarm(cellId) { return this.sim.alarms.worstAt([cellId]); }
  }
  OS.Building = Building;
})(typeof window !== 'undefined' ? window : globalThis);
