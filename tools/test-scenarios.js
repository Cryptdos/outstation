// Plays each scenario headless: first leaving the fault, then applying the intended fix.
const path = require('path');
for (const f of ['util', 'sim', 'plant', 'io', 'meter', 'logic', 'trail', 'checks', 'building', 'faults', 'scenarios', 'bench', 'wiring']) require(path.join(__dirname, '..', 'js', f + '.js'));
const OS = globalThis.OS;
const run = (B, sec) => { for (let i = 0; i < sec; i++) { B.step(1); if (i % 5 === 0) OS.checkGoals(B); } };
const goals = (B) => B.scenario.goals.map((g, i) => (B.st.goals[i] ? '✔' : '·') + ' ' + g.text).join('\n   ');
const sum = (B) => `${B.sim.dayName} ${B.sim.clock} OAT ${OS.f1(B.oat)} | LTHW ${OS.f1(B.lthw.T)} a${OS.f2(B.lthw.alpha)} | AHU ${B.ahu.mode}${B.ahu.purge ? ' purge' : ''}${B.ahu.frostTrip ? ' FROST' : ''} hr ${OS.f0(B.ahu.Qhr)}kW | avg ${OS.f1(B.avgOfficeT())} | comfort ${OS.f0(B.comfortNow)} | gas ${OS.f0(B.sim.stats.gasKwh)}kWh | alarms ${B.sim.alarms.count()} tickets ${B.sim.tickets.open.length}`;
const fixes = {
  monday: (B) => { B.visited.add('energy'); B.visited.add('ahu'); B.visited.add('head'); B.st['open:pump'] = true; },
  coldsnap: (B) => { B.eq.P2B.hoa = 'AUTO'; B.eq.P2A.reset(); B.lthw.ds2.resetFails(); },
  coldsnap2: (B) => { B.ahu.resetFrost(); B.ahu.resetFault(); },
  hot4: (B) => { B.zone('FCU-4-S4').repair(); },
  lights: (B) => { B.floor(2).lightMode = 'AUTO'; B.eq['LTG-5'].repair(); },
  leak3: (B) => { B.eq['WV-3'].def.actions(B.eq['WV-3'])[0].fn(); },
  leak3b: (B) => { B.eq['LEAK-3'].repair(); B.eq['WV-3'].repair(); B.floor(3).leakWet = false; B.eq['WV-3'].manualClosed = false; B.floor(3).valveCmdClosed = false; },
  offline: (B) => { B.visited.add('net'); B.eq['NET:FC-6'].repair(); },
  flaky: (B) => { B.eq['NET:FC-7'].repair(); B.eq['NET:FC-8'].repair(); },
  firedrill: (B) => { B.visited.add('fire'); },
  firedrill2: (B) => { B.fire.silence(); B.fire.reset(); B.eq['FD-2'].repair(); B.floor(2).fireDamper = true; },
  powercut: (B) => { B.chw.c1.reset(); B.chw.c2.reset(); },
  sump: (B) => { B.eq['SP-2'].hoa = 'HAND'; },
  sump2: (B) => { B.eq['LS-01'].repair(); B.eq['SP-1'].repair(); B.eq['SP-1'].reset(); B.eq['SP-2'].hoa = 'AUTO'; },
  overrides: (B) => { B.eq.P1A.hoa = 'AUTO'; for (const o of B.overrides()) delete B.eq[o.id].ovr[o.tag]; },
  overrides2: (B) => { B.ahu.resetFrost(); },
  snagging: (B) => { B.eq['AHU-01.SAT'].repair(); B.eq['AHU-01.HC'].repair(); },
  overflow: (B) => { B.st['insp:CWST'] = true; B.eq.CWST.repair(); },
  belt: (B) => { B.st['insp:AHU-01.SF'] = true; B.eq['AHU-01.SF'].repair(); B.ahu.resetFault(); },
  slowleak: (B) => { B.st['insp:PU-01'] = true; B.eq['PU-01'].repair(); },
  mstp: (B) => { B.zone('FCU-5-S2').repair(); B.zone('FCU-5-S5').faults.noTerm = false; B.st['meter:bus:L5S:ohm'] = true; },
  wheel: (B) => { B.st['insp:AHU-01.HR'] = true; B.eq['AHU-01.HR'].repair(); },
  heatwave: (B) => { B.eff.purge = true; },
  condense: (B) => { B.visited.add('energy'); B.putBack('LTHW', 'byp'); B.eff.wcomp = true; },
  comms: (B) => { const C = B.comms; const du = C.a.faults.condFan ? C.a : C.b, sb = du === C.a ? C.b : C.a; B.st['insp:' + du.id] = true; B.putBack(sb.id, 'iso'); C.fail = [false, false]; },
  comms2: (B) => { const C = B.comms; const du = C.a.faults.condFan ? C.a : C.b; du.repair(); du.reset(); },
  kitchen: (B) => { B.st['open:kitchen'] = true; B.eq.KEF.repair(); delete B.kit.hand.tap; },
  kitchen2: (B) => { B.kit.pressReset(); },
  fried: (B) => { B.st['panel:FCU-5-N3'] = true; B.st['meter:FCU-5-N3|RT:vdc:lift'] = true; B.io.pull('FCU-5-N3|RT'); B.io.push('FCU-5-N3|RT', 'FCU-5-N3:UI6'); B.io.remap('FCU-5-N3:UI1', 'FCU-5-N3:UI6'); },
  commission: (B) => {
    // What a commissioner does: fix the wiring found wrong, then prove each point in turn.
    const z = B.zone('FCU-7-S4'), io = B.io, run = (n) => { for (let i = 0; i < n; i++) B.step(1); };
    B.st['panel:FCU-7-S4'] = true; B.st['kit:FCU-7-S4'] = true;
    io.asDrawn(io.at('FCU-7-S4|HTG').key); io.asDrawn(io.at('FCU-7-S4|CLG').key); io.asDrawn(io.at('FCU-7-S4|WIN').key);
    run(5);
    z.adj = 1; run(5); z.adj = -1; run(5); z.adj = 0;
    z.waveT = 45; run(70);
    z.window = true; run(5); z.window = false; run(5);
    z.ovr.HTG = 100; z.ovr.CLG = 0; run(100); z.ovr.HTG = 0; run(100);
    z.ovr.CLG = 100; run(100); z.ovr.CLG = 0; run(100);
    for (const sp of [1, 2, 3]) { z.ovr.FAN = sp; run(5); }
    z.ovr.VENT = true; run(60); z.ovr.VENT = false; run(60);
    z.ovr = {};
  },
  scaling: (B) => { B.st['kit:AHU-01.DSP'] = true; B.st['meter:AHU-01.DSP|DSP:ma:lift'] = true; B.io.setRange(B.io.at('AHU-01.DSP|DSP').key, 0, 1000); },
  curve: (B) => { B.st['kit:FCU-2-S3'] = true; B.io.pull('FCU-2-S3|RT'); B.st['meter:FCU-2-S3|RT:ohm:lift'] = true; B.io.setType(B.io.at('FCU-2-S3|RT').key, '20k'); B.io.land(B.io.at('FCU-2-S3|RT').key); },
  deadfloor: (B) => { B.st['panel:FC-3'] = true; B.io.jumps.slice().forEach((j) => B.io.dropJump(j.id)); B.io.fixFuse('FC-3'); },
  wrongway: (B) => { B.st['prog:FCU-3-N2'] = true; B.zone('FCU-3-N2').strat.standard(); },
  meter: (B) => { B.st['open:sensor'] = true; B.st['meter:TT-COMMS|T:ohm:lift'] = true; B.eq['TT-COMMS'].repair(); },
  pumpwire: (B) => { B.st['wires:P2B'] = true; B.putBack('P2B', 'wire:' + B.io.at('P2B|RUN').key); B.lthw.ds2.resetFails(); },
  wincontact: (B) => { B.st['wires:FCU-6-S5'] = true; B.putBack('FCU-6-S5', 'wire:' + B.io.at('FCU-6-S5|WIN').key); },
  crossed: (B) => { B.st['ctlL:OS-01'] = true; B.io.asDrawn(B.io.at('TT-LTHW|TF').key); },
  firstfix: (B) => {
    // What a player does: visit the bench, prove the supply, wire to the schedule, set up the inputs, then test.
    B.visited.add('wiring'); B.st['wmeter:G|G0'] = true;
    const W = B.wiring;
    [['TS.1', 'UI1'], ['TS.2', 'M1'], ['PT.+', 'DC'], ['PT.-', 'UI2'], ['VA.2', 'G'], ['VA.1', 'G0'], ['VA.3', 'AO1'], ['VA.5', 'UI3'],
      ['G', 'C1'], ['NO1', 'FS.A1'], ['FS.A2', 'G0'], ['AF.C', 'M4'], ['AF.NO', 'UI4']].forEach(([a, b]) => W.connect(a, b));
    Object.assign(W.cfg, { UI2: { type: 'ma', lo: 0, hi: 500 }, UI3: { type: 'v', lo: 0, hi: 100 }, UI4: { type: 'di' } });
    W.do1 = true; W.ao = 50;
    for (let i = 0; i < 60; i++) W.step(1);
    W.do1 = false; for (let i = 0; i < 5; i++) W.step(1);
  },
  frozen: (B) => { B.st['insp:TH-2'] = true; B.putBack('TH-3', 'iso'); B.eq['TH-2'].repair(); },
  legionella: (B) => {
    B.st['open:dhw'] = true;
    for (const p of [B.dhw.sa, B.dhw.sb]) { if (p.hand.iso) B.putBack(p.id, 'iso'); }
    B.dhw.ds.resetFails();
    B.eq.P6.repair(); B.eq.P6.reset();
    B.dhw.startPast();
  },
  hours: (B) => { B.floor(3).sched = null; B.sched.ahu.days = [1, 1, 1, 1, 1, 0, 0]; B.eff.setback = 14; B.holidays.add(7); },
  fight: (B) => { B.st['insp:FCU-5-N2'] = true; B.zone('FCU-5-N2').repair(); },
};
// How long to wait before the fix, between the two fixes, and after them (seconds).
const plans = {
  heatwave: { before: 900, mid: 0, after: 12 * 3600 },
  hours: { before: 900, mid: 0, after: 3.5 * 3600 },
  condense: { before: 900, mid: 0, after: 2 * 3600 },
  legionella: { before: 900, mid: 0, after: 3 * 3600 },
  comms: { before: 600, mid: 1800, after: 3600 },
  frozen: { before: 600, mid: 0, after: 3 * 3600 },
  meter: { before: 600, mid: 0, after: 3600 },
  kitchen: { before: 600, mid: 120, after: 900 },
  firstfix: { before: 60, mid: 0, after: 60 },
  pumpwire: { before: 600, mid: 0, after: 900 },
  wincontact: { before: 600, mid: 0, after: 2 * 3600 },
  crossed: { before: 900, mid: 0, after: 900 },
  wrongway: { before: 900, mid: 0, after: 2 * 3600 },
  fried: { before: 900, mid: 0, after: 2 * 3600 },
  deadfloor: { before: 600, mid: 0, after: 900 },
  curve: { before: 1800, mid: 0, after: 3 * 3600 },
  commission: { before: 600, mid: 0, after: 300 },
  scaling: { before: 1800, mid: 0, after: 3600 },
};
const only = process.argv[2];
for (const sc of OS.SCENARIOS) {
  if (only && sc.id !== only) continue;
  if (sc.sandbox) continue;
  const t0 = Date.now();
  const B = OS.newScenario(sc);
  const plan = Object.assign({ before: 2 * 3600, mid: 1800, after: 2.5 * 3600 }, plans[sc.id]);
  const nofix = process.argv.includes('--nofix');
  console.log('\n=== ' + sc.title + (nofix ? ' — NO FIX' : '') + ' (' + (Date.now() - t0) + ' ms setup)');
  console.log(' start:', sum(B));
  run(B, plan.before);
  console.log(' before fix:', sum(B));
  console.log('   alarms:', B.sim.alarms.active().map((a) => a.text).join(' | '));
  console.log('   tickets:', B.sim.tickets.open.map((t) => t.title).join(' | '));
  if (fixes[sc.id] && !nofix) fixes[sc.id](B);
  run(B, plan.mid);
  if (!nofix) {
    if (fixes[sc.id + '2']) fixes[sc.id + '2'](B);
    if (fixes[sc.id + 'b']) fixes[sc.id + 'b'](B);
  }
  run(B, plan.after);
  console.log(' at the end:', sum(B));
  console.log('   alarms:', B.sim.alarms.active().map((a) => a.text).join(' | '));
  console.log('   goals:\n   ' + goals(B));
  console.log('   DONE:', B.st.done, 'stats', JSON.stringify({ r: B.sim.stats.repairs, nff: B.sim.stats.nff }));
}
