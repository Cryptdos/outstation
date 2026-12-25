# Outstation

A 2D building-services training game. Halcyon House is an office building shown as a side-on cutaway, like a strategy game's base view. Every room is live: tap one to fly in and you'll find working plant running on real BMS control strategies. Then something breaks, and the tenants start ringing the helpdesk.

It's made for people who install, commission or look after building controls and want to understand what's going on behind the head end. You play it on site: go into a room, stand in front of the plant, open its panel and work on it with your hands and your tools, while your laptop shows what the BMS sees, live.

## What's in the building

| Where | What runs there |
|---|---|
| Roof | AHU-01 with a full start sequence, frost protection, filter DPSs, a thermal wheel, a sequenced PI loop (cool → deadband → heat recovery → heat), duct static pressure reset and supply air reset · two chillers with lead/lag and duty/standby pumps · lift monitoring |
| Levels 1–8 | Each floor is three rooms: a north wing, a core and a south wing · ten FCUs per floor, each with its own controller and room sensor, daisy-chained on a BACnet MS/TP trunk per wing · a floor panel in the core with the floor controller, leak detection, the water valve, the supply damper, meters and lighting · optimum start, standby, setback and night cooling on every floor |
| Ground | Fire alarm panel with live cause and effect · the café kitchen's ventilation and gas interlock (fans proved, gas pressure proving, knock-off button, CO₂ shutdown, manual reset) · the BMS head end (alarms, network, energy, schedules, overrides) · the training room's signal bench |
| Basement 1 | Comms room: duty/standby close-control cooling units on the essential supply, with fail-over, a high temperature thermostat, compressor restart timers, a safe default on sensor failure, and servers on the UPS · changing rooms: a small AHU with a humidistat boost, and trace heating on the pipes in a cold ramp wall · cycle store drying room heaters on a time schedule |
| Basement 2 | LV switchboard with a standby generator, essential and non-essential boards, and a staggered restart · cold water tanks, booster set and a pulse water meter with out-of-hours leak checking · bin store extract with a door switch, run-on timer and air flow switch |
| Basement 3 | Energy centre: two condensing boilers with lead/lag, primary and VSD secondary pumps on duty/standby, index DP control, weather compensation, a pressurisation unit and a heat meter · hot water plant: a 1500 L calorifier heated from the boilers, a secondary loop on duty/standby pumps, and weekly pasteurisation with a destratification pump · sump pit with level control and hysteresis |

## On site

You drill down level by level, and everything is drawn:

1. **The building.** A cutaway of every floor. Tap a room to go in.
2. **The room.** A live schematic of its plant. Tap a piece of kit to stand in front of it.
3. **The kit.** A pump, a boiler, a damper, a sensor or an FCU, drawn with its moving parts, lamps and displays. Its controls work: rotary isolators, Hand/Off/Auto switches, lever valves, an actuator's manual override, a sensor's terminals. Tests and local resets are push buttons. A thermometer on a sensor shows the real temperature to compare with the BMS.
4. **The panel.** *Its panel* takes you to the controller. Open the door and you see what an engineer would: the breaker, the 230/24 V transformer, the fuse, the controller and its I/O modules on DIN rail, and every core landed on its terminal with a ferrule marked where it belongs.

In a panel you pick up a tool from the tray:

| Tool | What it does |
|---|---|
| Hand | Breakers, plugs, terminators, switches |
| Screwdriver | Undo a terminal and the core comes out. Carry it and land it somewhere else. The controller sees exactly that. |
| Jumper lead | Link two terminals: short an input, link out a relay. Put 24 V AC on an input and it is damaged for good. Short G to G0 and the panel fuse blows. |
| Meter | Turn the dial to V AC, V DC, Ω or mA and place the red and black probes on any two points. It reads what a real meter would: a 10k thermistor's resistance, 0–10 V, 4–20 mA in series with a lifted core, 24 V AC across an open contact, about 60 Ω across a properly terminated MS/TP trunk. Ohms on a powered circuit reads LIVE; mA across a supply blows the meter's fuse. |
| Laptop | Plugs into the service port (below) |

