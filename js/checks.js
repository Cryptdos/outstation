/* Outstation — point-to-point checks: the commissioning sheet for an FCU controller. Each hardwired point has a
   proof that only a working point, wired as drawn, can give: the reading follows what you do in the room, or the
   device does what you hand the output to. A proved point stays ticked, as it would on a signed sheet. No DOM. */
(function (G) {
  const OS = G.OS;
  const ovr = (z, tag) => { const v = z.ovr[tag]; return v === undefined || v === null ? undefined : v; };
  // How each point of an FCU controller is proved.
  const FCU = [
    { tag: 'RT', io: 'UI1', desc: 'Room temperature', how: 'Stand in the room: the reading matches your thermometer', test: (z, s, st) => !!st['kit:' + z.id] && Math.abs(z.Tmeas - z.T) < 0.5 },
    { tag: 'ADJ', io: 'UI2', desc: 'Setpoint knob', how: 'Turn the knob up, then down: the reading follows', test: (z, s) => { const ok = Math.abs(z.adjSeen - z.adj) < 0.25; if (z.adj >= 1 && ok) s.up = true; if (z.adj <= -1 && ok) s.down = true; return s.up && s.down; } },
    { tag: 'PIR', io: 'UI3', desc: 'Presence detector', how: 'Wave at it: ON. Leave the room empty: OFF', test: (z, s) => { if (z.waveT > 0 && z.presence) s.on = true; if (z.waveT <= 0 && z.people < 0.5 && !z.presence) s.off = true; return s.on && s.off; } },
    { tag: 'WIN', io: 'UI4', desc: 'Window contact', how: 'Open the window: ON. Shut it: OFF', test: (z, s) => { if (z.window && z.winSeen) s.on = true; if (!z.window && !z.winSeen) s.off = true; return s.on && s.off && !z.window; } },
    { tag: 'CO2', io: 'UI5', desc: 'CO₂ sensor', how: 'Reads a sensible level for the room', test: (z) => z.co2Meas > 300 && z.co2Meas < 2500 && Math.abs(z.co2Meas - z.co2) < 150 },
    // Outputs: hand one at a time from the laptop and watch the right device follow.
    { tag: 'HTG', io: 'AO1', desc: 'Heating valve', how: 'Hand it to 100 % with cooling shut: the HEAT valve opens. Then 0 %', test: (z, s) => { const o = ovr(z, 'HTG'); if (typeof o === 'number' && o >= 90 && z.cvCmd <= 10 && z.hv >= 85) s.hi = true; if (typeof o === 'number' && o <= 10 && z.hv <= 15) s.lo = true; return s.hi && s.lo; } },
    { tag: 'CLG', io: 'AO2', desc: 'Cooling valve', how: 'Hand it to 100 % with heating shut: the COOL valve opens. Then 0 %', test: (z, s) => { const o = ovr(z, 'CLG'); if (typeof o === 'number' && o >= 90 && z.hvCmd <= 10 && z.cv >= 85) s.hi = true; if (typeof o === 'number' && o <= 10 && z.cv <= 15) s.lo = true; return s.hi && s.lo; } },
    { tag: 'FAN', io: 'DO1–3', desc: 'Fan speeds', how: 'Hand it to speeds 1, 2 and 3: the fan runs at each', test: (z, s) => { const o = ovr(z, 'FAN'); if (typeof o === 'number' && o >= 1 && o <= 3 && (z.fanAct | 0) === o) s['sp' + o] = true; return s.sp1 && s.sp2 && s.sp3; } },
    { tag: 'VENT', io: 'DO4', desc: 'Night vent', how: 'Hand it ON: the vent opens. OFF: it shuts', test: (z, s) => { const o = ovr(z, 'VENT'); if (o === true && z.vent > 0.9) s.on = true; if (o === false && z.vent < 0.1) s.off = true; return s.on && s.off; } },
  ];
  OS.CHECKS = { fcu: FCU };

  class Checks {
    constructor(B) {
      this.B = B;
      this.on = {}; // controller id -> being checked
      this.done = {}; // id -> tag -> when it was proved
      this.seen = {}; // id -> tag -> what has been seen so far
      this.ver = 0;
    }
    specFor(id) { const nd = this.B.net.node(id); return nd && nd.kind === 'fcu' ? FCU : null; }
    // Start a sheet for a controller (the laptop does this when you open its checks).
    start(id) {
      if (this.on[id] || !this.specFor(id)) return;
      this.on[id] = true;
      this.done[id] = {};
      this.seen[id] = {};
      for (const r of FCU) this.seen[id][r.tag] = {};
    }
    // Once a game second, for the sheets that are open.
    tick() {
      for (const id in this.on) {
        const z = this.B.zone(id), d = this.done[id], S = this.seen[id], st = this.B.st || {};
        if (!z) continue;
        for (const r of FCU) {
          if (d[r.tag]) continue;
          let ok = false;
          try { ok = !!r.test(z, S[r.tag], st); } catch (e) { ok = false; }
          if (!ok) continue;
          d[r.tag] = this.B.sim.t;
          this.ver++;
          if (this.B.trail) this.B.trail.note({ kind: 'clear', text: `${id} ${r.io} ${r.desc.toLowerCase()}: proved`, loc: z.loc, eq: id });
        }
      }
    }
    rows(id) {
      const spec = this.specFor(id);
      if (!spec) return [];
      this.start(id);
      return spec.map((r) => ({ tag: r.tag, io: r.io, desc: r.desc, how: r.how, ok: !!this.done[id][r.tag], out: !r.io.startsWith('UI') }));
    }
    // Every point proved (which: 'in' for the inputs, 'out' for the outputs).
    allDone(id, which) { const rs = this.rows(id).filter((r) => !which || (which === 'out' ? r.out : !r.out)); return rs.length > 0 && rs.every((r) => r.ok); }
  }
  OS.Checks = Checks;
})(typeof window !== 'undefined' ? window : globalThis);
