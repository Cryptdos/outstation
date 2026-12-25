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
      if (ch.events.length >= 60) { ch.quiet++; return; }
      const e = Object.assign({ t }, ev);
      ch.events.push(e);
      this.count++;
      this.last = { e, ch };
    }
    // Once a game second, while a chain is open: what changed since last time?
    tick() {
      const ch = this.cur, t = this.B.sim.t;
      if (!ch || t > this.until || !this.pts) return;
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