**The laptop** is in the dock everywhere, and it stays open beside whatever you are looking at, so you can watch cause and effect as it happens:

- **I/O:** the controller's terminals live, each with a trend line of its last two minutes, overrides, and what is on the terminals (ohms, mA). Set an input's type (10k NTC, 20k NTC or PT1000) or a 4–20 mA input's scaling to match what is fitted, and move a point onto a spare input after you have moved its core.
- **Points:** a piece of plant's BMS points with overrides, its status and its commands.
- **Checks:** the point-to-point sheet for an FCU. Each point ticks only when it really works: turn the knob, open the window, wave at the presence detector, hand each valve and fan speed and watch the right thing happen.
- **Program:** an FCU's strategy as a function-block diagram with live values on the links. Change a setting or a link and watch the room respond, or download the standard strategy.
- **Network:** a controller's comms, its MS/TP trunks, who answers and what the trunk should measure.
- **Events:** after anything you do by hand, it follows the knock-on effects wherever they happen in the building. With the laptop shut, each effect pops up as a one-line ripple at the bottom of the screen, and the laptop button counts the ones you haven't looked at.
- **Head end:** alarms and the live graphics pages.

## Hands-on: cause and effect

Do something to the kit itself and watch what happens:

- Shut the gas valve, the water main, a floor's water valve or an FCU's valves by hand.
- Switch off isolators: pumps, boilers, chillers, fans, the heat wheel, a floor panel's 24 V, an FCU's fused spur, the lighting breaker, an outstation.
- Wind an actuator to a fixed position with its manual override: AHU dampers and coil valves, the floor supply damper, the LTHW bypass.
- Disconnect or short a sensor (it reads −40 °C or 150 °C), pull an MS/TP cable or a terminator, or the pulse cable off the water meter.
- Pull the head end's own network cable. Everything goes red on screen, but the building carries on: the controllers run the strategies, not the head end.
- Pull the fire relay wire into the BMS. The input is fail-safe, so the BMS thinks there is a fire while the fire panel says all is well.

The head end's Overrides tab lists everything changed by hand, with a button to put each one back.

## The network

The head end polls every device: outstations on the IP network, floor controllers on the riser MS/TP trunk, and ten FCU controllers on each floor's two trunks. The Network tab decodes the last poll to any device: the BACnet/IP message, the router, the MS/TP frame, the ReadProperty request and the reply, or why there wasn't one. The controllers keep running when the head end loses them; only the operator's view, and the alarms, go missing.

## Controllers and wiring

Every hardwired point sits on a terminal of its controller: universal inputs (UI) for sensors, transmitters, 0–10 V signals, contacts and pulses, 0–10 V outputs (AO) and relay outputs (DO), with spares on every module. That is 4 outstations, 8 floor controllers and 80 FCU controllers.

- **The wiring is real.** Take a core out and an input reads open circuit, or an output's device gets nothing. Jumper a pair, or land two cores on each other's terminals. The plant's control sees exactly that. A loose pump status core makes the BMS fail the pump and start the standby. A broken window contact switches an FCU off as if the window were open. Crossed valve cores open the cooling valve on a call for heat. A frost stat with its BMS core off still stops the fans, but no frost alarm arrives.
- **Damage is for good.** 24 V AC on an input or an analogue output kills it. Move the core to a spare and re-map the point on the laptop, as you would on site.
- **The head end's Controllers tab** lists every controller with its comms status and reads its I/O over the network. You can only look from there; to change anything, go to the panel.
- **A floor controller's laptop view** shows its two MS/TP trunks: which addresses answer, framing errors, address clashes, and the 60 Ω / 120 Ω terminator check. An FCU controller shows its baud rate and MAC address, and the bias voltage on its trunk terminals (−0.3 V if A and B are swapped).
- **Put it back afterwards.** The head end lists any wiring that is not as drawn.

## Energy

Energy efficiency has its own tab at the head end, with live cost and CO₂, savings bars for each strategy and an **energy watch** that points out waste. Each strategy can be switched off to see what it is worth:

- Optimum start for heating and cooling, learning each floor's warm-up rate · optimum stop
- Standby when a zone has been empty for 20 minutes · night setback and setup
- Heat recovery first in the AHU sequence · night cooling with fresh air after a hot day
- Weather compensation, with condensing boilers whose efficiency follows the return water temperature
- A chiller lockout, so one warm zone can't start a 250 kW chiller in winter
- Time-of-use electricity prices, half-hourly peak demand, and demand limiting in the 16:00–19:00 red band
- CO₂ demand-controlled ventilation with duct static pressure reset · supply air reset from zone demand
- Time schedules with days, holidays and per-tenant hours

## The training room

New to controls? Start in the training room on the ground floor. It's one outstation wired to a valve actuator, a 10k duct sensor, a 4–20 mA pressure transmitter, an airflow switch and a fan starter:

- Drag the valve command and watch it go out as volts on AO1, stroke the actuator, and come back as feedback on AI1, lagging while the actuator travels.
- Put the multimeter on any terminal in V DC, V AC, mA or ohms. It tells you when you've picked the wrong range, like ohms across a live input.
- Lift the sensor wires and read the thermistor, then warm it with a heat gun or cool it with freeze spray.
- Switch to Auto and try three PID tunings: sluggish, good and too aggressive. The trend shows the hunting.
- Switch on faults (broken feedback wire, open or shorted sensor, broken 4–20 mA loop, tripped overload, open contactor coil, snapped belt, 2–10 V or reverse-acting DIP switches), or let the bench hide one and find it with the meter.

## The wiring bench

The training room has a second bench: a little air handling unit to wire to an outstation yourself. Tap a terminal, then another, to run a wire. Set each universal input to 10k NTC, 0–10 V, 4–20 mA or digital, and its scaling. Then do the point-to-point checks against the I/O schedule: the temperature matches a thermometer in the duct, the pressure matches a gauge, the valve goes where it is told and its feedback agrees, the fan starts on the relay and the air flow switch proves it. Common mistakes behave as they do on site:

- a 4–20 mA transmitter without loop power, or wired the wrong way round, reads a loop fault (and the meter across it reads −24 V);
- the wrong scaling reads double;
- a transmitter on an input set to 0–10 V reads over range, because there is no 250 Ω for the loop;
- a valve feedback left set as a thermistor can read a believable but made-up temperature;
- a starter on the normally closed contact runs the fan when the BMS says off;
- an air flow switch on NC says air flow when the fan is stopped;
- an actuator without its 24 V AC never moves, and one with its supply the wrong way round (24 V AC on ⊥) drives open whatever it is told and puts 24 V AC on its feedback input.

Switch to *Tap to measure* to put a multimeter across any two terminals with everything live: 24 V AC across G and G0, the 0–10 V on an output, 1–5 V across an input's 250 Ω, and the full 24 V AC across an open relay contact (0 V when it closes). The *Point to point* scenario walks through it.

## Scenarios

Monday morning (start here) · Cold snap · Roasting on four · Lights out · Leak on three · Top floors offline · Flaky floors · Fire drill · Power cut · Rising water · The slow leak · Left in hand · Snagging day · Night flow · No air · New controller · Gas guzzler · Not condensing · Legionella risk · Hot comms room · Freezing comms room · Point to point · Fails every Monday · Wrong way round · Blown input · Reads cold, feels hot · Fan flat out · Commissioning day · Level 3 is dead · Always off · Back to front · Frozen pipes · No gas in the café · Heatwave · Out of hours · Fighting FCUs · Free play.

Free play has a **Break it** menu with over 100 faults: seized pumps, snapped fan belts, a valve actuator set to 2–10 V on a 0–10 V output, an open-circuit room sensor reading −40 °C, a missing MS/TP terminator, duplicate addresses, swapped trunk polarity, a water valve left in manual, a generator with flat batteries, a slipping heat wheel belt, a scaled calorifier coil, a tripped trace heating circuit, a comms room unit with a dead condenser fan, schedules left on 24/7, a replacement room sensor of the wrong type, a jumper left across a panel's 24 V, and plenty more.

