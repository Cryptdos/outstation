# Outstation — notes for working on this repo

A 2D BMS training game: a cutaway office building (Halcyon House) where every room runs live plant on real control strategies. The owner is a BMS installer turned commissioner and is happy for Claude to run with the project.

## Rules

- No build step and no bundling. Use plain classic `<script>` files on a global `OS` namespace, so the game runs from `file://`, on itch.io and on GitHub Pages.
- Keep the simulation files (`util`, `sim`, `plant`, `io`, `building`, `faults`, `scenarios`, `bench`, `wiring`) free of DOM code. They must run headless in Node.
- Fonts are bundled in `fonts/`. Don't add links to font or script CDNs: the game has to work offline and inside sandboxed frames.
- The building is fictional. Never commit real site drawings, client names, addresses, IPs or drawing numbers. Real as-built drawings were used only as a reference for what plant a 10-storey office has.
- It must work on a phone (390 px wide) as well as a desktop. Check both with `tools/shoot.js`.
- Write for people learning the trade: plain words, and say what a meter would read on the terminals.

## How it fits together

- `Building.step(dt)` runs once per simulated second, in this order: LV → network → demand limiting → night purge → floor controls → AHU control → DHW control → LTHW/CHW control → water/sump → hydraulics → AHU physics → floor physics → DHW/LTHW/CHW thermal → lifts → meters → alarms (every 2 s) → tickets → trends.
- The comms room (`B.comms`, room `b1-comms`) has two `CracUnit`s on the essential board with 3-minute compressor restart timers; `Comms.control` does duty/standby, fail-over after 5 minutes and the 27 °C assist. Its IT load and cooling are part of the building's kW.
- The café kitchen (`B.kit`, shown in the reception view `g-fire`) is a gas interlock: gas opens only with both fans proved and after a 30 s pressure-proving test; trips latch until `kit.pressReset()`.
- Floor sub-meters are read over Modbus RTU (`f.emReplies`, `f.emSwapped`, faults `mbAddr`, `mbParity`, `mbSwap`; `OS.f32swap` decodes a float with its words the wrong way round).
- Small rooms: `B.bins` (bin store extract), `B.dry` (drying room heaters) and `B.chg` (changing rooms AHU, humidity boost and three trace heating circuits `TH-1..3` that keep the ramp wall pipe above freezing).
- The hot water calorifier (`B.dhw`, room `b3-dhw`) charges from the LTHW: while `dhw.call` is on, the LTHW runs for hot water (`lthw.dhwCall`) at 75 °C (82 °C when pasteurising) and its secondary pumps stay off unless there is space heating demand (`lthw.spaceDemand`). Its coil heat goes in `lthw.loadDhw`, mixed into the boiler return separately.
- Controller terminals (`js/io.js`, `B.io`): `io.build()` puts every hardwired point on a terminal of its node (UI, AO, DO, plus spares), judging the signal from `p.wire()`. A summary point that is really a part's terminal carries `{ alias: 'PART|TAG' }`; a software value that looks hardwired carries `{ hw: false }`. Equipment reads its inputs and drives its outputs through `eq.io(tag, value)`: for an input it returns what the controller reads, for an output what the device gets (lifted, shorted or crossed with `io.lift/short/land/cross/asDrawn`). Inputs are read through getters used by both the control logic and the point (`p.proven`, `p.tripSeen`, `lthw.Tm`, `z.winSeen`…); outputs where the device consumes them, while the point shows the command. A new hardwired point must follow the same pattern: `tools/test-io.js` lifts every input and fails if a value does not change. Scenarios use `io.liftPt('EQ|TAG')`, `io.crossPts(a, b)` and `io.okPt()` (`pumpwire`, `wincontact`, `crossed`).
- Equipment extends `Equip` (or `Part` for pieces of a bigger unit). Each provides `points()`, `status()`, `actions()` and `findings()`, and keeps its faults as flags in `faults`. `OS.FAULT_INFO[flag]` gives the inspection finding and the repair text. Overrides live in `eq.ovr[tag]` and are read with `eq.o(tag, value)`.
- Views (`js/views.js`) return SVG with `data-t`, `data-c`, `data-w`, `data-lvl`, `data-rot`, `data-op`, `data-fill`, `data-show` and `data-tr` attributes. `UI.makeBinder` updates these from the getters in each view's `G` object. `data-eq="ID"` makes an element open that equipment's sheet.
- Scenarios define `setup` (runs before the prewarm), `start` (after it), `goals` with `check(B, st)`, and `hints`. The UI sets `st['open:<type>']`, `st['insp:<id>']` and `st.traced`.
- Each floor is three cells: `Ln-n` and `Ln-s` (view `wing`, five FCUs `FCU-n-N1..N5` / `S1..S5`) and `Ln-c` (view `core`, the floor panel `FCP-n` and riser). Every FCU is a `Zone`; `OS.SZ` scales zone sizes.
- Network: the head end polls the backbone (`HEAD`, `SW-01`, `OS-01..04`, `RTR-01`, `FC-1..8`) and, through each floor controller, its two MS/TP trunks (`L{n}N`, `L{n}S`). `nd.status` is the head end's view and only affects what the operator sees: stale points, comms alarms, and alarms from devices it cannot reach staying frozen (`Alarms.seen`). Control uses `net.localOK(fcu)` (the floor controller's own view of its trunk, `nd.lstatus`) and `net.peerOK(fc)` (outside temperature and fire signal over the riser). The controllers run the building, not the head end.
- Hands-on: `eq.hands` declares what can be done by hand (`iso`, `shut`, `pos`, `sens`, `opt`, `toggle`); the state lives in `eq.hand`. Read it with `eq.iso`, `eq.hpos(k)` or `eq.hand[k]`. `B.handList()` and `B.putBack(id, key)` drive the head end's list. Test cause and effect in `tools/test-hands.js`.
- Energy strategies are switches in `B.eff` (optStop, standby, setback, setup, purge, heatRecovery, dcv, satReset, wcomp, chLock/chLockT, demandLimit/kwLimit); optimum start is `B.sched.opt`. Boiler efficiency follows the LTHW return (`OS.condEff`). `B.tariff`, `B.peak` and `B.shed` hold prices, the half-hourly peak and demand limiting. `B.energyWatch()` finds waste; `B.effStats` adds up the savings.
- The training room's second tab (`UI.benchTab = 'wire'`) is the wiring bench, `OS.Wiring` in `js/wiring.js` (`B.wiring`): wires join terminals into nets (the M terminals are joined to G0 inside, and the relay joins C1 to NO1 or NC1); `readUI` works out what each input reads for its wiring and set-up, `checkAll` ticks the point-to-point checks, `measure(a, b)` is the meter across two live terminals, `problems()` lists what you would notice at the rig, and `zapped` remembers 24 V landed on an input. Devices are labelled as the real ones: actuator 1 ⊥, 2 ~, 3 Y, 5 U; air flow switch C/NC/NO. The scenario is `firstfix` (Point to point). Test with `tools/test-wiring.js`.
- The training room (`g-train`) runs `OS.Bench` from `js/bench.js`. It steps in real time from the UI frame loop (`bench.speed` ½×, 1×, 4×), not with the building's clock. Its view draws the rig twice, landscape and portrait, and CSS container queries pick one.

