/* Outstation — the sums an engineer does on site: how much heat or cooling a space needs, what the plant is giving
   it, and the water and air it takes to move that heat. Worked out from the live building and written out with the
   numbers, for the place you are standing in. No DOM. */
(function (G) {
  const OS = G.OS;
  const C = (OS.Calcs = {});
  const kw = (v) => (Math.abs(v) < 9.95 ? OS.f1(v) : OS.f0(v)) + ' kW';
  const t1 = (v) => OS.f1(v) + ' °C';
  const sgn = (v) => (v >= 0 ? '+' : '−') + (Math.abs(v) < 9.95 ? OS.f1(Math.abs(v)) : OS.f0(Math.abs(v)));
  const CP = 4.19; // kJ to warm 1 kg (1 litre) of water by 1 K
  const RHO = 1.2; // kJ to warm 1 m³ of air by 1 K
  const WING_M2 = 120, ZONE_M2 = 24; // the drawings: a wing is 15 m × 8 m, five fan coils

  const row = (k, w, v, cls) => ({ k, w: w || '', v: v || '', cls: cls || '' });
  const sum = (Z, f) => Z.reduce((s, z) => s + (f(z) || 0), 0);
  const bal = (Z, k) => sum(Z, (z) => (z.bal ? z.bal[k] : 0));

  // A group of fan coil zones: what heats them, what cools them, what the fan coils give, and what that means.
  function zones(B, Z, title, m2) {
    const out = [];
    if (!Z.length || !Z[0].bal) return [{ h: title, rows: [row('Not running yet', '', '')] }];
    const n = sum(Z, (z) => z.people), T = sum(Z, (z) => z.T) / Z.length, q = sum(Z, (z) => z.q), oat = B.oat, A = B.ahu;
    const ppl = bal(Z, 'people'), lights = bal(Z, 'lights'), equip = bal(Z, 'equip'), sun = bal(Z, 'sun');
    const fresh = bal(Z, 'fresh'), vent = bal(Z, 'vent'), fabric = bal(Z, 'fabric'), slab = bal(Z, 'slab') + bal(Z, 'mix');
    const net = ppl + lights + equip + sun + fresh + vent + fabric + slab;
    const heat = bal(Z, 'heat'), cool = bal(Z, 'cool'), capC = bal(Z, 'capC'), capC3 = bal(Z, 'capC3'), capH = bal(Z, 'capH'), cap = bal(Z, 'cap');
    const rate = ((net + heat - cool) / cap) * 3600;
    const rows = [
      row('People', `${Math.round(n)} × 90 W`, sgn(ppl) + ' kW'),
      row('Lights', '', sgn(lights) + ' kW'),
      row('Computers and the rest', '', sgn(equip) + ' kW'),
      row('Sun through the glass', '', sgn(sun) + ' kW'),
      row('Fresh air from AHU-01', `${OS.f2(RHO)} × ${OS.f2(q)} m³/s × (${OS.f1(A.Tsa)} − ${OS.f1(T)})`, sgn(fresh) + ' kW'),
      row('Walls and glass', `outside ${t1(oat)}, inside ${t1(T)}`, sgn(fabric) + ' kW'),
    ];
    if (Math.abs(vent) > 0.05) rows.push(row('Night vents open', '', sgn(vent) + ' kW'));
    rows.push(row('The concrete slab', 'stores heat and gives it back', sgn(slab) + ' kW'));
    rows.push(row(net >= 0 ? 'Cooling needed to hold it' : 'Heating needed to hold it', `adding up the lines above, at ${t1(T)}`, kw(Math.abs(net)), 'tot'));
    if (m2) rows.push(row('Per square metre', `${OS.f0(Math.abs(net) * 1000)} W ÷ ${m2} m²`, OS.f0((Math.abs(net) * 1000) / m2) + ' W/m²'));
    out.push({ h: title + ': heat in and out', rows, note: 'Heat into the rooms is +, heat out is −. An office usually needs 60–100 W/m² of cooling at the height of summer.' });
    const avgCv = sum(Z, (z) => z.cv) / Z.length, avgHv = sum(Z, (z) => z.hv) / Z.length, many = Z.length > 1;
    const r2 = [
      row(many ? 'Fan coils cooling' : 'Cooling', many ? `cooling valves ${OS.f0(avgCv)} % open on average` : `its cooling valve ${OS.f0(avgCv)} % open`, kw(cool)),
      row(many ? 'Fan coils heating' : 'Heating', many ? `heating valves ${OS.f0(avgHv)} % open on average` : `its heating valve ${OS.f0(avgHv)} % open`, kw(heat)),
      row('Cooling flat out', `every cooling valve open, fans as now (${OS.f1(B.chw.T)} °C water)`, kw(capC)),
      row('…and on top speed', '', kw(capC3)),
      row('Heating flat out', `every heating valve open (${OS.f1(B.lthw.T)} °C water)`, kw(capH)),
      row(rate >= 0 ? 'So the rooms are warming' : 'So the rooms are cooling', `(${sgn(net)} + ${OS.f1(heat)} − ${OS.f1(cool)}) kW ÷ ${OS.f0(cap)} kJ/K × 3600 s`, (rate >= 0 ? '+' : '−') + OS.f1(Math.abs(rate)) + ' K/h', 'tot'),
    ];
    out.push({ h: many ? 'What the fan coils are doing' : 'What it is doing', rows: r2, note: net > 0 && capC < net ? 'The fan coils cannot keep up even flat out: the chilled water is too warm, the fans too slow, or the load too big.' : net < 0 && capH < -net ? 'The fan coils cannot keep up even flat out: the hot water is too cool or not flowing.' : '' });
    const need = Math.max(cool, net, 0), dT = 5;
    const r3 = [
      row('Chilled water for that cooling', `${OS.f1(need)} kW ÷ (${CP} × ${dT} K rise)`, OS.f2(need / (CP * dT)) + ' l/s'),
      row('Fresh air per person', n > 0.5 ? `${OS.f0(q * 1000)} l/s ÷ ${Math.round(n)} people` : 'nobody in', n > 0.5 ? OS.f1((q * 1000) / n) + ' l/s each' : '—'),
    ];
    out.push({ h: 'Water and air', rows: r3, note: 'kW = l/s × 4.19 × ΔT for water; kW = m³/s × 1.2 × ΔT for air. Offices are designed for about 10 l/s of fresh air per person.' });
    return out;
  }

  // One fan coil up close: its own sums and what its rating plate says.
  function one(B, z) {
    const SZ = OS.SZ;
    const s = zones(B, [z], z.id, ZONE_M2);
    s.push({ h: z.id + ' rating plate', rows: [
      row('Cooling', 'room 24 °C, water 7/12 °C, top speed', kw(0.7 * SZ * 17)),
      row('Heating', 'room 21 °C, water 70 °C, top speed', kw(0.28 * SZ * 49)),
      row('Fan speeds', 'low, medium, high', '55 · 80 · 100 %'),
    ], note: 'Output falls with the water temperature: the coil gives heat in proportion to the difference between the water and the room.' });
    return s;
  }

  function lthw(B) {
    const L = B.lthw, hm = L.hm, q = hm.flow / 3.6;
    const firing = [L.b1, L.b2].filter((b) => b.run);
    const gas = B.gasKw || 0, eta = B.boilerEta || 0.9;
    return [
      { h: 'Heating water (LTHW)', rows: [
        row('Flow and return', `${t1(L.T)} out, ${t1(L.Tr)} back`, OS.f1(L.T - L.Tr) + ' K'),
        row('Heat going out', `${OS.f2(q)} l/s × ${CP} × ${OS.f1(L.T - L.Tr)} K`, kw(CP * q * Math.max(0, L.T - L.Tr)), 'tot'),
        row('Heat meter HM-01 says', '', kw(hm.kw)),
        row('Hot water calorifier coil', L.dhwCall ? 'charging now' : 'not calling', B.dhw ? kw(B.dhw.Qc || 0) : '—'),
      ], note: 'The meter works it out the same way: flow × 4.19 × the difference between flow and return.' },
      { h: 'Boilers', rows: [
        row('Firing', `${firing.length} of 2, 300 kW each`, firing.map((b) => b.id + ' ' + OS.f0(b.fire) + ' %').join(', ') || 'none'),
        row('Heat from the boilers', '', kw(firing.reduce((s, b) => s + b.Q, 0))),
        row('Gas going in', `heat ÷ ${OS.f0(eta * 100)} % efficiency`, kw(gas)),
        row('Efficiency', `return water ${t1(L.Tr)}`, OS.f0(eta * 100) + ' %', 'tot'),
      ], note: 'A condensing boiler only condenses, and gets its last 10 %, when the water coming back is below about 55 °C.' },
    ];
  }

  function chw(B) {
    const Cw = B.chw, hm = Cw.hm, q = hm.flow / 3.6, units = [Cw.c1, Cw.c2];
    const fcu = sum(B.zones, (z) => (z.bal ? z.bal.cool : 0)), ahu = B.ahu.Qc || 0;
    const made = units.reduce((s, c) => s + (c.Q || 0), 0), kwe = units.reduce((s, c) => s + (c.kwe || 0), 0);
    return [
      { h: 'Chilled water (CHW)', rows: [
        row('Flow and return', `${t1(Cw.T)} out, ${t1(Cw.Tr)} back`, OS.f1(Cw.Tr - Cw.T) + ' K'),
        row('Cooling going out', `${OS.f2(q)} l/s × ${CP} × ${OS.f1(Cw.Tr - Cw.T)} K`, kw(CP * q * Math.max(0, Cw.Tr - Cw.T)), 'tot'),
        row('Cooling meter HM-02 says', '', kw(hm.kw)),
        row('…of which the fan coils', `${B.zones.filter((z) => z.cv > 5).length} of ${B.zones.length} cooling`, kw(fcu)),
        row('…and the AHU cooling coil', '', kw(ahu)),
      ], note: 'Design is 7 °C out and 12 °C back: a 5 K rise. A small rise with a big flow means the pumps are moving water that is doing little.' },
      { h: 'Chillers', rows: [
        ...units.map((c) => row(c.id, c.run ? `running at ${OS.f0(c.load)} % of 250 kW` : c.lockout ? 'locked out: ' + c.reason : 'off', kw(c.Q || 0))),
        row('Electricity in', '', kw(kwe)),
        row('COP', made > 1 ? `${OS.f0(made)} kW of cooling ÷ ${OS.f1(kwe)} kW of electricity` : '', made > 1 ? OS.f1(made / kwe) : '—', 'tot'),
      ], note: 'COP is how many kW of cooling each kW of electricity buys. About 3 is normal for an air-cooled chiller; it falls on a hot day.' },
    ];
  }

  function ahu(B) {
    const A = B.ahu, oat = B.oat, Q = A.Q || 0, n = sum(B.zones, (z) => z.people);
    const st = (a, b) => RHO * Q * (b - a);
    return [
      { h: 'AHU-01: the air through it', rows: [
        row('Air flow', A.running ? `fans at ${OS.f0(A.cmd.sfSpd)} %` : 'stopped', OS.f2(Q) + ' m³/s (' + OS.f0(Q * 1000) + ' l/s)'),
        row('Outside', '', t1(oat)),
        row('After the heat wheel', `${OS.f2(RHO)} × ${OS.f2(Q)} × (${OS.f1(A.Thr)} − ${OS.f1(oat)})`, t1(A.Thr) + ' · ' + sgn(st(oat, A.Thr)) + ' kW'),
        row('After the heating coil', '', t1(A.Thc) + ' · ' + sgn(st(A.Thr, A.Thc)) + ' kW'),
        row('After the cooling coil', '', t1(A.Tcc) + ' · ' + sgn(st(A.Thc, A.Tcc)) + ' kW'),
        row('Supply, after the fan', 'the fan adds a little heat', t1(A.Tsa), 'tot'),
        row('Back from the offices', 'extract', t1(A.Teat)),
      ], note: 'Each step is kW = 1.2 × air flow (m³/s) × the temperature change.' },
      { h: 'What it means', rows: [
        row('Fresh air per person', n > 0.5 ? `${OS.f0(Q * 1000)} l/s ÷ ${Math.round(n)} people in` : 'nobody in', n > 0.5 ? OS.f1((Q * 1000) / n) + ' l/s each' : '—'),
        row('Fan power', '', kw(A.kwe || 0)),
        row('Specific fan power', Q > 0.2 ? `${OS.f1(A.kwe || 0)} kW ÷ ${OS.f2(Q)} m³/s` : '', Q > 0.2 ? OS.f1((A.kwe || 0) / Q) + ' W/(l/s)' : '—'),
        row(st(oat, A.Thr) >= 0 ? 'Heat saved by the wheel' : 'Cooling saved by the wheel', 'from the extract air, before it leaves', kw(Math.abs(st(oat, A.Thr)))),
      ], note: 'About 10 l/s of fresh air per person keeps CO₂ down. Specific fan power under about 1.5 W/(l/s) is good.' },
    ];
  }

  function comms(B) {
    const Cm = B.comms, units = [Cm.a, Cm.b], Q = units.reduce((s, u) => s + (u.Q || 0), 0), kwe = units.reduce((s, u) => s + (u.kwe || 0), 0);
    return [{ h: 'Comms room', rows: [
      row('Heat from the racks', 'the IT load, all day and night', kw(Cm.it)),
      ...units.map((u) => row(u.id, u.run ? `cooling at ${OS.f0(u.load)} % of 25 kW` : u.trip ? 'tripped' : 'standing by', kw(u.Q || 0))),
      row('Cooling against heat', `${OS.f1(Q)} kW out, ${OS.f1(Cm.it)} kW in`, Q >= Cm.it - 0.3 ? 'keeping up' : 'falling behind', 'tot'),
      row('Room', 'servers are happy at 18–27 °C', t1(Cm.T)),
      row('Electricity for cooling', '', kw(kwe)),
    ], note: 'One unit can carry the room on its own: that is what duty and standby means. If the duty unit trips, the room warms until the standby takes over.' }];
  }

  function dhw(B) {
    const D = B.dhw, L = 1500, dT = Math.max(0, D.sp - D.Tb);
    const need = (L * CP * dT) / 3600;
    return [{ h: 'Hot water calorifier', rows: [
      row('Top and bottom of the tank', `${t1(D.Tt)} and ${t1(D.Tb)}`, ''),
      row('Heat to bring it all to setpoint', `${L} L × ${CP} × ${OS.f1(dT)} K ÷ 3600`, OS.f0(need) + ' kWh', 'tot'),
      row('Coil giving now', D.call ? 'charging' : 'satisfied', kw(D.Qc || 0)),
      row('Time to recover at that rate', D.Qc > 1 ? `${OS.f0(need)} kWh ÷ ${OS.f0(D.Qc)} kW` : '', D.Qc > 1 ? OS.f1(need / D.Qc) + ' h' : '—'),
    ], note: 'Stored hot water must stay at 60 °C or more, and get back to 50 °C within a minute at every tap, to keep Legionella down.' }];
  }

  // Where each line comes from, for anyone who taps it: the physics, and who does the sum in real life.
  const EXPL = [
    [/^People$/, 'A person sitting at a desk gives off about 90 W of heat you can feel (sensible heat), and some moisture besides. The number in follows the working day. Designers allow for the most people the floor will hold.'],
    [/^Lights$/, 'Every watt the lights use ends up as heat in the room. LED office lighting uses about 6–8 W per m² when it is on; the lighting control dims it in daylight and switches it off when a zone is empty.'],
    [/^Computers/, 'Small power: PCs, screens, printers, chargers, the kettle. It all ends up as heat: about 10–15 W per m² in a busy office, less as it empties.'],
    [/^Sun through/, 'Solar gain: sunshine through the glass, more on the sunny side and in summer. Some of it warms the concrete instead of the air and comes back out later.'],
    [/^Fresh air/, 'kW = 1.2 × air flow (m³/s) × (supply temperature − room temperature). The 1.2 is how many kJ it takes to warm one cubic metre of air by 1 K: air weighs about 1.2 kg per m³, and each kg takes about 1 kJ per K. Supply air colder than the room takes heat away (−); warmer air brings it in (+).'],
    [/^Walls and glass/, 'Heat conducted through the outside wall and windows: U-value × area × (outside − inside). The U-value is the watts through 1 m² for every degree of difference: about 1.4 for double glazing, 0.3 for an insulated wall. Colder outside takes heat away (−).'],
    [/^Night vents/, 'Open vents let outside air straight in: the same 1.2 × flow × temperature difference.'],
    [/^The concrete slab/, 'The concrete floor and ceiling store heat. While the room is warmer than the concrete it soaks heat up (−); after a hot day it gives it back (+). That is why offices stay warm into the evening, and why night cooling works.'],
    [/needed to hold it$/, 'Add every line up. If more heat comes in than goes out, that much has to be taken away to hold the room where it is: that is the cooling load right now (or, the other way, the heating load). Designers do this same sum for the hottest afternoon and the coldest morning to size the fan coils and the plant.'],
    [/^Per square metre/, 'The load ÷ the floor area, so you can compare floors and buildings and check against the design. Offices are usually designed for 60–100 W/m² of cooling.'],
    [/^(Fan coils cooling|Cooling)$/, 'What the cooling coils are taking out of the air now. A coil gives more with its valve further open, its fan faster, and the chilled water colder than the room.'],
    [/^(Fan coils heating|Heating)$/, 'What the heating coils are putting in now: more with the valve further open, the fan faster, and the hot water hotter than the room.'],
    [/^Cooling flat out/, 'What the coils could give with every valve wide open, at the fan speed they are on now. A coil’s output goes up in proportion to the difference between the room and the chilled water, so warmer chilled water or slower fans mean less.'],
    [/top speed$/, 'The same with the fans on high: more air across the coil moves more heat.'],
    [/^Heating flat out/, 'Every heating valve wide open: output in proportion to the difference between the hot water and the room.'],
    [/^So the rooms are/, 'Heat left over (everything coming in, less everything going out, plus the heating, less the cooling) ÷ the heat it takes to warm the room by 1 K (its thermal capacity in kJ/K: the air, the furniture, the surfaces) gives degrees per second; × 3600 gives per hour. Near 0: the fan coils are keeping up.'],
    [/^Chilled water for that/, 'Water flow = kW ÷ (4.19 × temperature rise). 4.19 kJ warms one litre (1 kg) of water by 1 K, so with 7 °C out and 12 °C back each litre carries 4.19 × 5 = 21 kJ: every kW of cooling needs about 0.05 l/s. That is how pipes, valves and pumps are sized.'],
    [/^Fresh air per person/, 'Total fresh air ÷ the people in. UK guidance for offices is about 10 l/s per person, to keep CO₂ down. The AHU’s CO₂ control turns the air down when the floors are empty.'],
    [/^Flow and return/, 'The temperature difference (ΔT) between the water going out and coming back. The bigger it is, the more heat each litre carries. A small ΔT usually means water is going round without doing work: a valve stuck open, a bypass left open.'],
    [/going out$/, 'flow (l/s) × 4.19 × ΔT: the same sum a heat meter does.'],
    [/says$/, 'A heat meter has a flow sensor in the pipe and a temperature probe in the flow and in the return. Its calculator works out flow × 4.19 × ΔT many times a second and adds it up into kWh. The BMS does not do the sum: it reads the meter’s answer over M-Bus, or counts its pulses (one per kWh).'],
    [/of which the fan coils$/, 'The fan coils’ share of the chilled water load: what all their cooling coils are taking out of the offices.'],
    [/AHU cooling coil$/, 'The AHU’s share: cooling and drying the fresh air before it goes to the floors.'],
    [/calorifier coil/, 'The coil inside the hot water calorifier, taking heat from the boilers’ water to heat the stored water.'],
    [/^Firing$/, 'How many boilers are running and how hard (their modulation). The BMS enables them and sets the flow temperature; each boiler’s own controls run its burner.'],
    [/^Heat from the boilers/, 'What the burners are putting into the water now.'],
    [/^Gas going in/, 'Gas in = heat out ÷ efficiency. At 90 %, 100 kW of heat takes 111 kW of gas.'],
    [/^Efficiency/, 'A condensing boiler recovers the heat in the water vapour in its flue gas, but only when the water coming back is cool enough (below about 55 °C) for the vapour to condense. A hotter return means a less efficient boiler.'],
    [/^CH-0\d$/, 'How much of its 250 kW the chiller is giving. The BMS enables it and sets the water temperature; its own controls run the compressors and fans to hold it.'],
    [/^Electricity in$/, 'The power the chillers’ compressors and fans draw.'],
    [/^COP$/, 'Coefficient of performance: kW of cooling ÷ kW of electricity. A chiller moves heat rather than making cold, so it can move about 3 kW of heat for each kW it uses. It falls on a hot day.'],
    [/^Air flow$/, 'How much air the AHU moves. 1 m³/s is 1000 l/s.'],
    [/^Outside$/, 'The outside air sensor on the roof, in its screen out of the sun.'],
    [/^After the heat wheel/, 'kW = 1.2 × air flow (m³/s) × (temperature after − before). The wheel turns slowly through the outgoing and incoming air, picking heat up from the warm extract air and handing it to the cold fresh air (in summer, the other way round). 1.2 is the kJ to warm 1 m³ of air by 1 K.'],
    [/^After the heating coil/, 'The LTHW coil adds heat: 1.2 × air flow × the rise across it.'],
    [/^After the cooling coil/, 'The chilled water coil takes heat (and some moisture) out: 1.2 × air flow × the drop across it.'],
    [/^Supply, after the fan/, 'The fan’s motor warms the air slightly, about 1 K at full speed. The sequence opens the coils and turns the wheel to hold this temperature at its setpoint.'],
    [/^Back from the offices/, 'The extract air, coming back from the rooms. The wheel recovers heat from it.'],
    [/^Fan power$/, 'Electricity to both fans.'],
    [/^Specific fan power/, 'Fan power ÷ air flow, in W per l/s: how hard the fans work to move each litre. Lower is better. Dirty filters and a high duct pressure setpoint push it up.'],
    [/saved by the wheel$/, 'The heat (or cooling) the wheel gets back from the extract air, that the coils do not have to provide.'],
    [/^Heat from the racks/, 'Every watt the servers use becomes heat, day and night.'],
    [/^AC-\d$/, 'One close-control unit’s cooling. One unit can carry the whole room; the other stands by.'],
    [/^Cooling against heat/, 'If the cooling out matches the heat in, the room holds its temperature.'],
    [/^Room$/, 'Servers are happy with air at 18–27 °C going in at the front.'],
    [/^Electricity for cooling/, 'Compressor and fan power for the cooling units.'],
    [/^Top and bottom/, 'Hot water rises: the top of the tank is hotter than the bottom, where the cold water comes in.'],
    [/^Heat to bring it/, 'Heat for water: litres × 4.19 × the rise, in kJ; ÷ 3600 for kWh.'],
    [/^Coil giving now/, 'What the coil inside the tank is putting in from the boilers.'],
    [/^Time to recover/, 'Heat needed ÷ power = hours.'],
    [/^Electricity$/, 'The floor’s electricity sub-meter, read by the floor controller over Modbus.'],
    [/into the floor$/, 'What the floor’s fan coils are taking from the heating or chilled water. The tenant heat meter on the floor’s branch measures it (flow × 4.19 × ΔT) and the BMS reads it over M-Bus.'],
    [/^Fan speeds$/, 'Three fan speeds: more air means more output, and more noise.'],
  ];
  const explain = (k) => { for (const [re, x] of EXPL) if (re.test(k)) return x; return ''; };
  // How it is all worked out, at the foot of the app.
  C.how = [
    'In the game: every second, the room model adds up these same lines for every room and moves each room’s temperature by what is left over. The numbers here are its numbers.',
    'On a real site the BMS does not do these sums. It measures (temperature sensors, meters) and controls (valves, fans, plant) to hold setpoints. A heat meter does its own flow × 4.19 × ΔT sum and the BMS reads the answer.',
    'Engineers do these sums when designing (to size the fan coils, pipes, chillers and boilers for the worst day) and when checking a system, from readings you can take on site.',
  ];

  // The sums for where you are standing. Returns { title, sections } or null.
  const withWhy = (c) => { if (c) for (const sc of c.sections) for (const r of sc.rows) if (!r.x) r.x = explain(r.k); return c; };
  C.forPlace = (B, place) => withWhy(forPlace(B, place));
  function forPlace(B, place) {
    if (!B || !place) return null;
    let m;
    if ((m = /^L(\d+)-(n|s)$/.exec(place))) {
      const f = B.floor(+m[1]);
      if (!f) return null;
      const Z = m[2] === 'n' ? f.north : f.south;
      return { title: `Level ${m[1]} ${m[2] === 'n' ? 'north' : 'south'} wing`, sections: zones(B, Z, 'This wing', WING_M2) };
    }
    if ((m = /^L(\d+)-c$/.exec(place)) || (m = /^riser:(\d+)$/.exec(place))) {
      const f = B.floor(+m[1]);
      if (!f) return null;
      const Z = f.north.concat(f.south);
      const s = zones(B, Z, 'This floor', 2 * WING_M2);
      s.push({ h: 'The floor’s meters', rows: [
        row('Electricity', 'lights, sockets and fan coil fans', kw(f.kw || 0)),
        row('Heat into the floor', 'the LTHW branch’s heat meter', kw(bal(Z, 'heat'))),
        row('Cooling into the floor', '', kw(bal(Z, 'cool'))),
      ] });
      return { title: `Level ${m[1]}`, sections: s };
    }
    if ((m = /^void:(.+)$/.exec(place)) && B.eq[m[1]] && B.eq[m[1]].bal !== undefined) return { title: m[1], sections: one(B, B.eq[m[1]]) };
    if (place === 'b3-energy') return { title: 'Energy centre', sections: lthw(B) };
    if (place === 'rf-chw') return { title: 'Chillers', sections: chw(B) };
    if (place === 'rf-ahu') return { title: 'AHU-01', sections: ahu(B) };
    if (place === 'b1-comms') return { title: 'Comms room', sections: comms(B) };
    if (place === 'b3-dhw') return { title: 'Hot water', sections: dhw(B) };
    // Anywhere else: the whole building.
    const s = zones(B, B.zones, 'All offices', 16 * WING_M2);
    return { title: 'The whole building', sections: s.concat(lthw(B).slice(0, 1), chw(B).slice(0, 1)) };
  }
  C.zone = (B, z) => one(B, z);
})(typeof window !== 'undefined' ? window : globalThis);
