/* Outstation — small canvas trend charts, like a BMS trend log. */
(function (G) {
  const OS = G.OS;
  OS.COLORS = ['#ff7b3f', '#48e3c9', '#f6b73c', '#52b6ff', '#c79bff', '#5ee38a'];

  // series: [{key, color?, label?}]; span in sim seconds.
  OS.drawChart = (canvas, B, series, span) => {
    const dpr = Math.min(2, G.devicePixelRatio || 1);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const data = series.map((s, i) => ({ ...s, color: s.color || OS.COLORS[i % OS.COLORS.length], d: B.sim.trends.read(s.key, span) })).filter((x) => x.d);
    let lo = Infinity, hi = -Infinity;
    for (const s of data) for (const v of s.d.v) if (isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; }
    if (!isFinite(lo)) { lo = 0; hi = 1; }
    if (hi - lo < 2) { const m = (hi + lo) / 2; lo = m - 1; hi = m + 1; }
    const pad = (hi - lo) * 0.12;
    lo -= pad; hi += pad;
    const L = 40, R = 10, T = 22, Bm = 18;
    const pw = w - L - R, ph = h - T - Bm;
    const now = B.sim.t, t0 = now - span;
    const X = (t) => L + ((t - t0) / span) * pw;
    const Y = (v) => T + (1 - (v - lo) / (hi - lo)) * ph;
    ctx.font = '600 12px "Barlow Condensed", "Arial Narrow", sans-serif';
    ctx.textBaseline = 'middle';
    // Grid.
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.fillStyle = '#6d878c';
    ctx.lineWidth = 1;
    const step = niceStep((hi - lo) / 4);
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
      const y = Math.round(Y(v)) + 0.5;
      ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(w - R, y); ctx.stroke();
      ctx.textAlign = 'right';
      ctx.fillText(fmt(v, step), L - 6, y);
    }
    // Time ticks.
    const tick = span <= 2 * 3600 ? 900 : span <= 8 * 3600 ? 3600 : 3 * 3600;
    ctx.textAlign = 'center';
    for (let t = Math.ceil(t0 / tick) * tick; t <= now; t += tick) {
      const x = Math.round(X(t)) + 0.5;
      ctx.beginPath(); ctx.moveTo(x, T); ctx.lineTo(x, T + ph); ctx.stroke();
      ctx.fillText(OS.hhmm(t), x, h - 8);
    }
    // Lines.
    for (const s of data) {
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.dash ? 1.5 : 2;
      ctx.setLineDash(s.dash ? [5, 4] : []);
      ctx.beginPath();
      let pen = false;
      for (let i = 0; i < s.d.t.length; i++) {
        const v = s.d.v[i];
        if (!isFinite(v)) { pen = false; continue; }
        const x = X(s.d.t[i]), y = Y(v);
        if (!pen) { ctx.moveTo(x, y); pen = true; } else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);
    // Legend with the latest value.
    let lx = L;
    ctx.textAlign = 'left';
    for (const s of data) {
      const last = s.d.v.length ? s.d.v[s.d.v.length - 1] : NaN;
      const txt = (s.label || s.d.s.label) + ' ' + (isFinite(last) ? fmt(last, step < 1 ? 0.1 : 1) : '--') + (s.d.s.units ? ' ' + s.d.s.units : '');
      ctx.fillStyle = s.color;
      ctx.fillRect(lx, 7, 10, 3);
      ctx.fillStyle = '#cfe0e2';
      ctx.fillText(txt, lx + 14, 9);
      lx += ctx.measureText(txt).width + 28;
      if (lx > w - 60) break;
    }
  };
  function niceStep(x) {
    const p = Math.pow(10, Math.floor(Math.log10(x || 1)));
    const n = x / p;
    return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * p;
  }
  function fmt(v, step) { return step < 1 ? v.toFixed(1) : Math.round(v).toString(); }
})(typeof window !== 'undefined' ? window : globalThis);
