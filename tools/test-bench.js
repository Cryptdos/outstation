// Checks the signal bench model: signals, faults, meter readings and PID tunings.
const path = require('path');
for (const f of ['util', 'bench']) require(path.join(__dirname, '..', 'js', f + '.js'));
const OS = globalThis.OS;

let fails = 0;
const check = (name, ok, got) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${got !== undefined ? '  (' + got + ')' : ''}`);
  if (!ok) fails++;
};
const run = (b, seconds, every, fn) => {
  for (let t = 0; t < seconds; t += 0.1) {
    b.step(0.1);
    if (fn && every && Math.abs((t / every) % 1) < 1e-6) fn(b, t);
  }
};
const near = (a, b, tol) => Math.abs(a - b) <= tol;

// Manual valve command, actuator stroke and feedback.
let b = new OS.Bench();
b.man = 60;
run(b, 40);
check('AO1 at 60 % is 6.00 V', b.aoV.toFixed(2) === '6.00', b.aoV.toFixed(2));
check('actuator strokes to 60 %', near(b.pos, 0.6, 0.005), b.pos.toFixed(3));
check('feedback reads 6.00 V', near(b.fbV, 6, 0.05), b.fbV.toFixed(2));
b.meterPt = 'AO1'; b.meterMode = 'VDC';
check('meter on AO1 V DC reads 6.00', b.meter().text === '6.00', b.meter().text);

// Feedback lags the command while the actuator travels.
b.man = 0;
run(b, 5);
check('feedback lags a step change', b.fbV > 4 && b.aoV === 0, b.fbV.toFixed(2));

// Fan chain, pressure transmitter and airflow switch.
b = new OS.Bench();
b.fanCmd = true;
run(b, 25);
check('duct pressure builds to about 320 Pa', near(b.P, 320, 5), b.P.toFixed(0));
check('4–20 mA loop reads about 14.2 mA', near(b.mA, 14.24, 0.2), b.mA.toFixed(2));
check('DPS proves airflow', b.dps === true);
b.meterPt = 'DI1'; b.meterMode = 'VDC';
check('closed DPS reads 0 V across the input', b.meter().text === '0.00', b.meter().text);
b.meterPt = 'AI3'; b.meterMode = 'VDC';
check('4–20 mA across 250 Ω reads about 3.56 V', near(+b.meter().text, 3.56, 0.06), b.meter().text);

// Overload: no voltage at the coil.
b.faults.overload = true;
run(b, 1);
b.meterPt = 'DO1'; b.meterMode = 'VAC';
check('tripped overload leaves 0 V AC at the coil', b.meter().text === '0.00', b.meter().text);
check('fan stops after an overload trip', (run(b, 30), b.P < 5), b.P.toFixed(0));

// Open coil: 24 V AC present, contactor stays out.
b = new OS.Bench();
b.fanCmd = true; b.faults.coilOpen = true;
run(b, 10);
b.meterPt = 'DO1'; b.meterMode = 'VAC';
check('open coil still has 24 V AC across it', b.meter().text === '24.20', b.meter().text);
check('contactor does not pull in', b.contactor === false);

// DIP switches: 2–10 V and reverse acting.
b = new OS.Bench();
b.faults.dip210 = true; b.man = 15;
run(b, 40);
check('2–10 V actuator stays shut at 1.5 V', b.pos < 0.01, b.pos.toFixed(3));
check('2–10 V feedback reads 2 V when shut', near(b.fbV, 2, 0.05), b.fbV.toFixed(2));
b = new OS.Bench();
b.faults.rev = true; b.man = 30;
run(b, 40);
check('reverse acting opens to 70 % at 3 V', near(b.pos, 0.7, 0.01), b.pos.toFixed(3));

// Thermistor: lifted wires, ohms and the heat gun.
b = new OS.Bench();
run(b, 60);
b.lift = true;
b.meterPt = 'AI2'; b.meterMode = 'OHM';
const cold = +b.meter().text;
check('controller reads −40 with the wires lifted', b.aiT === -40);
check('thermistor reads about 13 kΩ near 18 °C', cold > 11 && cold < 15, cold + ' kΩ');
b.gun = 15;
run(b, 4);
check('heat gun lowers the resistance', +b.meter().text < cold - 2, b.meter().text + ' kΩ');

// PID: the three tunings with the fan running and a 28 °C setpoint.
const pid = (kp, ti) => {
  const x = new OS.Bench();
  x.fanCmd = true;
  run(x, 20);
  Object.assign(x, { mode: 'AUTO', sp: 28, kp, ti, td: 0 });
  let max = -99, outMin = 100, outMax = 0;
  for (let t = 0; t < 600; t += 0.1) {
    x.step(0.1);
    max = Math.max(max, x.aiT);
    if (t > 300) { outMin = Math.min(outMin, x.out); outMax = Math.max(outMax, x.out); }
  }
  return { T: x.aiT, max, swing: outMax - outMin, t300: x };
};
const good = pid(8, 25), fast = pid(30, 8);
check('good tuning settles on setpoint', near(good.T, 28, 0.3), good.T.toFixed(2));
check('good tuning overshoots a little, under 1.5 K', good.max > 28.1 && good.max < 29.5, good.max.toFixed(2));
check('good tuning holds a steady output', good.swing < 5, good.swing.toFixed(1));
check('sluggish tuning is still short of setpoint early on', (() => { const x = new OS.Bench(); x.fanCmd = true; run(x, 20); Object.assign(x, { mode: 'AUTO', sp: 28, kp: 3, ti: 90 }); run(x, 90); return x.aiT < 27; })());
check('aggressive tuning keeps hunting', fast.swing > 40, fast.swing.toFixed(1));

// Auto with no airflow keeps the valve shut.
b = new OS.Bench();
Object.assign(b, { mode: 'AUTO', sp: 28 });
run(b, 60);
check('no airflow, no heat in auto', b.out === 0 && b.pos < 0.01);

// Mystery mode and reset.
b = new OS.Bench();
b.speed = 4; b.meterMode = 'MA';
b.startMystery(() => 0.5);
const on = Object.keys(b.faults).filter((k) => b.faults[k]);
check('mystery hides exactly one fault', on.length === 1, on.join(','));
check('reset keeps the bench speed and meter mode', b.speed === 4 && b.meterMode === 'MA');
check('a wrong answer is counted', b.answer(on[0] === 'belt' ? 'rev' : 'belt') === false && b.score.wrong === 1);
check('the right answer solves it', b.answer(on[0]) === true && b.score.right === 1);

console.log(fails ? `\n${fails} FAILED` : '\nALL OK');
process.exit(fails ? 1 : 0);
