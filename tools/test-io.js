// The I/O layer: every hardwired point on a terminal, and what a lifted, shorted or crossed wire does to the building.
const path = require('path');
for (const f of ['util', 'sim', 'plant', 'io', 'meter', 'logic', 'trail', 'checks', 'building', 'faults', 'scenarios', 'wiring']) require(path.join(__dirname, '..', 'js', f + '.js'));
const OS = globalThis.OS;

let fails = 0;
const check = (name, ok, got) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${got !== undefined ? '  (' + got + ')' : ''}`);
  if (!ok) fails++;
};
const run = (B, sec) => { for (let i = 0; i < sec; i++) B.step(1); B.alarms(); };
const fresh = (o) => { const B = new OS.Building(Object.assign({ season: 'winter', day: 2, hour: 10, seed: 5 }, o)); B.prewarm(6 * 3600); return B; };
const alarm = (B, text) => B.sim.alarms.active().some((a) => a.text.includes(text));

/* ---------- The map ---------- */
let B = fresh();
const io = B.io;
check('every controller has an I/O list: 4 outstations, 8 floor controllers, 80 FCU controllers', io.list.length === 92, io.list.length);
let dup = 0, missing = [];
for (const c of io.list) {
  const names = c.terms.map((t) => t.name);
  if (new Set(names).size !== names.length) dup++;
}
check('terminal names are unique on each controller', dup === 0, dup);
// Every hardwired point (one with a real signal on its terminals) has a terminal.
for (const id in B.eq) {
  const eq = B.eq[id];
  if (!eq.node || !B.net.node(eq.node)) continue;
  for (const p of eq.points()) {
    const w = String(p.wire());
    const hw = /^(AI|DI|AO|DO)$/.test(p.kind) && !/software|network|Modbus|M-Bus|V AC/.test(w) && p.hw !== false;
    if (hw && !io.at(id + '|' + p.tag)) missing.push(id + '|' + p.tag);
  }
}
check('every hardwired point sits on a terminal', missing.length === 0, missing.slice(0, 6).join(', '));
check('a summary point shares its part\'s terminal (LTHW TF is TT-LTHW TF)', io.at('LTHW|TF') === io.at('TT-LTHW|TF') && !!io.at('LTHW|TF'));
check('LTHW flow and return sit next to each other', Math.abs(io.at('LTHW|TF').num - io.at('LTHW|TR').num) === 1, io.at('LTHW|TF').name + ', ' + io.at('LTHW|TR').name);
check('fail-safe contacts are known: window, fire, high temperature stat, door', ['FCU-4-N1|WIN', 'FIRE|FIRE', 'COMMS|HTS', 'BIN-DOOR|DOOR'].every((k) => io.at(k).nc));
check('an FCU controller has its fan on three relays', io.at('FCU-4-N1|FAN').name === 'DO1–3');

/* ---------- Every input, wire lifted ---------- */
// Lift each input in turn: the BMS value must go to the open-circuit reading, and come back when it is landed.
B = fresh();
const inputs = Object.values(B.io.byKey).filter((t) => t.io === 'UI' && !t.spare && t.sig !== 'pulse');
const bad = [];
for (const t of inputs) {
  B.io.lift(t.key);
  B.step(1);
  const v = B.io.value(t), want = B.io.open(t);
  const ok = typeof want === 'number' ? Math.abs(v - want) < 0.01 : v === want;
  if (!ok) bad.push(`${t.eq}.${t.tag}=${v}`);
  B.io.land(t.key);
}
B.step(1);
check(`every input (${inputs.length}) reads open circuit with its wire lifted`, bad.length === 0, bad.slice(0, 6).join(', '));
check('…and nothing is left lifted afterwards', !B.io.any && B.io.changes().length === 0);

// Short the sensors and contacts.
const shorts = [];
for (const t of inputs.filter((x) => x.sig === 'ntc' || x.sig === 'contact')) {
  B.io.short(t.key);
  B.step(1);
  const v = B.io.value(t), want = B.io.shorted(t);
  if (typeof want === 'number' ? Math.abs(v - want) > 0.01 : v !== want) shorts.push(`${t.eq}.${t.tag}=${v}`);
  B.io.land(t.key);
}
check('every sensor and contact input reads the short', shorts.length === 0, shorts.slice(0, 6).join(', '));

/* ---------- Cause and effect ---------- */
// A pump's run status wire lifted: the BMS thinks it failed and starts the standby.
B = fresh();
const ds = B.lthw.ds1, duty = [ds.a, ds.b][ds.running], other = duty === ds.a ? ds.b : ds.a;
B.io.liftPt(duty.id + '|RUN');
run(B, 60);
check(`${duty.id} run status wire lifted: the BMS latches it failed`, ds.fail[ds.a === duty ? 0 : 1], ds.status().map((r) => r.join(' ')).join('; '));
check('…the standby pump takes over', other.run, other.id + (other.run ? ' running' : ' off'));
check('…and the alarm says it failed to run', alarm(B, duty.id + ' failed to run'));
check('…though the pump itself never stopped turning until the BMS stopped calling it', !duty.trip);

// A pump's enable wire lifted: called to run, but nothing happens at the starter.
B = fresh();
const ds2 = B.lthw.ds2, d2 = [ds2.a, ds2.b][ds2.running];
B.io.liftPt(d2.id + '|EN');
run(B, 10);
check(`${d2.id} enable wire lifted: the BMS still calls it`, d2.cmd && d2.cmdEff);
check('…but the pump stops', !d2.run);
run(B, 40);
check('…and the BMS fails it over to the standby', ds2.running !== -1 && [ds2.a, ds2.b][ds2.running] !== d2, ds2.status()[2].join(' '));

// The two primary pump status wires crossed: the BMS sees the stopped pump's contact and fails the running one.
B = fresh();
const dsx = B.lthw.ds1, dx = [dsx.a, dsx.b][dsx.running];
B.io.crossPts('P1A|RUN', 'P1B|RUN');
run(B, 60);
check('primary pump status wires crossed: the running pump is failed', dsx.fail[dsx.a === dx ? 0 : 1]);

// Boiler setpoint wire lifted: 0 V is a 0 °C setpoint, so the boiler will not fire.
B = fresh({ hour: 7 });
B.io.liftPt('B-01|SP');
B.io.liftPt('B-02|SP');
run(B, 600);
check('boiler setpoint wires lifted: the boilers are enabled', B.lthw.b1.cmd || B.lthw.b2.cmd);
check('…but neither fires', B.lthw.b1.fire === 0 && B.lthw.b2.fire === 0, OS.f0(B.lthw.b1.fire) + ' / ' + OS.f0(B.lthw.b2.fire) + ' %');

// LTHW flow sensor wire lifted: −40 °C at the BMS. The boilers have their own sensors, so the heat stays on.
B = fresh();
B.io.liftPt('TT-LTHW|TF');
run(B, 1500);
check('LTHW flow sensor lifted: the BMS reads −40 °C', B.lthw.Tm === -40);
check('…and raises the low flow temperature alarm', alarm(B, 'LTHW flow temperature low'));
check('…but the boilers keep heating on their own flow sensors', (B.lthw.b1.run || B.lthw.b2.run) && B.lthw.T > B.lthw.sp - 8, OS.f1(B.lthw.T) + ' °C');

// An FCU's room sensor wire lifted: it reads −40 °C and heats flat out.
B = fresh();
const z = B.zone('FCU-4-S3');
B.io.liftPt('FCU-4-S3|RT');
run(B, 900);
check('FCU room sensor wire lifted: room sensor out of range alarm', alarm(B, 'FCU-4-S3 room sensor out of range'));
check('…and the FCU heats flat out, believing the room is at −40 °C', z.hvCmd > 95 && z.hv > 50, OS.f0(z.hvCmd) + ' %');

// An FCU's window contact wire off: the contact is closed with the window shut, so it looks open and the FCU stops.
B = fresh();
const zw = B.zone('FCU-4-N2');
B.io.liftPt('FCU-4-N2|WIN');
run(B, 30);
check('window contact wire lifted: the FCU switches off, as if the window were open', zw.state === 'Off' && /window/.test(zw.mode), zw.mode);
check('…while the window is really shut', !zw.window);

// Heating and cooling valve wires crossed at an FCU: heat demand opens the cooling valve.
B = fresh({ hour: 7 });
const zc = B.zone('FCU-6-N4');
B.io.crossPts('FCU-6-N4|HTG', 'FCU-6-N4|CLG');
run(B, 1200);
check('FCU valve wires crossed: the BMS asks for heat', zc.hvCmd > 10, OS.f0(zc.hvCmd) + ' %');
check('…the cooling valve opens instead', zc.cv > 10 && zc.hv < 1, `heat ${OS.f0(zc.hv)} % · cool ${OS.f0(zc.cv)} %`);

// The AHU supply fan's air flow switch wire lifted: the AHU trips on air flow.
B = fresh();
B.io.liftPt('AHU-01.SF|SF-DPS');
run(B, 60);
check('AHU supply fan air flow wire lifted: the AHU shuts down on lost air flow', /air flow/.test(B.ahu.fault), B.ahu.fault);

// The frost stat's BMS wire off, then a frost trip: the stat still stops the fans by itself, but the BMS never hears.
B = fresh();
B.io.liftPt('AHU-01.FS|FROST');
B.ahu.frostTrip = true;
run(B, 60);
check('frost stat wire lifted and the stat trips: no frost alarm at the BMS', !alarm(B, 'frost stat'));
check('…the fans stop anyway (hard-wired)', B.ahu.sf < 1);
check('…and the BMS shuts the AHU on lost air flow', !!B.ahu.fault, B.ahu.fault);

// Leak detection relay wire off: a real leak, and nobody isolates the water.
B = fresh();
B.io.liftPt('LEAK-3|LEAK');
B.eq['LEAK-3'].faults.leak = true;
run(B, 120);
check('leak relay wire lifted: the panel sees the leak', B.floor(3).leakWet);
check('…the BMS does not', !alarm(B, 'Level 3 WC leak'));
check('…so the water valve stays open', B.floor(3).valveOpen > 0.95);

// The comms room 27 °C stat opens hot: with its wire off both units run.
B = fresh();
B.io.liftPt('COMMS|HTS');
run(B, 400);
check('comms room high temperature stat wire lifted: both cooling units called', B.comms.a.cmd && B.comms.b.cmd);

// The fire relay is fail-safe: a broken wire reads as a fire.
B = fresh();
B.io.liftPt('FIRE|FIRE');
run(B, 30);
check('fire relay wire lifted: the BMS goes into fire mode', B.fire.bmsFire && alarm(B, 'FIRE ALARM'));
B.io.land(B.io.at('FIRE|FIRE').key);
run(B, 10);
check('…and comes out of it when the wire goes back', !B.fire.bmsFire);

// Kitchen fans' enable wire lifted mid-service: the fans stop and the interlock shuts the gas.
B = fresh({ hour: 11 });
run(B, 60);
const gasBefore = B.kit.gas;
B.io.liftPt('KIT|EN');
run(B, 60);
check('kitchen fans enable wire lifted: the fans stop', !B.kit.ef.run && !B.kit.sf.run);
check('…and the gas interlock trips', gasBefore && !B.kit.gas && /fan failed/.test(B.kit.trip), B.kit.trip);

// The head end lists wiring that is not as drawn, and putting it back fixes it.
B = fresh();
B.io.liftPt('P2A|RUN');
B.io.crossPts('CHW|TF', 'CHW|TR');
const list = B.handList().filter((h) => h.key.startsWith('wire:'));
check('the head end lists the lifted and crossed wires', list.length === 3, list.map((h) => h.note).join(' | '));
list.forEach((h) => B.putBack(h.id, h.key));
check('…and putting them back leaves the wiring as drawn', !B.io.any);

/* ---------- Input types: the sensor fitted against what the input is set up for ---------- */
B = fresh();
{
  const z = B.zone('FCU-4-N2'), t = B.io.at('FCU-4-N2|RT');
  z.T = 21; z.Ts = 21;
  check('a 10k NTC on a 10k input reads the room', Math.abs(z.Tmeas - 21) < 0.05, OS.f1(z.Tmeas));
  B.io.fitSensor('FCU-4-N2|RT', '20k');
  check('a 20k NTC on a 10k input reads far too cold', Math.abs(z.Tmeas - 6.4) < 0.3, OS.f1(z.Tmeas));
  check('…while the terminals show the 20k sensor’s own ohms', B.io.ohmsText(t) === '24.29 kΩ', B.io.ohmsText(t));
  check('…and the mismatch is listed', B.io.mismatches('FCU-4-N2').length === 1 && B.io.mismatches().length === 1);
  check('looking it over finds the label', z.inspect().some((l) => /20k NTC/.test(l)), z.inspect().join(' | '));
  const M = new OS.Meter(B);
  B.io.pull('FCU-4-N2|RT');
  M.setMode('ohm'); M.place('red', 'core:FCU-4-N2|RT'); M.place('black', t.key + '.m');
  check('the meter on the loose core reads the 20k sensor', M.read().text === '24.29' && M.read().unit === 'kΩ', M.read().text + ' ' + M.read().unit);
  B.io.land(t.key);
  B.io.setType(t.key, '20k');
  check('set the input up for a 20k NTC and it reads the room again', Math.abs(z.Tmeas - 21) < 0.05, OS.f1(z.Tmeas));
  check('…with nothing left mismatched', B.io.mismatches().length === 0);
  // Moving the point to a spare takes its set-up with it.
  const spare = B.io.ctl['FCU-4-N2'].terms.find((x) => x.spare && x.io === 'UI');
  B.io.pull('FCU-4-N2|RT'); B.io.push('FCU-4-N2|RT', spare.key); B.io.remap(t.key, spare.key);
  check('re-mapped to a spare, the point keeps its input type', B.io.cfgOf(B.io.at('FCU-4-N2|RT')) === '20k' && B.io.at('FCU-4-N2|RT').key === spare.key && !B.io.byKey[t.key].cfg);
  check('…and still reads the room', Math.abs(z.Tmeas - 21) < 0.05, OS.f1(z.Tmeas));
  // A PT1000 input: open circuit reads over range, a short reads under range.
  const t2 = B.io.at('FCU-4-N3|RT'), z2 = B.zone('FCU-4-N3');
  z2.T = 21;
  B.io.setType(t2.key, 'pt1000');
  check('a 10k NTC on an input set up for PT1000 reads over range', z2.Tmeas === 150, z2.Tmeas);
  B.io.fitSensor('FCU-4-N3|RT', 'pt1000');
  check('a PT1000 on a PT1000 input reads the room', Math.abs(z2.Tmeas - 21) < 0.05, OS.f1(z2.Tmeas));
  B.io.lift(t2.key);
  check('…its core lifted, a PT1000 input reads over range', z2.Tmeas === 150, z2.Tmeas);
  B.io.land(t2.key); B.io.short(t2.key);
  check('…shorted, under range', z2.Tmeas === -40, z2.Tmeas);
  B.io.land(t2.key);
  // A specialist sets a mismatched input up to match, for the price of a callout.
  B.io.fitSensor('FCU-4-N3|RT', '20k');
  const r0 = B.sim.stats.repairs, rep = z2.repair();
  check('a callout to a mismatched input sets it up to match', rep.ok && B.io.cfgOf(t2) === '20k' && B.sim.stats.repairs === r0 + 1, rep.text);
  B.io.resetTypes();
  check('resetting the types puts the drawings’ sensors and set-up back', B.io.mismatches().length === 0 && !Object.keys(B.io.sensor).length && Math.abs(z2.Tmeas - z2.T) < 0.05);
}

/* ---------- 4–20 mA: the transmitter's range against the input's scaling ---------- */
B = fresh();
{
  const t = B.io.at('AHU-01.DSP|DSP'), a = B.ahu;
  run(B, 600);
  const P0 = a.P;
  check('the duct pressure input reads the duct', Math.abs(a.dspMeas - a.P) < 1, OS.f0(a.dspMeas) + ' / ' + OS.f0(a.P));
  B.io.fitSpan('AHU-01.DSP|DSP', 0, 1000);
  check('a 0–1000 Pa transmitter on a 0–500 Pa input reads half', Math.abs(a.dspMeas - a.P / 2) < 1, OS.f0(a.dspMeas) + ' / ' + OS.f0(a.P));
  const mA = 4 + (16 * a.P) / 1000;
  check('…and the terminals show its real loop current', B.io.rawText(t, B.io.value(t)) === mA.toFixed(2) + ' mA', B.io.rawText(t, B.io.value(t)));
  check('looking it over finds its range on the label', B.eq['AHU-01.DSP'].inspect().some((l) => /0–1000 Pa/.test(l)));
  const M = new OS.Meter(B);
  B.io.pull('AHU-01.DSP|DSP');
  M.setMode('ma'); M.place('red', 'core:AHU-01.DSP|DSP'); M.place('black', t.key + '.s');
  const rd = M.read();
  check('the meter in series reads the loop current', Math.abs(parseFloat(rd.text) - (4 + (16 * a.P) / 1000)) < 0.2 && rd.unit === 'mA', rd.text + ' ' + rd.unit);
  M.clear(); B.io.land(t.key);
  run(B, 1800);
  check('reading half, the fan runs flat out', a.sf > 95, OS.f0(a.sf) + ' %');
  B.io.setRange(t.key, 0, 1000);
  check('scaled 0–1000 Pa, it reads the duct again', Math.abs(a.dspMeas - a.P) < 1 && B.io.mismatches().length === 0);
  run(B, 1800);
  check('…and the fan comes back down', a.sf < 90 && Math.abs(a.P - a.dspAct) < 30, OS.f0(a.sf) + ' % at ' + OS.f0(a.P) + ' Pa');
  // A callout sets a mismatched range up to match, and resetting puts the drawings back.
  B.io.fitSpan('DPT-01|DP', 0, 250);
  const r = B.eq['DPT-01'].repair();
  check('a callout scales a mismatched input to match its transmitter', r.ok && B.io.at('DPT-01|DP').rng[1] === 250, r.text);
  B.io.resetTypes();
  check('resetting puts every range back as drawn', B.io.at('DPT-01|DP').rng[1] === 100 && B.io.at('AHU-01.DSP|DSP').rng[1] === 500 && !Object.keys(B.io.span).length);
  void P0;
}

console.log(fails ? `\n${fails} FAILED` : '\nALL OK');
process.exit(fails ? 1 : 0);