**Look it over** is free. **Call a specialist** costs a callout, and a callout that finds nothing wrong counts against you.

## Play it

Open `index.html` in a browser. Nothing needs installing, and there's no build step.

### Host it on itch.io

1. Run `tools/package.sh`. It creates `outstation-itch.zip` with `index.html`, `css/`, `js/` and `fonts/`.
2. On itch.io, create a new project and set **Kind of project** to **HTML**.
3. Upload the zip and tick **This file will be played in the browser**.
4. Set the viewport to 1280 × 800, and tick **Mobile friendly** and **Fullscreen button**.

### Host it on GitHub Pages

Go to Settings → Pages and deploy from the `main` branch, `/ (root)`.

## How it's built

Plain HTML, CSS and JavaScript in classic scripts, so it also runs straight from `file://`. The Barlow fonts are bundled in `fonts/` (SIL Open Font License), so it works offline too.

| File | What it does |
|---|---|
| `js/util.js` | PI controller, lags, the 10k NTC curve and wire-level formatting |
| `js/sim.js` | Clock, weather, alarms, helpdesk tickets and trend logs |
| `js/plant.js` | Plant models: pumps, duty/standby, boilers, LTHW, chillers, AHU, FCU zones, floors, LV, water, sump, fire and the network |
| `js/io.js` | Every hardwired point on a controller terminal: where each core is, jumpers, damaged inputs, the panel fuse, re-mapping to spares, and what the controller reads |
| `js/meter.js` | The multimeter: what it reads between any two probe points, in each range |
| `js/logic.js` | The function-block engine that runs each FCU's strategy |
| `js/trail.js` | The event log that follows the knock-on effects of anything done by hand |
| `js/checks.js` | Point-to-point checks: the commissioning sheet for an FCU controller |
| `js/building.js` | The building layout, step order, schedules, metering, ticket rules and trends |
| `js/faults.js` | Fault catalogue, inspection findings, and the "What is this?" text for each kind of kit |
| `js/scenarios.js` | Scenarios, goals and hints |
| `js/bench.js` | The training room's signal bench: actuator, sensor, transmitter, fan starter, PID and the multimeter |
| `js/wiring.js` | The wiring bench: terminals, wires and nets, how each input reads what is wired to it, and the point-to-point checks |
| `js/views.js` | The live SVG schematic for each room |
| `js/kit.js` | Each kind of plant drawn close up, with its controls |
| `js/scene.js` | On site: the inside of every controller panel, drawn from its terminals, and the tools |
| `js/laptop.js` | The laptop: I/O, points, network, events and the head end |
| `js/program.js` | The FCU program as a live function-block diagram |
| `js/ui.js`, `js/art.js`, `js/chart.js`, `js/main.js` | Interface, cell art, trend charts and the main loop |

The simulation files never touch the DOM, so they run headless in Node:

```sh
node tools/headless.js winter 5 14      # one day of the building, printed every 30 minutes
node tools/test-scenarios.js            # plays every scenario with and without the fix
node tools/test-bench.js                # checks the signal bench's readings, faults and PID tunings
node tools/test-hands.js                # cause and effect: hands-on changes and how the building reacts
node tools/test-wiring.js               # the wiring bench: right wiring passes every check, mistakes misbehave
node tools/test-io.js                   # controller terminals: every input lifted and shorted, and wiring cause and effect
node tools/test-meter.js                # the multimeter: readings, cores, jumpers, damage, fuses and re-mapping
node tools/test-program.js              # FCU program faults and their fixes
node tools/shoot.js /tmp/shots          # browser screenshots (needs Playwright and Chrome)
node tools/play.js /tmp/play            # clicks through a scenario in a real browser
node tools/test-site.js /tmp/site       # on site by real clicks and taps: tools, laptop and wiring scenarios, desktop and phone
```

The physics is deliberately simple (square-law hydraulics and ducts, first-order lags, a two-node room model), but the control logic follows real BMS practice.

## Licence

GPL-3.0. See `LICENSE`.

Built with Claude.
