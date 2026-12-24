/* Outstation — shared helpers. No DOM in this file, so the sim can run headless. */
(function (G) {
  const OS = (G.OS = G.OS || {});

  // Condensing boiler efficiency (net) from the return water temperature: the flue gas only
  // condenses, giving up its latent heat, when the return is below about 55 °C.
  OS.condEff = (tr) => Math.min(0.97, Math.max(0.86, 0.97 - 0.004 * Math.max(0, tr - 30)));
  // Modbus floats come as two 16-bit registers. Read them in the wrong order and you get nonsense.
  OS.f32words = (x) => { const d = new DataView(new ArrayBuffer(4)); d.setFloat32(0, x); return [d.getUint16(0), d.getUint16(2)]; };
  OS.f32swap = (x) => { const d = new DataView(new ArrayBuffer(4)); d.setFloat32(0, x); const a = d.getUint16(0); d.setUint16(0, d.getUint16(2)); d.setUint16(2, a); return d.getFloat32(0); };
  OS.hex4 = (w) => w.toString(16).toUpperCase().padStart(4, '0');
  OS.clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  OS.lerp = (a, b, t) => a + (b - a) * t;
  // Map x from [x0,x1] to [y0,y1], clamped by default.
  OS.map = (x, x0, x1, y0, y1, clamp = true) => {
    let t = (x - x0) / (x1 - x0);
    if (clamp) t = OS.clamp(t, 0, 1);
    return y0 + (y1 - y0) * t;
  };
  // First-order lag towards a target with time constant tau (seconds).
  OS.approach = (cur, target, dt, tau) => cur + (target - cur) * (1 - Math.exp(-dt / Math.max(tau, 1e-6)));
  // Move towards target at a fixed rate (units per second).
  OS.ramp = (cur, target, rate) => (cur < target ? Math.min(target, cur + rate) : Math.max(target, cur - rate));

  // Seeded random numbers, so scenarios replay the same way.
  OS.rng = (seed) => {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  // PI controller with output clamping and anti-windup.
  // Direct acting: output rises when PV is below SP (heating). reverse=true for cooling.
  class PI {
    constructor(kp, ti, min = 0, max = 100, reverse = false) {
      Object.assign(this, { kp, ti, min, max, reverse });
      this.i = min;
      this.out = min;
    }
    update(sp, pv, dt, enabled = true) {
      if (!enabled) return this.reset();
      const e = this.reverse ? pv - sp : sp - pv;
      const p = this.kp * e;
      this.i += (this.kp * e * dt) / this.ti;
      this.i = OS.clamp(this.i, this.min - p, this.max - p);
      this.out = OS.clamp(p + this.i, this.min, this.max);
      return this.out;
    }
    reset(v = this.min) {
      this.i = v;
      this.out = v;
      return v;
    }
    // Bumpless: preload the integral so the next output matches v.
    preload(v, sp, pv) {
      const e = this.reverse ? pv - sp : sp - pv;
      this.i = v - this.kp * e;
      this.out = v;
    }
  }
  OS.PI = PI;

  // 10k NTC thermistor (B = 3977), the usual BMS room/duct sensor.
  OS.ntcOhms = (t) => 10000 * Math.exp(3977 * (1 / (t + 273.15) - 1 / 298.15));
  OS.ntcTemp = (ohms) => 1 / (Math.log(ohms / 10000) / 3977 + 1 / 298.15) - 273.15;

  // Number formatting.
  OS.f0 = (v) => (v == null || !isFinite(v) ? '--' : Math.round(v).toString());
  OS.f1 = (v) => (v == null || !isFinite(v) ? '--' : (Math.round(v * 10) / 10).toFixed(1));
  OS.f2 = (v) => (v == null || !isFinite(v) ? '--' : v.toFixed(2));
  OS.pad2 = (n) => (n < 10 ? '0' : '') + n;
  OS.DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  OS.DAYS_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  OS.hhmm = (t) => {
    const s = ((t % 86400) + 86400) % 86400;
    return OS.pad2(Math.floor(s / 3600)) + ':' + OS.pad2(Math.floor((s % 3600) / 60));
  };
  OS.dur = (sec) => {
    sec = Math.max(0, Math.round(sec));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
    return h ? h + 'h ' + OS.pad2(m) + 'm' : m + 'm';
  };

  // What a point looks like on the wire, so people can link a BMS value to a meter reading.
  OS.wire = {
    ntc: (t) => {
      if (t <= -39.9) return 'open circuit (OL)';
      if (t >= 149.9) return 'short circuit (0 Ω)';
      const r = OS.ntcOhms(t);
      return r >= 1000 ? (r / 1000).toFixed(2) + ' kΩ' : r.toFixed(0) + ' Ω';
    },
    v010: (pct) => (OS.clamp(pct, 0, 100) / 10).toFixed(2) + ' V',
    ma: (v, lo, hi) => (4 + (16 * OS.clamp((v - lo) / (hi - lo), -0.25, 1.06))).toFixed(2) + ' mA',
    contact: (on) => (on ? 'contact closed' : 'contact open'),
    relay: (on) => (on ? 'relay energised' : 'relay off'),
    modbus: () => 'Modbus register',
    mbus: () => 'M-Bus telegram',
    pulse: (n, unit) => 'pulse input · ' + n + ' ' + unit,
    soft: () => 'software point',
    net: () => 'network value',
  };
})(typeof window !== 'undefined' ? window : globalThis);
