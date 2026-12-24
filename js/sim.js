/* Outstation — simulation core: clock, weather, alarms, helpdesk tickets, trend logs. No DOM. */
(function (G) {
  const OS = G.OS;

  // Weather presets. mean/amp are °C for the daily outside-air swing; solar scales sun gains.
  OS.SEASONS = {
    winter: { name: 'Winter', mean: 3.5, amp: 3.2, solar: 0.55, rise: 7.9, set: 16.1 },
    spring: { name: 'Spring', mean: 11, amp: 4.5, solar: 0.8, rise: 6.2, set: 19.6 },
    summer: { name: 'Summer', mean: 20.5, amp: 5.5, solar: 1.0, rise: 4.9, set: 21.2 },
  };

  class Alarms {
    constructor(sim) {
      this.sim = sim;
      this.map = new Map(); // id -> latest alarm record
      this.list = []; // newest first, active and cleared
      this.seq = 0;
    }
    // Models call set() every step; only transitions create records.
    // An alarm comes from an outstation (def.node, or the one being swept, `src`). If the head end
    // cannot reach that outstation, nothing changes: a new alarm cannot arrive and an old one cannot clear.
    set(id, active, def) {
      const node = def.node !== undefined ? def.node : this.src;
      if (node && this.seen && !this.seen(node)) return;
      const a = this.map.get(id);
      if (active) {
        if (!a || !a.active) {
          const rec = {
            n: ++this.seq, id, text: def.text, pri: def.pri || 2, loc: def.loc || null,
            t: this.sim.t, active: true, ack: false, tClear: null,
          };
          this.map.set(id, rec);
          this.list.unshift(rec);
          if (this.list.length > 300) this.list.length = 300;
          this.sim.emit('alarm', rec);
        } else if (def.text && a.text !== def.text) a.text = def.text;
      } else if (a && a.active) {
        a.active = false;
        a.tClear = this.sim.t;
        this.sim.emit('alarmClear', a);
      }
    }
    isActive(id) {
      const a = this.map.get(id);
      return !!(a && a.active);
    }
    active() { return this.list.filter((a) => a.active); }
    count() { let n = 0; for (const a of this.map.values()) if (a.active) n++; return n; }
    unacked() { let n = 0; for (const a of this.map.values()) if (a.active && !a.ack) n++; return n; }
    worstAt(locs) {
      // Lowest priority number = most serious. Returns 0 if none.
      let w = 0;
      for (const a of this.map.values()) {
        if (!a.active || !a.loc) continue;
        if (locs.includes(a.loc) && (w === 0 || a.pri < w)) w = a.pri;
      }
      return w;
    }
    at(locs) { return [...this.map.values()].filter((a) => a.active && locs.includes(a.loc)); }
    ack(n) { const a = this.list.find((x) => x.n === n); if (a) a.ack = true; }
    ackAll() { for (const a of this.map.values()) a.ack = true; }
  }
  OS.Alarms = Alarms;

  // Helpdesk tickets: complaints raised when a condition persists, closed when it has been clear a while.
  class Tickets {
    constructor(sim) {
      this.sim = sim;
      this.rules = [];
      this.open = [];
      this.closed = [];
      this.seq = 0;
      this.acc = 0;
    }
    rule(def) {
      this.rules.push(Object.assign({ persist: 1200, clear: 600, on: 0, off: 0, ticket: null }, def));
    }
    update(dt) {
      this.acc += dt;
      if (this.acc < 10) return;
      const step = this.acc;
      this.acc = 0;
      for (const r of this.rules) {
        let hit = false;
        try { hit = !!r.test(); } catch (e) { hit = false; }
        if (hit) { r.on += step; r.off = 0; } else { r.off += step; r.on = 0; }
        if (!r.ticket && r.on >= r.persist) {
          const tk = {
            n: ++this.seq, rule: r.id, title: typeof r.title === 'function' ? r.title() : r.title,
            text: typeof r.text === 'function' ? r.text() : r.text, loc: r.loc, from: r.from || 'Helpdesk',
            t: this.sim.t, state: 'open',
          };
          r.ticket = tk;
          this.open.unshift(tk);
          this.sim.stats.ticketsRaised++;
          this.sim.emit('ticket', tk);
        } else if (r.ticket && r.off >= r.clear) {
          const tk = r.ticket;
          tk.state = 'resolved';
          tk.tClosed = this.sim.t;
          this.open = this.open.filter((x) => x !== tk);
          this.closed.unshift(tk);
          if (this.closed.length > 100) this.closed.length = 100;
          r.ticket = null;
          this.sim.stats.ticketsResolved++;
          this.sim.emit('resolved', tk);
        }
      }
    }
    atLoc(locs) { return this.open.filter((t) => locs.includes(t.loc)); }
  }
  OS.Tickets = Tickets;

  // Trend logs: ring buffers sampled every `int` sim-seconds.
  class Trends {
    constructor(sim, int = 30, n = 2880) {
      this.sim = sim;
      this.int = int;
      this.n = n;
      this.series = new Map();
      this.times = new Float64Array(n);
      this.count = 0;
      this.acc = int; // sample at start
    }
    add(key, label, units, get, opts = {}) {
      this.series.set(key, { key, label, units, get, buf: new Float32Array(this.n), ...opts });
    }
    update(dt) {
      this.acc += dt;
      if (this.acc < this.int) return;
      this.acc = 0;
      const i = this.count % this.n;
      this.times[i] = this.sim.t;
      for (const s of this.series.values()) {
        let v = NaN;
        try { v = +s.get(); } catch (e) { v = NaN; }
        s.buf[i] = v;
      }
      this.count++;
    }
    // Returns {t:[], v:[]} for the last `span` seconds.
    read(key, span) {
      const s = this.series.get(key);
      if (!s) return null;
      const n = Math.min(this.count, this.n);
      const t = [], v = [];
      const now = this.sim.t;
      // Oldest to newest.
      for (let k = 0; k < n; k++) {
        const idx = (this.count - n + k) % this.n;
        const tt = this.times[idx];
        if (now - tt > span) continue;
        t.push(tt);
        v.push(s.buf[idx]);
      }
      return { t, v, s };
    }
  }
  OS.Trends = Trends;

  class Sim {
    constructor() {
      this.listeners = {};
      this.reset({});
    }
    reset(o) {
      this.season = o.season || 'winter';
      this.t = (o.day || 0) * 86400 + (o.hour != null ? o.hour : 6.5) * 3600;
      this.t0 = this.t;
      this.rng = OS.rng(o.seed || 7);
      this.oatOffset = o.oatOffset || 0; // scenario shift of the daily curve
      this.oatDrift = 0; // slow random wander
      this.oatOverride = null; // function(sim) -> °C, used by scripted weather
      this.alarms = new Alarms(this);
      this.tickets = new Tickets(this);
      this.trends = new Trends(this);
      this.timeline = []; // scripted events [{at, fn, done}]
      this.stats = {
        ticketsRaised: 0, ticketsResolved: 0, repairs: 0, nff: 0, inspections: 0,
        comfortOk: 0, comfortAll: 0, kwh: 0, gasKwh: 0, waterL: 0, elecCost: 0,
      };
      this.paused = false;
    }
    on(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); }
    emit(ev, data) { (this.listeners[ev] || []).forEach((f) => { try { f(data); } catch (e) { console.error(e); } }); }

    get hour() { return (((this.t % 86400) + 86400) % 86400) / 3600; }
    get day() { return ((Math.floor(this.t / 86400) % 7) + 7) % 7; }
    get weekday() { return this.day < 5; }
    get dayName() { return OS.DAYS[this.day]; }
    dayNameOf(t) { return OS.DAYS[((Math.floor(t / 86400) % 7) + 7) % 7]; }
    get clock() { return OS.hhmm(this.t); }
    get S() { return OS.SEASONS[this.season]; }

    // Outside air temperature: daily swing peaking mid-afternoon, plus a slow wander.
    get oat() {
      if (this.oatOverride) return this.oatOverride(this);
      const s = this.S;
      const h = this.hour;
      return s.mean + this.oatOffset + this.oatDrift + s.amp * Math.cos((2 * Math.PI * (h - 15)) / 24);
    }
    // 0..1 sun strength on a facade. orient: 'N','S','SE','SW'.
    sun(orient) {
      const s = this.S;
      const h = this.hour;
      if (h <= s.rise || h >= s.set) return 0;
      const day = (h - s.rise) / (s.set - s.rise); // 0..1 across daylight
      const alt = Math.sin(Math.PI * day);
      let face = 0.15; // north gets diffuse light only
      if (orient === 'SE') face = 0.25 + 0.75 * Math.max(0, Math.cos(Math.PI * (day - 0.3)));
      else if (orient === 'SW') face = 0.25 + 0.75 * Math.max(0, Math.cos(Math.PI * (day - 0.7)));
      else if (orient === 'S') face = 1;
      return OS.clamp(alt * face * s.solar, 0, 1);
    }
    daylight() {
      const s = this.S, h = this.hour;
      if (h <= s.rise - 0.6 || h >= s.set + 0.6) return 0;
      return OS.clamp(Math.sin((Math.PI * (h - s.rise + 0.6)) / (s.set - s.rise + 1.2)), 0, 1);
    }

    at(time, fn, label) { this.timeline.push({ at: time, fn, label, done: false }); }

    step(dt) {
      // Slow random walk on the weather.
      this.oatDrift = OS.clamp(this.oatDrift + (this.rng() - 0.5) * 0.004 * dt, -1.5, 1.5);
      for (const ev of this.timeline) {
        if (!ev.done && this.t >= ev.at) {
          ev.done = true;
          try { ev.fn(this); } catch (e) { console.error(e); }
        }
      }
      this.t += dt;
    }
  }
  OS.Sim = Sim;
})(typeof window !== 'undefined' ? window : globalThis);
