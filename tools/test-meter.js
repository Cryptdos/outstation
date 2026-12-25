// Multimeter and hands-on wiring: what a meter reads on real terminals, and what cores, jumpers and fuses do.
// Run: node tools/test-meter.js
for (const f of ['util', 'sim', 'plant', 'io', 'meter', 'logic', 'trail', 'checks', 'building', 'faults', 'scenarios']) require('../js/' + f + '.js');
const OS = globalThis.OS;
let fails = 0;
const check = (name, ok, extra) => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra !== undefined ? '  (' + extra + ')' : '')); if (!ok) fails++; };
const near = (a, b, tol) => Math.abs(a - b) <= tol;

const B = new OS.Building({ season: 'winter', day: 2, hour: 10, seed: 5 });
B.prewarm(4 * 3600);
B.st = B.st || {};
const io = B.io, M = new OS.Meter(B);
const T = (pt) => io.at(pt);
const read = (mode, a, b) => { M.setMode(mode); M.place('red', a); M.place('black', b); const r = M.read(); return r; };
const num = (r) => parseFloat(r.text) * (r.unit === 'kΩ' ? 1e3 : r.unit === 'MΩ' ? 1e6 : 1);
const step = (n) => { for (let i = 0; i < n; i++) B.step(1); };

// The supply.
let r = read('vac', 'OS-01:G', 'OS-01:G0');
check('24 V AC across G and G0', near(num(r), 24.3, 0.2), r.text + ' ' + r.unit);
r = read('vdc', 'OS-01:G', 'OS-01:G0');
check('…and about nothing on V DC', Math.abs(num(r)) < 0.2, r.text);
r = read('vdc', 'OS-01:DC', 'OS-01:G0');
check('the loop supply: 24 V DC', near(num(r), 24.1, 0.2), r.text);

// A 10k NTC sensor.
const tf = T('TT-LTHW|TF'), Tf = B.lthw.Tm;
const R = OS.ntcOhms(Tf), Vexp = (5 * R) / (R + 10000);
r = read('vdc', tf.key + '.s', tf.key + '.m');
check(`flow sensor in circuit: the 5 V divides (${OS.f1(Tf)} °C)`, near(num(r), Vexp, 0.01), r.text + ' V, expect ' + Vexp.toFixed(3));
r = read('ohm', tf.key + '.s', tf.key + '.m');
check('…ohms on a powered input: LIVE, no reading', r.live, r.text);
io.pull('TT-LTHW|TF');
step(2);
r = read('vdc', tf.key + '.s', tf.key + '.m');
check('core pulled: the input’s own 5 V across the empty terminal', near(num(r), 5, 0.01), r.text);
check('…and the controller reads an open circuit', B.lthw.Tm <= -39.9, OS.f1(B.lthw.Tm));
r = read('ohm', 'core:TT-LTHW|TF', tf.key + '.m');
check('the sensor on its own, between its loose core and 0 V', near(num(r), OS.ntcOhms(B.lthw.T || Tf), R * 0.08), r.text + ' ' + r.unit + ', expect ≈ ' + (R / 1000).toFixed(2) + ' kΩ');
check('…which the scenario records as an ohms reading with the core lifted', B.st['meter:TT-LTHW|TF:ohm:lift']);
io.push('TT-LTHW|TF', tf.key);
step(2);
check('core pushed back: the controller reads the flow again', near(B.lthw.Tm, Tf, 3), OS.f1(B.lthw.Tm));
check('…and the wiring is as drawn', io.okPt('TT-LTHW|TF') && !io.any);

// A volt-free run status contact and its relay.
const run = T('P1A|RUN'), en = T('P1A|EN'), P1A = B.eq.P1A;
const proven = io.raw(run, P1A.proven);
r = read('vdc', run.key + '.s', run.key + '.m');
check(`pump status contact ${proven ? 'closed: 0 V' : 'open: 24 V'}`, near(num(r), proven ? 0 : 24, 0.3), r.text);
const closed = io.relayClosed(en, 'no');
r = read('vac', en.key + '.c', en.key + '.no');
check(`enable relay ${closed ? 'closed: 0 V across the contact' : 'open: 24 V across it'}`, near(num(r), closed ? 0 : 24.3, 0.3), r.text);
r = read('vac', en.key + '.no', 'OS-01:G0');
check(`…and ${closed ? '24' : '0'} V AC from NO to 0 V`, near(num(r), closed ? 24.3 : 0, 0.3), r.text);