## Testing

```sh
for f in js/*.js; do node --check "$f"; done
node tools/test-scenarios.js     # every scenario should end DONE: true
node tools/test-bench.js         # signal bench readings, faults and PID tunings
node tools/test-hands.js         # hands-on cause and effect
node tools/test-wiring.js        # wiring bench readings and checks
node tools/test-io.js            # controller terminals and wiring cause and effect
node tools/shoot.js /tmp/shots   # look at the screenshots, desktop and phone
node tools/play.js /tmp/play     # real clicks through a scenario
```

## Ideas not done yet

Every room is open now. Ideas: spare terminals in use (move a wire off a damaged input onto a spare and re-map the point in the controller), the wrong sensor type set on an input (a 20k NTC read on a 10k curve), more devices on the wiring bench (a 0–10 V humidity sensor, a VSD with its own run-enable input, speed reference, and run and fault relays — wired fail-safe, so a broken wire reads as a fault), and pre-cooling before the red band (tried: with the current two-node room model, 90 minutes of pre-cooling stores too little cool in the structure to help; it needs more slab mass or a longer, night-time pre-cool). Parallel boiler firing was tried too: with a part-load efficiency bonus it saved under 0.5 % of gas and gave twenty times the boiler starts, so it was left out. In this model the return temperature matters far more than the firing rate.
