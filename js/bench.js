/* Outstation — the signal bench: one outstation wired to real field devices, slowed down so you can watch
   a signal leave the controller, move an actuator and come back as feedback. No DOM. */
(function (G) {
  const OS = G.OS;
  const { clamp, approach, ramp } = OS;

  // Faults you can set on the bench, or have hidden in a mystery.
  OS.BENCH_FAULTS = [
    { key: 'fbBroken', name: 'Feedback wire broken', tell: 'AI1 reads 0 V whatever the valve does, but the valve still moves.' },
    { key: 'sensOpen', name: 'Sensor open circuit', tell: 'AI2 reads −40 °C. On the meter the input sits at its full bias voltage, and the lifted sensor reads OL.' },
    { key: 'sensShort', name: 'Sensor short circuit', tell: 'AI2 reads 150 °C, the input voltage is 0 V, and the lifted sensor reads 0 Ω.' },
    { key: 'loopBroken', name: '4–20 mA loop broken', tell: 'AI3 reads 0 mA — below 4 mA, which a live loop can never do.' },
    { key: 'overload', name: 'Fan overload tripped', tell: 'DO1 is on, but there is no 24 V AC across the contactor coil: the overload contact has opened the circuit upstream.' },
    { key: 'coilOpen', name: 'Contactor coil open circuit', tell: 'DO1 is on and 24 V AC is across the coil, but the contactor does not pull in.' },
    { key: 'belt', name: 'Fan belt snapped', tell: 'The contactor is in and the motor runs, but there is no air pressure, so the DPS never makes.' },
    { key: 'dip210', name: 'Actuator set to 2–10 V', tell: 'The valve stays shut until AO1 passes 2 V, and the feedback never goes below 2 V.' },
    { key: 'rev', name: 'Actuator set to reverse acting', tell: 'At 0 V the valve is fully open, and it closes as the signal rises.' },
  ];

  OS.BENCH_POINTS = [
    { id: 'AO1', label: 'AO1 → valve actuator', kind: 'AO' },
    { id: 'AI1', label: 'AI1 ← valve feedback', kind: 'AI' },
    { id: 'AI2', label: 'AI2 ← duct sensor (10k NTC)', kind: 'AI' },
    { id: 'AI3', label: 'AI3 ← pressure transmitter', kind: 'AI' },
    { id: 'DI1', label: 'DI1 ← fan airflow switch', kind: 'DI' },
    { id: 'DO1', label: 'DO1 → contactor coil', kind: 'DO' },
    { id: 'SUP', label: '24 V AC supply', kind: 'PWR' },
  ];

  class Bench {
    constructor() {
      this.mode = 'MAN';
      this.man = 0;
      this.fanCmd = false;
      this.sp = 24;
      this.kp = 8; this.ti = 25; this.td = 0;
      this.i = 0; this.p = 0; this.d = 0; this.out = 0; this.lastE = 0;
      this.pos = 0;
      this.stroke = 30;
      this.faults = {};
      this.lift = false;
      this.T = 17; this.Tsens = 17; this.gun = 0;
      this.coilV = 0; this.contactor = false; this.motor = false; this.fanSpd = 0; this.P = 0;
      this.hist = [];
      this.t = 0; this.acc = 0;
      this.speed = 1;
      this.meterPt = 'AO1';
      this.meterMode = 'VDC';
      this.mystery = null;
      this.score = { right: 0, wrong: 0 };
    }
    f(k) { return !!this.faults[k]; }
    get aoPct() { return this.mode === 'AUTO' ? this.out : this.man; }
    get aoV() { return this.aoPct / 10; }
    // Where the actuator is trying to go, given its DIP switches.
    get target() {
      const v = this.aoV;
      let p = clamp(this.f('dip210') ? (v - 2) / 8 : v / 10, 0, 1);
      if (this.f('rev')) p = 1 - p;
      return p;
    }
    // Feedback follows the actuator's own signal range and direction.
    get fbV() {
      if (this.f('fbBroken')) return 0;
      const p = this.f('rev') ? 1 - this.pos : this.pos;
      return this.f('dip210') ? 2 + 8 * p : 10 * p;
    }
    get fbPct() { return clamp(this.fbV * 10, 0, 100); }
    get ohms() { return this.f('sensOpen') ? Infinity : this.f('sensShort') ? 0 : OS.ntcOhms(this.Tsens); }
    // What the controller reads on AI2.
    get aiT() {
      if (this.lift || this.f('sensOpen')) return -40;
      if (this.f('sensShort')) return 150;
      return this.Tsens;
    }
    get mA() { return this.f('loopBroken') ? 0 : 4 + 16 * clamp(this.P / 500, 0, 1.05); }
    get paRead() { return ((this.mA - 4) / 16) * 500; }
    get dps() { return this.P > 50; }
    reset() {
      const keep = { score: this.score, speed: this.speed, meterPt: this.meterPt, meterMode: this.meterMode };
      Object.assign(this, new Bench(), keep);
    }

    step(realDt) {
      const dt = realDt * this.speed;
      this.t += dt;
      // Fan circuit: DO1 relay → overload contact → contactor coil → contactor → motor → fan → DPS.
      this.coilV = this.fanCmd && !this.f('overload') ? 24 : 0;
      this.contactor = this.coilV > 0 && !this.f('coilOpen');
      this.motor = this.contactor;
      this.fanSpd = ramp(this.fanSpd, this.motor ? 1 : 0, dt / 4);
      this.P = approach(this.P, this.fanSpd * (this.f('belt') ? 0 : 1) * 320, dt, 2);
      // Controller. In AUTO, heating is only allowed with proven airflow.
      if (this.mode === 'AUTO') {
        if (!this.dps) { this.i = 0; this.p = 0; this.d = 0; this.out = 0; this.lastE = 0; }
        else {
          const e = this.sp - this.aiT;
          this.p = this.kp * e;
          this.i += (this.kp * e * dt) / this.ti;
          this.i = clamp(this.i, -this.p, 100 - this.p);
          const de = dt > 0 ? (e - this.lastE) / dt : 0;
          this.d = this.td > 0 ? clamp(this.kp * this.td * de, -50, 50) : 0;
          this.lastE = e;
          this.out = clamp(this.p + this.i + this.d, 0, 100);
        }
      }
      // Actuator: 30 s for full travel.
      this.pos = ramp(this.pos, this.target, dt / this.stroke);
      // Duct: air comes in at 16 °C; the coil can lift it towards 45 °C when air is moving.
      const flow = this.P > 30;
      const tt = flow ? 16 + 29 * this.pos * 0.92 : 18 + 5 * this.pos;
      this.T = approach(this.T, tt, dt, flow ? 10 : 60);
      if (this.gun > 0) this.gun = Math.max(0, this.gun - dt * 1.5);
      else if (this.gun < 0) this.gun = Math.min(0, this.gun + dt * 1.5);
      this.Tsens = approach(this.Tsens, this.T + this.gun, dt, 3);
      // Trend: every half second of bench time, keep about four minutes.
      this.acc += dt;
      if (this.acc >= 0.5) {
        this.acc = 0;
        this.hist.push({ t: this.t, cmd: this.aoPct, fb: this.fbPct, T: this.aiT, sp: this.sp });
        if (this.hist.length > 480) this.hist.shift();
      }
    }

    // What the multimeter shows for the chosen terminals and mode.
    meter() {
      const pt = this.meterPt, m = this.meterMode;
      const num = (v, unit, dp = 2) => ({ text: v.toFixed(dp), unit });
      const say = (text, unit, note) => ({ text, unit, note });
      const OL = { text: 'OL', unit: 'Ω' };
      switch (pt) {
        case 'AO1':
          if (m === 'VDC') return Object.assign(num(this.aoV, 'V DC'), { note: 'The controller’s output: 1 V for every 10 %.' });
          if (m === 'VAC') return say('0.00', 'V AC', 'This is a DC signal. Use V DC.');
          if (m === 'MA') return say('0.00', 'mA', 'Never put a meter on amps across an output — it is a short circuit. Use V DC here.');
          return say('----', 'Ω', 'Do not measure ohms on a live output.');
        case 'AI1':
          if (m === 'VDC') return Object.assign(num(this.fbV, 'V DC'), { note: this.f('dip210') ? 'Set to 2–10 V: 2 V is shut, 10 V is fully open.' : 'Where the actuator really is. It lags the command while the actuator travels.' });
          if (m === 'VAC') return say('0.00', 'V AC', 'This is a DC signal. Use V DC.');
          if (m === 'MA') return say('0.00', 'mA', 'This is a voltage signal. Use V DC.');
          return say('----', 'Ω', 'The actuator is powered. Ohms will not tell you anything here.');
        case 'AI2': {
          const R = this.ohms;
          const bias = this.lift ? 0 : !isFinite(R) ? 5 : (5 * R) / (R + 10000);
          if (m === 'VDC') return Object.assign(num(bias, 'V DC'), { note: this.lift ? 'The wires are lifted, so the input has nothing connected.' : 'The input puts a small voltage across the thermistor and reads it back.' });
          if (m === 'OHM') {
            if (!this.lift) return say('----', 'Ω', 'Lift the sensor wires first. Ohms across a live input gives a false reading.');
            return isFinite(R) ? (R >= 1000 ? num(R / 1000, 'kΩ') : num(R, 'Ω', 0)) : OL;
          }
          return say('0.00', m === 'MA' ? 'mA' : 'V AC', 'Measure a thermistor in ohms, with its wires lifted.');
        }
        case 'AI3':
          if (m === 'MA') return Object.assign(num(this.mA, 'mA'), { note: 'Meter in series with the loop.' });
          if (m === 'VDC') return Object.assign(num(this.mA * 0.25, 'V DC'), { note: 'The voltage across the input’s 250 Ω resistor: 4 mA = 1 V, 20 mA = 5 V.' });
          return say(m === 'VAC' ? '0.00' : '----', m === 'VAC' ? 'V AC' : 'Ω', 'A 4–20 mA loop is measured in mA, in series.');
        case 'DI1':
          if (m === 'VDC') return Object.assign(num(this.dps ? 0 : 24, 'V DC'), { note: this.dps ? 'Contact closed: no voltage across it.' : 'Contact open: you see the input’s 24 V wetting voltage.' });
          if (m === 'OHM') return say('----', 'Ω', 'The input is live. Isolate it before measuring ohms.');
          return say('0.00', m === 'MA' ? 'mA' : 'V AC', 'A digital input is checked with V DC.');
        case 'DO1':
          if (m === 'VAC') return Object.assign(num(this.coilV ? 24.2 : 0, 'V AC'), { note: this.coilV ? 'Across the contactor coil: 24 V means the relay and the overload contact are both closed.' : this.fanCmd ? 'DO1 is on but there is no voltage at the coil. Something in series is open.' : 'DO1 is off, so the coil has no voltage.' });
          if (m === 'VDC') return say('0.00', 'V DC', 'This is a 24 V AC circuit. Switch to V AC.');
          return say('----', m === 'MA' ? 'mA' : 'Ω', 'Measure the coil voltage in V AC.');
        default:
          if (m === 'VAC') return Object.assign(num(24.3, 'V AC'), { note: 'The 24 V AC supply from the transformer.' });
          return say('0.00', m === 'VDC' ? 'V DC' : m === 'MA' ? 'mA' : 'Ω', 'The supply is 24 V AC.');
      }
    }

    // Mystery mode: one hidden fault to find with the meter and the HMI.
    startMystery(rng = Math.random) {
      this.reset();
      const f = OS.BENCH_FAULTS[Math.floor(rng() * OS.BENCH_FAULTS.length)];
      this.faults[f.key] = true;
      this.mystery = { key: f.key, answered: null, t0: this.t, tries: 0 };
    }
    answer(key) {
      const m = this.mystery;
      if (!m || m.answered) return null;
      m.tries++;
      const ok = key === m.key;
      if (ok) { m.answered = key; this.score.right++; } else this.score.wrong++;
      return ok;
    }
  }
  OS.Bench = Bench;
})(typeof window !== 'undefined' ? window : globalThis);