// A 4–20 mA loop: in circuit, the voltage across the 250 Ω; open, the supply on the core; in series, the current.
const dp = T('DPT-01|DP'), dpv = B.lthw.dpMeas, mA = io.raw(dp, dpv);
r = read('vdc', dp.key + '.s', dp.key + '.m');
check(`pressure transmitter: ${mA.toFixed(2)} mA across 250 Ω`, near(num(r), mA * 0.25, 0.02), r.text);
r = read('ma', dp.key + '.s', dp.key + '.m');
check('…the meter on mA across the input carries the loop current', near(num(r), mA, 0.1), r.text);
step(2);
check('…but it shorts out the input: the controller reads under range', B.lthw.dpMeas < dp.rng[0], OS.f1(B.lthw.dpMeas));
M.clear();
step(2);
io.pull('DPT-01|DP');
step(2);
check('core out: the loop is open, the controller reads below range', B.lthw.dpMeas < dp.rng[0], OS.f1(B.lthw.dpMeas));
r = read('vdc', 'core:DPT-01|DP', 'OS-01:G0');
check('…the loose core floats up to the loop supply', num(r) > 22, r.text);
r = read('ma', 'core:DPT-01|DP', dp.key + '.s');
step(3);
r = read('ma', 'core:DPT-01|DP', dp.key + '.s');
check('meter in series across the gap: the loop current', num(r) > 3.9 && num(r) < 20.5, r.text + ' mA');
check('…and with the loop closed through the meter, the controller reads again', B.lthw.dpMeas > dp.rng[0], OS.f1(B.lthw.dpMeas));
M.clear();
io.push('DPT-01|DP', dp.key);
step(2);
check('core back, meter off: as drawn', io.okPt('DPT-01|DP') && !io.any);

// The meter's fuse: mA straight across a supply.
r = read('ma', 'OS-01:G', 'OS-01:G0');
check('meter on mA across 24 V AC: the fuse blows', r.flag === 'fuse' && !M.fuseOK, r.text);
r = read('ma', dp.key + '.s', dp.key + '.m');
check('…and now reads nothing on mA', num(r) === 0, r.text);
M.replaceFuse();
M.clear();

// An analogue output.
const sp = T('B-01|SP'), spv = io.value(sp);
r = read('vdc', sp.key + '.s', sp.key + '.m');
check(`boiler setpoint output: ${(spv / 10).toFixed(2)} V`, near(num(r), io.raw(sp, spv), 0.02), r.text);

// Jumpers.
const j1 = io.addJump(tf.key + '.s', tf.key + '.m');
step(2);
check('jumper across a sensor input: it reads a short circuit', B.lthw.Tm >= 149.9, OS.f1(B.lthw.Tm));
io.dropJump(j1);
step(2);
check('…jumper off: back to normal', near(B.lthw.Tm, Tf, 3));
const off = B.eq.P1B;
const bridgeJ = io.addJump(T('P1B|EN').key + '.c', T('P1B|EN').key + '.no');
step(8);
check('jumper across the standby pump’s enable relay: it runs, whatever the BMS says', off.run, 'cmd ' + off.cmd);
io.dropJump(bridgeJ);
step(8);
check('…jumper off: it stops again', !off.run || off.cmd);

// 24 V AC landed on an input damages it for good.
const run2 = T('P2A|AUTO');
const zj = io.addJump('OS-01:G', run2.key + '.s');
step(2);
check('24 V AC jumpered onto an input: the input is damaged', !!io.dead[run2.key]);
io.dropJump(zj);
io.pull('P2A|AUTO');
step(2);
r = read('vdc', run2.key + '.s', run2.key + '.m');
check('…with its core out, the damaged input shows 0 V, not its 24 V wetting voltage', near(num(r), 0, 0.05), r.text);
// The fix: move the core to a spare input and re-map the point onto it.
const spare = io.ctl['OS-01'].terms.find((t) => t.io === 'UI' && t.spare);
check('the core goes into the spare terminal', io.push('P2A|AUTO', spare.key));
check('…the point is re-mapped onto the spare', io.remap(run2.key, spare.key));
step(4);
check('…and reads the pump’s auto switch again', B.eq.P2A.autoSeen === (B.eq.P2A.hoa === 'AUTO'), String(B.eq.P2A.autoSeen));
check('…the moved point counts as wired as drawn (drawings marked up)', io.okPt('P2A|AUTO'), io.stateOf(io.at('P2A|AUTO').key));

// A dead short across the 24 V supply blows the panel fuse: the controller dies.
const sj = io.addJump('OS-01:G', 'OS-01:G0');
step(2);
check('jumper across G and G0: the panel fuse blows', !!io.fuse['OS-01'] && !B.net.osPowered('OS-01'));
check('…a new fuse with the short still there blows again', !io.fixFuse('OS-01'));
io.dropJump(sj);
check('…short off, new fuse: the controller is back', io.fixFuse('OS-01') && B.net.osPowered('OS-01'));

