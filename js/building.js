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
        { id: `L${n}-n`, title: 'North wing', sub: TENANTS[n], view: 'wing', floor: n, focus: 'n', icon: 'office' },
        { id: `L${n}-c`, title: 'Core', sub: 'Floor panel · riser', view: 'core', floor: n, focus: 'c', icon: 'core' },
        { id: `L${n}-s`, title: 'South wing', sub: TENANTS[n], view: 'wing', floor: n, focus: 's', icon: 'office' },
      ],
    });
  }
  LAYOUT.push(
    {
      lv: 'G', name: 'Ground', cells: [
        { id: 'g-fire', title: 'Reception', sub: 'Fire panel · café gas', view: 'fire', icon: 'reception' },
        { id: 'g-head', title: 'Security office', sub: 'BMS head end', view: 'head', icon: 'headend' },
        { id: 'g-train', title: 'Training room', sub: 'Signal bench', view: 'bench', icon: 'bench' },
      ],
    },
    {
      lv: 'B1', name: 'Basement 1', below: true, cells: [
        { id: 'b1-cycle', title: 'Cycle store', sub: 'Lockers · drying room', view: 'dry', icon: 'cycle' },
        { id: 'b1-change', title: 'Changing rooms', sub: 'AHU · trace heating', view: 'change', icon: 'shower' },
        { id: 'b1-comms', title: 'Comms room', sub: 'Critical cooling', view: 'comms', icon: 'rack' },
      ],
    },
    {
      lv: 'B2', name: 'Basement 2', below: true, cells: [
        { id: 'b2-lv', title: 'LV switchroom', sub: 'Incomer · generator', view: 'lv', icon: 'lv' },
        { id: 'b2-water', title: 'Water services', sub: 'Tanks · booster set', view: 'water', icon: 'water' },
        { id: 'b2-bins', title: 'Bin store', sub: 'Extract fan', view: 'bins', icon: 'bins' },
      ],
    },
    {
      lv: 'B3', name: 'Basement 3', below: true, cells: [
        { id: 'b3-energy', title: 'Energy centre', sub: 'Boilers · LTHW', view: 'energy', icon: 'boiler' },
        { id: 'b3-sump', title: 'Sump pit', sub: 'Drainage pumps', view: 'sump', icon: 'sump' },
        { id: 'b3-dhw', title: 'Hot water plant', sub: 'Calorifier · pasteurisation', view: 'dhw', icon: 'dhw' },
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
      const wk = () => [1, 1, 1, 1, 1, 0, 0];
      this.sched = { ahu: { on: 7, off: 19, days: wk() }, fcu: { on: 7, off: 19, days: wk() }, lights: { on: 7, off: 20, days: wk() }, opt: true };
      this.holidays = new Set(); // day numbers (sim days since the start) when the building stays shut
      // Energy-saving strategies, all on in a well-commissioned building.
      this.eff = { optStop: true, standby: true, setback: 14, setup: 28, purge: true, heatRecovery: true, dcv: true, satReset: true, wcomp: true, chLock: true, chLockT: 12, demandLimit: true, kwLimit: 240 };
      // Demand limiting and half-hourly peak demand (what the supplier's meter records).
      this.shed = { stage: 0, overT: 0, underT: 0, mins: 0 };
      this.hh = { kwh: 0, n: -1, last: 0 };
      this.peak = { kw: 0, at: 0, red: false, redKw: 0 };
      this.purge = { active: false, day: null, dayMax: -99, prevMax: -99, cond: {}, kwh: 0 };
      this.effStats = { hrKwh: 0, coolRecKwh: 0, purgeKwh: 0, dcvKwh: 0, fightKwh: 0, condKwh: 0, chLockKwh: 0 };
      this.boilerEta = 0.9;
      this.coolCalls = 0;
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
      this.net.addFloors(this.floors);
      this.lthw = new OS.LTHW(this);
      this.chw = new OS.CHW(this);
      this.ahu = new OS.AHU(this);
      this.sump = new OS.Sump(this);
      this.dhw = new OS.DHW(this);
      this.comms = new OS.Comms(this);
      this.bins = new OS.BinStore(this);
      this.dry = new OS.DryingRoom(this);
      this.chg = new OS.ChangingRooms(this);
      this.kit = new OS.Kitchen(this);
      this.lifts = new OS.Lifts(this);
      this.bench = OS.Bench ? new OS.Bench() : null;
      this.wiring = OS.Wiring ? new OS.Wiring() : null;
      this.zones = [];
      this.floors.forEach((f) => f.zones.forEach((z) => this.zones.push(z)));
      // Every hardwired point on its controller terminal, and what the wiring does to it.
      this.io = OS.IO ? new OS.IO(this) : null;
      if (this.io) this.io.build();
      // "What happened": follows the building after someone changes something.
      this.trail = OS.Trail ? new OS.Trail(this) : null;
      this.checks = OS.Checks ? new OS.Checks(this) : null;
      this.setupTickets();
      this.setupTrends();
      this.seedState();
    }

    get oat() { return this.sim.oat; }
    get oatSensor() {
      const p = this.ahu && this.ahu.pOAT;
      if (!p) return this.sim.oat;
      const h = p.hand.sens;
      return p.io('OAT', h === 'open' ? -40 : h === 'short' ? 150 : p.faults.oatFault ? 24 + (this.sim.hour > 12 ? 1 : 0) : this.sim.oat);
    }
    floor(n) { return this.floors[n - 1]; }
    zone(id) { return this.eq[id]; }

    get today() { return Math.floor(this.sim.t / 86400); }
    isHoliday(day = this.today) { return this.holidays.has(day); }
    // A day the tenants come in: a weekday that is not a holiday.
    get workday() { return this.sim.weekday && !this.isHoliday(); }
    dayOn(days) { return !!days[this.sim.day] && !this.isHoliday(); }
    inSched(name) {
      const s = this.sched[name];
      if (!this.dayOn(s.days)) return false;
      const h = this.sim.hour;
      return h >= s.on && h < s.off;
    }
    // A floor's occupied hours today: the tenant's own if set, otherwise the building's. Null if shut today.
    floorTimes(f) {
      const base = this.sched.fcu;
      const own = f.sched;
      if (!this.dayOn((own && own.days) || base.days)) return null;
      return own || base;
    }
    inSchedFloor(f) {
      const t = this.floorTimes(f);
      if (!t) return false;
      const h = this.sim.hour;
      return h >= t.on && h < t.off;
    }
    get gasOK() { return this.fire.gasOK && !this.eq['GSV-01'].hand.shut; }
    // Everything someone has changed by hand on site, so it can be listed and put back.
    handList() {
      const out = [];
      for (const id in this.eq) {
        const e = this.eq[id];
        for (const k in e.hands) {
          const v = e.hand[k];
          if (v === undefined || v === null || v === false) continue;
          out.push({ id, name: e.name, key: k, note: e.handNotes().find((n) => n.startsWith(e.hands[k].label)) || e.hands[k].label });
        }
      }
      for (const c of this.lifts.cars) if (c.off) out.push({ id: 'LIFTS', name: c.id, key: 'car:' + c.id, note: c.id + ' switched off at its controller.' });
      for (const f of this.floors) if (f.leakTest) out.push({ id: 'LEAK-' + f.n, name: `Level ${f.n} leak cable`, key: 'test', note: 'Water poured on the leak cable for a test.' });
      if (this.io) for (const c of this.io.changes()) if (!(this.io.hidden && this.io.hidden.has(c.key))) out.push({ id: c.t.eq || c.t.ctl, name: `${c.t.ctl} terminal ${c.t.name}`, key: 'wire:' + c.key, note: c.text });
      return out;
    }
    // What a good energy engineer would question right now. Text plus where to look.
    energyWatch() {
      const out = [], s = this.sim, h = s.hour, A = this.ahu, oat = this.oat;
      const add = (text, loc, pri = 2) => out.push({ text, loc, pri });
      for (const f of this.floors) for (const [a, b] of f.fights) add(`${a.id} is heating while ${b.id} next to it is cooling. They are fighting each other.`, a.loc, 1);
      if (A.running && A.cmd.hr > 50 && A.Teat - oat > 6 && A.Thr - oat < 0.15 * (A.Teat - oat)) add(`AHU-01 heat recovery wheel is asked for ${OS.f0(A.cmd.hr)} %, but the air off the wheel is barely warmer than outside. It is not recovering heat.`, 'rf-ahu', 1);
      if (A.running && !this.eff.heatRecovery && A.cmd.hv > 10) add('Heat recovery is switched off while the AHU heating coil is working.', 'g-head');
      // The AHU heating fresh air above room temperature while the fan coils cool it back down.
      if (A.running && !A.purge) {
        const room = this.avgOfficeT(), cooling = this.zones.filter((z) => z.cvCmd > 10).length;
        if (A.Tsa > room + 2 && cooling >= 5) add(`AHU-01 is supplying air at ${OS.f1(A.Tsa)} °C, warmer than the offices (${OS.f1(room)} °C), while ${cooling} fan coils cool. The AHU heats the air and the fan coils pay to cool it again.`, 'rf-ahu', 1);
        else if (A.Tsa < room - 8 && this.zones.filter((z) => z.hvCmd > 10).length >= 5) add(`AHU-01 is supplying air at ${OS.f1(A.Tsa)} °C while fan coils heat. Cold fresh air is costing heat at every fan coil.`, 'rf-ahu', 2);
      }
      if (A.running && !A.purge && (!this.workday || h >= 20 || h < 6)) add('AHU-01 is running outside office hours.', 'rf-ahu');
      const late = this.floors.filter((f) => f.occupiedNow() && !f.optStart && (!this.workday || h >= 20 || h < 6));
      if (late.length) add(`FCUs on ${late.map((f) => 'L' + f.n).join(', ')} are in occupied mode at ${s.clock} with nobody in.`, 'g-head');
      if (this.sched.ahu.days[5] || this.sched.ahu.days[6]) add('AHU-01 is scheduled to run at the weekend.', 'g-head', 3);
      for (const f of this.floors) if (f.sched && f.sched.off - f.sched.on >= 16) add(`Level ${f.n} is set to occupied for ${OS.f0(f.sched.off - f.sched.on)} hours a day.`, 'g-head');
      if (this.eff.setback > 18) add(`Night setback is ${OS.f1(this.eff.setback)} °C, so the offices are kept nearly at day temperature all night.`, 'g-head');
      if (this.eff.setup < 25) add(`Night setup cooling starts at ${OS.f1(this.eff.setup)} °C, so the chillers can run at night.`, 'g-head');
      if (!this.sched.opt) add('Optimum start is off. Floors start at a fixed time whatever the weather.', 'g-head', 3);
      if (!this.eff.dcv && A.running) add('CO₂ control is off. AHU-01 moves full air whether the floors are busy or empty.', 'g-head', 3);
      if (!this.eff.purge && this.purge.cond.hotDay && this.avgOfficeT() > 24) add('Night cooling is off, and the offices are warm after a hot day.', 'g-head');
      if (this.lthw.demand && this.chw.enable && oat > 14) add('Heating and cooling plant are both running on a mild day. Look for FCUs fighting or a passing valve.', 'b3-energy', 3);
      const L = this.lthw, C = this.chw;
      if ((L.b1.run || L.b2.run) && L.Tr > 55 && !L.dhwCall) add(`LTHW return water is ${OS.f0(L.Tr)} °C, so the condensing boilers are not condensing (${OS.f0(this.boilerEta * 100)} % efficient). Lower flow temperatures keep the return down.`, 'b3-energy', 3);
      if (!this.eff.wcomp && L.demand) add('Weather compensation is off: the boilers make 80 °C water whatever the weather.', 'g-head');
      if (C.enable && this.coolCalls <= 1 && this.ahu.cmd.cv <= 5) {
        const z = this.zones.find((q) => q.cvCmd > 10);
        add(`The chillers are running for ${z ? 'one FCU, ' + z.id : 'no FCU at all'}. One zone should not start a 250 kW chiller.`, z ? z.loc : 'rf-chw');
      }
      if (this.shed.stage) add(`Demand limiting is shedding load (stage ${this.shed.stage}): ${this.shed.stage >= 2 ? 'the lag chiller is held off and the FCUs cool 1 K later' : 'the lag chiller is held off'}.`, 'g-head', 3);
      if (this.peak.redKw > this.eff.kwLimit) add(`Demand reached ${OS.f0(this.peak.redKw)} kW in the red band today, over the ${OS.f0(this.eff.kwLimit)} kW limit.`, 'g-head');
      for (const f of this.floors) if (f.emReplies && Math.abs(f.emSeen.kw - f.kw) > 2) add(`The Level ${f.n} sub-meter reads ${Math.abs(f.emSeen.kw) > 1e5 || Math.abs(f.emSeen.kw) < 0.01 ? f.emSeen.kw.toExponential(1) : OS.f1(f.emSeen.kw)} kW at the BMS, but its display shows ${OS.f1(f.kw)} kW. Look at its Modbus set-up.`, `L${f.n}-c`, 2);
      if (this.dry.kw > 0 && !this.dry.inHours) add('The drying room heaters are on outside their schedule: 6 kW for nobody.', 'b1-cycle');
      if (this.bins.doorEq.hand.wedge) add('The bin store door is wedged open: the extract fan runs all day.', 'b2-bins', 3);
      const Cm = this.comms;
      if (Cm.o('SP', Cm.sp) < 22) add(`The comms room is held at ${OS.f1(Cm.o('SP', Cm.sp))} °C. Servers are fine at 24–27 °C, and every degree cooler costs about 3 % more cooling power.`, 'b1-comms', 3);
      if (Cm.a.run && Cm.b.run && !Cm.assist && !Cm.sensorBad && !(Cm.overlap > 0)) add('Both comms room cooling units are running. Is the duty unit short of capacity?', 'b1-comms', 3);
      if (C.enable && oat < this.eff.chLockT) add(`The chillers are running with ${OS.f1(oat)} °C outside. Fresh air could do this cooling for free.`, 'rf-chw', 3);
      const open = this.zones.filter((z) => z.window && z.occ);
      if (open.length) add(`Windows open in occupied zones: ${open.map((z) => z.id).join(', ')}.`, open[0].loc, 3);
      const lit = this.floors.filter((f) => (h >= 21 || h < 6) && f.zones.some((z) => z.light > 0));
      if (lit.length) add(`Lights on at night: ${lit.map((f) => 'L' + f.n).join(', ')}.`, 'g-head', 3);
      const n = this.overrides().length;
      if (n) add(`${n} BMS point${n > 1 ? 's' : ''} left in override.`, 'g-head', 3);
      return out;
    }
    putBack(id, key) {
      if (key.startsWith('wire:')) { if (this.io) this.io.asDrawn(key.slice(5)); return; }
      if (id === 'LIFTS' && key.startsWith('car:')) { const c = this.lifts.cars.find((x) => 'car:' + x.id === key); if (c) c.off = false; return; }
      if (key === 'test') { const f = this.floor(+id.split('-')[1]); f.leakTest = false; f.leakWet = !!f.leak.faults.leak; return; }
      const e = this.eq[id];
      if (e) delete e.hand[key];
    }
    avgOfficeT() {
      let s = 0, n = 0;
      for (const f of this.floors) { if (f.vacant) continue; for (const z of f.zones) { s += z.T; n++; } }
      return n ? s / n : 20;
    }
    occFrac() {
      const sim = this.sim;
      if (!this.workday) return 0;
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
    // Should the chillers run? Without a lockout, one warm FCU is enough to start a 250 kW chiller.
    coolDemand() {
      let calls = 0;
      for (const z of this.zones) if (z.cvCmd > 10) calls++;
      this.coolCalls = calls;
      const ahu = this.ahu.cmd.cv > 5;
      this.coolRaw = ahu || calls > 0;
      if (!this.eff.chLock) return this.coolRaw;
      // Below the lockout temperature the fresh air does the cooling for free; only a big demand overrides it.
      if (this.oatSensor < this.eff.chLockT) return calls >= 8;
      return ahu || calls >= 2;
    }
    // Total hydraulic conductance of the open heating valves (L/s per √kPa).
    lthwConductance() {
      let S = 0.232 * (this.ahu.hv / 100);
      for (const z of this.zones) S += 0.018 * OS.SZ * (z.hv / 100);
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
      for (const k in this.effStats) this.effStats[k] = 0;
      this.purge.kwh = 0;
      this.lv.today = 0;
      this.water.today = 0;
      this.water.bmsToday = 0;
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
      this.demandUpdate(dt);
      this.purgeUpdate(dt);
      for (const f of this.floors) f.control(dt);
      this.ahu.control(dt);
      this.dhw.control(dt);
      this.lthw.control(dt);
      this.chw.control(dt);
      this.water.update(dt);
      this.sump.update(dt);
      this.comms.control(dt);
      this.bins.update(dt);
      this.dry.update(dt);
      this.chg.update(dt);
      this.kit.update(dt);
      this.lthw.hydraulics(dt);
      this.chw.hydraulics(dt);
      this.ahu.physics(dt);
      // Share the AHU's air between the floors by how open their dampers are.
      let S = 0.006;
      for (const f of this.floors) S += f.damperC();
      for (const f of this.floors) f.physics(dt, this.ahu.Q > 0 ? (this.ahu.Q * f.damperC()) / S : 0);
      this.dhw.thermal(dt);
      this.comms.thermal(dt);
      this.lthw.thermal(dt);
      this.chw.thermal(dt);
      this.lifts.update(dt);
      this.meters(dt);
      if (!quiet) {
        this.comfortCalc(dt);
        this.alarmAcc += dt;
        if (this.alarmAcc >= 2) { this.alarmAcc = 0; this.alarms(); }
        s.tickets.update(dt);
        if (this.io) this.io.tick();
        if (this.trail) this.trail.tick();
        if (this.checks) this.checks.tick();
      }
      s.trends.update(dt);
      s.step(dt);
    }

    // Night cooling: after a hot day, flush the building with cool night air so it starts tomorrow cooler.
    purgeUpdate(dt) {
      const P = this.purge, s = this.sim, h = s.hour;
      const day = this.today;
      if (day !== P.day) { P.prevMax = P.dayMax; P.dayMax = -99; P.day = day; }
      P.dayMax = Math.max(P.dayMax, this.oat);
      const T = this.avgOfficeT(), oat = this.oatSensor;
      const busy = this.inSched('ahu') || this.floors.some((f) => f.occupiedNow());
      const c = {
        enabled: this.eff.purge,
        night: h >= 22 || h < this.sched.fcu.on,
        hotDay: (h >= 12 ? P.dayMax : P.prevMax) >= 23,
        warm: T > (P.active ? 20 : 23),
        cooler: oat < T - (P.active ? 1 : 3),
        notCold: oat > 12,
        empty: !busy,
        safe: !this.fire.active && this.lv.mains,
      };
      P.cond = c;
      P.active = Object.values(c).every(Boolean);
      const A = this.ahu;
      if (P.active && A.running) P.kwh += (1.206 * A.Q * Math.max(0, A.Teat - A.Tsa) * dt) / 3600;
    }

    // Electricity price now: cheaper at night, dearest in the 16:00–19:00 weekday red band.
    get tariff() {
      const h = this.sim.hour;
      if (h >= 23 || h < 7) return { p: 0.15, band: 'night' };
      if (this.workday && h >= 16 && h < 19) return { p: 0.45, band: 'red band' };
      return { p: 0.25, band: 'day' };
    }
    // Demand limiting in the red band: if the building's load stays over the limit, shed in two stages —
    // first hold the lag chiller off, then let the FCUs drift 1 K warmer before they cool.
    // Comfort comes first: if the offices get too warm, it gives the load back.
    demandUpdate(dt) {
      const S = this.shed, E = this.eff;
      this.kw1 = this.kw1 === undefined ? this.kw || 0 : this.kw1 + ((this.kw || 0) - this.kw1) * Math.min(1, dt / 60);
      S.tooWarm = this.avgOfficeT() > this.fcuSp + 1.5;
      if (!E.demandLimit || this.tariff.band !== 'red band' || S.tooWarm) { S.stage = 0; S.overT = S.underT = 0; return; }
      // Only bring load back when there is room for it, or it trips straight back over.
      const room = S.stage === 1 ? 45 : 20;
      if (this.kw1 > E.kwLimit) { S.overT += dt; S.underT = 0; }
      else if (this.kw1 < E.kwLimit - room) { S.underT += dt; S.overT = 0; }
      else { S.overT = 0; S.underT = 0; }
      if (S.overT > 120 && S.stage < 2) { S.stage++; S.overT = 0; }
      if (S.underT > 600 && S.stage > 0) { S.stage--; S.underT = 0; }
      if (S.stage) S.mins += dt / 60;
    }
    // "Today" counters roll over at midnight, like the meters' daily registers.
    newDay() {
      this.peak = { kw: 0, at: 0, red: false, redKw: 0 };
      this.shed.mins = 0;
      this.floors.forEach((f) => { f.today = 0; });
      this.lv.today = 0;
      this.water.today = 0;
      this.water.bmsToday = 0;
      this.lthw.hm.today = 0;
      this.chw.hm.today = 0;
      this.lthw.b1.starts = this.lthw.b2.starts = 0;
    }
    meters(dt) {
      if (this.lastDay !== undefined && this.today !== this.lastDay) this.newDay();
      this.lastDay = this.today;
      const L = this.lthw, C = this.chw, A = this.ahu, W = this.water, S = this.sump;
      const D = this.dhw;
      const pumps = [L.p1a, L.p1b, L.p2a, L.p2b, C.pa, C.pb, W.bp1, W.bp2, S.pa, S.pb, D.pp, D.sa, D.sb, D.dp].reduce((s, p) => s + p.elecKw, 0);
      const boilers = (L.b1.run ? 0.4 : 0) + (L.b2.run ? 0.4 : 0);
      const lifts = this.lifts.cars.reduce((s, c) => s + (c.state === 'IN SERVICE' || c.state === 'FIRE RECALL' ? (Math.abs(c.pos - c.target) > 0.02 ? 7 : 0.5) : 0.1), 0);
      this.mechKw = pumps + boilers + C.c1.kwe + C.c2.kwe + A.kwe + lifts + this.comms.a.kwe + this.comms.b.kwe + this.comms.it
        + this.dry.kw + (this.bins.fan.run ? 0.37 : 0) + (this.chg.ahuFan.run ? 0.75 + (this.chg.fanSpd > 50 ? 0.6 : 0) + this.chg.heat * 0.12 : 0) + this.chg.th.filter((c) => c.healthy).length * 0.8;
      const floors = this.floors.reduce((s, f) => s + f.kw, 0);
      this.kw = this.mechKw + floors; // the comms room (IT load and cooling) is most of the old base load
      this.lv.meter(dt, this.kw);
      // Half-hourly demand: the average kW over each half hour. The day's highest sets the peak.
      const hn = Math.floor(this.sim.t / 1800);
      if (hn !== this.hh.n) {
        if (this.hh.n >= 0) {
          const kw = this.hh.kwh * 2;
          this.hh.last = kw;
          const h = ((this.hh.n * 1800) % 86400) / 3600, red = this.workday && h >= 16 && h < 19;
          if (kw > this.peak.kw) Object.assign(this.peak, { kw, at: this.hh.n * 1800, red });
          if (red && kw > this.peak.redKw) this.peak.redKw = kw;
        }
        this.hh.n = hn;
        this.hh.kwh = 0;
      }
      this.hh.kwh += (this.kw * dt) / 3600;
      // Condensing boilers: the cooler the return water, the more heat they get from the gas.
      const Qb = L.b1.Q + L.b2.Q;
      this.boilerEta = OS.condEff(L.Tr);
      this.gasKw = Qb / this.boilerEta;
      this.gasM3 += (this.gasKw * dt) / 3600 / 10.55;
      const st = this.sim.stats;
      st.kwh += (this.kw * dt) / 3600;
      st.elecCost += (this.kw * dt * this.tariff.p) / 3600;
      st.gasKwh += (this.gasKw * dt) / 3600;
      st.waterL += (W.flow * dt) / 60;
      // What the energy strategies are doing.
      const E = this.effStats;
      if (A.Qhr > 0) E.hrKwh += (A.Qhr * dt) / 3600; else E.coolRecKwh -= (A.Qhr * dt) / 3600;
      if (this.eff.dcv && A.running && !A.purge) E.dcvKwh += (Math.max(0, A.designKw - A.kwe) * dt) / 3600;
      for (const f of this.floors) E.fightKwh += (f.kwFight * dt) / 3600;
      E.condKwh += ((Qb / 0.86 - this.gasKw) * dt) / 3600; // gas saved against a boiler that never condenses
      // Chiller lockout holding off a chiller (minimum load and its pump) that one warm zone would have started.
      if (this.eff.chLock && this.coolRaw && !C.enable) E.chLockKwh += (24 * dt) / 3600;
      E.purgeKwh = this.purge.kwh;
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
      const A = this.sim.alarms;
      // Plant alarms travel from the outstations to the head end. One it cannot reach stays as it was.
      A.seen = (node) => this.net.commsOK(node);
      for (const eq of [this.lthw, this.chw, this.ahu, ...this.floors, this.lv, this.water, this.sump, this.dhw, this.comms, this.bins, this.dry, this.chg, this.kit, this.fire, this.lifts]) {
        A.src = eq.node || null;
        eq.alarms();
      }
      // Comms alarms are raised by the head end itself.
      A.src = null;
      this.net.alarms();
      const n = this.overrides().length;
      this.sim.alarms.set('ovr', n > 0, { text: `${n} BMS point${n > 1 ? 's' : ''} left in override`, pri: 3, loc: 'g-head' });
    }

    setupTickets() {
      const T = this.sim.tickets;
      for (const f of this.floors) {
        for (const side of ['n', 's']) {
          const zs = f.wing(side);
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
      T.rule({ id: 'nogas', loc: 'g-fire', from: 'Café', persist: 600, title: 'No gas in the café kitchen', text: '"The hobs won’t light and the gas panel has a red light on."', test: () => this.kit.cooking && !this.kit.gas });
      T.rule({ id: 'binsmell', loc: 'b2-bins', from: 'Café', persist: 600, title: 'Smell from the bin store', text: '"The bin store stinks, and it is coming into the loading bay."', test: () => this.bins.odour > 0.6 });
      T.rule({ id: 'showers', loc: 'b1-change', from: 'Cyclists', persist: 300, title: 'No water in the showers', text: '"The showers in the changing rooms are not working at all."', test: () => this.chg.frozen && this.sim.hour > 6 && this.sim.hour < 21 });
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
      T.add('ahu.satsp', 'Supply air setpoint', '°C', () => A.satSpNow);
      T.add('ahu.thc', 'Air off heating coil', '°C', () => A.Thc);
      T.add('ahu.hv', 'AHU heating valve', '%', () => A.cmd.hv);
      T.add('ahu.cv', 'AHU cooling valve', '%', () => A.cmd.cv);
      T.add('ahu.P', 'Duct static pressure', 'Pa', () => A.P);
      T.add('ahu.dspsp', 'Static pressure setpoint', 'Pa', () => A.dspSpNow);
      T.add('ahu.hr', 'Heat recovery wheel', '%', () => A.wheel);
      T.add('ahu.thr', 'Air off the wheel', '°C', () => A.Thr);
      T.add('ahu.qhr', 'Heat recovered', 'kW', () => A.Qhr);
      T.add('ahu.kwe', 'AHU fan power', 'kW', () => A.kwe);
      T.add('avgT', 'Average office temperature', '°C', () => this.avgOfficeT());
      T.add('purge', 'Night cooling', 'on/off', () => (this.purge.active ? 1 : 0));
      T.add('ahu.sf', 'Supply fan speed', '%', () => A.sf);
      T.add('ahu.pf', 'Panel filter DP', 'Pa', () => A.dpPanel);
      T.add('ahu.bf', 'Bag filter DP', 'Pa', () => A.dpBag);
      T.add('kw', 'Incomer', 'kW', () => this.lv.kw);
      T.add('gas', 'Gas', 'kW', () => this.gasKw);
      T.add('water.flow', 'Incoming water', 'L/min', () => this.water.bmsFlow);
      T.add('water.lvl', 'Tank level', '%', () => this.water.level);
      T.add('sump.lvl', 'Sump level', '%', () => this.sump.level);
      T.add('dhw.tt', 'Calorifier top', '°C', () => this.dhw.Tt);
      T.add('dhw.tb', 'Calorifier bottom', '°C', () => this.dhw.Tb);
      T.add('dhw.tr', 'HWS return', '°C', () => this.dhw.Tr);
      T.add('comms.t', 'Comms room', '°C', () => this.comms.T);
      T.add('chg.rh', 'Changing rooms humidity', '%', () => this.chg.rh);
      T.add('chg.tp', 'Trace heated pipe', '°C', () => this.chg.Tp);
      T.add('dry.t', 'Drying room', '°C', () => this.dry.T);
      T.add('comms.q', 'Comms cooling', 'kW', () => this.comms.a.Q + this.comms.b.Q);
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
