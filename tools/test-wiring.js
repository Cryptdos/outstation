// The wiring bench: wire it right and every point-to-point check passes; wire it wrong and it misbehaves as on site.
const path = require('path');
for (const f of ['util', 'wiring']) require(path.join(__dirname, '..', 'js', f + '.js'));
const OS = globalThis.OS;
let fails = 0;
const check = (name, ok, got) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${got !== undefined ? '  (' + got + ')' : ''}`); if (!ok) fails++; };
const run = (W, s) => { for (let i = 0; i < s; i++) W.step(1); };
const right = (W) => {
  [['TS.1', 'UI1'], ['TS.2', 'M1'], ['PT.+', 'DC'], ['PT.-', 'UI2'], ['VA.2', 'G'], ['VA.1', 'G0'], ['VA.3', 'AO1'], ['VA.5', 'UI3'],
    ['G', 'C1'], ['NO1', 'FS.A1'], ['FS.A2', 'G0'], ['AF.C', 'M4'], ['AF.NO', 'UI4']].forEach(([a, b]) => W.connect(a, b));
  Object.assign(W.cfg, { UI1: { type: 'ntc' }, UI2: { type: 'ma', lo: 0, hi: 500 }, UI3: { type: 'v', lo: 0, hi: 100 }, UI4: { type: 'di' } });
};
const exercise = (W) => { W.do1 = true; W.ao = 50; run(W, 60); W.do1 = false; run(W, 5); };

let W = new OS.Wiring();
right(W);
exercise(W);
check('wired to the drawings and set up right: every check passes', W.allDone, Object.keys(W.done).filter((k) => W.done[k]).join(','));
check('temperature reads the duct within 0.5 K', Math.abs(W.read.UI1.v - W.ductT) < 0.5, W.read.UI1.text);

W = new OS.Wiring();
right(W);
W.wires = W.wires.filter(([a, b]) => !(a === 'PT.+' && b === 'DC'));
W.connect('PT.+', 'UI2'); W.connect('PT.-', 'M2');
W.do1 = true; run(W, 10);
check('transmitter wired without loop power: loop fault, below 3.8 mA', /loop fault/.test(W.read.UI2.text), W.read.UI2.text);

W = new OS.Wiring();
right(W);
W.cfg.UI2 = { type: 'ma', lo: 0, hi: 1000 };
W.do1 = true; run(W, 10);
check('input scaled 0–1000 Pa for a 0–500 Pa transmitter: reads double, check fails', !W.ok.UI2 && W.read.UI2.v > 400, W.read.UI2.text);

W = new OS.Wiring();
right(W);
W.wires = W.wires.filter(([a, b]) => !(a === 'NO1'));
W.connect('NC1', 'FS.A1');
run(W, 5);
check('fan starter on the normally closed contact: fan runs with the relay off', W.fanRun && !W.do1);
W.do1 = true; run(W, 5);
check('…and stops when the BMS calls it', !W.fanRun);

W = new OS.Wiring();
right(W);
W.wires = W.wires.filter(([a, b]) => !(a === 'VA.2'));
W.ao = 60; run(W, 60);
check('actuator with no 24 V AC: it does not move', W.pos < 0.01);

// Supply the wrong way round: 24 V AC on the actuator's ⊥.
W = new OS.Wiring();
right(W);
W.wires = W.wires.filter(([a]) => !(a === 'VA.2' || a === 'VA.1'));
W.connect('VA.1', 'G'); W.connect('VA.2', 'G0');
W.ao = 40; run(W, 60);
check('actuator supply reversed: it drives open whatever AO1 says', W.pos > 0.95 && !W.ok.AO1, Math.round(W.pos * 100) + ' %');
check('…its feedback puts 24 V AC on UI3, and that is remembered', /24 V AC/.test(W.read.UI3.text) && W.zapped, W.read.UI3.text);
check('…and someone at the rig would notice', W.problems().some((t) => /drives fully open/.test(t)), W.problems().join(' | '));

// The air flow switch on the normally closed contact.
W = new OS.Wiring();
right(W);
W.wires = W.wires.filter(([a]) => a !== 'AF.NO');
W.connect('AF.NC', 'UI4');
run(W, 5);
check('air flow switch on NC: says air flow with the fan stopped', W.read.UI4.v === true && !W.fanRun && W.problems().some((t) => /fan stopped/.test(t)));
W.do1 = true; run(W, 10);
check('…and no air flow once it runs, so UI4 never proves', W.read.UI4.v === false && W.fanRun && !W.done.UI4);

// The transmitter the wrong way round: its protection diode blocks the loop.
W = new OS.Wiring();
right(W);
W.wires = W.wires.filter(([a]) => !(a === 'PT.+' || a === 'PT.-'));
W.connect('PT.-', 'DC'); W.connect('PT.+', 'UI2');
W.do1 = true; run(W, 10);
check('transmitter reversed: loop fault', /loop fault/.test(W.read.UI2.text), W.read.UI2.text);
check('…and the meter across + and − reads minus 24 V', Math.abs(W.measure('PT.+', 'PT.-').v + 24) < 0.01, W.measure('PT.+', 'PT.-').text);

// A transmitter on an input set to 0–10 V.
W = new OS.Wiring();
right(W);
W.cfg.UI2 = { type: 'v', lo: 0, hi: 500 };
W.do1 = true; run(W, 10);
check('4–20 mA transmitter on a 0–10 V input: over range', /over range/.test(W.read.UI2.text) && !W.ok.UI2, W.read.UI2.text);

W = new OS.Wiring();
right(W);
W.cfg.UI3 = { type: 'ntc' };
W.ao = 60; run(W, 60);
check('feedback input left set as a thermistor: reads nonsense', !W.ok.UI3, W.read.UI3.text);
W.ao = 30; run(W, 40);
check('…and at 30 % it passes for a believable temperature, which is worse', /°C/.test(W.read.UI3.text) && W.read.UI3.v > 5 && W.read.UI3.v < 30, W.read.UI3.text);

W = new OS.Wiring();
right(W);
W.cfg.UI4 = { type: 'v', lo: 0, hi: 100 };
W.do1 = true; run(W, 10);
check('air flow switch on an input set to 0–10 V: no digital status', !W.ok.UI4, W.read.UI4.text);

W = new OS.Wiring();
right(W);
W.connect('G', 'UI1');
run(W, 2);
check('24 V AC landed on an input: warned', /damage/.test(W.read.UI1.text), W.read.UI1.text);

// The meter across terminals.
W = new OS.Wiring();
right(W);
W.ao = 70; run(W, 5);
check('meter across G and G0: 24 V AC', W.measure('G', 'G0').text === '24.0 V AC', W.measure('G', 'G0').text);
check('meter across AO1 and M: the output volts', Math.abs(W.measure('AO1', 'MA').v - 7) < 0.01, W.measure('AO1', 'MA').text);
check('meter across UI1 and M1: the sensor divider voltage', W.measure('UI1', 'M1').v > 2 && W.measure('UI1', 'M1').v < 3.5, W.measure('UI1', 'M1').text);
W.do1 = true; run(W, 10);
check('meter across UI2 and M2: 1–5 V across the 250 Ω', W.measure('UI2', 'M2').v > 2.5 && W.measure('UI2', 'M2').v < 3.5, W.measure('UI2', 'M2').text);
W.do1 = false; run(W, 3);
check('meter across the open relay contact: 24 V AC (the coil carries the 0 V through)', W.measure('C1', 'NO1').text === '24.0 V AC', W.measure('C1', 'NO1').text);
W.do1 = true; run(W, 3);
check('meter across the closed relay contact: 0 V AC', W.measure('C1', 'NO1').text === '0.0 V AC', W.measure('C1', 'NO1').text);
check('meter on an unused relay contact: floating', W.measure('UI4', 'NC1').v === null, W.measure('UI4', 'NC1').text);

// A feedback voltage such as 0.24 V is not a 24 V supply.
W = new OS.Wiring();
right(W);
W.ao = 100;
let zappedOnTheWay = false;
for (let i = 0; i < 40; i++) { W.step(0.25); zappedOnTheWay = zappedOnTheWay || !!W.zapped; }
check('valve feedback passing 0.24 V does not count as 24 V on an input', !zappedOnTheWay, W.read.UI3.text);
W.connect('DC', 'UI4'); run(W, 1);
check('24 V DC landed on an input: flagged too', W.zapped && W.read.UI4.supply && !W.read.UI4.ac, W.read.UI4.text);

console.log(fails ? `\n${fails} FAILED` : '\nALL OK');
process.exit(fails ? 1 : 0);
