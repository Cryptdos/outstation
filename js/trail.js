/* Outstation — "What happened": after someone changes something, follow what the building does about it, wherever
   that happens, so cause and effect can be seen even when the effect is in another room. No DOM. */
(function (G) {
  const OS = G.OS;
  const fmt = (v, u) => (v === true ? 'ON' : v === false ? 'OFF' : typeof v === 'number' ? (isFinite(v) ? (Math.abs(v) >= 100 ? OS.f0(v) : OS.f1(v)) + (u ? ' ' + u : '') : '—') : v == null ? '—' : String(v));
  const DIGITAL = /^(DI|DO|BV|MV)$/;

  class Trail {
    constructor(B) {
      this.B = B;
      this.chains = []; // newest first: { n, t0, text, loc, eq, events: [{ t, text, loc, eq, kind }] }
      this.cur = null;
      this.until = 0;
      this.seq = 0;
      this.count = 0; // every effect noted so far, for the laptop's badge and the ripple line
      this.last = null; // the newest effect, with its chain
      this.pts = null;
      B.sim.on('alarm', (a) => this.note({ kind: a.pri === 1 ? 'alarm1' : 'alarm', text: 'Alarm: ' + a.text, loc: a.loc }));
      B.sim.on('alarmClear', (a) => this.note({ kind: 'clear', text: 'Alarm cleared: ' + a.text, loc: a.loc }));
    }
    // Every digital and multi-state point in the building (what the head end would show changing), plus the
    // analogue points of whatever was touched.
    build() {
      this.pts = [];
      for (const id in this.B.eq) {
        const eq = this.B.eq[id];
        let pts = [];
        try { pts = eq.points(); } catch (e) { continue; }
        for (const p of pts) this.pts.push({ eq, p, digital: DIGITAL.test(p.kind), last: undefined, lastT: -1e9 });
      }
    }
    // Someone did something: start a new chain and watch the building for the next 15 minutes of game time.
    act(text, o = {}) {
      if (!this.pts) this.build();
      const t = this.B.sim.t;
      const eq = o.eq ? this.B.eq[o.eq] : null;
      const ch = { n: ++this.seq, t0: t, text, loc: o.loc || (eq && eq.loc) || null, eq: o.eq || null, events: [], quiet: 0 };
      this.chains.unshift(ch);
      if (this.chains.length > 6) this.chains.length = 6;
      this.cur = ch;
      this.until = t + (o.for || 900);
      // Close to the touched kit: its analogue points count too, and its noisy points are not filtered out.
      const near = (e) => !!ch.eq && (e.id === ch.eq || e.id.startsWith(ch.eq + '.') || ch.eq.startsWith(e.id + '.'));
      for (const w of this.pts) {
        w.near = near(w.eq);
        w.watch = w.digital || w.near;
        w.last = this.read(w);
        w.lastT = -1e9;
      }
      // The building as a whole, as a head end's summary page shows it: what one point at a time would never show.
      this.agg = {};
      for (const a of this.aggs()) this.agg[a.k] = a.v;
      this.aggT = t;
      // Energy waste that was already there does not count as an effect; new waste does.
      this.wasteSeen = new Set(this.waste().map((w) => w.key));
    }
    waste() {
      try { return (this.B.energyWatch ? this.B.energyWatch() : []).map((w) => ({ key: w.text.replace(/[\d.,]+/g, '#'), text: w.text, loc: w.loc })); } catch (e) { return []; }
    }
    aggs() {
      const B = this.B, zs = B.zones || [];
      let cool = 0, heat = 0, sum = 0;
      for (const z of zs) { sum += z.T; if (z.cvCmd > 10) cool++; if (z.hvCmd > 10) heat++; }
      const n = zs.length;
      return [
        { k: 'cool', text: 'Fan coils cooling', v: cool, of: n, step: Math.max(4, n * 0.08) },
        { k: 'heat', text: 'Fan coils heating', v: heat, of: n, step: Math.max(4, n * 0.08) },
        { k: 'zt', text: 'Average office temperature', v: n ? sum / n : NaN, u: '°C', step: 0.3 },
        { k: 'lthw', text: 'Heating load on the boilers', v: B.lthw ? B.lthw.loadShown || 0 : 0, u: 'kW', step: 25, rel: 0.35 },
        { k: 'chw', text: 'Cooling load on the chillers', v: B.chw ? B.chw.loadShown || 0 : 0, u: 'kW', step: 15, rel: 0.3 },
        { k: 'kw', text: 'Building electrical load', v: B.kw || 0, u: 'kW', step: 30, rel: 0.2 },
      ];
    }
    read(w) { try { return w.p.get(); } catch (e) { return undefined; } }
    // Points that change all day on their own, and would bury the real effects.
    noisy(w, a, b) {
      const tag = w.p.tag, type = w.eq.type;
      if (w.near) return false;
      if (tag === 'PIR' || tag === 'POLLS' || tag === 'ERR') return true;
      if (type === 'fcu' && (tag === 'FAN' || tag === 'VENT')) return true;
      if (type === 'fcu' && tag === 'MODE') return !(a === 'Off' || b === 'Off' || a === 'Protection' || b === 'Protection');
      return false;
    }
    note(ev) {
      const ch = this.cur, t = this.B.sim.t;
      if (!ch || t > this.until) return;
      // Building summaries always get in; single points stop at 60.
      if (ch.events.length >= (ev.kind === 'agg' || /^alarm|clear/.test(ev.kind) ? 90 : 60)) { ch.quiet++; return; }
      // The same reading from a point and its alias (AHU-01 and AHU-01.HC both show the heating valve): note it once.
      const tail = (x) => x.replace(/^[^·]*· /, '');
      if (ev.eq && ch.events.some((o) => o.t === t && o.eq && o.eq !== ev.eq && tail(o.text) === tail(ev.text))) return;
      const e = Object.assign({ t }, ev);
      ch.events.push(e);
      this.count++;
      this.last = { e, ch };
    }
    // Once a game second, while a chain is open: what changed since last time?
    tick() {
      const ch = this.cur, t = this.B.sim.t;
      if (!ch || t > this.until || !this.pts) return;
      // Every half minute: has the building as a whole moved since it was last noted?
      if (this.agg && t - this.aggT >= 30) {
        this.aggT = t;
        for (const a of this.aggs()) {
          const old = this.agg[a.k];
          if (!isFinite(a.v) || !isFinite(old)) continue;
          const d = a.v - old;
          if (Math.abs(d) < a.step && !(a.rel && old > 20 && Math.abs(d) >= Math.max(a.step * 0.5, Math.abs(old) * a.rel))) continue;
          this.agg[a.k] = a.v;
          const f = (v) => (a.of ? Math.round(v) + ' of ' + a.of : (a.u === '°C' ? OS.f1(v) : OS.f0(v)) + ' ' + a.u);
          this.note({ kind: 'agg', text: `Building: ${a.text.toLowerCase()} ${d > 0 ? 'up' : 'down'} to ${f(a.v)} (was ${f(old)})` });
        }
        for (const w of this.waste()) if (!this.wasteSeen.has(w.key)) { this.wasteSeen.add(w.key); this.note({ kind: 'agg', text: 'Energy: ' + w.text, loc: w.loc }); }
      }
      for (const w of this.pts) {
        if (!w.watch) continue;
        const v = this.read(w), old = w.last;
        if (v === old) continue;
        if (typeof v === 'number' && typeof old === 'number') {
          // An analogue point near the change: only a real step counts, not drift.
          const step = Math.abs(v - old), big = step >= Math.max(2, Math.abs(old) * 0.1) || (v <= -39.9) !== (old <= -39.9) || (old !== 0 && v === 0) || (old === 0 && v !== 0);
          if (!big) continue;
        }
        w.last = v;
        if (this.noisy(w, old, v)) continue;
        if (t - w.lastT < 20 && !w.near) continue; // the same point flapping
        if (w.near && !w.digital && typeof v === 'number' && t - w.lastT < 12) { w.last = old; continue; } // a valve stroking: every few seconds is enough
        w.lastT = t;
        this.note({ kind: w.near ? 'near' : 'pt', text: `${w.eq.id} · ${w.p.desc}: ${fmt(v, w.p.units)}${old !== undefined ? ` (was ${fmt(old, w.p.units)})` : ''}`, loc: w.eq.loc, eq: w.eq.id });
      }
    }
    get watching() { return !!this.cur && this.B.sim.t <= this.until; }
    left() { return Math.max(0, this.until - this.B.sim.t); }
    stop() { this.until = 0; }
  }
  OS.Trail = Trail;
})(typeof window !== 'undefined' ? window : globalThis);