// With the panel isolated: ohms work, and show what is in circuit.
B.net.node('OS-01').eq.hand.iso = true;
step(2);
r = read('ohm', tf.key + '.s', tf.key + '.m');
const Rnow = OS.ntcOhms(B.lthw.T), Rpar = (Rnow * 10000) / (Rnow + 10000);
check('panel off: ohms across a landed sensor read it in parallel with the input', near(num(r), Rpar, Rpar * 0.1), r.text + ' ' + r.unit + ', expect ≈ ' + (Rpar / 1000).toFixed(2) + ' kΩ');
r = read('vac', 'OS-01:G', 'OS-01:G0');
check('…and the supply is dead', num(r) < 0.5, r.text);
B.net.node('OS-01').eq.hand.iso = false;
step(2);

// An FCU controller: fan speed relays and the 0–10 V CO2 sensor.
const fan = T('FCU-6-S5|FAN'), co2 = T('FCU-6-S5|CO2'), Z = B.eq['FCU-6-S5'];
r = read('vdc', co2.key + '.s', co2.key + '.m');
check('CO2 sensor: its 0–10 V output on the input', near(num(r), io.raw(co2, Z.co2), 0.05), r.text);
const sp3 = Z.fan;
r = read('vac', fan.key + '.c', fan.key + '.h');
check(`fan on ${['off', 'low', 'medium', 'high'][sp3 | 0]}: the high-speed contact ${sp3 === 3 ? 'made' : 'open'}`, near(num(r), sp3 === 3 ? 0 : 24.3, 0.3), r.text);

/* ---------- The MS/TP trunk ---------- */
{
  const B = new OS.Building({ season: 'spring', day: 1, hour: 10, seed: 3 });
  B.prewarm(600);
  B.st = {};
  const M = new OS.Meter(B);
  const rd = (mode, a, b) => { M.setMode(mode); M.place('red', a); M.place('black', b); return M.read(); };
  const ohm = (a, b) => { const r = rd('ohm', a, b); return r.ol ? Infinity : parseFloat(r.text) * (r.unit === 'kΩ' ? 1000 : 1); };
  const dc = (a, b) => parseFloat(rd('vdc', a, b).text);
  let r = ohm('FC-5:S+', 'FC-5:S-');
  check('a healthy trunk reads about 60 Ω across it at the floor controller', r > 50 && r < 62, r);
  check('…and the same at any FCU on it', Math.abs(ohm('FCU-5-S3:MS+', 'FCU-5-S3:MS-') - r) < 1);
  check('the same wire end to end is a short', ohm('FC-5:S+', 'FCU-5-S4:MS+') < 1);
  check('the bias puts about +0.3 V across it', Math.abs(dc('FC-5:S+', 'FC-5:S-') - 0.3) < 0.02);
  check('the two trunks are not joined', ohm('FC-5:S+', 'FC-5:N-') === Infinity);
  B.zone('FCU-5-S5').faults.noTerm = true;
  r = ohm('FC-5:S+', 'FC-5:S-');
  check('with the far terminator off it reads about 120 Ω', r > 95 && r < 121, r);
  B.zone('FCU-5-S5').faults.noTerm = false;
  B.zone('FCU-5-S3').faults.polarity = true;
  check('A and B swapped at one FCU: −0.3 V on its plug', Math.abs(dc('FCU-5-S3:MS+', 'FCU-5-S3:MS-') + 0.3) < 0.02);
  check('…but still +0.3 V at the next one', Math.abs(dc('FCU-5-S2:MS+', 'FCU-5-S2:MS-') - 0.3) < 0.02);
  B.zone('FCU-5-S3').faults.polarity = false;
  B.zone('FCU-5-S3').hand.net = 'unplug';
  r = ohm('FCU-5-S4:MS+', 'FCU-5-S4:MS-');
  check('beyond an unplugged FCU the trunk has only the far terminator', r > 110 && r < 121, r);
  check('…and no bias: about 0 V', Math.abs(dc('FCU-5-S4:MS+', 'FCU-5-S4:MS-')) < 0.1);
  delete B.zone('FCU-5-S3').hand.net;
  rd('ma', 'FC-5:S+', 'FC-5:S-');
  check('mA across the trunk does not blow the meter fuse', M.fuseOK);
  check('metering the trunk is recorded for scenarios', !!B.st['meter:bus:L5S:ohm'] && !!B.st['meter:bus:L5S:vdc']);
}

console.log(fails ? `\n${fails} FAILED` : '\nALL OK');
process.exit(fails ? 1 : 0);
