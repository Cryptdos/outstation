// FCU programs: faults made in a controller's function blocks, and the fixes made from the laptop.
// Run: node tools/test-program.js
for (const f of ['util', 'sim', 'plant', 'io', 'meter', 'logic', 'trail', 'checks', 'building', 'faults', 'scenarios']) require('../js/' + f + '.js');
const OS = globalThis.OS;
let fails = 0;
const check = (name, ok, extra) => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra !== undefined ? '  (' + extra + ')' : '')); if (!ok) fails++; };
const run = (B, s) => { for (let i = 0; i < s; i++) B.step(1); };
const fresh = (o) => { const B = new OS.Building(Object.assign({ season: 'winter', day: 2, hour: 9.5, seed: 11 }, o)); B.prewarm(3 * 3600); return B; };

// Heating PI direct acting: first thing on a cold morning the valve stays shut and the room stays cold.
let B = fresh({ hour: 7.5 });
let z = B.zone('FCU-3-N2');
z.strat.setParam('HPI', 'act', 'dir');
z.T = 16.8; z.Ts = 16.4;
run(B, 1800);
check('heating PI set to direct: 30 minutes later the room is still cold', z.T < z.sp - 1.5, `${OS.f1(z.T)} °C, setpoint ${OS.f1(z.sp)}`);
check('…and its heating valve is shut', z.hvCmd < 5, OS.f0(z.hvCmd) + ' %');
check('…the PI block outputs nothing', z.strat.out('HPI') < 1, OS.f1(z.strat.out('HPI')));
check('…and the strategy counts one change from standard', z.strat.changed === 1);
z.strat.setParam('HPI', 'act', 'rev');
run(B, 120);
check('set back to reverse acting: the heating valve opens', z.hvCmd > 30, OS.f0(z.hvCmd) + ' %');
z.strat.standard();
check('download the standard strategy: no changes left', z.strat.changed === 0);

// The tenant's knob not linked into the setpoint.
B = fresh();
z = B.zone('FCU-2-S3');
z.strat.unlink('ADD1', 'b');
z.adj = 3;
run(B, 60);
check('knob unlinked in the program: turning it up to +3 does nothing', Math.abs(z.sp - B.fcuSp) < 0.01, `setpoint ${OS.f1(z.sp)}, building ${OS.f1(B.fcuSp)}`);
z.strat.standard();
run(B, 60);
check('standard strategy: the knob counts again', Math.abs(z.sp - (B.fcuSp + 3)) < 0.01, OS.f1(z.sp));

// Heating and cooling outputs swapped in the program: heat demand drives the cooling valve.
B = fresh();
z = B.zone('FCU-4-N1');
z.strat.link('AO1', 'a', 'CVM');
z.strat.link('AO2', 'a', 'HVM');
z.T = 19; z.Ts = 18.8;
run(B, 300);
check('outputs swapped: a cold room opens its cooling valve', z.cvCmd > 20 && z.hvCmd < 5, `heating ${OS.f0(z.hvCmd)} %, cooling ${OS.f0(z.cvCmd)} %`);

// Window contact inverted in the program: off with the window shut.
B = fresh();
z = B.zone('FCU-5-S2');
z.strat.link('OFF', 'a', '!WIN');
run(B, 60);
check('window input inverted: the FCU is off with the window shut', /window/i.test(z.mode) && !z.window, z.mode);
check('…while the controller still reads the contact as shut', z.winSeen === false);

// Standby delay 0 s: standby as soon as the PIR drops out, in office hours.
B = fresh({ hour: 10.5 });
z = B.zone('FCU-6-N3');
B.io.liftPt('FCU-6-N3|PIR'); // nobody seen
run(B, 60);
check('standard program: an empty zone is not in standby after a minute', z.strat.out('STB') === false);
z.strat.link('T20', 'b', 0);
run(B, 5);
check('standby delay set to 0 s: it goes to standby at once', z.strat.out('STB') === true);
B.io.okPt('FCU-6-N3|PIR');

// Every program fault in the break-it menu applies cleanly.
for (const f of OS.FAULTS.filter((x) => x.group === 'FCU program')) {
  const B2 = fresh();
  try { f.apply(B2, 3); run(B2, 30); check(`break it: ${f.name}`, B2.zones.some((zz) => zz.strat.changed > 0)); } catch (e) { check(`break it: ${f.name}`, false, e.message); }
}

console.log(fails ? `\n${fails} FAILED` : '\nALL OK');
process.exit(fails ? 1 : 0);
