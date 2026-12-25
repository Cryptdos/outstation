/* Outstation — the small print, for people learning the trade. How a terminal's circuit works, and what a reading
   on your meter means where the probes are. It explains the electrics in general terms and never names the fault:
   "about 0 V means something is closing the input: its contact, or something bridging it". Shown only when someone
   asks (the ? beside a reading or a terminal). No DOM here. */
(function (G) {
  const OS = G.OS;
  const X = (OS.Explain = {});
  const f1 = (v) => (Math.abs(v) >= 100 ? Math.round(v).toString() : (Math.round(v * 10) / 10).toString());

  // What each kind of terminal is, how the controller drives or reads it, and what a meter shows on it.
  const SIG = {
    contact: (t) => [
      `${t.name} is a universal input set up as a digital input. The controller puts 24 V DC on it through a 4.7 kΩ resistor: that is called wetting the contact.`,
      `${t.dev || 'The device'} is a volt-free contact (a switch with no supply of its own) wired across the input screw and ⊥, the 0 V screw.`,
      'Contact closed: it pulls the input down to about 0 V and the controller reads ON. Contact open: nothing pulls it down, the input sits at 24 V and it reads OFF.',
      'Meter on V⎓, red on the input screw, black on ⊥: about 24 V open, about 0 V closed.',
      'Ohms on a wired, powered input reads LIVE. Lift the core and meter the two field cores instead: about 0 Ω closed, OL (open line) open.',
    ],
    pulse: (t) => [
      `${t.name} is a digital input counting pulses: ${t.dev || 'the meter'} closes a volt-free contact once for every unit it measures.`,
      'The controller wets it with 24 V DC through 4.7 kΩ, as for any contact. Each close pulls the input to 0 V for a moment; the controller counts them.',
      'Meter on V⎓ across it: mostly 24 V, dipping to 0 V on each pulse. A meter is too slow to see short pulses: watch the count on the laptop instead.',
    ],
    ntc: (t, io) => [
      `${t.name} is a resistance input for a temperature sensor, set up for a ${(OS.CURVES && OS.CURVES[io ? io.cfgOf(t) : '10k'] || {}).name || '10k NTC'} curve.`,
      'The controller feeds the sensor from 5 V through a 10 kΩ resistor and reads how the 5 V divides between the two. An NTC thermistor’s resistance falls as it warms, so warmer reads as a lower voltage.',
      'A 10k NTC is 10 kΩ at 25 °C (about 12 kΩ at 21 °C). A 20k reads twice that; a PT1000 is 1000 Ω at 0 °C and rises with temperature. The input must be set up for the sensor actually fitted.',
      'Meter on V⎓ input to ⊥: around 2.5 V at 25 °C for a 10k; near 5 V means an open circuit (no sensor), near 0 V a short.',
      'To read the sensor itself, lift the core and meter Ω across its pair, then compare with a sensor chart.',
    ],
    pot: (t) => [
      `${t.name} reads a potentiometer (the setpoint knob) as a resistance, fed from 5 V through 10 kΩ. Turning the knob changes the resistance, so the voltage, so the reading.`,
    ],
    ma: (t, io) => {
      const r = io && io.spanOf ? io.spanOf(t) : null;
      return [
        `${t.name} is a 4–20 mA input. The loop is powered from the panel’s 24 V DC: out to ${t.dev || 'the transmitter'}’s + terminal, through the transmitter, back from its − terminal to the input, and through a 250 Ω resistor inside the input to 0 V.`,
        'The transmitter decides the current, not the supply: it lets through 4 mA at the bottom of its range and 20 mA at the top, whatever the 24 V is doing. 0 mA is not a reading: the loop is broken or unpowered.',
        'The controller reads the current as the voltage across its 250 Ω resistor (V = I × R): 4 mA × 250 Ω = 1 V, 20 mA × 250 Ω = 5 V. The rest of the 24 V is dropped across the transmitter and the cable: about 23 V at 4 mA, 19 V at 20 mA. A transmitter needs about 10–12 V left to work, which is why a loop can only have so much resistance in it.',
        `The input’s scaling on the laptop says what 4 and 20 mA mean${r ? ` (the transmitter fitted is ${io.rangeText(r, t.units || '')})` : ''}; it must match the transmitter.`,
        'Meter on V⎓ across the input (screw to ⊥): 1–5 V. Across the transmitter’s + and −: what is left of the 24 V, 19–23 V. On mA: lift a core and put the meter in series, between the core and its screw, so the loop current runs through the meter.',
      ];
    },
    vin: (t) => [`${t.name} is a 0–10 V input: the device sends a voltage, 0 V at the bottom of its range and 10 V at the top. Meter on V⎓ input to ⊥ reads it directly.`],
    ao: (t) => [
      `${t.name} is an analogue output: the controller drives 0–10 V DC to ${t.dev || 'the actuator'}’s signal input (Y).`,
      'The actuator is powered separately from 24 V AC; the 0–10 V only tells it where to go: 0 V shut, 10 V fully open for a direct-acting valve.',
      'Meter on V⎓ from the AO screw to ⊥: the command. 5 V is 50 %. If the meter shows the command but the valve does not move, look at the actuator: its supply, its manual override, its linkage.',
    ],
    relay: (t) => [
      `${t.name} is a relay output: a contact inside the controller between C (common) and NO (normally open).`,
      `When the controller turns it on, C and NO close and switch the panel’s 24 V AC out to ${t.dev || 'the starter coil'}.`,
      'Meter on V~ from NO to G0: 24 V AC when it is on, 0 V off. With the panel isolated, Ω across C and NO: about 0 Ω on, OL off.',
    ],
    mv: (t) => [
      `${t.name} switches a fan speed: a relay contact that sends 24 V AC to one speed winding’s contactor. Only one speed should be on at a time.`,
      'Meter on V~ from the speed screw to G0: 24 V AC on the speed that is running.',
    ],
  };
  const SUP = {
    G: ['G is the 24 V AC from the panel’s transformer: it powers the controller and the actuators.', 'Meter on V~ from G to G0: about 24 V. Never land G on an input: 24 V AC damages it for good.'],
    G0: ['G0 is the panel’s 0 V. Every input’s ⊥ screw is joined to it inside the controller.', 'Readings are taken against it: black probe on G0 or ⊥.'],
    DC: ['DC is +24 V DC that powers the 4–20 mA loops.', 'Meter on V⎓ from DC to G0: about 24 V.'],
  };

  // How a terminal works. key: a terminal key ('OS-01:UI1') or a pin name.
  X.terminal = (B, key) => {
    const io = B && B.io;
    if (!io) return null;
    const p = io.pin(key) || io.pin(key + '.s');
    if (p && p.sup && SUP[p.sup]) return { title: p.sup + ' · supply', lines: SUP[p.sup] };
    const t = p && p.t ? p.t : io.byKey[key];
    if (!t) return null;
    if (t.spare) return { title: t.name + ' · spare', lines: [`${t.name} is a spare: nothing is wired to it.`, 'If a point’s own input is damaged, its core can be moved to a spare like this one, and the point re-mapped to it on the laptop.'] };
    const f = SIG[t.sig];
    return { title: `${t.name} · ${t.dev || t.desc || ''}`, lines: f ? f(t, io) : [`${t.name}: ${t.desc || ''}`] };
  };

  // What lifting a core at the device does, and what you can measure with it off.
  X.lifted = (B, t, on) => {
    const sig = t.sig;
    const what = {
      contact: ['With the core off, the controller’s input is open: it reads OFF whatever the contact does.', 'Now you can test each side on its own. Meter on Ω across the device’s own terminals: about 0 Ω closed, OL open. Meter on V⎓ from the lifted core to the other core: about 24 V, the input’s wetting voltage, which proves the controller and the cable.', 'On mA, between the lifted core and its terminal, the meter closes the circuit: about 5 mA when the contact is closed (24 V through 4.7 kΩ).'],
      ntc: ['With the core off, the input is open circuit: a 10k NTC input reads about −40 °C (a PT1000 one very hot).', 'Meter on Ω across the sensor’s own terminals: its resistance, to look up on its chart. Meter on V⎓ from the lifted core to the other core: about 5 V, the input’s pull-up voltage.'],
      ma: ['With the core off, the loop is open: 0 mA, below range. The BMS shows a loop fault.', 'Meter on V⎓ from the lifted core to 0 V: nothing (the input is just its 250 Ω to 0 V). From the + terminal to the lifted core: the loop supply, about 24 V.', 'On mA, between the lifted core and the transmitter’s − terminal, the meter goes in series: the loop current, 4–20 mA, runs through it.'],
      ao: ['With the Y core off, the actuator gets no signal: it drives to 0 % (shut, for a direct-acting valve), whatever the BMS asks.', 'Meter on V⎓ from the lifted core to ⊥: the command straight from the controller (0–10 V), with nothing loading it.'],
      relay: ['With the A1 core off, the coil gets nothing: the starter drops out and the plant stops, whatever the BMS asks. The BMS will see it fail to run.', 'Meter on V~ from the lifted core to A2: 24 V AC when the controller’s relay is closed, 0 V when it is open. On Ω across A1 and A2 on the device: the coil, about 150 Ω.'],
    }[sig === 'pulse' ? 'contact' : sig === 'pot' ? 'ntc' : sig === 'mv' ? 'relay' : sig] || ['With the core off, the circuit is open.'];
    return { title: on ? 'A core lifted at the device' : 'Landed again', lines: on ? what : ['Back as drawn: the circuit is whole again. Give the screw a tug test: a loose core is a fault waiting to happen.'] };
  };

  // What the meter is showing, for where its probes are.
  X.reading = (B, m) => {
    const io = B && B.io;
    if (!io || !m) return null;
    const mode = m.mode, r = m.read ? m.read() : null, names = { off: 'off', vdc: 'DC volts (V⎓)', vac: 'AC volts (V~)', ohm: 'ohms (Ω)', ma: 'milliamps (mA)' };
    const lines = [];
    if (mode === 'off') return { title: 'Your meter', lines: ['It is switched off. Turn the dial to a range first: V⎓ for DC volts, V~ for AC, Ω for resistance, mA for current.'] };
    if (!m.red || !m.black) return { title: 'Your meter', lines: [`On ${names[mode]}. Put the red probe on one point and the black on another: it reads between the two.`, 'Black usually goes on 0 V (⊥ or G0); red on the screw you want to know about.'] };
    const pr = io.pin(m.red), pb = io.pin(m.black), nr = io.pinName(m.red), nb = io.pinName(m.black);
    lines.push(`Red on ${nr}, black on ${nb}. Meter on ${names[mode]}.`);
    if (r && r.flag === 'fuse') { lines.push('Its fuse has blown: on mA the meter is nearly a dead short, and across a supply that is a lot of current. Change the fuse, and only use mA in series with a loop.'); return { title: 'What this means', lines }; }
    const v = r && typeof r.v === 'number' ? r.v : parseFloat(r && r.text);
    // At the field end, with a core lifted: the controller's side or the device's own.
    const fc = (pr && pr.fcore) || (pb && pb.fcore), fd = (pr && pr.fdev) || (pb && pb.fdev);
    if (fc || fd) {
      const D = io.byKey[io.home[fc || fd]], vv = r && typeof r.v === 'number' ? r.v : parseFloat(r && r.text), rd = r ? r.text + (r.unit ? ' ' + r.unit : '') : '—';
      if (fc && fd && mode === 'ma') lines.push(`The meter is in series between the lifted core and the terminal it came off: the circuit’s current runs through it. ${rd}${D && D.sig === 'ma' ? ': the loop current, 4–20 mA when the transmitter is working.' : D && D.sig === 'contact' ? ': about 5 mA with the contact closed (24 V through 4.7 kΩ), 0 open.' : '.'}`);
      else if (fd && mode === 'ohm') lines.push(`On the device on its own, with the controller off its terminal: ${rd}. ${D && D.sig === 'contact' ? 'A contact reads about 0 Ω closed and OL open.' : D && (D.sig === 'ntc' || D.sig === 'pot') ? 'That is the sensor’s own resistance: look it up on its chart.' : D && (D.sig === 'relay' || D.sig === 'mv') ? 'A coil reads about 150 Ω; OL means it is open circuit (burnt out).' : D && D.sig === 'ao' ? 'An actuator’s signal input is a high resistance.' : ''}`);
      else if (fc) lines.push(`On the lifted core: what the controller puts out with the device disconnected. ${rd}. ${D && D.sig === 'contact' ? 'About 24 V here is the input’s wetting voltage: the controller and the cable are fine.' : D && (D.sig === 'ntc' || D.sig === 'pot') ? 'About 5 V here is the input’s pull-up: the controller and the cable are fine.' : D && D.sig === 'ao' ? 'That is the command, 0–10 V.' : D && (D.sig === 'relay' || D.sig === 'mv') ? '24 V AC means the controller’s relay is closed (on).' : ''}`);
      else lines.push(`On the device’s own terminal: ${rd}.`);
      void vv;
      return { title: 'What this means', lines };
    }
    // Both probes on one input's screws: say what the reading means for that kind of circuit.
    const t = pr && pr.t ? pr.t : pb && pb.t ? pb.t : null;
    const same = pr && pb && pr.t && pb.t && pr.t.key === pb.t.key;
    const toZero = (q) => q && (q.sup === 'G0' || q.part === 'm');
    const loop = t && t.sig === 'ma' && ((pr && pr.sup === 'DC') || (pb && pb.sup === 'DC'));
    const across = same || loop || (t && (toZero(pr) || toZero(pb)));
    if (r && r.live && mode === 'ohm') lines.push('LIVE: there is a voltage across these points. A meter on ohms cannot measure a powered circuit. Isolate the panel, or lift the core and meter the field side.');
    else if (t && across && !Number.isNaN(v)) {
      const sig = t.sig;
      if (mode === 'vdc' && (sig === 'contact' || sig === 'pulse')) lines.push(v < 2 ? `About ${f1(v)} V: the input is pulled down to 0 V, so something is closing it: its contact, or anything else bridging the input to ⊥. The controller reads ON.` : v > 20 ? `About ${f1(v)} V: nothing is pulling the input down. The contact is open, or the circuit is broken somewhere (a lifted core, a broken wire). The controller reads OFF.` : `${f1(v)} V is neither open nor closed: a poor contact or a resistance somewhere in the circuit.`);
      else if (mode === 'ohm' && (sig === 'contact' || sig === 'pulse')) lines.push(v < 5 ? `${f1(v)} Ω: a closed path, a dead short. A closed contact reads like this; so does a link.` : `A resistance of ${f1(v)} Ω: a contact should read about 0 Ω closed and OL open.`);
      else if (mode === 'vdc' && (sig === 'ntc' || sig === 'pot')) lines.push(v > 4.8 ? `About ${f1(v)} V, the whole 5 V: no current is flowing, so the sensor is open circuit or not connected.` : v < 0.2 ? `About ${f1(v)} V: the input is shorted, so the sensor is short circuit or something bridges it.` : `${f1(v)} V: the sensor and the 10 kΩ pull-up are dividing the 5 V. Lower means less resistance in the sensor (warmer, for an NTC).`);
      else if (mode === 'ohm' && (sig === 'ntc' || sig === 'pot')) lines.push(`${f1(v)} ${r.unit || 'Ω'}: the sensor’s own resistance. Look it up on the chart for the sensor fitted (10k NTC, 20k NTC or PT1000) to get its temperature.`);
      else if (mode === 'vdc' && sig === 'ma' && (pr.sup === 'DC' || pb.sup === 'DC')) lines.push(v > 23.5 ? `About ${f1(v)} V: nearly all of the 24 V, so almost no current is flowing (under 4 mA): the loop is broken, or the transmitter is dead.` : `${f1(v)} V across the transmitter: the 24 V supply (24.1 V on this panel) less what the input’s 250 Ω resistor drops. 24.1 − ${v.toFixed(2)} = ${(24.1 - v).toFixed(2)} V across 250 Ω is ${f1(((24.1 - v) / 250) * 1000)} mA.`);
      else if (mode === 'vdc' && sig === 'ma') lines.push(v < 0.5 ? 'About 0 V: no current in the loop. It is broken somewhere, or the transmitter has no supply.' : `${v.toFixed(2)} V across 250 Ω is ${f1(v * 4)} mA (I = V ÷ R): ${f1(Math.max(0, (v * 4 - 4) / 16) * 100)} % of the transmitter’s range.`);
      else if (mode === 'ma' && sig === 'ma') lines.push(`${f1(v)} mA flowing in the loop: ${v < 3.8 ? 'below 4 mA, which is not a valid reading: a broken loop or a faulty transmitter.' : f1(((v - 4) / 16) * 100) + ' % of its range.'}`);
      else if (mode === 'vdc' && sig === 'ao') lines.push(`${f1(v)} V: the controller’s command to the actuator, about ${f1(v * 10)} %.`);
      else if (mode === 'vac' && (sig === 'relay' || sig === 'mv')) lines.push(v > 18 ? `${f1(v)} V AC: the relay is closed and 24 V AC is going out to the coil.` : 'About 0 V AC: the relay is open (off), or there is no 24 V on the panel.');
      else if (mode === 'vac' && (sig === 'contact' || sig === 'ntc' || sig === 'ma')) lines.push('An input works on DC: turn the dial to V⎓.');
      else lines.push(`It reads ${r ? r.text + (r.unit ? ' ' + r.unit : '') : '—'}.`);
    } else if (pr && pb && (pr.sup || pb.sup)) {
      const s = pr.sup || pb.sup;
      lines.push(s === 'G' || (pr.sup === 'G' || pb.sup === 'G') ? 'Between the transformer’s 24 V (G) and something else. On V~ you should see about 24 V from G to G0.' : `Measured against ${s}. ${r ? 'It reads ' + r.text + (r.unit ? ' ' + r.unit : '') + '.' : ''}`);
    } else lines.push(`It reads ${r ? r.text + (r.unit ? ' ' + r.unit : '') : '—'} between the two. For an input, black on its ⊥ and red on its screw tells you most.`);
    return { title: 'What this means', lines };
  };

  // What a piece of kit's own readings mean: its display, its gauges, and what normal looks like.
  const KIT = {
    pressunit: (q) => ['System pressure: a sealed heating system is filled to about 1.5 bar cold and rises as it warms up, as the water expands into the expansion vessel.', `The unit pumps water in from its break tank when the pressure falls below about ${q.lo || 1.2} bar and stops at about ${q.hi || 1.7} bar. Below 1 bar it alarms; above 3 bar the relief valve lifts.`, 'A pressure that keeps falling means water is leaving somewhere: a leak, a drain left open, a relief valve passing. Frequent pump starts say the same.', 'Isolated, it cannot top up, its display goes dark and its fault contact tells the BMS.'],
    heatmeter: () => ['A heat meter multiplies the flow rate by the temperature difference between flow and return: kW = flow (l/s) × 4.19 × ΔT. kWh is that added up over time.', 'No flow, or flow and return at the same temperature, reads 0 kW. Its total is sent to the BMS over M-Bus or a pulse output.'],
    elecmeter: () => ['The floor’s electricity: kW now and kWh total, read by the floor controller over Modbus RTU (two wires, RS-485).', 'Wrong word order at the controller turns a sensible float into nonsense; a wrong address or parity gives no replies at all.'],
    watermeter: () => ['The building’s incoming water. It sends a pulse per litre (or per 10 litres) to the BMS on a volt-free contact; the BMS counts them.', 'Water used overnight, when the building is empty, usually means a leak or a cistern running on.'],
    dpt: () => ['A differential pressure transmitter: the difference between its two pipes (or across a duct), sent as 4–20 mA.', 'Its own display shows what it measures; the BMS only knows the current. If the two disagree, look at the input’s scaling on the laptop and the transmitter’s range label.', 'On the heating, the secondary pumps’ speed is set to hold this difference at setpoint at the index circuit.'],
    sensor: () => ['A temperature sensor: its resistance changes with temperature, and the controller works out the temperature from it. Its label says which kind it is (10k NTC, 20k NTC, PT1000).', 'Your thermometer tells you what it really is. If the BMS disagrees, the sensor, its wiring or the input’s set-up is wrong.'],
    boiler: () => ['The display shows the boiler’s flow temperature. The BMS enables it and sets what it should aim for; the boiler’s own controls run the burner.', 'A condensing boiler is most efficient when the water coming back to it is below about 55 °C: then the flue gases condense and give up more heat.', 'LOCK lit means it has locked out (a flame failure, say): it needs its reset pressing, once you know why.'],
    pump: () => ['A pump runs when its starter is in AUTO and the BMS enables it (or in HAND, whatever the BMS says). Its run status comes back from a pressure switch across it, or from the starter.', 'The gauge on its delivery reads higher when it runs. A pump that is enabled but shows no flow is a fail; a tripped overload needs its reset, once you know why it tripped.'],
    chiller: () => ['The display shows the chilled water leaving temperature, usually about 6 °C. The BMS enables it; its own controls run the compressors and fans.', 'Fans on top reject the heat to outside. A chiller that is enabled but shows no flow will not run: chillers prove flow first.'],
    crac: () => ['A close-control unit cooling the comms room. Duty and standby swap over; the standby takes over if the duty fails, and both run if the room gets too hot.', 'Racks are happy at 18–27 °C at their air inlets.'],
    leak: () => ['A sensing cable on the floor: water across its cores changes the resistance between them, and the panel alarms and closes the water valve.', 'After a leak, the cable must be dried before the panel will reset.'],
    sump: () => ['The level transmitter in the pit sends 4–20 mA: 4 mA empty, 20 mA full. The duty pump starts at the start level and stops at the stop level; the standby joins in at high level.', 'Water rising with a pump running means the pump is not moving water: a blockage, a failed impeller or a closed valve.'],
    tank: () => ['The cold water storage tank. The sight tube on its side shows the water level; the booster pumps draw from it and push water up the building.'],
    fcu: () => ['A fan coil: a fan blows room air across a heating coil and a cooling coil, each with its own valve. The controller opens the heating or cooling valve to hold the room at setpoint, and runs the fan faster for more output.', 'Heating and cooling valves should never be open together. The window contact stops the unit while a window is open.'],
  };
  // Your own instrument against the BMS's reading.
  X.thermo = (eq) => ({
    title: 'Checking a sensor',
    lines: [
      'Your instrument says what is really there. Compare it with what the BMS reads for the same point (the laptop’s I/O or Points, or the head end).',
      'Within about 1 K: the sensor, its wiring and the input are fine. A steady offset: a drifting sensor, or the wrong sensor type for the input. A reading that makes no sense (−40 °C, 150 °C): an open or a short circuit.',
      'A 4–20 mA transmitter that reads in proportion but wrong (half, double) usually has the wrong scaling set on its input.',
    ],
  });
  // A dial pressure gauge on a pump's delivery.
  X.gauge = (eq, bar, sys) => ({
    title: 'Pressure gauge',
    lines: [
      `It reads gauge pressure: bar above the air around it. With the pumps off, a sealed system sits at its fill pressure (about ${f1(sys)} bar here: the pressurisation unit shows the same).`,
      'A running pump adds its head on its delivery side, so this gauge reads higher than the suction side. The difference is the work the pump is doing: 1 bar is about 10 m of water.',
      'Enabled, but the gauge does not rise: the pump is not really pumping (air locked, a valve shut, a broken coupling, turning the wrong way). Rises with this pump off: another pump is pushing through it.',
    ],
  });
  X.kit = (eq) => {
    if (!eq) return null;
    const t = eq.type === 'levelsensor' ? 'sump' : eq.type === 'froststat' ? null : eq.type;
    const f = KIT[t];
    const info = OS.INFO && OS.INFO[eq.type];
    if (!f && !info) return null;
    return { title: (info && info.title) || eq.name, lines: f ? f(eq) : [info.what, info.bms ? 'On the BMS: ' + info.bms : ''].filter(Boolean) };
  };
})(typeof window !== 'undefined' ? window : globalThis);
