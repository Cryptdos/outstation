// Sweep: work every hand on every piece of kit, one at a time, and list the ones that change nothing
// (nothing in the kit's own status or points, its parent's, or the building's alarms).
// node tools/sweep-hands.js [filter]
const path = require('path');
for (const f of ['util', 'sim', 'plant', 'io', 'meter', 'logic', 'trail', 'checks', 'building', 'faults', 'scenarios', 'wiring']) require(path.join(__dirname, '..', 'js', f + '.js'));
const OS = globalThis.OS;
const only = process.argv[2] ? new RegExp(process.argv[2]) : null;

const fresh = (season) => { const B = new OS.Building({ season: season || 'winter', day: 2, hour: 10, seed: 5 }); B.prewarm(1200); return B; };
const RUN = 180;
const snap = (B, eq) => {
  const parts = [];
  const one = (e) => {
    if (!e) return;
    try { parts.push(JSON.stringify(e.status ? e.status() : '')); } catch (x) { parts.push('st!'); }
    try { for (const p of e.points ? e.points() : []) parts.push(p.tag + '=' + (typeof p.v === 'function' ? p.v() : p.v)); } catch (x) { parts.push('pt!'); }
  };
  one(eq);
  one(eq.parent || (eq.unit && B.eq[eq.unit.id]));
  for (const a of B.sim.alarms.active()) parts.push('A:' + a.text);
  return parts;
};
const diff = (a, b) => { const sa = new Set(a); return b.filter((x) => !sa.has(x)).length + a.filter((x) => !new Set(b).has(x)).length; };
const tryVals = (h, eq, k) => {
  switch (h.kind) {
    case 'iso': case 'shut': case 'toggle': return [!eq.hand[k]];
    case 'pos': return [eq.hand[k] == null ? 0 : null, 100];
    case 'sens': return h.opts || ['open', 'short'];
    case 'opt': return (h.opts || h.options || []).map((o) => (Array.isArray(o) ? o[0] : o && o.v !== undefined ? o.v : o)).filter((v) => v !== (eq.hand[k] == null ? null : eq.hand[k]));
    default: return [true];
  }
};

let quiet = 0, total = 0;
for (const season of (process.env.SEASONS || 'winter').split(',')) {
  const B0 = fresh(season);
  // One of each kind: FCU-1-N1 stands for every fan coil, LEAK-1 for every floor's.
  const seen = new Set();
  const ids = Object.keys(B0.eq).filter((id) => B0.eq[id].hands && Object.keys(B0.eq[id].hands).length && (!only || only.test(id))).filter((id) => { const c = id.replace(/\d+/g, '#') + B0.eq[id].type; if (seen.has(c)) return false; seen.add(c); return true; });
  // What each would do anyway: one twin run without any hand.
  const T = fresh(season);
  for (let i = 0; i < 30 + RUN; i++) T.step(1);
  T.alarms();
  const twins = {};
  for (const id of ids) twins[id] = snap(T, T.eq[id]);
  for (const id of ids) {
    for (const k of Object.keys(B0.eq[id].hands)) {
      const h = B0.eq[id].hands[k];
      for (const v of tryVals(h, B0.eq[id], k)) {
        const B = fresh(season), eq = B.eq[id];
        for (let i = 0; i < 30; i++) B.step(1);
        B.alarms();
        if (v === null) delete eq.hand[k]; else eq.hand[k] = v;
        for (let i = 0; i < RUN; i++) B.step(1);
        B.alarms();
        const after = snap(B, eq);
        const twin = twins[id];
        total++;
        const d = diff(twin, after);
        if (d === 0) { quiet++; console.log(`QUIET ${season} ${id} ${h.kind}:${k}=${JSON.stringify(v)}  (${eq.type}) ${h.label || ''}`); }
      }
    }
  }
}
console.log(`${quiet} of ${total} hand moves changed nothing visible`);
