/* Outstation — scenarios: a story, a starting state, faults on a timeline, goals and hints. No DOM. */
(function (G) {
  const OS = G.OS;
  const H = 3600;
  // 'HH:MM' today, or '+1 HH:MM' for tomorrow.
  const at = (B, hhmm) => {
    let plus = 0;
    if (hhmm.startsWith('+')) { plus = parseInt(hhmm.slice(1), 10); hhmm = hhmm.split(' ')[1]; }
    const [h, m] = hhmm.split(':').map(Number);
    return (Math.floor(B.sim.t / 86400) + plus) * 86400 + h * H + m * 60;
  };
  const comfy = (B, min = 90) => B.comfortNow == null || B.comfortNow >= min;
  const zonesOK = (B, zs, band = 1.5) => zs.every((z) => Math.abs(z.T - (B.fcuSp + z.adj)) <= band);

  OS.SCENARIOS = [
    {
      id: 'monday', blurb: 'Your first day. Watch the building wake up and learn your way around.', title: 'Monday morning', kicker: 'Start here', level: 1,
      season: 'winter', day: 0, hour: 6.4, pre: 10 * H,
      brief: 'It is your first day looking after Halcyon House. The building is waking up after a cold weekend. Watch the plant start, find your way around, and get to know the head end before the tenants arrive.',
      goals: [
        { text: 'Open the energy centre in basement 3', check: (B) => B.visited.has('energy') },
        { text: 'Open AHU-01 on the roof and watch its start sequence', check: (B) => B.visited.has('ahu') },
        { text: 'See AHU-01 reach “Running”', check: (B) => B.ahu.mode === 'RUN' },
        { text: 'Tap any pump and read what its BMS points look like on the wire', check: (B, st) => st['open:pump'] },
        { text: 'Open the head end in the security office', check: (B) => B.visited.has('head') },
        { text: 'Have the occupied floors comfortable at 09:00', check: (B) => B.sim.hour >= 9 && comfy(B, 90) },
      ],
      hints: [
        'Tap a room in the cutaway to fly into it. The arrow at the top takes you back to the building.',
        'In the energy centre, the boilers heat water and the pumps send it up the risers to the floors and the AHU.',
        'The AHU starts in steps. On a cold morning it preheats its coil before opening the dampers.',
        'Every piece of kit has points. Tap one to see its value and what a meter would read on the terminals.',
      ],
    },
    {
      id: 'coldsnap', blurb: '04:30, minus five outside, and the heating pumps have stopped.', title: 'Cold snap', kicker: 'Heating fault', level: 2,
      season: 'winter', day: 1, hour: 4.5, pre: 8 * H, oatOffset: -6,
      brief: '04:30 on a freezing Tuesday. The heating contractor serviced the pumps yesterday. Overnight, the BMS starts beeping. If the heating is not sorted before 07:00, the AHU will try to start with a cold coil — and the tenants arrive at 08:00.',
      setup: (B) => { B.eq.P2B.hoa = 'OFF'; },
      start: (B) => {
        B.sim.at(B.sim.t + 900, () => { B.eq.P2A.trip = true; });
      },
      goals: [
        { text: 'Get heating water flowing to the building again', check: (B) => B.lthw.alpha > 0.7 && B.sim.t > B.sim.t0 + 1200 },
        { text: 'Leave both secondary pumps in AUTO, with no fail latches', check: (B) => B.eq.P2A.hoa === 'AUTO' && B.eq.P2B.hoa === 'AUTO' && !B.lthw.ds2.fail[0] && !B.lthw.ds2.fail[1] && !B.eq.P2A.trip },
        { text: 'Have AHU-01 running by 08:00', check: (B) => B.ahu.mode === 'RUN' },
        { text: 'Occupied floors comfortable', check: (B) => B.sim.hour >= 8.25 && comfy(B, 85) },
      ],
      deadline: '10:00',
      hints: [
        'Start at the alarms. What does the head end say about the LTHW pumps?',
        'The duty pump tripped. Why didn’t the standby take over? Look at its panel switch.',
        'A pump fail latch stays set until someone resets it at the BMS — tap the duty/standby block.',
        'If the frost stat trips, it will only reset once there is heat at the coil.',
      ],
    },
    {
      id: 'hot4', blurb: 'Level 4 south is roasting. Everywhere else is fine.', title: 'Roasting on four', kicker: 'FCU fault', level: 1,
      season: 'spring', day: 2, hour: 10.0, pre: 6 * H,
      brief: 'Kite Analytics on Level 4 have been complaining since 9 o’clock that the south side is like a sauna. The rest of the building is fine. Find out why, and fix it without changing anything that is working.',
      setup: (B) => { B.zone('FCU-4-S4').faults.sensorOpen = true; },
      goals: [
        { text: 'Find and fix the cause', check: (B) => !B.zone('FCU-4-S4').faults.sensorOpen },
        { text: 'Level 4 south back within 1.5 K of setpoint', check: (B) => zonesOK(B, B.floor(4).south) },
        { text: 'No wasted callouts', check: (B, st) => st.done && B.sim.stats.nff === 0, final: true },
      ],
      hints: [
        'Fly to the Level 4 south wing and tap the FCUs one by one.',
        'Compare the room temperature the controller sees with the real temperature.',
        'A 10k thermistor that reads −40 °C is an open circuit. A meter would show OL.',
      ],
    },
    {
      id: 'lights', blurb: 'Friday night. Two floors are lit up and nobody is in.', title: 'Lights out', kicker: 'Lighting', level: 1,
      season: 'winter', day: 4, hour: 21.1, pre: 4 * H,
      brief: 'Friday night. Security on patrol report that two floors are lit up like a Christmas tree, and the building is meant to be empty. The landlord pays for the night-time electricity. Get the building dark.',
      setup: (B) => { B.floor(2).lightMode = 'ON'; },
      start: (B) => { B.eq['LTG-5'].faults.ovrStuck = true; },
      goals: [
        { text: 'Level 2 lights back on automatic', check: (B) => B.floor(2).lightMode === 'AUTO' },
        { text: 'Fix what is holding Level 5 on', check: (B) => !B.eq['LTG-5'].faults.ovrStuck },
        { text: 'Whole building dark by 22:30', check: (B) => B.floors.every((f) => f.zones.every((z) => z.light === 0)) },
      ],
      deadline: '23:30',
      hints: [
        'The core of each floor shows its power. Which floors are using more than the rest?',
        'Tap the lighting controller on each lit floor. What mode is it in?',
        'If a floor will not go off even in AUTO, inspect the controller.',
      ],
    },
    {
      id: 'leak3', blurb: 'A leak alarm on Level 3 — and the water is still running.', title: 'Leak on three', kicker: 'Water', level: 2,
      season: 'spring', day: 3, hour: 10.3, pre: 4 * H,
      brief: 'A leak alarm has just come up on Level 3. The BMS is meant to shut the floor’s water off by itself. Arden Mutual are on Level 3 — and Pinecone Studio are directly underneath.',
      start: (B) => { B.eq['LEAK-3'].faults.leak = true; B.eq['WV-3'].faults.manual = true; },
      goals: [
        { text: 'Stop the water running on Level 3', check: (B) => B.floor(3).leakFlow < 0.5 },
        { text: 'Get the leak repaired', check: (B) => !B.eq['LEAK-3'].faults.leak },
        { text: 'Dry the cable and reset the leak alarm', check: (B) => !B.floor(3).leakWet },
        { text: 'Put the valve back on BMS control and the water back on', check: (B) => !B.eq['WV-3'].faults.manual && !B.eq['WV-3'].manualClosed && B.floor(3).valveOpen > 0.95 && !B.floor(3).valveCmdClosed },
      ],
      hints: [
        'Go to the Level 3 core. The water isolation valve is in the riser cupboard.',
        'The BMS has told the valve to close. Is it closed? Inspect it.',
        'You can close the valve by hand while you sort out the actuator.',
        'Once everything is fixed, the BMS close command needs releasing — tap the valve.',
      ],
    },
    {
      id: 'offline', blurb: 'Three floor controllers have dropped off the network.', title: 'Top floors offline', kicker: 'Network', level: 2,
      season: 'winter', day: 0, hour: 16.4, pre: 6 * H,
      brief: 'The electricians have been pulling cables in the riser all afternoon. Now the head end has three floor controllers offline, and every FCU behind them has dropped off too. The floors are still running on their controllers’ own time schedules — but nothing from them reaches you. No alarms, no trends, no meter readings. If a pipe bursts up there tonight, nobody will know. And a fire signal sent over the network would never arrive.',
      start: (B) => { B.eq['NET:FC-6'].faults.cut = true; },
      goals: [
        { text: 'Find where the comms stop on the riser trunk', check: (B, st) => st.traced || B.visited.has('net') },
        { text: 'Repair the riser cable', check: (B) => !B.eq['NET:FC-6'].faults.cut },
        { text: 'All floor controllers back online', check: (B) => B.net.nodes.filter((n) => n.kind === 'fc').every((n) => n.status !== 'offline') },
      ],
      hints: [
        'Open the head end and look at the network tab. Watch where the polls stop.',
        'Floor controllers are daisy-chained up the riser. One break cuts off every floor above it.',
        'Inspect the lowest controller that is offline — the break is in the cable just below it.',
        'Go up to Level 7 core: the panel LEDs are still green. The floor is fine. Only the head end has lost it.',
      ],
    },
    {
      id: 'flaky', blurb: 'Values on the upper floors keep dropping out and coming back.', title: 'Flaky floors', kicker: 'Network', level: 3,
      season: 'spring', day: 1, hour: 11.0, pre: 4 * H,
      brief: 'Since a new controller went in on Level 7 last week, values on the upper floors keep dropping out and coming back. Nothing is completely offline, so it is easy to ignore. Do not ignore it.',
      setup: (B) => { B.eq['NET:FC-7'].faults.dupAddr = true; B.eq['NET:FC-8'].faults.noTerm = true; },
      goals: [
        { text: 'Fix the duplicate MS/TP address', check: (B) => !B.eq['NET:FC-7'].faults.dupAddr },
        { text: 'Fit the missing end-of-line terminator', check: (B) => !B.eq['NET:FC-8'].faults.noTerm },
        { text: 'Every floor controller healthy', check: (B) => B.net.nodes.filter((n) => n.kind === 'fc').every((n) => n.status === 'ok') },
      ],
      hints: [
        'Look at the error rates on the network tab. Which nodes are worst?',
        'Two devices on one MS/TP trunk must never share an address.',
        'An RS-485 trunk needs a 120 Ω terminator at each end. Where is the end of this one?',
      ],
    },
    {
      id: 'firedrill', blurb: 'A fire drill at 11:00. Watch the cause and effect, then put it all back.', title: 'Fire drill', kicker: 'Life safety', level: 2,
      season: 'winter', day: 2, hour: 10.9, pre: 5 * H,
      brief: 'There is a planned fire drill at 11:00 — someone will break a glass on Level 2. Watch what the fire alarm makes the building do (the cause and effect), then make sure everything comes back afterwards.',
      start: (B) => {
        B.sim.at(at(B, '11:00'), () => { B.fire.trigger('L2'); B.eq['FD-2'].faults.fdStuck = true; });
      },
      goals: [
        { text: 'Watch the cause & effect at the fire panel during the alarm', check: (B, st) => st.sawFire && B.visited.has('fire') },
        { text: 'Silence and reset the fire panel', check: (B, st) => st.sawFire && !B.fire.active },
        { text: 'AHU-01 running again', check: (B, st) => st.sawFire && !B.fire.active && B.ahu.mode === 'RUN' },
        { text: 'Level 2 getting fresh air again', check: (B, st) => st.sawFire && B.floor(2).fireDamper && B.floor(2).damper > 0.9 },
      ],
      hints: [
        'Open the reception fire panel before 11:00 so you see it happen.',
        'After the reset, does every floor damper reopen? Look at the Level 2 core.',
        'A fire damper that will not reset needs an engineer.',
      ],
    },
    {
      id: 'powercut', blurb: 'A summer power cut. Make sure everything really comes back.', title: 'Power cut', kicker: 'Electrical', level: 2,
      season: 'summer', day: 3, hour: 13.8, pre: 6 * H,
      brief: 'A hot Thursday afternoon. The network operator has warned of possible outages. If the mains goes, the generator should carry the essentials, and the BMS should bring everything back in stages afterwards. Make sure it all really comes back.',
      setup: (B) => { B.eq['CH-01'].faults.phaseLatch = true; B.eq['CH-02'].faults.phaseLatch = true; },
      start: (B) => {
        B.sim.at(at(B, '14:05'), () => { B.lv.faults.mainsFail = true; });
        B.sim.at(at(B, '14:17'), () => { B.lv.faults.mainsFail = false; });
      },
      goals: [
        { text: 'Ride out the power cut', check: (B, st) => st.sawCut && B.lv.mains },
        { text: 'Get the chillers running again', check: (B, st) => st.sawCut && (B.chw.c1.run || B.chw.c2.run) },
        { text: 'Building comfortable again', check: (B, st) => st.sawCut && B.lv.mains && comfy(B, 85) && B.sim.t > st.cutEnd + 1800 },
      ],
      hints: [
        'During the cut, look at the LV switchroom to see what the generator is carrying.',
        'After the mains returns, plant restarts in stages. Wait a few minutes, then check what did not come back.',
        'A chiller that latched out when it lost power needs a reset.',
      ],
    },
    {
      id: 'sump', blurb: '01:30, pouring with rain, and the sump high level alarm is on.', title: 'Rising water', kicker: 'Drainage', level: 2,
      season: 'spring', day: 5, hour: 1.5, pre: 3 * H,
      brief: '01:30 on a Saturday and it is pouring with rain. The sump high level alarm has gone off in basement 3. Nobody is in the building. If the pit overflows, it floods the plant room.',
      setup: (B) => { B.eq['LS-01'].faults.stuckLow = true; B.sump.level = 72; },
      start: (B) => { B.eq['SP-1'].faults.seized = true; B.sump.storm = 1.4; },
      goals: [
        { text: 'Get water pumping out of the pit', check: (B) => B.sump.pa.run || B.sump.pb.run },
        { text: 'Fix the level sensor', check: (B) => !B.eq['LS-01'].faults.stuckLow },
        { text: 'Fix SP-1', check: (B) => !B.eq['SP-1'].faults.seized },
        { text: 'Pit back below 40 %', check: (B) => B.sump.level < 40 },
      ],
      hints: [
        'The independent high level float alarmed, so the pit really is high. What does the level sensor say?',
        'If the sensor reads low, the pumps never get called. You can run a pump in HAND while you sort it out.',
        'Don’t forget to put the switches back to AUTO.',
      ],
    },
    {
      id: 'slowleak', blurb: 'Nothing is broken yet, but something in the energy centre is not right.', title: 'The slow leak', kicker: 'Heating', level: 3,
      season: 'winter', day: 2, hour: 9.0, pre: 8 * H,
      brief: 'Nothing is broken… yet. But something is not right in the energy centre. The night shift said they heard a pump clicking on and off. Find the problem before it becomes a breakdown.',
      setup: (B) => { B.eq['PU-01'].faults.leakSmall = true; },
      goals: [
        { text: 'Find what is wrong', check: (B, st) => st['insp:PU-01'] },
        { text: 'Get it repaired', check: (B) => !B.eq['PU-01'].faults.leakSmall },
        { text: 'System pressure back between 1.3 and 2.5 bar', check: (B) => B.lthw.pu.P > 1.3 && B.lthw.pu.P < 2.5 && !B.eq['PU-01'].faults.leakSmall },
      ],
      hints: [
        'Watch the pressurisation unit and its starts in the last hour.',
        'The trend of system pressure tells a story. Open it.',
        'A pressurisation unit that cycles is replacing water that is escaping. Inspect it.',
      ],
    },
    {
      id: 'overrides', blurb: 'The last engineer left half the building in hand. Put it all back.', title: 'Left in hand', kicker: 'Overrides', level: 2,
      season: 'winter', day: 2, hour: 7.5, pre: 8 * H,
      brief: 'A contractor was "testing" yesterday and went home without tidying up. AHU-01 tripped on frost the moment it started this morning, Level 6 is about to become a greenhouse, and the pumps are working far harder than they should. Find everything left overridden or in hand, and put it back to automatic.',
      setup: (B) => { B.ahu.ovr.HTG = 0; B.lthw.ovr.DPSP = 95; ['S2', 'S3', 'S4'].forEach((z) => { B.zone('FCU-6-' + z).ovr.SP = 26; }); B.eq.P1A.hoa = 'HAND'; },
      goals: [
        { text: 'Release every BMS override', check: (B) => B.overrides().length === 0 },
        { text: 'Every panel switch back in AUTO', check: (B) => Object.values(B.eq).every((e) => e.hoa === undefined || e.hoa === 'AUTO') },
        { text: 'AHU-01 supply air within 1 K of setpoint', check: (B) => B.ahu.mode === 'RUN' && Math.abs(B.ahu.satMeas - B.ahu.satSpNow) < 1 },
        { text: 'Level 6 comfortable again', check: (B) => B.overrides().length === 0 && zonesOK(B, B.floor(6).zones) },
      ],
      hints: [
        'The head end keeps a list of every point in override.',
        'A pump in HAND runs flat out whatever the BMS wants. Check the panel switches in the energy centre.',
        'An override on a setpoint counts too. Look at the Level 6 south FCUs.',
        'Release the heating valve override before you reset the frost stat, or the AHU will trip again.',
      ],
    },
    {
      id: 'snagging', blurb: 'Handover is next week and the AHU still is not right. Find the snags.', title: 'Snagging day', kicker: 'Commissioning', level: 3,
      season: 'winter', day: 3, hour: 10.0, pre: 6 * H,
      brief: 'The new AHU controls were commissioned last month, but the client says the offices feel chilly whenever the AHU runs, even though the head end shows a perfect supply temperature. Prove what is really going on and fix every snag before handover.',
      setup: (B) => { B.eq['AHU-01.SAT'].faults.drift = true; B.eq['AHU-01.HC'].faults.v2to10 = true; },
      goals: [
        { text: 'Find why the supply air is colder than the head end says', check: (B) => !B.eq['AHU-01.SAT'].faults.drift },
        { text: 'Find why the heating valve does nothing at low outputs', check: (B) => !B.eq['AHU-01.HC'].faults.v2to10 },
        { text: 'Real supply air within 1 K of setpoint', check: (B) => B.ahu.mode === 'RUN' && !B.eq['AHU-01.SAT'].faults.drift && Math.abs(B.ahu.Tsa - B.ahu.satSpNow) < 1 },
        { text: 'No wasted callouts', final: true, check: (B, st) => st.done && B.sim.stats.nff === 0 },
      ],
      hints: [
        'Compare the air off the heating coil with the supply air reading. The fan only adds about 1 K.',
        'Open the heating coil and compare the valve command with its position feedback.',
        'An actuator set to 2–10 V stays shut until the signal passes 2 V.',
      ],
    },
    {
      id: 'overflow', blurb: '02:00, and the water meter is spinning in an empty building.', title: 'Night flow', kicker: 'Water', level: 2,
      season: 'spring', day: 1, hour: 1.6, pre: 3 * H,
      brief: 'The out-of-hours water check has started counting. Nobody is in the building, yet the meter keeps ticking. The water is going somewhere.',
      start: (B) => { B.eq.CWST.faults.floatStuck = true; },
      goals: [
        { text: 'Find where the water is going', check: (B, st) => st['insp:CWST'] },
        { text: 'Get it repaired', check: (B) => !B.eq.CWST.faults.floatStuck },
        { text: 'Incoming flow back under 8 L/min', check: (B) => !B.eq.CWST.faults.floatStuck && B.water.flow < 8 },
      ],
      hints: ['Watch the meter pulses and the tank level together.', 'A tank that is full but still filling is going out of its overflow.', 'Inspect the storage tanks.'],
    },
    {
      id: 'belt', blurb: 'The air has gone stuffy on every floor at once.', title: 'No air', kicker: 'Air', level: 1,
      season: 'winter', day: 2, hour: 9.4, pre: 6 * H,
      brief: 'Mid-morning on a busy Wednesday, and tickets start arriving from every floor: stuffy air and headaches. The heating seems fine. Something has happened to the fresh air.',
      start: (B) => { B.sim.at(B.sim.t + 300, () => { B.eq['AHU-01.SF'].faults.belt = true; }); },
      goals: [
        { text: 'Find why AHU-01 shut down', check: (B, st) => st['insp:AHU-01.SF'] && B.eq['AHU-01.SF'].faults.belt !== undefined },
        { text: 'Get it repaired', check: (B) => B.sim.t > B.sim.t0 + 400 && !B.eq['AHU-01.SF'].faults.belt },
        { text: 'Reset the AHU and get it running', check: (B) => B.sim.t > B.sim.t0 + 400 && B.ahu.mode === 'RUN' && !B.eq['AHU-01.SF'].faults.belt },
        { text: 'CO₂ under 1200 ppm on every occupied floor', check: (B) => B.ahu.mode === 'RUN' && B.sim.t > B.sim.t0 + 400 && B.zones.every((z) => z.people < 2 || z.co2 < 1200) },
      ],
      hints: ['Open AHU-01. What does the sequence step say?', 'The supply fan motor is turning — but is air moving? Look at the pressure across the fan.', 'After a repair, the AHU shut-down latch needs resetting.'],
    },
    {
      id: 'mstp', blurb: 'A replaced FCU controller, and now half of Level 5 south keeps dropping out.', title: 'New controller', kicker: 'Network', level: 2,
      season: 'spring', day: 1, hour: 9.5, pre: 4 * H,
      brief: 'Yesterday the controls contractor replaced the controller on FCU-5-S2, and took the end-of-line resistor off while they were testing. This morning the head end shows S2 offline and the rest of Level 5 south dropping in and out. FCUs that cannot talk run on their local defaults.',
      setup: (B) => { B.zone('FCU-5-S2').faults.baud = true; B.zone('FCU-5-S5').faults.noTerm = true; },
      goals: [
        { text: 'Find why FCU-5-S2 will not talk', check: (B) => !B.zone('FCU-5-S2').faults.baud },
        { text: 'Fit the missing terminator', check: (B) => !B.zone('FCU-5-S5').faults.noTerm },
        { text: 'Every FCU on Level 5 south healthy', check: (B) => B.floor(5).south.every((z) => B.net.node(z.id).status === 'ok') },
        { text: 'Prove the trunk with your meter: about 60 Ω across it', final: true, check: (B, st) => st.done && !!st['meter:bus:L5S:ohm'] && !B.zone('FCU-5-S5').faults.noTerm },
      ],
      hints: [
        'Open the Level 5 south wing and watch the polls run along the trunk from the floor panel.',
        'A new controller arrives with factory settings. On the laptop, look at FCU-5-S2 through FC-5: what has to match the rest of the trunk?',
        'Put your meter on Ω across the TRUNK S + and − screws in FC-5\u2019s panel. Two 120 Ω terminators in parallel read about 60 Ω; one reads about 120 Ω. The far one belongs in FCU-5-S5\u2019s controller box: fit a new one there.',
      ],
    },
    {
      id: 'wheel', blurb: 'Gas use is up by a third, with no alarms and no complaints.', title: 'Gas guzzler', kicker: 'Energy', level: 2,
      season: 'winter', day: 2, hour: 10.0, pre: 6 * H,
      brief: 'The energy manager has flagged that gas use has jumped by about a third this week. Nobody is cold, nobody has complained and there are no alarms. Somewhere, heat that should be free is being bought from the gas company. Find it.',
      setup: (B) => { B.eq['AHU-01.HR'].faults.hrBelt = true; B.eq['AHU-01.HR'].faults.rotStuck = true; },
      goals: [
        { text: 'Find what is wasting heat', check: (B, st) => st['insp:AHU-01.HR'] },
        { text: 'Get it repaired', check: (B) => !B.eq['AHU-01.HR'].faults.hrBelt && !B.eq['AHU-01.HR'].faults.rotStuck },
        { text: 'Heat recovery delivering over 40 kW', check: (B) => !B.eq['AHU-01.HR'].faults.hrBelt && B.ahu.Qhr > 40 },
        { text: 'No wasted callouts', final: true, check: (B, st) => st.done && B.sim.stats.nff === 0 },
      ],
      hints: [
        'The head end Energy tab has an energy watch. What does it question?',
        'In the AHU, compare the outside air with the air coming off the heat recovery wheel.',
        'The rotation sensor says the wheel is turning. Is it really? Inspect the wheel.',
      ],
    },
    {
      id: 'condense', blurb: 'The new condensing boilers are no better than the old ones.', title: 'Not condensing', kicker: 'Energy', level: 2,
      season: 'spring', day: 1, hour: 6.0, pre: 6 * H,
      brief: 'Last summer the old boilers were swapped for condensing boilers, sold as 10 % cheaper to run. The gas bills have not moved. The boiler engineer says the boilers are fine: “they only condense if you send them cool water back.” The commissioning engineer was in last week balancing the heating. Find out why the return is so hot.',
      setup: (B) => { B.eff.wcomp = false; },
      start: (B) => { B.eq.LTHW.hand.byp = 100; },
      goals: [
        { text: 'Find the LTHW flow and return temperatures', check: (B, st) => st['open:lthw'] || B.visited.has('energy') },
        { text: 'Close the bypass the engineer left open', check: (B) => (B.eq.LTHW.hpos('byp') ?? 25) <= 25 },
        { text: 'Turn weather compensation back on', check: (B) => B.eff.wcomp },
        { text: 'Boilers condensing: return below 55 °C', check: (B) => B.eff.wcomp && B.lthw.Tr < 55 },
      ],
      hints: [
        'Open the energy centre. Compare the flow and return temperatures: a condensing boiler wants its return below about 55 °C.',
        'The head end’s Overrides tab lists things changed by hand on site. Anything on the heating?',
        'Look at the head end’s Strategies tab. How hot is the heating water on a mild morning?',
      ],
    },
    {
      id: 'legionella', blurb: 'The hot water return has gone cold, and the weekly pasteurisation failed.', title: 'Legionella risk', kicker: 'Hot water', level: 2,
      season: 'winter', day: 2, hour: 9.0, pre: 6 * H,
      brief: 'The water hygiene contractor rang: their logger shows the hot water return at 25 °C, and the BMS says Monday’s pasteurisation failed. That is a legionella risk, and it goes in the log book. A plumber was in the plant room yesterday. Get the loop circulating, get the whole calorifier pasteurised, and get the return back above 55 °C.',
      setup: (B) => { B.dhw.dp.faults.seized = true; B.dhw.past.last = B.sim.t - 2 * 86400; B.dhw.past.lastOk = false; B.dhw.past.why = 'the bottom of the calorifier never reached 60 °C'; },
      start: (B) => { (B.dhw.ds.duty ? B.dhw.sb : B.dhw.sa).faults.seized = true; (B.dhw.ds.duty ? B.dhw.sa : B.dhw.sb).hand.iso = true; B.dhw.Tr = 26; B.dhw.Tf = 31; },
      goals: [
        { text: 'Find out why the loop is not circulating', check: (B, st) => st['insp:P5A'] || st['insp:P5B'] || st['open:dhw'] },
        { text: 'Get a secondary pump running', check: (B) => B.dhw.qsec > 0.05 },
        { text: 'Repair the destratification pump', check: (B) => !B.dhw.dp.faults.seized && !B.dhw.dp.trip },
        { text: 'Pasteurise the calorifier — and pass', check: (B) => B.dhw.past.lastOk && B.dhw.past.last >= B.sim.t0 },
        { text: 'HWS return back above 55 °C', check: (B) => B.dhw.Tr > 55 },
      ],
      hints: [
        'Open the hot water plant in basement 3. Which secondary pump should be running?',
        'One pump has tripped. Before you call anyone out, look at the other one: is its isolator on?',
        'Pasteurisation needs the destratification pump: without it the water below the coil never gets to 60 °C. Fix it, reset it, then start a cycle from the calorifier panel.',
      ],
    },
    {
      id: 'comms', blurb: 'The comms room is at 29 °C and climbing.', title: 'Hot comms room', kicker: 'Critical cooling', level: 2,
      season: 'summer', day: 3, hour: 14.0, pre: 6 * H,
      brief: 'IT have rung: the comms room is at 29 °C and their servers are complaining. The cooling engineer serviced both units yesterday. Get the room back under 25 °C before something shuts down, and find out what went wrong so it doesn’t happen tonight.',
      start: (B) => { const C = B.comms, du = C.duty ? C.b : C.a, sb = C.duty ? C.a : C.b; du.faults.condFan = true; du.trip = true; du.reason = 'High pressure trip'; sb.hand.iso = true; C.T = 29; C.fail = [true, true]; },
      goals: [
        { text: 'Find out why the duty unit is off', check: (B, st) => st['insp:AC-1'] || st['insp:AC-2'] },
        { text: 'Get a cooling unit running', check: (B) => B.comms.a.run || B.comms.b.run },
        { text: 'Comms room back under 25 °C', check: (B) => B.comms.T < 25 },
        { text: 'Get the tripped unit repaired', check: (B) => !B.comms.a.faults.condFan && !B.comms.b.faults.condFan && !B.comms.a.trip && !B.comms.b.trip },
        { text: 'No wasted callouts', final: true, check: (B, st) => st.done && B.sim.stats.nff === 0 },
      ],
      hints: [
        'Open the comms room in basement 1. Which unit should be cooling, and what does it say?',
        'One unit has tripped. Before calling anyone out, look at the other: why isn’t it running?',
        'Once a unit has power, it waits 3 minutes before the compressor starts. Then reset the fail latches at the cooling control.',
      ],
    },
    {
      id: 'frozen', blurb: 'Minus eight overnight, and the showers have stopped.', title: 'Frozen pipes', kicker: 'Trace heating', level: 2,
      season: 'winter', day: 1, hour: 6.5, pre: 8 * H, oatOffset: -9,
      brief: 'It went down to minus eight last night. The first cyclists in say the showers are dead. Before the pipe in the ramp wall splits, find out why the trace heating did not protect it, get it working, and get the pipe back above freezing. The electrician was round on Friday testing circuits.',
      setup: (B) => { B.chg.th[1].faults.thTrip = true; B.chg.th[2].hand.iso = true; },
      goals: [
        { text: 'Find out which trace heating circuits are down', check: (B, st) => st['insp:TH-2'] || st['insp:TH-3'] || st['open:changing'] },
        { text: 'Get every circuit healthy', check: (B) => B.chg.th.every((c) => c.healthy) },
        { text: 'Pipe back above 3 °C', check: (B) => B.chg.Tp > 3 },
        { text: 'No wasted callouts', final: true, check: (B, st) => st.done && B.sim.stats.nff === 0 },
      ],
      hints: [
        'Open the changing rooms in basement 1. Which trace heating circuits report healthy?',
        'One circuit is just switched off at its breaker. The other one has tripped for a reason.',
        'A tripped RCD on trace heating usually means water in a junction box. Inspect it before you call anyone.',
      ],
    },
    {
      id: 'meter', blurb: 'The comms room is freezing and the racks are dripping. Get your meter out.', title: 'Freezing comms room', kicker: 'Multimeter', level: 1,
      season: 'winter', day: 3, hour: 10.0, pre: 6 * H,
      brief: 'IT say the comms room is like a fridge: 12 °C, and there is condensation on the racks. Both cooling units are running flat out. The head end says the room is −40 °C, which it obviously isn’t. The floor tiles were up last week for new data cables. Prove what is wrong with your meter before you call anyone.',
      setup: (B) => { B.comms.sensor.faults.openCct = true; },
      start: (B) => { B.comms.T = 12; },
      goals: [
        { text: 'Open the comms room sensor’s points', check: (B, st) => st['open:sensor'] || st['insp:TT-COMMS'] },
        { text: 'Measure the sensor in ohms, with a wire lifted', check: (B, st) => st['meter:TT-COMMS|T:ohm:lift'] },
        { text: 'Get the cable fixed', check: (B) => !B.comms.sensor.faults.openCct },
        { text: 'Comms room back between 21 and 26 °C', check: (B) => B.comms.T >= 21 && B.comms.T <= 26 },
        { text: 'No wasted callouts', final: true, check: (B, st) => st.done && B.sim.stats.nff === 0 },
      ],
      hints: [
        'Open the comms room in basement 1 and tap the room sensor. Tap ⎓ next to its point: that takes you to its terminals at OS-02 (UI16) with your meter.',
        'Ohms are only worth reading with the sensor out of circuit. Pick up the screwdriver and tap UI16 to pull the sensor core. Then the meter on Ω: one probe on the loose core, the other on UI16’s ⊥ screw.',
        'OL means an open circuit: a broken cable or a dead sensor. Either way the callout is justified now (Repair on the sensor’s sheet). Land the core again before you leave, or the controller still sees an open circuit.',
      ],
    },
    {
      id: 'firstfix', blurb: 'The training rig is back from the sparkies half-wired. Wire it and prove every point.', title: 'Point to point', kicker: 'Wiring', level: 1,
      season: 'spring', day: 1, hour: 9.0, pre: 2 * H,
      brief: 'The little air handling unit in the ground floor training room has come back from the electricians with nothing landed, and whoever set up the outstation was in a hurry. Wire the field devices to the I/O schedule, set up each input, then do a proper point-to-point check: every reading proved against something real, every output proved to do what it says. Prove your supply before you land anything, and don’t put 24 V on an input.',
      goals: [
        { text: 'Open the wiring bench in the training room', check: (B) => B.visited.has('wiring') },
        { text: 'Meter the 24 V AC supply across G and G0', check: (B, st) => st['wmeter:G|G0'] || st['wmeter:G0|G'] },
        { text: 'Prove the four inputs: temperature, pressure, valve feedback, air flow', check: (B) => B.wiring && ['UI1', 'UI2', 'UI3', 'UI4'].every((k) => B.wiring.done[k]) },
        { text: 'Prove the two outputs: the valve follows AO1, the fan starts on relay 1', check: (B) => B.wiring && B.wiring.done.AO1 && B.wiring.done.DO1 && !B.wiring.inverted },
        { text: 'Signed off with no 24 V landed on an input', final: true, check: (B) => B.wiring && B.wiring.allDone && !B.wiring.zapped },
      ],
      debrief: (B) => (B.wiring && B.wiring.zapped
        ? 'Every point proved — but an input had 24 V on it along the way. On a real job that input could be dead now, so check before you land a wire.'
        : 'Every point proved against something real, and nothing landed where it shouldn’t. That is a check sheet you can put your name to.'),
      hints: [
        'The training room is on the ground floor. Open it and pick the Wiring bench tab. Tap to measure, then tap G and G0: you should read 24 V AC.',
        'Read the I/O schedule against how each input is set up. Three of them are wrong: the pressure scaling, the valve feedback type and the air flow switch type.',
        'The transmitter is loop powered: + goes to the 24 V DC, − to the input. The fan starter coil goes on the relay’s normally open contact, and the actuator’s 2 (~) on G, 1 (⊥) on G0.',
      ],
    },
    {
      id: 'pumpwire', blurb: 'P2B “failed to run” again. The pump engineer found nothing wrong last time.', title: 'Fails every Monday', kicker: 'Wiring', level: 2,
      season: 'winter', day: 0, hour: 6.7, pre: 6 * H,
      brief: 'The weekly pump changeover at 06:00 made P2B the duty secondary pump, and within a minute the BMS latched it failed and went back to P2A. It has done this on most Mondays since a contractor changed P2B\u2019s flow switch a fortnight ago. The last callout found nothing wrong with the pump. Find out why the BMS thinks it fails — without paying for another visit.',
      setup: (B) => { B.lthw.ds2.duty = 0; B.io.liftPt('P2B|RUN'); },
      goals: [
        { text: 'Look at P2B\u2019s wiring at OS-01', check: (B, st) => st['wires:P2B'] || st['ctlL:OS-01'] || st['meter:P2B|RUN:vdc'] || st['meter:P2B|RUN:ohm'] },
        { text: 'Land P2B\u2019s run status wire on its terminal', check: (B) => B.io.okPt('P2B|RUN') },
        { text: 'Reset the fail latch and see P2B prove its flow at the BMS', check: (B) => !B.lthw.ds2.fail[1] && B.lthw.p2b.run && B.lthw.p2b.proven },
        { text: 'No wasted callouts', final: true, check: (B, st) => st.done && B.sim.stats.nff === 0 },
      ],
      hints: [
        'Open the energy centre and tap OS-01 at the top to open its panel. P2B’s run status is on UI18: look along the inputs for a core that is not where it should be.',
        'The pump really runs and its flow switch is made, but the laptop shows UI18 OFF and its core hangs loose under an empty terminal. With the core out, the BMS can never see the pump running. Meter UI18: 24 V DC across it.',
        'Screwdriver: tap the loose core, then tap UI18 to land it. Then tap DUTY/STBY on the energy centre graphic and reset the pump fails. P2B is still the duty pump, so the BMS calls it straight back in: watch it prove on the laptop.',
      ],
    },
    {
      id: 'wrongway', blurb: 'A new FCU controller went in on Level 3. Now the room gets colder when it should heat.', title: 'Wrong way round', kicker: 'Program', level: 2,
      season: 'winter', day: 2, hour: 7.5, pre: 8 * H,
      brief: 'The controls contractor swapped the controller on FCU-3-N2 last week and loaded its program from a laptop. Since then the corner is freezing first thing, warms up only slowly as the floor fills, and turning the knob up makes no difference. The valve and its actuator were checked yesterday and both work. The tenant is in at eight. Find out what the controller is doing, and why.',
      setup: (B) => { B.zone('FCU-3-N2').strat.setParam('HPI', 'act', 'dir'); },
      start: (B) => { const z = B.zone('FCU-3-N2'); z.T = 16.8; z.Ts = 16.4; },
      goals: [
        { text: 'Open FCU-3-N2\u2019s program on your laptop', check: (B, st) => st['prog:FCU-3-N2'] },
        { text: 'Get its heating loop acting the right way', check: (B) => B.zone('FCU-3-N2').strat.by.HPI.p.act === 'rev' },
        { text: 'The corner warm again', check: (B) => { const z = B.zone('FCU-3-N2'); return z.strat.by.HPI.p.act === 'rev' && z.T > z.sp - 0.7; } },
        { text: 'No wasted callouts', final: true, check: (B, st) => st.done && B.sim.stats.nff === 0 },
      ],
      hints: [
        'Open Level 3 north and tap FCU N2. The room is well below setpoint, yet its heating valve is shut. The valve is fine: meter AO1 in its controller box and you get the 0 V the controller is sending.',
        'Open the laptop’s Program tab while you are plugged into the controller box. Follow AO1 back: Heating valve: off, day or night, then the Heating PI. The room is several degrees below the PI’s setpoint, and it outputs 0 %.',
        'Tap the Heating PI block. Its action is Direct: it opens the valve as the room gets warmer. Set it to Reverse, or download the standard strategy.',
      ],
    },
    {
      id: 'fried', blurb: 'An FCU says its room is 150 °C and blows cold air. A new sensor changed nothing.', title: 'Blown input', kicker: 'Wiring', level: 3,
      season: 'winter', day: 3, hour: 8.5, pre: 8 * H,
      brief: 'An electrician fitting a light switch in the Level 5 ceiling yesterday touched a live 24 V AC lead onto an FCU controller\u2019s terminals. Since then FCU N3 says its room is 150 °C, the head end has a sensor alarm, and the tenant is cold. A new room sensor went in this morning and changed nothing. You have a screwdriver, a meter, a laptop, and a controller with one spare input.',
      setup: (B) => { B.io.dead['FCU-5-N3:UI1'] = true; B.io.zap['FCU-5-N3:UI1'] = 0; B.io.sync(); },
      start: (B) => { const z = B.zone('FCU-5-N3'); z.T = 17.6; z.Ts = 17.2; },
      goals: [
        { text: 'Open FCU-5-N3\u2019s controller box', check: (B, st) => st['panel:FCU-5-N3'] || st['ctlL:FCU-5-N3'] },
        { text: 'Prove the input is dead: meter UI1 with its core out', check: (B, st) => st['meter:FCU-5-N3|RT:vdc:lift'] },
        { text: 'Land the sensor on the spare input and re-map the point to it', check: (B) => !!B.io.remapped['FCU-5-N3|RT'] && B.io.okPt('FCU-5-N3|RT') },
        { text: 'The office warm again', check: (B) => { const z = B.zone('FCU-5-N3'); return !!B.io.remapped['FCU-5-N3|RT'] && z.T > z.sp - 0.8; } },
        { text: 'No wasted callouts', final: true, check: (B, st) => st.done && B.sim.stats.nff === 0 },
      ],
      hints: [
        'Open Level 5 north, tap FCU N3, then open its controller box. On the laptop UI1 reads SHORT — 150 °C — in a cold room.',
        'Meter on V⎓ across UI1: 0 V, where a 10k sensor at room temperature gives about 2.2 V. Pull the core out with the screwdriver: an empty, healthy input shows its own 5 V. This one still shows 0 V, so the input is dead. On Ω the loose core to ⊥ reads the sensor itself — about 14 kΩ in a cold room — so the sensor is fine.',
        'Land the loose core in UI6, the spare. Then on the laptop open UI1 and move the point to UI6. The controller reads the room again and heats.',
      ],
    },
    {
      id: 'commission', blurb: 'A new FCU on Level 7 has to be proved, point by point, before the tenant moves in.', title: 'Commissioning day', kicker: 'Commissioning', level: 3,
      season: 'spring', day: 5, hour: 9.5, pre: 3 * H,
      brief: 'The fit-out contractor finished FCU S4 on Level 7 yesterday and says it is all wired and working. The tenant moves in on Monday. Before you sign it off, prove every point: the room sensor, knob, presence detector, window contact and CO₂ sensor read right, and the valves, fan and night vent do what the BMS tells them. The Checks tab on your laptop keeps the sheet. Fix anything that fails, and leave nothing in hand.',
      setup: (B) => { B.io.crossPts('FCU-7-S4|HTG', 'FCU-7-S4|CLG'); B.io.pull('FCU-7-S4|WIN'); B.io.push('FCU-7-S4|WIN', 'FCU-7-S4:UI6'); },
      start: (B) => { B.checks.start('FCU-7-S4'); },
      goals: [
        { text: 'Open FCU S4\u2019s controller box and plug in', check: (B, st) => st['panel:FCU-7-S4'] || st['ctlL:FCU-7-S4'] },
        { text: 'Prove the five inputs', check: (B) => B.checks.allDone('FCU-7-S4', 'in') },
        { text: 'Prove the outputs: both valves, the fan and the vent', check: (B) => B.checks.allDone('FCU-7-S4', 'out') },
        { text: 'Everything back in AUTO, the window shut', check: (B) => { const z = B.zone('FCU-7-S4'); return B.checks.allDone('FCU-7-S4') && !z.window && !Object.keys(z.ovr).some((k) => z.ovr[k] !== undefined && z.ovr[k] !== null); } },
        { text: 'Wiring as drawn, with no callouts', final: true, check: (B, st) => st.done && ['WIN', 'HTG', 'CLG'].every((t) => B.io.okPt('FCU-7-S4|' + t)) && B.sim.stats.repairs === 0 && B.sim.stats.nff === 0 },
      ],
      hints: [
        'Go to Level 7 south, tap FCU S4 and open its controller box. Pull out the laptop: the Checks tab lists every point and how to prove it. The room sensor, the knob, the window and the presence detector are proved at the FCU itself; hand the outputs from the I/O tab.',
        'The window contact never changes? Open and shut the window and watch UI4 on the I/O tab. Then look at where its core is landed in the controller box.',
        'Hand the heating valve to 100 % with the cooling valve at 0 % and look at the FCU: if the COOL valve opens, the two valve cores are swapped between AO1 and AO2. Swap them back with the screwdriver.',
      ],
    },
    {
      id: 'scaling', blurb: 'AHU-01\u2019s supply fan has run flat out since a new duct pressure sensor went in.', title: 'Fan flat out', kicker: 'Set-up', level: 2,
      season: 'spring', day: 1, hour: 10, pre: 4 * H,
      brief: 'A new duct static pressure sensor went in on AHU-01 last week. Since then the supply fan runs at 100 % all day, yet the head end says the duct never reaches its 250 Pa setpoint. The grilles on the top floors whistle and the electricity bill has jumped. The old sensor was tested on the bench and was fine too. Find out what is going on and put it right.',
      setup: (B) => { B.io.fitSpan('AHU-01.DSP|DSP', 0, 1000); },
      goals: [
        { text: 'Read the duct pressure sensor\u2019s own display', check: (B, st) => st['kit:AHU-01.DSP'] },
        { text: 'Meter its 4–20 mA loop', check: (B, st) => Object.keys(st).some((k) => k.startsWith('meter:AHU-01.DSP|DSP:')) },
        { text: 'Scale the input for the transmitter that is fitted', check: (B) => B.io.mismatches('AHU-01.DSP').length === 0 },
        { text: 'The fan below 90 % and the duct at its setpoint', check: (B) => B.io.mismatches('AHU-01.DSP').length === 0 && B.ahu.sf < 90 && Math.abs(B.ahu.P - B.ahu.dspAct) < 30 },
        { text: 'Fixed without a callout', final: true, check: (B, st) => st.done && B.sim.stats.repairs === 0 && B.sim.stats.nff === 0 },
      ],
      hints: [
        'A fan flat out with the BMS reading under its setpoint: either the fan cannot make the pressure, or the reading is wrong. On the roof, tap AHU-01, then the DSP sensor at its outlet. The transmitter has a display of its own.',
        'Its display shows about twice what the BMS reads. In OS-03, take the DSP core out and put the meter on mA between the loose core and its terminal. A 0–500 Pa transmitter at 250 Pa gives 12 mA; this one gives about that at 500 Pa.',
        'Look the sensor over: the new one is a 0–1000 Pa transmitter. On the laptop, open OS-03 UI15 and set its scaling to 0 to 1000 Pa. Then land the core again.',
      ],
    },
    {
      id: 'curve', blurb: 'A tenant says it is like a sauna. The head end says their corner is 6 °C and heats it flat out.', title: 'Reads cold, feels hot', kicker: 'Set-up', level: 2,
      season: 'spring', day: 2, hour: 10, pre: 6 * H,
      brief: 'A tenant on Level 2 south says the office around FCU S3 is like a sauna, with hot air pouring out of the ceiling. The head end says that corner is barely above 6 °C and calling for full heat, so the helpdesk lent them a fan heater. The room sensor was replaced last week after a cleaner knocked the old one off the wall. Find out who is right, and fix it.',
      setup: (B) => { B.io.fitSensor('FCU-2-S3|RT', '20k'); },
      start: (B) => { const z = B.zone('FCU-2-S3'); z.T = 25.4; z.Ts = 25; },
      goals: [
        { text: 'Go to FCU S3 and compare your thermometer with the BMS', check: (B, st) => st['kit:FCU-2-S3'] },
        { text: 'Measure the room sensor with its core out', check: (B, st) => st['meter:FCU-2-S3|RT:ohm:lift'] },
        { text: 'Set the input up for the sensor that is fitted', check: (B) => B.io.mismatches('FCU-2-S3').length === 0 },
        { text: 'The office comfortable again', check: (B) => { const z = B.zone('FCU-2-S3'); return B.io.mismatches('FCU-2-S3').length === 0 && Math.abs(z.T - z.sp) < 1.2; } },
        { text: 'Fixed without calling anyone out', final: true, check: (B, st) => st.done && B.sim.stats.repairs === 0 && B.sim.stats.nff === 0 },
      ],
      hints: [
        'Tap FCU S3 in Level 2 south: the thermometer in the room shows the real temperature. Pull out the laptop to see what the controller reads on UI1.',
        'Open its controller box. Take the room sensor core out of UI1 and put the meter on Ω between the core and M, the 0 V terminal. A 10k NTC at 21 °C reads about 12 kΩ. This one reads about twice what a 10k would at the temperature on your thermometer.',
        'Look the FCU over: the new sensor\u2019s label says 20k NTC. On the laptop, open UI1 and set its input type to 20k NTC. Then land the core again.',
      ],
    },
    {
      id: 'deadfloor', blurb: 'Level 3 has vanished from the head end: its floor controller and all ten FCUs.', title: 'Level 3 is dead', kicker: 'Panel', level: 2,
      season: 'spring', day: 1, hour: 9.5, pre: 3 * H,
      brief: 'Level 3 dropped off the head end yesterday afternoon: FC-3 and its ten FCUs, all at once. The FCUs are running on their own defaults, so nobody is cold yet, but nobody can see or change anything on the floor. A contractor was in the floor panel testing the water valve just before it happened. Get the floor back.',
      setup: (B) => { B.io.addJump('FC-3:G', 'FC-3:G0'); },
      goals: [
        { text: 'Open the Level 3 floor control panel', check: (B, st) => st['panel:FC-3'] },
        { text: 'Find what blew the fuse and take it off', check: (B) => !B.io.jumps.length },
        { text: 'A new fuse in F2, and FC-3 back on the head end', check: (B) => !B.io.fuse['FC-3'] && B.net.node('FC-3').status === 'ok' },
        { text: 'No wasted callouts', final: true, check: (B, st) => st.done && B.sim.stats.nff === 0 },
      ],
      hints: [
        'Go to Level 3 core and tap the floor control panel. No lights on the controller: it has no power at all.',
        'F2’s blown-fuse light is on. A new fuse will only blow again while the short is still there. Look along the 24 V terminals for something that should not be there.',
        'A test lead is clipped across G and G0 — a dead short on the 24 V. Take it off (tap one of its clips), then tap F2 to put a new fuse in.',
      ],
    },
    {
      id: 'wincontact', blurb: 'The corner FCU on Level 6 has not come on all week. The windows are shut.', title: 'Always off', kicker: 'Wiring', level: 1,
      season: 'winter', day: 2, hour: 9.5, pre: 8 * H,
      brief: 'The tenant in the south-east corner of Level 6 is wearing a coat at her desk. Her FCU has been off since the ceiling contractors were in on Monday, and the head end says “Off — window open”. She says the windows have not been opened all week. Get her heat back.',
      setup: (B) => { B.io.liftPt('FCU-6-S5|WIN'); },
      start: (B) => { const z = B.zone('FCU-6-S5'); z.T = 17.2; z.Ts = 16.8; },
      goals: [
        { text: 'Find out why FCU-6-S5 is off', check: (B, st) => st['wires:FCU-6-S5'] || st['ctlL:FCU-6-S5'] || Object.keys(st).some((k) => k.startsWith('meter:FCU-6-S5|WIN')) },
        { text: 'Land the window contact wire', check: (B) => B.io.okPt('FCU-6-S5|WIN') },
        { text: 'FCU-6-S5 running and heating again', check: (B) => { const z = B.zone('FCU-6-S5'); return z.state !== 'Off' && z.hv > 5; } },
        { text: 'No wasted callouts', final: true, check: (B, st) => st.done && B.sim.stats.nff === 0 },
      ],
      hints: [
        'Open Level 6 south and tap the corner FCU, S5. Its mode says “Off — window open”. Is the window really open?',
        'Open its controller box from the sheet. A window contact is closed while the window is shut: the meter across UI4 should read 0 V. 24 V across it means the circuit is broken somewhere.',
        'The window contact core is out of UI4. Screwdriver: tap the loose core, then tap UI4 to land it.',
      ],
    },
    {
      id: 'crossed', blurb: 'A new flow sensor went in yesterday. Now the return is hotter than the flow.', title: 'Back to front', kicker: 'Wiring', level: 2,
      season: 'winter', day: 2, hour: 10.0, pre: 6 * H,
      brief: 'An apprentice replaced the LTHW flow temperature sensor yesterday afternoon. This morning the head end shows the return water hotter than the flow, which cannot be right, and the second boiler has started cutting in when it never used to. Check their work.',
      setup: (B) => { B.io.crossPts('TT-LTHW|TF', 'LTHW|TR'); },
      goals: [
        { text: 'Look at the LTHW sensors\u2019 terminals on OS-01', check: (B, st) => st['ctlL:OS-01'] || st['ctl:OS-01'] || st['wires:LTHW'] || st['wires:TT-LTHW'] },
        { text: 'Put the flow and return sensor wires back as drawn', check: (B) => B.io.okPt('TT-LTHW|TF') && B.io.okPt('LTHW|TR') },
        { text: 'The BMS reads the flow hotter than the return', check: (B) => B.lthw.Tm > B.lthw.TrM + 3 },
        { text: 'No wasted callouts', final: true, check: (B, st) => st.done && B.sim.stats.nff === 0 },
      ],
      hints: [
        'Compare the LTHW flow and return temperatures on the head end or in the energy centre. Which should be hotter?',
        'Open the OS-01 panel. UI2 is the flow sensor and UI3 the return. Look at the ferrules on their cores: every core is sleeved with the number of the terminal it belongs in.',
        'The two sensor cores are in each other’s terminals. Screwdriver: pull both out, then land each one in the terminal its ferrule says.',
      ],
    },
    {
      id: 'kitchen', blurb: 'Lunchtime, and the café has no gas.', title: 'No gas in the café', kicker: 'Gas interlock', level: 1,
      season: 'spring', day: 2, hour: 11.2, pre: 5 * H,
      brief: 'The café manager is at reception: the hobs went out mid-morning and the gas panel has a red light. Lunch starts at twelve. Get the gas back on safely — the panel is there for a reason, so don’t try to get round it.',
      start: (B) => { B.kit.ef.faults.belt = true; B.kit.hand.tap = true; },
      goals: [
        { text: 'Find out why the gas tripped', check: (B, st) => st['open:kitchen'] || st['insp:KEF'] },
        { text: 'Get the extract fan proved again', check: (B) => B.kit.ef.proven },
        { text: 'Gas back on', check: (B) => B.kit.gas },
        { text: 'No wasted callouts', final: true, check: (B, st) => st.done && B.sim.stats.nff === 0 },
      ],
      hints: [
        'Open the reception and look at the café kitchen panel. Which lamp is out?',
        'The extract fan runs but its pressure switch never proves. Inspect the fan.',
        'If the reset is refused or the proving fails, something is still wrong. A hob tap left on makes the pipework lose pressure.',
      ],
    },
    {
      id: 'heatwave', blurb: 'A heatwave, a warm building at 20:00, and night cooling switched off.', title: 'Heatwave', kicker: 'Energy', level: 2,
      season: 'summer', day: 1, hour: 20.0, pre: 10 * H, oatOffset: 3,
      brief: 'Third day of a heatwave. A chiller was out of action this afternoon, the offices hit 26 °C, and the concrete is still holding all that heat. Night cooling has been switched off since someone complained about fan noise. Use the cool night air to get ahead of tomorrow, so the chillers are not pre-cooling before the tenants even arrive.',
      start: (B) => { B.eff.purge = false; B.zones.forEach((z) => { z.T = 25.6 + B.sim.rng() * 0.6; z.Ts = 25.2 + B.sim.rng() * 0.5; }); },
      goals: [
        { text: 'Switch night cooling back on', check: (B) => B.eff.purge },
        { text: 'See AHU-01 flushing the building with night air', check: (B, st) => st.sawPurge },
        { text: 'Offices below 22.5 °C by the morning', check: (B, st) => st.sawPurge && B.avgOfficeT() < 22.5 },
        { text: 'No pre-cooling before the offices open', check: (B, st) => st.sawPurge && !st.chillEarly && B.sim.hour >= 7 && B.sim.hour < 12 },
      ],
      deadline: '+1 07:30',
      hints: [
        'The head end has a Strategies tab. Night cooling is one of them.',
        'Night cooling only runs when it is cool enough outside, after about 22:00. Speed up time and watch AHU-01.',
        'Optimum start pre-cools a warm building before opening time. A building that starts the day cool does not need it.',
      ],
    },
    {
      id: 'hours', blurb: 'Friday evening, a bank holiday Monday, and a building that will not switch off.', title: 'Out of hours', kicker: 'Energy', level: 2,
      season: 'winter', day: 4, hour: 17.0, pre: 8 * H,
      brief: 'Friday, 17:00. The landlord’s energy consultant has sent over last month’s bills: the building used nearly as much gas at weekends as on weekdays. Monday is a bank holiday. Before you go home, make sure Halcyon House switches off properly for the long weekend.',
      setup: (B) => { B.floor(3).sched = { on: 0, off: 24, days: [1, 1, 1, 1, 1, 1, 1] }; B.sched.ahu.days = [1, 1, 1, 1, 1, 1, 1]; B.eff.setback = 21; },
      goals: [
        { text: 'Level 3 back on normal office hours', check: (B) => { const t = B.floor(3).sched; return !t || (t.off - t.on <= 13 && !(t.days && (t.days[5] || t.days[6]))); } },
        { text: 'AHU-01 off at weekends', check: (B) => !B.sched.ahu.days[5] && !B.sched.ahu.days[6] },
        { text: 'Night setback at 16 °C or lower', check: (B) => B.eff.setback <= 16 },
        { text: 'Monday set as a bank holiday', check: (B) => B.isHoliday(7) },
        { text: 'Whole building in setback by 20:00', check: (B) => B.sim.day === 4 && B.sim.hour >= 19.5 && B.zones.every((z) => !z.occ) && !B.ahu.running },
      ],
      deadline: '20:30',
      hints: [
        'Open the head end Schedules tab. Check the days on each schedule, and each floor’s own hours.',
        'Night setback is the lowest the offices may fall to overnight. Set to 21 °C, the heating runs all night.',
        'Holidays are on the Schedules tab too. Tap a day to mark it.',
      ],
    },
    {
      id: 'fight', blurb: 'Two FCUs side by side, one heating and one cooling, all day.', title: 'Fighting FCUs', kicker: 'Energy', level: 2,
      season: 'spring', day: 3, hour: 10.5, pre: 6 * H,
      brief: 'Moorland Architects on Level 5 say the north side feels odd: a warm draught in one spot and cold air next to it. Comfort is mostly fine, but the energy watch keeps flagging heating and cooling running side by side. Two FCUs fighting each other can burn more energy than the rest of the floor.',
      setup: (B) => { B.zone('FCU-5-N2').faults.sensorCold = true; },
      goals: [
        { text: 'Find the FCU that started the fight', check: (B, st) => st['insp:FCU-5-N2'] },
        { text: 'Fix it', check: (B) => !B.zone('FCU-5-N2').faults.sensorCold },
        { text: 'No heating and cooling side by side on Level 5 for 15 minutes', check: (B, st) => !B.zone('FCU-5-N2').faults.sensorCold && B.sim.t - st.lastFight5 > 900 },
        { text: 'No wasted callouts', final: true, check: (B, st) => st.done && B.sim.stats.nff === 0 },
      ],
      hints: [
        'Open the Level 5 north wing. Which FCU is heating while its neighbours cool?',
        'Compare what each controller thinks the room temperature is with the real temperature.',
        'A sensor on a cold outside wall reads low, so its FCU heats. The FCUs next to it then cool to make up for it.',
      ],
    },
    {
      id: 'sandbox', blurb: 'The whole building, no script. Break anything you like.', title: 'Free play', kicker: 'Sandbox', level: 0, sandbox: true,
      season: 'winter', day: 0, hour: 8.0, pre: 10 * H,
      brief: 'The whole building, no script. Break anything you like from the Break it menu, change the season, set the clock running and see what happens.',
      goals: [],
      hints: ['Use Break it to add faults — then try to find them as if you did not know.'],
    },
  ];

  // Per-scenario progress flags the goals can use.
  OS.scenarioTick = (B, sc, st) => {
    if (B.fire.active) st.sawFire = true;
    if (!B.lv.mains) { st.sawCut = true; st.cutEnd = B.sim.t; }
    if (B.purge.active && B.ahu.running) st.sawPurge = true;
    const h = B.sim.hour;
    if (h >= 2 && h < 7 && (B.chw.c1.run || B.chw.c2.run)) st.chillEarly = true;
    if (st.lastFight5 == null || B.floor(5).fights.length) st.lastFight5 = B.sim.t;
  };

  OS.newScenario = (sc, opts = {}) => {
    const season = opts.season || sc.season;
    const B = new OS.Building({ season, day: sc.day, hour: opts.hour != null ? opts.hour : sc.hour, seed: opts.seed || 11, oatOffset: sc.oatOffset || 0 });
    B.visited = new Set();
    if (sc.setup) sc.setup(B);
    // Wiring a scenario has broken is not on the head end's list of things done by hand: in real life the head end
    // cannot see inside a panel. You find it the way you would on site.
    if (B.io) B.io.hidden = new Set(B.io.changes().map((c) => c.key));
    B.prewarm(sc.pre || 6 * H);
    if (sc.start) sc.start(B);
    B.scenario = sc;
    B.st = { done: false, goals: sc.goals.map(() => false), t0: B.sim.t, hintsShown: 0, cutEnd: 0 };
    B.deadline = sc.deadline ? at(B, sc.deadline) : null;
    return B;
  };

  // Returns true when the scenario has just been completed.
  OS.checkGoals = (B) => {
    const sc = B.scenario, st = B.st;
    if (!sc || st.done) return false;
    OS.scenarioTick(B, sc, st);
    sc.goals.forEach((g, i) => {
      if (g.final) return;
      if (!st.goals[i]) {
        let ok = false;
        try { ok = !!g.check(B, st); } catch (e) { ok = false; }
        if (ok) { st.goals[i] = true; B.sim.emit('goal', { i, text: g.text }); }
      }
    });
    const main = sc.goals.filter((g) => !g.final);
    if (main.length && main.every((g) => st.goals[sc.goals.indexOf(g)])) {
      st.done = true;
      st.tDone = B.sim.t;
      sc.goals.forEach((g, i) => { if (g.final) st.goals[i] = !!g.check(B, st); });
      return true;
    }
    return false;
  };
})(typeof window !== 'undefined' ? window : globalThis);
