// Cause and effect: do something by hand on site, then check the building reacts the way it should.
const path = require('path');
for (const f of ['util', 'sim', 'plant', 'io', 'meter', 'logic', 'trail', 'checks', 'building', 'faults', 'scenarios', 'wiring']) require(path.join(__dirname, '..', 'js', f + '.js'));
const OS = globalThis.OS;

let fails = 0;
const check = (name, ok, got) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${got !== undefined ? '  (' + got + ')' : ''}`);
  if (!ok) fails++;
};
const run = (B, sec) => { for (let i = 0; i < sec; i++) B.step(1); B.alarms(); };
// A cold weekday morning with the building running normally.
const fresh = () => { const B = new OS.Building({ season: 'winter', day: 2, hour: 10, seed: 5 }); B.prewarm(6 * 3600); return B; };
const alarm = (B, text) => B.sim.alarms.active().some((a) => a.text.includes(text));

let B = fresh();
B.eq['GSV-01'].hand.shut = true;
run(B, 900);
check('gas valve shut by hand: boilers held off', !B.lthw.b1.run && !B.lthw.b2.run && B.lthw.b1.inhibit === 'Gas valve closed', B.lthw.b1.inhibit);
check('gas valve shut: BMS raises the gas valve alarm', alarm(B, 'gas valve closed'));
const tCold = B.lthw.T;
delete B.eq['GSV-01'].hand.shut;
run(B, 900);
check('gas valve reopened: boilers fire again', B.lthw.b1.run || B.lthw.b2.run);
check('gas valve reopened: flow temperature recovering', B.lthw.T > tCold, OS.f1(tCold) + ' → ' + OS.f1(B.lthw.T));

// Early on a cold morning, crank every heating valve in the Level 4 north wing shut.
B = new OS.Building({ season: 'winter', day: 2, hour: 7, seed: 5 });
B.prewarm(6 * 3600);
const zs = B.floor(4).north;
zs.forEach((q) => { q.hand.posH = 0; });
run(B, 3600);
const z = zs[2];
check('FCU heating valves shut by hand: the BMS still asks for heat', z.hvCmd > 50, OS.f0(z.hvCmd) + ' %');
check('FCU heating valves shut by hand: the valves stay shut', zs.every((q) => q.hv < 1), OS.f0(z.hv) + ' %');
check('FCU heating valves shut by hand: the wing falls below setpoint', z.T < z.sp - 0.5, OS.f1(z.T) + ' °C');

B = fresh();
B.eq['AHU-01.SF'].hand.iso = true;
run(B, 120);
check('supply fan isolated: AHU shuts down on lost air flow', B.ahu.mode === 'OFF' && /air flow/.test(B.ahu.fault), B.ahu.fault);

B = fresh();
const dutyP2 = B.lthw.ds2.duty === 0 ? B.eq.P2A : B.eq.P2B;
const stbyP2 = dutyP2 === B.eq.P2A ? B.eq.P2B : B.eq.P2A;
dutyP2.hand.iso = true;
run(B, 120);
check('duty pump isolated: standby takes over', stbyP2.run && !dutyP2.run, stbyP2.id + ' running');
check('duty pump isolated: fail latch set on the duty pump', B.lthw.ds2.fail[B.lthw.ds2.duty]);

B = fresh();
B.eq['FCP-6'].hand.iso = true;
run(B, 180);
check('floor panel supply off: floor controller offline', B.net.node('FC-6').status === 'offline');
check('floor panel supply off: all ten FCUs offline', B.floor(6).zones.every((q) => B.net.node(q.id).status === 'offline'));
check('floor panel supply off: FCUs fall back to local defaults', B.floor(6).zones.every((q) => !q.comms && q.occ));
check('floor panel supply off: FCU alarms suppressed behind the floor controller', !alarm(B, 'FCU-6-'));

B = fresh();
B.eq['LEAK-3'].def.actions(B.eq['LEAK-3'])[0].fn();
run(B, 60);
check('leak cable test: BMS closes the floor water valve', B.floor(3).valveCmdClosed && B.floor(3).valveOpen < 0.05);

B = fresh();
B.eq['OAT-01'].hand.sens = 'open';
run(B, 60);
check('outside sensor unplugged: reads −40 °C', B.oatSensor === -40);
check('outside sensor unplugged: weather compensation goes to maximum', B.lthw.comp >= 74.9, OS.f1(B.lthw.comp));

B = fresh();
B.zone('FCU-5-N3').hand.net = 'unplug';
run(B, 120);
const st5 = B.floor(5).north.map((q) => B.net.node(q.id).status);
check('trunk unplugged at N3: N3 to N5 lose comms, N1 and N2 do not', st5.join(',') === 'ok,ok,offline,offline,offline', st5.join(','));

B = fresh();
B.zone('FCU-2-S5').hand.net = 'noterm';
run(B, 600);
const st2 = B.floor(2).south.map((q) => B.net.node(q.id).status);
check('terminator removed: the far end of the trunk goes flaky', st2.slice(2).includes('flaky'), st2.join(','));

B = fresh();
B.eq['DPT-01'].hand.sens = 'open';
run(B, 300);
check('index DP sensor disconnected: secondary pump driven to full speed', Math.max(B.eq.P2A.spd, B.eq.P2B.spd) > 95, OS.f0(Math.max(B.eq.P2A.spd, B.eq.P2B.spd)) + ' %');

B = fresh();
B.lv.hand.iso = true;
run(B, 60);
check('incomer breaker opened: mains lost and generator running', !B.lv.mains && B.lv.gen === 'RUNNING', B.lv.gen);

B = fresh();
B.water.hand.shut = true;
const lvl0 = B.water.level;
run(B, 1800);
check('water main shut: tank level falls', B.water.level < lvl0 - 1, OS.f1(lvl0) + ' → ' + OS.f1(B.water.level) + ' %');
check('water main shut: BMS raises mains water alarm', alarm(B, 'mains water off'));

B = fresh();
B.eq['AHU-01.HC'].hand.pos = 0;
B.eq['AHU-01.HR'].hand.iso = true;
run(B, 1200);
check('AHU heating valve shut and wheel isolated: supply air falls below setpoint', B.ahu.Tsa < B.ahu.satSpNow - 3, OS.f1(B.ahu.Tsa) + ' °C');

B = fresh();
B.eq['AHU-01.FS'].def.actions(B.eq['AHU-01.FS'])[1].fn();
run(B, 30);
check('frost stat test: AHU stops and the heating valve drives open', B.ahu.mode === 'OFF' && B.ahu.cmd.hv === 100);

// The head end is a window, not the brain: pull its cable and the building carries on.
B = fresh();
B.eq['NET:HEAD'].hand.net = 'unplug';
run(B, 120);
check('head end unplugged: every outstation offline at the head end', ['OS-01', 'OS-02', 'OS-03', 'OS-04', 'FC-3'].every((id) => B.net.node(id).status === 'offline'));
check('head end unplugged: FCUs still follow their floor controllers', B.zones.every((q) => q.comms));
check('head end unplugged: boilers and AHU keep running', (B.lthw.b1.run || B.lthw.b2.run) && B.ahu.mode !== 'OFF', B.ahu.mode);
B.floor(3).leakTest = true;
run(B, 60);
check('head end unplugged: the floor still closes its own water valve on a leak', B.floor(3).valveOpen < 0.05);
check('head end unplugged: the leak alarm never reaches the head end', !alarm(B, 'Level 3 WC leak'));
delete B.eq['NET:HEAD'].hand.net;
run(B, 120);
check('head end plugged back in: the leak alarm arrives', alarm(B, 'Level 3 WC leak'));

// A riser cable unplugged below Level 6: the top floors run on, but cannot hear the fire signal.
B = fresh();
B.eq['NET:FC-6'].hand.net = 'unplug';
run(B, 120);
check('riser unplugged at FC-6: FC-6 to FC-8 offline at the head end', ['FC-6', 'FC-7', 'FC-8'].every((id) => B.net.node(id).status === 'offline') && B.net.node('FC-5').status !== 'offline');
check('riser unplugged at FC-6: Level 8 FCUs not on fallback', B.floor(8).zones.every((q) => q.comms));
B.fire.trigger('L2');
run(B, 60);
check('fire alarm: Level 2 FCU fans stop', B.floor(2).zones.every((q) => q.fanAct === 0));
check('fire alarm: Level 8 FCUs never hear it and keep running', B.floor(8).zones.some((q) => q.fanAct > 0));

B = fresh();
B.eq['BP-1'].hand.iso = true;
run(B, 60);
check('booster pump BP-1 isolated: BP-2 takes over and pressure holds', B.eq['BP-2'].run && B.water.press > 4, OS.f1(B.water.press) + ' bar');
check('booster pump BP-1 isolated: BMS raises a pump fail alarm', alarm(B, 'BP-1 called but not running'));

// The BMS fire input is fail-safe: pull its wire and the BMS thinks there is a fire.
B = fresh();
B.eq.FIRE.hand.sens = 'open';
run(B, 60);
check('fire relay wire off: the fire panel is still normal', !B.fire.active);
check('fire relay wire off: the BMS raises a fire alarm', alarm(B, 'FIRE ALARM (BMS input)'));
check('fire relay wire off: the BMS stops the FCUs', B.floor(4).zones.every((q) => q.fanAct === 0), B.floor(4).zones[0].mode);

B = fresh();
B.eq['LEAK-3'].hand.net = 'unplug';
B.floor(3).leakTest = true;
run(B, 60);
check('leak cable unplugged: water on the floor is not detected', !B.floor(3).leakWet && B.floor(3).valveOpen > 0.95);
check('leak cable unplugged: the panel reports a cable fault', alarm(B, 'Level 3 leak detection cable fault'));

B = fresh();
const lv0 = B.water.level, fl0 = B.water.flow;
B.eq.CWST.hand.drain = 'open';
run(B, 900);
check('tank drain left open: the float valve tops it up and the meter spins', B.water.flow > fl0 + 50, OS.f0(fl0) + ' → ' + OS.f0(B.water.flow) + ' L/min');
check('tank drain left open: the level drops', B.water.level < lv0, OS.f1(lv0) + ' → ' + OS.f1(B.water.level) + ' %');
B.eq['WM-01'].hand.sens = 'open';
run(B, 60);
check('water meter pulse cable off: the BMS sees no flow while water runs', B.water.bmsFlow === 0 && B.water.flow > 50, OS.f0(B.water.flow) + ' L/min real');

B = fresh();
B.floor(5).lightMode = 'ON';
B.eq['LTG-5'].hand.iso = true;
run(B, 30);
check('lighting breaker off: lights out even with the BMS forcing them on', B.floor(5).zones.every((q) => q.light === 0));

B = fresh();
run(B, 60);
const kw0 = B.floor(2).emSeen.kw;
B.eq['EM-2'].hand.net = 'unplug';
B.floor(2).zones.forEach((q) => { q.hand.iso = true; });
run(B, 120);
check('meter Modbus cable off: the BMS reading is frozen', B.floor(2).emSeen.kw === kw0 && B.floor(2).kw < kw0, OS.f1(kw0) + ' kW held, real ' + OS.f1(B.floor(2).kw));
check('meter Modbus cable off: the floor controller reports no reply', alarm(B, 'Level 2 electricity meter not replying'));

// A bypass wound fully open short-circuits hot flow to the return: the boilers stop condensing.
// Averaged over 15 minutes, because the calorifier's charges come and go.
const avgRet = (Bx, sec) => { let tr = 0, eta = 0; for (let i = 0; i < sec; i++) { Bx.step(1); tr += Bx.lthw.Tr; eta += Bx.boilerEta; } return { tr: tr / sec, eta: eta / sec }; };
B = fresh();
run(B, 300);
const r0 = avgRet(B, 900);
B.eq.LTHW.hand.byp = 100;
run(B, 600);
const r1 = avgRet(B, 900);
check('LTHW bypass wound fully open: the return gets hotter', r1.tr > r0.tr + 2, OS.f1(r0.tr) + ' → ' + OS.f1(r1.tr) + ' °C');
check('LTHW bypass wound fully open: boiler efficiency drops', r1.eta < r0.eta, OS.f1(r0.eta * 100) + ' → ' + OS.f1(r1.eta * 100) + ' %');

B = fresh();
B.eff.wcomp = false;
run(B, 600);
check('weather compensation off: 80 °C flow on a mild day', B.lthw.sp === 80 || !B.lthw.demand, OS.f0(B.lthw.sp) + ' °C');
check('weather compensation off: the energy watch says so', B.energyWatch().some((x) => /Weather compensation is off/.test(x.text)));

// Demand limiting on a hot weekday: the red band half hours stay under the limit.
const hot = (dl) => { const H = new OS.Building({ season: 'summer', day: 2, hour: 12, seed: 5, oatOffset: 3 }); H.eff.demandLimit = dl; H.prewarm(6 * 3600); run(H, 7 * 3600); return H; };
const Hon = hot(true), Hoff = hot(false);
check('demand limiting off: the red band peak goes over the limit', Hoff.peak.redKw > Hoff.eff.kwLimit, OS.f0(Hoff.peak.redKw) + ' kW');
check('demand limiting on: the red band peak stays near the limit', Hon.peak.redKw < Hon.eff.kwLimit + 8 && Hon.peak.redKw < Hoff.peak.redKw, OS.f0(Hon.peak.redKw) + ' kW, limit ' + Hon.eff.kwLimit);

// Comms room: the standby takes over when the duty unit is isolated; with both off the room overheats.
B = fresh();
const Cd = B.comms.duty ? B.comms.b : B.comms.a, Cs = Cd === B.comms.a ? B.comms.b : B.comms.a;
Cd.hand.iso = true;
run(B, 900);
check('comms duty unit isolated: the standby takes over', Cs.run && B.comms.T < 28, OS.f1(B.comms.T) + ' °C');
check('comms duty unit isolated: the BMS raises a unit fail alarm', alarm(B, Cd.id + ' failed'));
Cs.hand.iso = true;
run(B, 1200);
check('both comms units isolated: the room passes 32 °C', B.comms.T > 32, OS.f1(B.comms.T) + ' °C');
check('both comms units isolated: critical temperature alarm', alarm(B, 'CRITICAL temperature'));
B = fresh();
B.eq['TT-COMMS'].hand.sens = 'open';
run(B, 900);
check('comms room sensor disconnected: both units run flat out (safe default)', B.comms.a.run && B.comms.b.run && B.comms.T < 20, OS.f1(B.comms.T) + ' °C');
B = fresh();
B.eq.LV.hand.iso = true;
run(B, 600);
check('power cut: comms cooling back on the generator after the restart timer', B.lv.gen === 'RUNNING' && (B.comms.a.run || B.comms.b.run) && B.comms.T < 27, OS.f1(B.comms.T) + ' °C');

// Small rooms.
B = fresh();
B.eq['EF-BIN'].faults.belt = true;
run(B, 5 * 3600);
check('bin store fan belt snapped: the BMS sees no air flow', alarm(B, 'Bin store extract fan failed'));
check('bin store fan belt snapped: the smell builds up', B.bins.odour > 0.6, OS.f2(B.bins.odour));
B = fresh();
B.eq.DRY.faults.statStuck = true;
run(B, 3 * 3600);
check('drying room thermostat stuck on: the room overheats and the energy watch says so', B.dry.T > 38 && B.energyWatch().some((x) => /drying room heaters/i.test(x.text)), OS.f1(B.dry.T) + ' °C');
const cold = (fn) => { const C = new OS.Building({ season: 'winter', day: 2, hour: 0, seed: 5, oatOffset: -8 }); C.prewarm(6 * 3600); if (fn) fn(C); run(C, 8 * 3600); return C; };
const cOk = cold(), cBad = cold((C) => { C.eq['TH-1'].hand.iso = true; C.eq['TH-2'].hand.iso = true; });
check('trace heating healthy in a cold snap: pipes stay above freezing', cOk.chg.Tp > 1 && !cOk.chg.frozen, OS.f1(cOk.chg.Tp) + ' °C');
check('two trace heating circuits off in a cold snap: the pipe freezes', cBad.chg.frozen && alarm(cBad, 'pipe frozen'), OS.f1(cBad.chg.Tp) + ' °C');

// Modbus: a swapped float word order gives nonsense; flipping the word order at the controller fixes it.
B = fresh();
B.eq['EM-3'].faults.mbSwap = true;
run(B, 30);
const kwReal = B.floor(3).kw, kwSeen = B.floor(3).emSeen.kw;
check('meter float word order swapped: the BMS reads nonsense', Math.abs(kwSeen - kwReal) > 5 || Math.abs(kwSeen) < 0.01, kwSeen.toExponential(2) + ' kW vs ' + OS.f1(kwReal));
B.eq['EM-3'].hand.order = 'flip';
run(B, 30);
check('word order flipped at the controller: the reading matches the meter', Math.abs(B.floor(3).emSeen.kw - B.floor(3).kw) < 0.01, OS.f1(B.floor(3).emSeen.kw) + ' kW');
B = fresh();
B.eq['EM-6'].faults.mbAddr = true;
run(B, 30);
check('meter on the wrong Modbus address: not replying alarm', alarm(B, 'Level 6 electricity meter not replying'));

// Café kitchen gas interlock.
const kit = (fn, h = 11) => { const K = new OS.Building({ season: 'spring', day: 2, hour: h, seed: 5 }); K.prewarm(5 * 3600); if (fn) fn(K); return K; };
B = kit();
check('café gas is on at lunchtime with both fans proved', B.kit.gas);
B.kit.hand.estop = true; run(B, 5);
check('emergency knock-off: gas off and latched', !B.kit.gas && /knock-off/.test(B.kit.trip));
delete B.kit.hand.estop; run(B, 60);
check('knock-off released: gas stays off until reset', !B.kit.gas);
B.kit.hand.tap = true; B.kit.pressReset(); run(B, 40);
check('reset with a hob tap left on: the gas proving fails', !B.kit.gas && /proving failed/.test(B.kit.trip), B.kit.trip);
delete B.kit.hand.tap; B.kit.pressReset(); run(B, 40);
check('tap off and reset: gas back on', B.kit.gas);
B.fire.trigger('G'); run(B, 5);
check('fire alarm: café gas closes', !B.kit.gas && B.kit.trip === 'fire alarm');
B = kit((K) => { K.kit.ef.faults.psStuck = true; K.kit.ef.faults.belt = true; });
run(B, 1800);
check('extract dead but its pressure switch stuck made: gas stays on and CO₂ climbs to a shutdown', B.kit.co2 > 2800 || /CO₂/.test(B.kit.trip), OS.f0(B.kit.co2) + ' ppm, ' + (B.kit.trip || 'gas on'));

// Hot water: switch off both secondary pumps and the loop goes cold.
B = fresh();
B.eq.P5A.hand.iso = true; B.eq.P5B.hand.iso = true;
run(B, 1800);
check('both HWS secondary pumps isolated: the return falls below 50 °C', B.dhw.Tr < 50, OS.f1(B.dhw.Tr) + ' °C');
check('both HWS secondary pumps isolated: legionella risk alarm', alarm(B, 'HWS return below 50'));

B = fresh();
B.eq['DHW.BV'].hand.pos = 0;
run(B, 1800);
check('HWS balancing valve shut by hand: the return goes cold', B.dhw.Tr < 50, OS.f1(B.dhw.Tr) + ' °C');

B = fresh();
B.eq['DHW.PV'].hand.pos = 0;
run(B, 2 * 3600);
check('calorifier primary valve wound shut: the stored water cools below 55 °C', B.dhw.Tt < 55, OS.f1(B.dhw.Tt) + ' °C');

// Pasteurisation at night: it passes with the destrat pump, and fails without it.
const past = (iso) => { const P = new OS.Building({ season: 'winter', day: 0, hour: 1, seed: 5 }); P.prewarm(6 * 3600); if (iso) P.eq.P6.hand.iso = true; run(P, 6 * 3600); return P.dhw.past; };
const pOk = past(false), pBad = past(true);
check('pasteurisation with the destrat pump: passes', pOk.last != null && pOk.lastOk);
check('pasteurisation with the destrat pump isolated: fails', pBad.last != null && !pBad.lastOk, pBad.why);

B = fresh();
B.eq['GSV-01'].hand.shut = true;
B.zone('FCU-1-N1').hand.iso = true;
check('hand changes are listed for the head end', B.handList().length === 2, B.handList().map((h) => h.id).join(', '));
B.handList().forEach((h) => B.putBack(h.id, h.key));
check('put back clears every hand change', B.handList().length === 0 && B.gasOK);

console.log(fails ? `\n${fails} FAILED` : '\nALL OK');
process.exit(fails ? 1 : 0);
