// Runs the simulation without a browser. Usage: node tools/headless.js [season] [startHour] [hours]
const path = require('path');
for (const f of ['util', 'sim', 'plant', 'io', 'meter', 'logic', 'trail', 'checks', 'building', 'faults']) require(path.join(__dirname, '..', 'js', f + '.js'));
const OS = globalThis.OS;
const season = process.argv[2] || 'winter';
const start = +(process.argv[3] || 5);
const hours = +(process.argv[4] || 14);
const B = new OS.Building({ season, day: 0, hour: start, seed: 3 });
let t0 = Date.now();
B.prewarm(10 * 3600);
console.log('prewarm ms', Date.now() - t0);
const f1 = (v) => OS.f1(v);
const row = () => {
  const L = B.lthw, A = B.ahu, z = B.floor(4).south;
  console.log([B.sim.clock, 'OAT', f1(B.oat), '| LTHW', f1(L.T), '/', f1(L.Tr), 'sp', f1(L.sp), 'dp', f1(L.dp), 'spd', OS.f0(L.p2a.spd), 'B1', OS.f0(L.b1.fire), 'B2', OS.f0(L.b2.fire), 'P', OS.f2(L.pu.P),
    '| AHU', A.mode + (A.purge ? '(purge)' : ''), 'SAT', f1(A.Tsa), 'sp', f1(A.satSpNow), 'Thr', f1(A.Thr), 'hr', OS.f0(A.wheel), 'Qhr', OS.f0(A.Qhr), 'Thc', f1(A.Thc), 'hv', OS.f0(A.cmd.hv), 'P', OS.f0(A.P), '/', OS.f0(A.dspSpNow), 'Q', OS.f2(A.Q), 'kW', f1(A.kwe), A.frostTrip ? 'FROST' : '',
    '| L4S', z.map((q) => f1(q.T) + (q.hvCmd > 0 ? 'h' + OS.f0(q.hvCmd) : '') + (q.cvCmd > 0 ? 'c' + OS.f0(q.cvCmd) : '')).join(' '), 'co2', OS.f0(Math.max(...B.zones.map((q) => q.co2))), 'dmp', OS.f2(B.floor(4).damper), 'avg', f1(B.avgOfficeT()),
    '| kW', OS.f0(B.kw), 'gas', OS.f0(B.gasKw), 'CHW', f1(B.chw.T), B.chw.enable ? 'ON' : 'off', '| alarms', B.sim.alarms.count(), 'tickets', B.sim.tickets.open.length].join(' '));
};
t0 = Date.now();
const steps = hours * 3600;
for (let i = 0; i < steps; i++) {
  if (i % 1800 === 0) row();
  B.step(1);
}
row();
console.log('run ms', Date.now() - t0, 'for', hours, 'h');
console.log('Active alarms:', B.sim.alarms.active().map((a) => a.text));
console.log('Tickets:', B.sim.tickets.open.map((t) => t.title));
console.log('Comfort', f1(B.comfort), 'kWh', OS.f0(B.sim.stats.kwh), 'gas kWh', OS.f0(B.sim.stats.gasKwh));
