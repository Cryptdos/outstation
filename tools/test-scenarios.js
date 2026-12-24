// Plays each scenario headless: first leaving the fault, then applying the intended fix.
const path = require('path');
for (const f of ['util', 'sim', 'plant', 'building', 'faults', 'scenarios', 'bench']) require(path.join(__dirname, '..', 'js', f + '.js'));
const OS = globalThis.OS;
const run = (B, sec) => { for (let i = 0; i < sec; i++) { B.step(1); if (i % 5 === 0) OS.checkGoals(B); } };
const goals = (B) => B.scenario.goals.map((g, i) => (B.st.goals[i] ? '✔' : '·') + ' ' + g.text).join('\n   ');
const sum = (B) => `${B.sim.dayName} ${B.sim.clock} OAT ${OS.f1(B.oat)} | LTHW ${OS.f1(B.lthw.T)} a${OS.f2(B.lthw.alpha)} | AHU ${B.ahu.mode}${B.ahu.frostTrip ? ' FROST' : ''} | comfort ${OS.f0(B.comfortNow)} | alarms ${B.sim.alarms.count()} tickets ${B.sim.tickets.open.length}`;
const fixes = {
  monday: (B) => { B.visited.add('energy'); B.visited.add('ahu'); B.visited.add('head'); B.st['open:pump'] = true; },
  coldsnap: (B) => { B.eq.P2B.hoa = 'AUTO'; B.eq.P2A.reset(); B.lthw.ds2.resetFails(); },
  coldsnap2: (B) => { B.ahu.resetFrost(); B.ahu.resetFault(); },
  hot4: (B) => { B.floor(4).zones[3].repair(); },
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
};
const only = process.argv[2];
for (const sc of OS.SCENARIOS) {
  if (only && sc.id !== only) continue;
  if (sc.sandbox) continue;
  const t0 = Date.now();
  const B = OS.newScenario(sc);
  console.log('\n=== ' + sc.title + ' (' + (Date.now() - t0) + ' ms setup)');
  console.log(' start:', sum(B));
  run(B, 2 * 3600);
  console.log(' +2h no fix:', sum(B));
  console.log('   alarms:', B.sim.alarms.active().map((a) => a.text).join(' | '));
  console.log('   tickets:', B.sim.tickets.open.map((t) => t.title).join(' | '));
  if (fixes[sc.id]) fixes[sc.id](B);
  run(B, 1800);
  if (fixes[sc.id + '2']) fixes[sc.id + '2'](B);
  if (fixes[sc.id + 'b']) fixes[sc.id + 'b'](B);
  run(B, 2.5 * 3600);
  console.log(' after fix +3h:', sum(B));
  console.log('   alarms:', B.sim.alarms.active().map((a) => a.text).join(' | '));
  console.log('   goals:\n   ' + goals(B));
  console.log('   DONE:', B.st.done, 'stats', JSON.stringify({ r: B.sim.stats.repairs, nff: B.sim.stats.nff }));
}
