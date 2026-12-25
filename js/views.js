/* Outstation — room views. Each returns live SVG (or HTML) bound to the simulation. */
(function (G) {
  const OS = G.OS;
  const { f0, f1, f2 } = OS;

  /* ---------- Generic helpers ---------- */
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const runCls = (e) => {
    if (!e) return '';
    const c = [];
    const on = e.type === 'boiler' ? e.run && e.fire > 0 : e.type === 'chiller' ? e.run && e.load > 0 : !!e.run;
    if (on) c.push('run');
    if (e.trip || e.lockout) c.push('fault');
    if (e.hoa === 'HAND') c.push('hand');
    if (e.hoa === 'OFF') c.push('sw-off');
    return c.join(' ');
  };
  const stateText = (e) => {
    if (e.type === 'pump') return e.trip ? 'TRIPPED' : e.hoa === 'HAND' ? 'HAND' : e.hoa === 'OFF' ? 'SWITCH OFF' : e.run ? 'RUNNING' : 'STOPPED';
    if (e.type === 'boiler') return e.lockout ? 'LOCKOUT' : e.inhibit ? 'HELD OFF' : e.run ? (e.atTemp ? 'AT TEMP' : 'FIRING') : 'OFF';
    if (e.type === 'chiller') return e.lockout ? 'LOCKOUT' : e.run ? (e.startT < 45 ? 'STARTING' : 'RUNNING') : 'OFF';
    return '';
  };
  OS.GEN = {
    run: (B, id) => runCls(B.eq[id]),
    spd: (B, id) => f0(B.eq[id].spd) + ' %',
    st: (B, id) => stateText(B.eq[id]),
    pct: (B, k, Gt) => f0(Gt[k]()) + ' %',
  };
  OS.runCls = runCls;
  const tempColor = (t, sp = 21) => {
    const d = OS.clamp((t - sp) / 4, -1, 1);
    if (d < 0) return `rgb(${Math.round(18 + 10 * (1 + d))},${Math.round(40 + 30 * (1 + d))},${Math.round(60 + 70 * -d + 40)})`;
    return `rgb(${Math.round(28 + 150 * d)},${Math.round(70 - 30 * d)},${Math.round(70 - 40 * d)})`;
  };
  OS.tempColor = tempColor;

  /* ---------- SVG parts ---------- */
  const T = (x, y, txt, cls = 'lbl', anchor = 'start', extra = '') => `<text class="${cls}" x="${x}" y="${y}" text-anchor="${anchor}" ${extra}>${txt}</text>`;
  const V = (x, y, key, cls = 'val', anchor = 'start') => `<text class="${cls}" x="${x}" y="${y}" text-anchor="${anchor}" data-t="${key}">--</text>`;
  const pipe = (d, cls, flowKey, slow) => `<path class="pipe ${cls}" d="${d}"/>${flowKey ? `<path class="flow ${cls}${slow ? ' slow' : ''}" d="${d}" data-c="${flowKey}"/>` : ''}`;
  const pump = (x, y, id, label, vsd) => `<g class="pump" data-eq="${id}" data-c="run:${id}" transform="translate(${x} ${y})">
      <rect class="hit" x="-36" y="-30" width="72" height="${vsd ? 96 : 92}"/>
      <circle class="body" r="20"/><path class="imp" d="M-10 -10L13 0L-10 10z"/>
      ${T(0, 38, label, 'lbl w', 'middle')}
      ${vsd ? V(0, 56, 'spd:' + id, 'val', 'middle') : V(0, 56, 'st:' + id, 'small', 'middle')}</g>`;
  const valve = (x, y, eq, key, label, noVal) => `<g class="valve" data-eq="${eq}" transform="translate(${x} ${y})">
      <rect class="hit" x="-30" y="-46" width="${label ? 110 : 60}" height="62"/>
      <path class="vb" d="M-14 -9L14 9V-9L-14 9z"/><path d="M0 0V-18" stroke="#6b8a90" stroke-width="2"/>
      <rect class="act" x="-12" y="-36" width="24" height="18" rx="3"/><rect class="pos" x="-9" y="-23" height="4" width="0" data-w="${key}" data-w0="18"/>
      ${noVal ? '' : V(20, -22, 'pct:' + key)}${label ? T(20, -4, label, 'small') : ''}</g>`;
  const blades = (r) => [0, 90, 180, 270].map((a) => `<path transform="rotate(${a})" d="M0 0C${r * 0.15} ${-r * 0.95} ${r * 0.7} ${-r * 0.75} ${r * 0.32} ${-r * 0.12}z"/>`).join('');
  const fan = (x, y, r, eq, runKey, label) => `<g class="fan" data-eq="${eq}" data-c="${runKey}" transform="translate(${x} ${y})">
      <rect class="hit" x="${-r - 12}" y="${-r - 12}" width="${2 * r + 24}" height="${2 * r + 44}"/>
      <circle r="${r}" fill="#0d1a1e" stroke="#5f8188" stroke-width="3"/><g class="blades">${blades(r - 4)}</g><circle r="5" fill="#5f8188"/>
      ${T(0, r + 20, label, 'lbl w', 'middle')}</g>`;
  const sensor = (x, y, eq, key, label, up = true) => `<g data-eq="${eq}" transform="translate(${x} ${y})">
      <rect class="hit" x="-34" y="${up ? -64 : -6}" width="78" height="72"/>
      <path d="M0 0V${up ? -20 : 20}" stroke="#8aa4a9" stroke-width="2"/><circle cy="${up ? -26 : 26}" r="7" fill="#0d1a1e" stroke="#8aa4a9" stroke-width="2"/>
      ${up ? V(-30, -58, key) + T(-30, -40, label, 'small') : T(-30, 50, label, 'small') + V(-30, 70, key)}</g>`;
  const chip = (x, y, w, text, eq) => `<g data-eq="${eq}" transform="translate(${x} ${y})"><rect class="hit" x="-4" y="-4" width="${w + 8}" height="34"/><rect class="chipbox" width="${w}" height="26" rx="5"/>${T(w / 2, 18, text, 'chiptxt', 'middle')}</g>`;
  const led = (x, y, key) => `<circle class="led" cx="${x}" cy="${y}" r="6" data-c="${key}"/>`;
  const damper = (x, y, h, eq, key) => {
    let s = `<g data-eq="${eq}"><rect class="hit" x="${x - 18}" y="${y - h / 2 - 6}" width="36" height="${h + 12}"/><rect x="${x - 12}" y="${y - h / 2}" width="24" height="${h}" fill="none" stroke="#6b8a90" stroke-width="2"/>`;
    const n = 4;
    for (let i = 0; i < n; i++) {
      const cy = y - h / 2 + ((i + 0.5) * h) / n;
      s += `<line x1="${x}" y1="${cy - h / n / 2 + 2}" x2="${x}" y2="${cy + h / n / 2 - 2}" stroke="#cfe0e2" stroke-width="3" data-rot="${key}" data-cx="${x}" data-cy="${cy}"/>`;
    }
    return s + '</g>';
  };
  const filterBox = (x, y, w, h, eq, bag) => {
    let s = `<g data-eq="${eq}"><rect class="hit" x="${x - 6}" y="${y - 6}" width="${w + 12}" height="${h + 12}"/><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#141f23" stroke="#6b8a90" stroke-width="2"/><path d="`;
    if (bag) for (let i = 0; i < 4; i++) { const yy = y + 4 + i * ((h - 8) / 4); s += `M${x + 4} ${yy}L${x + w - 6} ${yy + (h - 8) / 8}L${x + 4} ${yy + (h - 8) / 4}`; }
    else for (let i = 0; i <= 10; i++) s += `${i ? 'L' : 'M'}${x + (i % 2 ? w - 5 : 5)} ${y + 4 + (i * (h - 8)) / 10}`;
    return s + `" fill="none" stroke="#8aa4a9" stroke-width="1.6"/></g>`;
  };
  const coil = (x, y, w, h, color) => {
    let d = `M${x + w / 2} ${y + 4}`;
    for (let i = 0; i < 8; i++) d += `L${x + (i % 2 ? 5 : w - 5)} ${y + 8 + i * ((h - 12) / 8)}`;
    return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#141f23" stroke="#6b8a90" stroke-width="2"/><path d="${d}" fill="none" stroke="${color}" stroke-width="3"/>`;
  };
  const meter = (x, y, eq, label, key, ledKey) => `<g data-eq="${eq}" transform="translate(${x} ${y})"><rect class="hit" x="-24" y="-24" width="${label ? 120 : 48}" height="48"/>
      <circle r="17" fill="#0d1a1e" stroke="#8aa4a9" stroke-width="2.5"/>${T(0, 5, 'M', 'lbl w', 'middle')}${ledKey ? `<circle class="led" cx="13" cy="-13" r="4" data-c="${ledKey}"/>` : ''}
      ${label ? T(24, -4, label, 'small') + V(24, 14, key) : ''}</g>`;
  const box = (x, y, w, h, eq, title, inner = '') => `<g data-eq="${eq}"><rect class="hit" x="${x - 4}" y="${y - 4}" width="${w + 8}" height="${h + 8}"/><rect class="box" x="${x}" y="${y}" width="${w}" height="${h}" rx="4"/>${T(x + 8, y + 19, title, 'lbl w')}${inner}</g>`;
  const svgWrap = (w, h, inner) => `<svg class="sv" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">${inner}</svg>`;
  const kv = (rows) => `<dl class="kv">${rows.map((r) => (r ? `<dt>${r[0]}</dt><dd class="${r[2] || ''}">${r[1]}</dd>` : '')).join('')}</dl>`;
  OS.kv = kv;
  const act = (id, label, cls = '') => `<button class="btn small ${cls}" data-act="${id}">${label}</button>`;

  /* ---------- Energy centre (LTHW) ---------- */
  function energy(B) {
    const L = B.lthw;
    const Gt = {
      gasFlow: () => (L.b1.run && L.b1.fire > 0) || (L.b2.run && L.b2.fire > 0) ? 'on' : '',
      gasOpen: () => (B.gasOK ? 100 : 0),
      priFlow: () => (L.primaryFlow ? 'on' : ''),
      secFlow: () => (L.q > 0.3 ? 'on' : L.q > 0.05 ? 'on slow' : ''),
      b1fire: () => L.b1.fire, b2fire: () => L.b2.fire,
      b1flame: () => (L.b1.run && L.b1.fire > 0 ? Math.max(0.35, L.b1.fire / 100) : 0),
      b2flame: () => (L.b2.run && L.b2.fire > 0 ? Math.max(0.35, L.b2.fire / 100) : 0),
      b1t: () => f0(L.b1.fire) + ' %', b2t: () => f0(L.b2.fire) + ' %',
      b1led: () => (L.b1.lockout ? 'red' : L.b1.run ? 'on' : ''), b2led: () => (L.b2.lockout ? 'red' : L.b2.run ? 'on' : ''),
      tf: () => f1(L.T) + ' °C', tr: () => f1(L.Tr) + ' °C', sp: () => 'setpoint ' + f1(L.sp) + ' °C',
      dp: () => f1(L.dpMeas) + ' kPa', dpsp: () => 'setpoint ' + f0(L.o('DPSP', L.dpSp)) + ' kPa',
      hm: () => f0(L.hm.kw) + ' kW', hmled: () => (B.sim.t - L.hm.pulse < 2 ? 'on' : ''),
      press: () => f2(L.pu.P) + ' bar', puled: () => (L.pu.pump ? 'amber' : ''), pumpT: () => (L.pu.pump ? 'make-up pump ON' : 'make-up pump off'),
      bypass: () => 100 * OS.clamp(B.lthw.bypassC / (B.lthwConductance() + B.lthw.bypassC + 1e-6), 0, 1),
      oat: () => f1(B.oatSensor) + ' °C outside',
      compDot: () => `translate(${30 + ((OS.clamp(B.oatSensor, -5, 20) + 5) / 25) * 220} ${116 - ((OS.clamp(L.sp, 30, 85) - 30) / 55) * 82})`,
      compRet: () => `translate(${30 + ((OS.clamp(B.oatSensor, -5, 20) + 5) / 25) * 220} ${116 - ((OS.clamp(L.Tr, 30, 85) - 30) / 55) * 82})`,
      enable: () => (L.enable ? (L.demand ? 'HEAT DEMAND' : 'FROST PROTECTION') : 'PLANT OFF'),
      gasled: () => (B.gasOK ? 'on' : 'red'),
    };
    // Weather compensation inset: −3 °C → 75 °C, 18 °C → 40 °C, and the 55 °C line below which the boilers condense.
    const cx = (o) => 30 + ((o + 5) / 25) * 220, cy = (t) => 116 - ((t - 30) / 55) * 82;
    const comp = `<g transform="translate(14 10)"><rect x="0" y="0" width="270" height="140" rx="6" fill="#0a1316" stroke="#22363c"/>${T(12, 22, 'WEATHER COMPENSATION', 'small')}
      <path d="M30 116H250M30 116V30" stroke="#33494f"/><path d="M30 ${cy(55)}H250" stroke="#48e3c9" stroke-dasharray="3 4" opacity="0.6"/>${T(36, cy(55) + 14, 'return below this line: condensing', 'tiny')}
      <path d="M${cx(-5)} ${cy(75)}H${cx(-3)}L${cx(18)} ${cy(40)}H${cx(20)}" stroke="#ff7b3f" stroke-width="2.5" fill="none"/>
      ${T(30, 132, '−5', 'small', 'middle')}${T(250, 132, '20 °C outside', 'small', 'end')}${T(26, 34, '85', 'small', 'end')}${T(26, 118, '30', 'small', 'end')}
      <g data-tr="compRet"><circle r="4.5" fill="none" stroke="#48e3c9" stroke-width="2"/></g>
      <g data-tr="compDot"><circle r="6" fill="#f6b73c"/></g>${V(258, 40, 'oat', 'small', 'end')}</g>`;
    const boilerBox = (x, id, k) => `<g data-eq="${id}"><rect class="hit" x="${x - 6}" y="326" width="142" height="162"/>
      <rect class="box" x="${x}" y="332" width="130" height="150" rx="6"/>${T(x + 12, 356, id, 'ttl')}${led(x + 112, 350, k + 'led')}
      <rect x="${x + 35}" y="370" width="60" height="58" rx="4" fill="#120905" stroke="#3a2a20"/>
      <path class="flame" d="M${x + 65} 424c-20 0-24-16-12-30 2 8 6 10 8 4-2-10 4-18 10-22 0 10 14 16 12 30-1 12-8 18-18 18z" data-op="${k}flame"/>
      ${V(x + 65, 448, k + 't', 'val', 'middle')}<rect x="${x + 12}" y="458" width="106" height="6" rx="3" fill="#22333a"/><rect x="${x + 12}" y="458" height="6" rx="3" width="0" fill="#ff7b3f" data-w="${k}fire" data-w0="106"/>
      ${V(x + 65, 478, 'st:' + id, 'small', 'middle')}</g>`;
    let s = comp;
    // Gas.
    s += pipe('M10 300H250M70 300V332M220 300V332', 'gas', 'gasFlow');
    s += `<g data-eq="GSV-01"><rect class="hit" x="16" y="270" width="96" height="44"/><path d="M28 292L48 308V292L28 308z" fill="#0d1a1e" stroke="#c9b13a" stroke-width="2"/>${led(38, 282, 'gasled')}${T(56, 286, 'Gas valve', 'small')}</g>`;
    // Primary circuit.
    s += pipe('M130 332V150H330M440 150H455', 'lf', 'priFlow');
    s += pipe('M280 332V150', 'lf', 'priFlow');
    s += pipe('M330 150V110H440V150M330 150V190H440V150', 'lf', 'priFlow');
    s += pipe('M455 540H100V482M250 540V482', 'lr', 'priFlow');
    // Low loss header.
    s += `<g data-eq="TT-LTHW"><rect class="hit" x="448" y="112" width="44" height="456"/><rect x="455" y="118" width="30" height="444" rx="8" fill="#1b0f0c" stroke="#6b3a2f" stroke-width="2"/></g>`;
    s += T(470, 592, 'Low loss header', 'small', 'middle');
    // Secondary circuit.
    s += pipe('M485 150H560M700 150H880V44', 'lf', 'secFlow');
    s += pipe('M560 150V110H700V150M560 150V190H700V150', 'lf', 'secFlow');
    s += pipe('M930 44V540H485', 'lr', 'secFlow');
    s += pipe('M880 300H930', 'lf', 'secFlow', true);
    s += T(905, 30, 'To floors & AHU-01', 'lbl w', 'middle');
    s += valve(905, 300, 'LTHW', 'bypass', '', true) + T(872, 305, 'Bypass', 'small', 'end');
    // Index DP sensor across flow and return near the far end.
    s += `<g data-eq="DPT-01"><rect class="hit" x="860" y="70" width="140" height="80"/><rect x="886" y="84" width="38" height="24" rx="3" fill="#0d1a1e" stroke="#8aa4a9" stroke-width="2"/><path d="M880 96H886M924 96H930" stroke="#8aa4a9" stroke-width="2"/>${T(905, 100, 'DPT', 'small', 'middle')}${V(872, 96, 'dp', 'val', 'end')}${T(872, 114, 'index DP', 'small', 'end')}</g>`;
    s += V(872, 132, 'dpsp', 'small', 'end');
    // Pumps.
    s += pump(385, 110, 'P1A', 'P1A') + pump(385, 190, 'P1B', 'P1B');
    s += pump(630, 110, 'P2A', 'P2A', true) + pump(630, 190, 'P2B', 'P2B', true);
    s += chip(335, 270, 100, 'DUTY/STBY', 'DS-P1') + chip(580, 274, 100, 'DUTY/STBY', 'DS-P2');
    s += chip(400, 66, 140, 'LTHW STRATEGY', 'LTHW');
    // Sensors and meter.
    s += sensor(760, 150, 'TT-LTHW', 'tf', 'Flow temp') + V(728, 172, 'sp', 'small');
    s += sensor(700, 540, 'LTHW', 'tr', 'Return temp');
    s += meter(810, 540, 'HM-01', 'Heat meter', 'hm', 'hmled');
    // Pressurisation.
    s += pipe('M620 540V586', 'lr');
    s += `<g data-eq="PU-01"><rect class="hit" x="532" y="580" width="196" height="56"/><rect class="box" x="540" y="586" width="120" height="44" rx="4"/>${T(550, 604, 'PU-01', 'lbl w')}${led(646, 600, 'puled')}${V(550, 624, 'press', 'val')}<rect x="676" y="590" width="40" height="40" rx="18" fill="#1a2a30" stroke="#6b8a90" stroke-width="2"/></g>`;
    s += V(540, 576, 'pumpT', 'small');
    s += boilerBox(40, 'B-01', 'b1') + boilerBox(190, 'B-02', 'b2');
    s += `<g transform="translate(570 30)">${T(0, 0, 'PLANT STATE', 'small')}${V(0, 22, 'enable', 'val')}</g>`;
    return {
      key: 'energy', title: 'Energy centre', level: 'Basement 3 · LTHW heating', w: 1000, h: 640,
      svg: svgWrap(1000, 640, s), G: Gt,
      equips: () => ['LTHW', 'B-01', 'B-02', 'DS-P1', 'P1A', 'P1B', 'DS-P2', 'P2A', 'P2B', 'DPT-01', 'TT-LTHW', 'HM-01', 'PU-01', 'GSV-01'],
      trends: [
        [{ key: 'lthw.T' }, { key: 'lthw.Tr' }, { key: 'lthw.sp', dash: true }, { key: 'oat' }],
        [{ key: 'lthw.dp' }, { key: 'lthw.dpsp', dash: true }],
        [{ key: 'lthw.spd' }, { key: 'b1.fire' }, { key: 'b2.fire' }],
        [{ key: 'pu.P' }],
      ],
      side: () => kv([
        ['Plant', L.enable ? (L.demand ? 'Heat demand' : 'Frost protection') : 'Off', L.enable ? 'good' : ''],
        ['Flow / return', f1(L.T) + ' / ' + f1(L.Tr) + ' °C'],
        ['Flow setpoint', f1(L.sp) + ' °C' + (L.dhwCall ? ' (hot water charging)' : B.eff.wcomp ? ' (compensated)' : ' (fixed)')],
        ['Heat output', f0(L.hm.kw) + ' kW'],
        ['Index DP', f1(L.dp) + ' / ' + f0(L.o('DPSP', L.dpSp)) + ' kPa'],
        ['System pressure', f2(L.pu.P) + ' bar', L.pu.P < 1.1 ? 'bad' : ''],
        ['Gas valve', B.gasOK ? 'Open' : 'CLOSED', B.gasOK ? '' : 'bad'],
      ]) + `<p class="note">Boilers heat the water. Primary pumps push it through the boilers into the low loss header. Secondary pumps on VSDs send it up the risers, running just fast enough to hold the pressure at the far end of the system.</p>`,
    };
  }

  /* ---------- AHU-01 ---------- */
  function ahu(B) {
    const A = B.ahu;
    const steps = ['PREHEAT', 'DAMPERS', 'START_EF', 'START_SF', 'RUN'];
    const stepNames = ['Preheat', 'Dampers', 'Extract fan', 'Supply fan', 'Running'];
    const Gt = {
      air: () => (A.Q > 0.3 ? 'on' : ''),
      eair: () => (A.ef > 5 && A.dmp > 0.5 ? 'on' : ''),
      dmpRot: () => A.dmp * 82,
      sfRun: () => (A.sf > 1 ? (A.pSF.faults.belt ? 'fault' : 'run') : ''),
      efRun: () => (A.ef > 1 ? 'run' : ''),
      hv: () => A.cmd.hv, cv: () => A.cmd.cv,
      hFlow: () => (A.hv > 2 && B.lthw.alpha > 0.2 ? 'on' : ''), cFlow: () => (A.cv > 2 && B.chw.alpha > 0.2 ? 'on' : ''),
      sat: () => f1(A.satMeas) + ' °C', eat: () => f1(A.Teat) + ' °C', dsp: () => f0(A.dspMeas) + ' Pa', thc: () => f1(A.Thc) + ' °C',
      oat: () => f1(B.oatSensor) + ' °C', pfdp: () => f0(A.dpPanel) + ' Pa', bfdp: () => f0(A.dpBag) + ' Pa',
      pfled: () => (A.dpPanel > 150 ? 'amber' : ''), bfled: () => (A.dpBag > 250 ? 'amber' : ''),
      sfdp: () => f0(A.fanDP) + ' Pa', sfled: () => (A.sfProven ? 'on' : ''), efled: () => (A.efProven ? 'on' : ''),
      frost: () => (A.frostTrip ? 'red' : 'on'), frostT: () => (A.frostTrip ? 'TRIPPED' : f1(A.Thc) + ' °C'),
      sfspd: () => f0(A.sf) + ' %', efspd: () => f0(A.ef) + ' %', q: () => 'air flow ' + f2(A.Q) + ' m³/s · fans ' + f1(A.kwe) + ' kW',
      mode: () => A.modeText,
      seqX: () => `translate(${540 + 2.4 * (A.seqOut == null ? 45 : A.seqOut)} 0)`,
      seqShow: () => A.seqOut != null,
      seqT: () => (A.seqOut == null ? (A.purge ? 'night cooling' : 'idle') : f0(A.seqOut) + ' %'),
      spT: () => 'setpoint ' + f1(A.satSpNow) + ' °C' + (B.eff.satReset && A.ovr.SATSP == null ? ' (reset)' : ''),
      dspspT: () => 'setpoint ' + f0(A.dspSpNow) + ' Pa' + (B.eff.dcv && A.ovr.DSPSP == null ? ' (reset)' : ''),
      whl: () => (A.wheel > 2 && !A.pHR.faults.hrBelt ? 'whl run' : 'whl'),
      hrA: () => 'wheel ' + f0(A.wheel) + ' % · efficiency ' + f0(A.hrEff * 100) + ' %',
      hrB: () => 'air off wheel ' + f1(A.Thr) + ' °C',
      hrC: () => (A.Qhr >= 0 ? 'recovering ' + f0(A.Qhr) + ' kW of heat' : 'recovering ' + f0(-A.Qhr) + ' kW of cooling'),
      hrled: () => (A.rotSeen ? 'on' : A.cmd.hr > 10 ? 'red' : ''),
    };
    steps.forEach((st, i) => {
      Gt['step' + i] = () => {
        const cur = steps.indexOf(A.mode);
        if (cur < 0) return '';
        return i < cur ? 'done' : i === cur ? 'now' : '';
      };
    });
    B.floors.forEach((f) => { Gt['fd' + f.n] = () => (!f.fireDamper ? '#ff5a50' : f.damper > 0.9 ? '#48e3c9' : f.damper > 0.2 ? '#f6b73c' : '#3a4a50'); });
    let s = '';
    stepNames.forEach((n, i) => { s += `<g class="stepchip" data-c="step${i}" transform="translate(${40 + i * 150} 12)"><rect width="138" height="30" rx="15"/>${T(69, 20, (i + 1) + '. ' + n, '', 'middle')}</g>`; });
    // Ducts: extract on top, supply below. The wheel sits in both.
    s += `<rect class="duct" x="40" y="96" width="1000" height="96"/><rect class="duct" x="40" y="300" width="920" height="120"/>`;
    s += `<path class="air" d="M1030 144H40" data-c="eair"/><path class="air" d="M20 360H955" data-c="air"/>`;
    s += T(40, 88, '← Exhaust to outside', 'small') + T(1040, 88, '← Extract from floors', 'small', 'end');
    s += T(40, 294, 'Fresh air in →', 'small') + T(966, 356, 'To', 'lbl w') + T(966, 376, 'floors →', 'lbl w');
    s += `<path d="M48 102v84M56 102v84M48 306v108M56 306v108" stroke="#4e666c" stroke-width="2"/>`;
    s += damper(100, 144, 76, 'AHU-01.DMP', 'dmpRot') + damper(100, 360, 96, 'AHU-01.DMP', 'dmpRot');
    s += filterBox(150, 310, 28, 100, 'AHU-01.PF') + filterBox(214, 310, 50, 100, 'AHU-01.BF', true);
    s += `<g data-eq="AHU-01.PF"><rect class="hit" x="136" y="236" width="60" height="56"/>${V(140, 256, 'pfdp', 'small')}${T(146, 272, 'DPS', 'small')}${led(164, 286, 'pfled')}</g>`;
    s += `<g data-eq="AHU-01.BF"><rect class="hit" x="206" y="236" width="64" height="56"/>${V(214, 256, 'bfdp', 'small')}${T(222, 272, 'DPS', 'small')}${led(240, 286, 'bfled')}</g>`;
    // Heat recovery wheel spanning both airstreams.
    s += `<g data-eq="AHU-01.HR"><rect class="hit" x="282" y="96" width="56" height="420"/><rect x="290" y="100" width="40" height="316" rx="8" fill="#13211f" stroke="#7a9a8f" stroke-width="2"/>
      <path data-c="whl" d="M300 104V412M310 104V412M320 104V412" stroke="#5f8a7f" stroke-width="2" stroke-dasharray="6 6" class="whl"/>
      <circle cx="310" cy="246" r="9" fill="#0d1a1e" stroke="#7a9a8f" stroke-width="2"/>${led(310, 286, 'hrled')}
      <circle cx="350" cy="420" r="6" fill="#0d1a1e" stroke="#8aa4a9" stroke-width="2"/>
      <path d="M310 416L300 438" stroke="#7a9a8f" stroke-width="1.5"/>${T(296, 454, 'HEAT RECOVERY WHEEL', 'small', 'end')}${V(296, 472, 'hrA', 'small', 'end')}${V(296, 490, 'hrB', 'small', 'end')}${V(296, 508, 'hrC', 'small', 'end')}</g>`;
    s += `<g data-eq="AHU-01.HC"><rect class="hit" x="368" y="300" width="50" height="128"/>${coil(376, 306, 34, 108, '#ff7b3f')}</g>`;
    s += `<g data-eq="AHU-01.FS"><rect class="hit" x="404" y="236" width="64" height="184"/><path d="M434 304l8 8-8 8 8 8-8 8 8 8-8 8 8 8-8 8 8 8-8 8 8 8-8 8" fill="none" stroke="#c9d6d8" stroke-width="2" stroke-dasharray="3 3"/>${V(410, 256, 'frostT', 'small')}${T(410, 272, 'Frost stat', 'small')}${led(435, 286, 'frost')}</g>`;
    s += `<g data-eq="AHU-01.CC"><rect class="hit" x="458" y="300" width="50" height="128"/>${coil(466, 306, 34, 108, '#52b6ff')}</g>`;
    s += pipe('M384 610V414', 'lf', 'hFlow') + pipe('M402 414V610', 'lr', 'hFlow');
    s += pipe('M474 610V414', 'cf', 'cFlow') + pipe('M492 414V610', 'cr', 'cFlow');
    s += valve(384, 530, 'AHU-01.HC', 'hv') + valve(474, 576, 'AHU-01.CC', 'cv');
    s += T(374, 604, 'LTHW', 'small', 'end') + T(502, 604, 'CHW', 'small');
    s += fan(620, 360, 40, 'AHU-01.SF', 'sfRun', 'Supply fan') + fan(620, 144, 32, 'AHU-01.EF', 'efRun', 'Extract fan');
    s += V(668, 404, 'sfspd') + V(660, 180, 'efspd');
    s += `<g data-eq="AHU-01.SF"><rect class="hit" x="600" y="236" width="80" height="56"/>${V(620, 256, 'sfdp', 'small')}${T(620, 272, 'DPS', 'small')}${led(634, 286, 'sfled')}</g>`;
    s += `<g data-eq="AHU-01.EF">${led(660, 110, 'efled')}${T(672, 115, 'DPS', 'small')}</g>`;
    s += sensor(760, 300, 'AHU-01.SAT', 'sat', 'Supply air') + V(732, 444, 'spT', 'small');
    s += sensor(880, 300, 'AHU-01.DSP', 'dsp', 'Static pressure') + V(852, 444, 'dspspT', 'small');
    s += sensor(880, 96, 'AHU-01', 'eat', 'Extract air');
    s += sensor(70, 268, 'OAT-01', 'oat', 'Outside air');
    s += V(560, 466, 'q', 'small');
    // Sequence bar: one PI output drives cooling, a deadband, the wheel, then heating.
    s += `<g transform="translate(0 504)">${T(540, 0, 'SEQUENCE PI', 'small')}${V(630, 0, 'seqT', 'small')}
      <g class="seqbar"><rect x="540" y="10" width="96" height="16" fill="#1d4d73"/><rect x="636" y="10" width="24" height="16" fill="#2b3a3f"/><rect x="660" y="10" width="60" height="16" fill="#2c6b5a"/><rect x="720" y="10" width="60" height="16" fill="#7a2f1e"/></g>
      ${T(588, 46, 'cooling', 'small', 'middle')}${T(648, 46, 'dead', 'small', 'middle')}${T(690, 46, 'wheel', 'small', 'middle')}${T(750, 46, 'heating', 'small', 'middle')}
      <g data-tr="seqX" data-show="seqShow"><path d="M0 6l-8-12h16z" fill="#f6b73c"/><path d="M0 8V30" stroke="#f6b73c" stroke-width="2"/></g></g>`;
    s += `<g transform="translate(820 504)">${T(0, 0, 'FLOOR SUPPLY DAMPERS', 'small')}${B.floors.map((f, i) => `<g data-eq="FD-${f.n}"><rect class="hit" x="${i * 27 - 2}" y="8" width="26" height="40"/><rect x="${i * 27}" y="12" width="22" height="22" rx="3" data-fill="fd${f.n}" fill="#3a4a50"/>${T(i * 27 + 11, 48, 'L' + f.n, 'small', 'middle')}</g>`).join('')}</g>`;
    s += `<g transform="translate(800 22)">${T(0, 0, 'SEQUENCE STEP', 'small')}${V(0, 22, 'mode', 'val')}</g>`;
    return {
      key: 'ahu', title: 'AHU-01', level: 'Roof · office fresh air', w: 1060, h: 620,
      svg: svgWrap(1060, 620, s), G: Gt,
      equips: () => ['AHU-01', 'AHU-01.DMP', 'AHU-01.PF', 'AHU-01.BF', 'AHU-01.HR', 'AHU-01.HC', 'AHU-01.FS', 'AHU-01.CC', 'AHU-01.SF', 'AHU-01.EF', 'AHU-01.SAT', 'AHU-01.DSP', 'OAT-01'],
      trends: [
        [{ key: 'ahu.sat' }, { key: 'ahu.satsp', dash: true }, { key: 'ahu.thr' }, { key: 'oat' }],
        [{ key: 'ahu.hv' }, { key: 'ahu.cv' }, { key: 'ahu.hr' }],
        [{ key: 'ahu.qhr' }],
        [{ key: 'ahu.P' }, { key: 'ahu.dspsp', dash: true }, { key: 'ahu.kwe' }],
        [{ key: 'ahu.pf' }, { key: 'ahu.bf' }],
      ],
      side: () => kv([
        ['Sequence', A.modeText, A.frostTrip || A.fault ? 'bad' : A.mode === 'RUN' ? 'good' : ''],
        ['Panel switch', A.hoa, A.hoa !== 'AUTO' ? 'warnc' : ''],
        ['Supply air', f1(A.satMeas) + ' °C (sp ' + f1(A.satSpNow) + ')'],
        ['Heat recovery', f0(A.wheel) + ' % · ' + f0(A.Qhr) + ' kW', A.cmd.hr > 50 && A.Qhr < 5 && B.oat < 12 ? 'bad' : ''],
        ['Air flow', f2(A.Q) + ' m³/s · ' + f1(A.kwe) + ' kW of fans'],
        ['Duct static', f0(A.dspMeas) + ' Pa (sp ' + f0(A.dspSpNow) + ')'],
        ['Air off heating coil', f1(A.Thc) + ' °C', A.Thc < 6 ? 'bad' : ''],
        ['Heat / cool', f0(A.Qh) + ' / ' + f0(A.Qc) + ' kW'],
      ]) + `<div class="acts">${A.frostTrip ? act('ahu-frost', 'Reset frost stat', 'warn') : ''}${A.fault ? act('ahu-fault', 'Reset AHU fault', 'warn') : ''}${act('eq:AHU-01', 'AHU panel & points')}</div>
      <p class="note">One PI loop drives a sequence: cooling coil, a deadband, then the heat recovery wheel, then the heating coil. Free heat from the wheel comes before bought heat from the boilers. The fan holds the duct static pressure, and that setpoint is trimmed down when the floor dampers are mostly closed.</p>`,
    };
  }

  // The floor controller's own state: dead, cut off from the riser, or running. What the head end sees is separate.
  const fcLed = (B, n) => (B.net.fcDead(n) ? 'red' : !B.net.peerOK('FC-' + n) || B.net.node('FC-' + n).status !== 'ok' ? 'amber' : 'on');
  const fcText = (B, n) => {
    if (B.net.fcDead(n)) return 'DEAD';
    if (!B.net.peerOK('FC-' + n)) return 'RUNNING · NO RISER COMMS';
    const st = B.net.node('FC-' + n).status;
    return st === 'offline' ? 'RUNNING · HEAD END LOST IT' : st === 'flaky' ? 'RUNNING · RISER FLAKY' : 'RUNNING';
  };

  /* ---------- Office wing: five FCUs, each with its own controller on the wing's MS/TP trunk ---------- */
  function wingView(B, ui, c) {
    const n = c.floor, F = B.floor(n), w = c.focus === 'n' ? 'N' : 'S';
    const zs = F.wing(w);
    const Gt = {};
    const X0 = 40, ZW = 184, top = 52, bot = 440, TY = 134;
    const rnd = OS.rng(n * 97 + (w === 'N' ? 5 : 11));
    let s = '', glass = '';
    s += T(40, 24, (w === 'N' ? 'NORTH' : 'SOUTH') + ' FAÇADE', 'small') + T(960, 24, F.vacant ? 'Vacant — to let' : F.tenant, 'lbl w', 'end');
    if (w === 'S') {
      Gt.sun = () => B.sim.sun('S') * 0.9;
      for (let i = 0; i < 12; i++) s += `<line class="sunray" x1="${70 + i * 76}" y1="0" x2="${86 + i * 76}" y2="40" data-op="sun"/>`;
    }
    zs.forEach((z, i) => {
      const x = X0 + i * ZW, k = z.z;
      Gt['fill' + k] = () => tempColor(z.T, B.fcuSp + z.adj);
      Gt['glow' + k] = () => z.light * 0.16;
      Gt['t' + k] = () => f1(z.Tmeas) + ' °C';
      Gt['m' + k] = () => z.mode;
      // A thermostat strip: heats below its band, cools above it; the marker is what the controller reads.
      const sx = (T) => x + 14 + (OS.clamp(T, 14, 30) - 14) / 16 * 156;
      Gt['db' + k] = () => `matrix(${Math.max(1, sx(z.spC) - sx(z.spH)).toFixed(1)} 0 0 1 ${sx(z.spH).toFixed(1)} 0)`;
      Gt['mk' + k] = () => `translate(${sx(z.Tmeas).toFixed(1)} 0)`;
      Gt['hv' + k] = () => z.hv;
      Gt['cv' + k] = () => z.cv;
      Gt['c' + k] = () => f0(z.co2) + ' ppm';
      Gt['cd' + k] = () => (z.co2 > 1200 ? '#ff5a50' : z.co2 > 900 ? '#f6b73c' : '#5ee38a');
      Gt['fcu' + k] = () => (z.fanAct > 0 ? 'run' : '') + (z.faults.fanFail ? ' fault' : '');
      Gt['coil' + k] = () => (z.Qh > 0.1 ? '#ff7b3f' : z.Qc > 0.1 ? '#52b6ff' : '#3a4a50');
      Gt['win' + k] = () => (z.window ? 'glass open' : 'glass');
      Gt['vent' + k] = () => (z.vent > 0.5 ? 'glass open' : 'glass');
      Gt['led' + k] = () => { const st = B.net.node(z.id).lstatus; return st === 'ok' ? 'on' : st === 'flaky' ? 'amber' : 'red'; };
      Gt['hand' + k] = () => z.handNotes().length > 0;
      s += `<g data-eq="${z.id}"><rect class="zone" x="${x}" y="${top}" width="${ZW}" height="${bot - top}" data-fill="fill${k}"/><rect class="glow" x="${x}" y="${top}" width="${ZW}" height="${bot - top}" data-op="glow${k}" opacity="0"/>`;
      for (let d = 0; d < 2; d++) s += `<rect x="${x + 24 + d * 76}" y="${340 + (d % 2) * 22}" width="60" height="26" rx="2" fill="none" stroke="#2c444b"/>`;
      for (let p = 0; p < 9; p++) {
        const px = x + 22 + rnd() * (ZW - 44), py = 300 + rnd() * 120;
        Gt[`p${k}${p}`] = ((pp) => () => pp < Math.round(z.people))(p);
        s += `<g data-show="p${k}${p}"><circle class="person" cx="${px}" cy="${py}" r="5"/><path class="person" d="M${px - 6} ${py + 15}v-4a6 6 0 0112 0v4z" opacity=".8"/></g>`;
      }
      // The FCU sits in the ceiling void by the window; its controller hangs off the trunk.
      s += `<g class="fan" data-c="fcu${k}"><rect x="${x + 20}" y="62" width="144" height="26" rx="4" fill="#0d1a1e" stroke="#5f8188" stroke-width="2"/><rect x="${x + 28}" y="70" width="84" height="10" rx="2" data-fill="coil${k}" fill="#3a4a50"/><g transform="translate(${x + 140} 75)"><g class="blades">${blades(9)}</g></g></g>`;
      s += `<rect x="${x + 20}" y="98" width="78" height="22" rx="3" fill="#101b1f" stroke="#48636a" stroke-width="1.5"/>${T(x + 28, 113, 'MAC ' + z.mac, 'small')}<circle class="led" cx="${x + 86}" cy="109" r="5" data-c="led${k}"/>`;
      s += `<path d="M${x + 59} 120V${TY}" stroke="#f6b73c" stroke-width="2"/>`;
      s += `<g data-show="hand${k}"><rect x="${x + 110}" y="98" width="54" height="22" rx="11" fill="#3a2a0a" stroke="#f6b73c"/>${T(x + 137, 113, 'by hand', 'small', 'middle')}</g>`;
      s += T(x + 14, 166, 'FCU ' + n + '-' + k, 'lbl w') + V(x + 14, 194, 't' + k, 'val big');
      s += V(x + 14, 214, 'm' + k, 'small');
      s += `<rect x="${x + 14}" y="226" width="156" height="8" rx="4" fill="#2a1d1a"/><rect x="${x + 14}" y="226" width="156" height="8" rx="4" fill="url(#tband)" opacity=".75"/><rect x="0" y="226" width="1" height="8" fill="#d9e6e8" opacity=".85" data-tr="db${k}"/><g data-tr="mk${k}"><path d="M0 223l-5 -7h10z" fill="#fff"/><path d="M0 223v12" stroke="#fff" stroke-width="2"/></g>`;
      s += `${T(x + 14, 252, 'HEAT', 'small')}<rect x="${x + 52}" y="244" width="118" height="8" rx="4" fill="#1d2a2e"/><rect x="${x + 52}" y="244" width="0" height="8" rx="4" fill="#ff7b3f" data-w="hv${k}" data-w0="118"/>`;
      s += `${T(x + 14, 268, 'COOL', 'small')}<rect x="${x + 52}" y="260" width="118" height="8" rx="4" fill="#1d2a2e"/><rect x="${x + 52}" y="260" width="0" height="8" rx="4" fill="#52b6ff" data-w="cv${k}" data-w0="118"/>`;
      s += `<circle cx="${x + 19}" cy="281" r="5" data-fill="cd${k}" fill="#5ee38a"/>${T(x + 30, 285, 'CO₂', 'small')}${V(x + 62, 285, 'c' + k, 'small')}`;
      s += '</g>';
      glass += `<line x1="${x + 12}" y1="${top}" x2="${x + 86}" y2="${top}" class="glass" data-c="win${k}"/><line x1="${x + 98}" y1="${top}" x2="${x + 172}" y2="${top}" class="glass" data-c="vent${k}"/>`;
    });
    s += `<rect class="wall" x="${X0}" y="${top}" width="${5 * ZW}" height="${bot - top}"/>`;
    for (let i = 1; i < 5; i++) s += `<path d="M${X0 + i * ZW} ${top}V${bot}" stroke="#2c444b" stroke-width="1.5" stroke-dasharray="6 6"/>`;
    s += glass;
    // The wing's MS/TP trunk, daisy-chained from the floor panel through every controller.
    const last = zs[4];
    Gt.termOk = () => !(last.faults.noTerm || last.hand.net === 'noterm');
    Gt.termNo = () => !!(last.faults.noTerm || last.hand.net === 'noterm');
    s += `<path class="trunk" d="M8 ${TY}H${X0 + 4 * ZW + 59}"/><path d="M${X0 + 4 * ZW + 59} ${TY}H${X0 + 4 * ZW + 112}" class="trunk"/>`;
    s += `<g data-eq="${last.id}" data-show="termOk"><path d="M${X0 + 4 * ZW + 112} ${TY}l4 -7l6 14l6 -14l6 14l6 -14l4 7" fill="none" stroke="#f6b73c" stroke-width="2"/>${T(X0 + 4 * ZW + 124, TY - 12, '120 Ω', 'small', 'middle')}</g>`;
    s += `<g data-eq="${last.id}" data-show="termNo">${T(X0 + 4 * ZW + 112, TY + 4, '✕ no terminator', 'small bad')}</g>`;
    s += `<g data-eq="FCP-${n}"><rect class="hit" x="0" y="${TY - 30}" width="40" height="60"/>${T(10, TY - 12, 'from', 'small')}${T(10, TY + 22, 'panel', 'small')}</g>`;
    // Under the wing: the floor panel, the trunk and what it all means.
    Gt.fc = () => 'Floor controller FC-' + n + ': ' + fcText(B, n);
    Gt.fcled = () => fcLed(B, n);
    Gt.trk = () => `${w === 'N' ? 'North' : 'South'} trunk: ${F.trunkUp(w)} of 5 FCUs answering`;
    Gt.avg = () => f1(zs.reduce((a, z) => a + z.T, 0) / 5) + ' °C average · ' + f0(zs.reduce((a, z) => a + z.people, 0)) + ' people';
    Gt.fight = () => { const fs = F.fights.filter(([a]) => a.wing === w); return fs.length ? `⚠ ${fs[0][0].z} heating next to ${fs[0][1].z} cooling` : ''; };
    s += box(40, 466, 300, 124, 'FCP-' + n, 'Floor panel FCP-' + n, led(322, 482, 'fcled') + V(48, 510, 'fc', 'small') + V(48, 530, 'trk', 'small') + T(48, 550, '76,800 baud · BACnet MS/TP', 'small') + T(48, 570, 'Tap to see the panel', 'small'));
    s += `<g transform="translate(370 466)">${T(0, 16, 'THIS WING', 'small')}${V(0, 40, 'avg', 'lbl w')}${V(0, 62, 'fight', 'small bad')}${T(0, 92, 'Each FCU has its own controller and room sensor.', 'small')}${T(0, 110, 'The five controllers share one twisted pair, wired', 'small')}${T(0, 128, 'in and out of each one, with a terminator at the end.', 'small')}</g>`;
    s += '<g id="wpk"></g>';
    const pos = { ['FC-' + n]: [8, TY] };
    zs.forEach((z, i) => { pos[z.id] = [X0 + i * ZW + 59, TY]; });
    return {
      key: 'wing', floor: n, title: `Level ${n} ${w === 'N' ? 'north' : 'south'} wing`, level: F.vacant ? 'Vacant floor' : F.tenant, w: 1000, h: 610,
      svg: svgWrap(1000, 610, s), G: Gt, netPos: pos, trunk: zs.map((z) => z.id),
      equips: () => zs.map((z) => z.id),
      trends: [
        zs.map((z) => ({ key: z.id + '.T', label: z.z })),
        zs.map((z) => ({ key: z.id + '.hv', label: z.z + ' heat' })),
        zs.map((z) => ({ key: z.id + '.cv', label: z.z + ' cool' })),
        zs.map((z) => ({ key: z.id + '.co2', label: z.z })),
      ],
      side: () => kv([
        ['Tenant', F.vacant ? 'Vacant' : F.tenant],
        ['Occupied mode', F.occupiedNow() ? (F.optStart && !B.inSchedFloor(F) ? 'Yes (optimum start)' : 'Yes') : 'No'],
        ['Average temperature', f1(zs.reduce((a, z) => a + z.T, 0) / 5) + ' °C'],
        ['People', f0(zs.reduce((a, z) => a + z.people, 0))],
        ['FCUs answering', F.trunkUp(w) + ' of 5', F.trunkUp(w) < 5 ? 'bad' : 'good'],
        ['In standby', zs.filter((z) => z.state === 'Standby').length + ' of 5'],
      ]) + `<p class="note">Each bay has its own FCU above the ceiling. Look at the people: coats on means cold, fanning means hot. Your thermometer reads the real air temperature; compare it with what the BMS reads on your laptop. Tap a ceiling hatch or the room sensor on the column to go up to the FCU; its controller box is one more tap. The trunk runs from the floor panel in the core through each controller in turn.</p>`,
    };
  }

  /* ---------- Floor core: the floor control panel, its I/O and the riser ---------- */
  function coreView(B, ui, c) {
    const n = c.floor, F = B.floor(n);
    const Gt = {};
    const st = (s) => (s === 'ok' ? 'on' : s === 'flaky' ? 'amber' : 'red');
    let s = T(40, 24, `LEVEL ${n} CORE · RISER CUPBOARD`, 'small') + T(960, 24, F.vacant ? 'Vacant — to let' : F.tenant, 'lbl w', 'end');
    // Floor control panel.
    s += `<rect x="40" y="40" width="540" height="372" rx="6" fill="#141d20" stroke="#4e666c" stroke-width="2"/><path d="M52 160H568M52 400H568" stroke="#26353a" stroke-width="6"/>`;
    s += T(56, 64, 'FLOOR CONTROL PANEL FCP-' + n, 'lbl w');
    Gt.psu = () => (F.fcp.faults.fcDead || F.fcp.iso ? '0.0 V' : '24.3 V AC');
    Gt.psuled = () => (F.fcp.faults.fcDead || F.fcp.iso ? 'red' : 'on');
    s += box(56, 78, 118, 72, 'FCP-' + n, '24 V PSU', led(160, 92, 'psuled') + V(64, 136, 'psu', 'small'));
    Gt.fcled = () => fcLed(B, n);
    Gt.fcst = () => fcText(B, n) + ' · MAC ' + n;
    s += box(186, 78, 170, 72, 'NET:FC-' + n, 'FC-' + n + ' controller', led(342, 92, 'fcled') + V(194, 118, 'fcst', 'small') + T(194, 138, 'router to both trunks', 'small'));
    for (const [w, y] of [['N', 78], ['S', 170]]) {
      const zs = F.wing(w);
      Gt['tk' + w] = () => `${F.trunkUp(w)} of 5 answering`;
      let leds = '';
      zs.forEach((z, i) => {
        Gt['tl' + z.z] = () => st(B.net.node(z.id).lstatus);
        leds += `<g data-eq="${z.id}"><rect class="hit" x="${380 + i * 36}" y="${y + 36}" width="32" height="34"/><circle class="led" cx="${396 + i * 36}" cy="${y + 46}" r="7" data-c="tl${z.z}"/>${T(396 + i * 36, y + 66, z.z, 'small', 'middle')}</g>`;
      });
      s += `<rect class="box" x="370" y="${y}" width="196" height="80" rx="4"/>${T(378, y + 19, `Trunk ${w}`, 'lbl w')}${V(560, y + 19, 'tk' + w, 'small', 'end')}${leds}`;
    }
    // I/O module rows.
    const rows = [
      ['DI1', 'Leak detection', 'LEAK-' + n, () => (F.leakWet ? 'WET' : 'dry')],
      ['DO1', 'Water valve close', 'WV-' + n, () => (F.valveCmdClosed ? 'CLOSE' : 'off')],
      ['DI2', 'Water valve open switch', 'WV-' + n, () => (F.valveOpen > 0.95 ? 'made' : 'open')],
      ['AO1', 'Supply damper', 'FD-' + n, () => f0(F.damper * 100) + ' %'],
      ['DI3', 'Fire damper open', 'FD-' + n, () => (F.fireDamper ? 'made' : 'OPEN')],
      ['Modbus', 'Electricity meter', 'EM-' + n, () => f1(F.kw) + ' kW'],
      ['M-Bus', 'Tenant heat meter', 'HMF-' + n, () => f0(F.heatKwh) + ' kWh'],
      ['BACnet', 'Lighting gateway', 'LTG-' + n, () => F.lightMode],
    ];
    s += `<rect x="56" y="170" width="300" height="230" rx="4" fill="#0e171a" stroke="#38505a"/>${T(64, 188, 'I/O MODULE', 'small')}`;
    rows.forEach(([io, name, eq, get], i) => {
      const y = 212 + i * 24;
      Gt['io' + i] = get;
      s += `<g data-eq="${eq}"><rect class="hit" x="60" y="${y - 16}" width="292" height="22"/>${T(66, y, io, 'small')}${T(124, y, name, 'small')}${V(346, y, 'io' + i, 'small', 'end')}</g>`;
    });
    // Optimum start for this floor.
    Gt.osA = () => (!B.sched.opt ? 'Off' : F.optStart ? (F.optMode === 'cool' ? 'Pre-cooling now' : 'Warming up now') : F.optNeed > 0.05 ? `Needs ${OS.dur(F.optNeed * 3600)} before opening` : 'Not needed today');
    Gt.osB = () => `Learned rate: warm ${f1(F.rateH)} K/h · cool ${f1(F.rateC)} K/h`;
    Gt.osC = () => {
      const L = F.optLog;
      if (!L) return 'No start logged yet';
      return `Last start ${OS.hhmm(L.start)} → ${L.reach ? 'reached setpoint ' + OS.hhmm(L.reach) : 'still short at opening'}`;
    };
    s += `<rect class="box" x="370" y="262" width="196" height="138" rx="4"/>${T(378, 282, 'OPTIMUM START', 'lbl w')}${V(378, 306, 'osA', 'small')}${V(378, 328, 'osB', 'small')}${V(378, 350, 'osC', 'small')}${T(378, 384, 'Starts later on mild days.', 'small')}`;
    // Riser cupboard.
    s += `<rect x="600" y="40" width="360" height="372" fill="#0f191c" stroke="#2b444c"/>${T(612, 62, 'RISER', 'small')}`;
    Gt.wv = () => F.valveOpen * 100;
    Gt.wvT = () => (F.valveOpen > 0.95 ? 'water ON' : F.valveOpen < 0.05 ? 'water OFF' : 'moving');
    Gt.wFlow = () => (F.leakFlow > 0.5 || F.valveOpen > 0.5 ? 'on' : '');
    s += pipe('M640 400V60', 'cw', 'wFlow') + valve(640, 240, 'WV-' + n, 'wv', '', true) + V(660, 236, 'wvT', 'small') + T(660, 252, 'water valve', 'small');
    Gt.fdRot = () => F.damper * 82;
    Gt.fdT = () => (!F.fireDamper ? 'FIRE CLOSED' : f0(F.damper * 100) + ' % open');
    Gt.air = () => (F.damper > 0.15 && B.ahu.Q > 0.3 ? 'on' : '');
    s += `<rect class="duct" x="730" y="60" width="60" height="340"/><path class="air" d="M760 70V392" data-c="air"/>` + damper(760, 230, 50, 'FD-' + n, 'fdRot') + V(800, 226, 'fdT', 'small') + T(800, 242, 'supply damper', 'small') + T(736, 82, 'from AHU', 'small');
    Gt.em = () => f1(F.kw) + ' kW';
    Gt.hmf = () => f0(F.heatKwh) + ' kWh';
    s += meter(824, 300, 'EM-' + n) + V(846, 297, 'em', 'small') + T(846, 313, 'power', 'small');
    s += meter(824, 360, 'HMF-' + n) + V(846, 357, 'hmf', 'small') + T(846, 373, 'heat', 'small');
    Gt.ltgT = () => F.lightMode;
    Gt.ltgled = () => (F.lightMode !== 'AUTO' || F.ltg.faults.ovrStuck ? 'amber' : F.zones.some((z) => z.light > 0) ? 'on' : '');
    s += box(820, 84, 124, 50, 'LTG-' + n, 'Lighting', led(930, 98, 'ltgled') + V(828, 126, 'ltgT', 'small'));
    s += pipe('M908 400V170', 'lf') + pipe('M920 400V170', 'lr') + pipe('M932 400V170', 'cf') + pipe('M944 400V170', 'cr') + T(948, 162, 'LTHW · CHW', 'small', 'end');
    // WCs, lifts and stairs.
    Gt.leakCls = () => (F.leakWet ? 'red' : 'on');
    Gt.leakT = () => (F.leakWet ? 'LEAK!' : 'dry');
    Gt.leakFill = () => (F.leakWet ? 'rgba(82,182,255,0.35)' : 'rgba(0,0,0,0)');
    s += `<g data-eq="LEAK-${n}"><rect class="hit" x="36" y="426" width="308" height="178"/><rect x="40" y="430" width="300" height="170" fill="#0f1a1e" stroke="#2b444c"/><rect x="40" y="430" width="300" height="170" data-fill="leakFill" fill="rgba(0,0,0,0)"/>
      ${T(54, 456, 'WCs', 'lbl w')}<path d="M52 586H328" stroke="#f6b73c" stroke-width="3" stroke-dasharray="6 5"/>${T(54, 576, 'leak sensing cable', 'small')}${led(320, 452, 'leakCls')}${V(110, 456, 'leakT', 'val')}</g>`;
    s += `<g><rect x="360" y="430" width="220" height="170" fill="#111b1f" stroke="#2b444c"/><rect x="376" y="450" width="84" height="130" fill="#0b1316" stroke="#4e666c"/><rect x="478" y="450" width="84" height="130" fill="#0b1316" stroke="#4e666c"/><path d="M418 450v130M520 450v130" stroke="#4e666c"/>${T(470, 596, 'Lifts', 'small', 'middle')}</g>`;
    s += `<g><rect x="600" y="430" width="360" height="170" fill="#111b1f" stroke="#2b444c"/>${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `<path d="M612 ${446 + i * 19}H948" stroke="#22363c"/>`).join('')}${T(780, 528, 'Stairs', 'small', 'middle')}</g>`;
    return {
      key: 'core', floor: n, title: `Level ${n} core`, level: 'Floor panel · riser · WCs', w: 1000, h: 610,
      svg: svgWrap(1000, 610, s), G: Gt,
      equips: () => ['FCP-' + n, 'NET:FC-' + n, 'LTG-' + n, 'LEAK-' + n, 'WV-' + n, 'FD-' + n, 'EM-' + n, 'HMF-' + n],
      trends: [[{ key: `L${n}.kw` }], F.zones.map((z) => ({ key: z.id + '.T', label: z.z }))],
      side: () => kv([
        ['Tenant', F.vacant ? 'Vacant' : F.tenant],
        ['Occupied hours', (() => { const t = B.floorTimes(F); return t ? OS.pad2(Math.floor(t.on)) + ':' + OS.pad2(Math.round((t.on % 1) * 60)) + '–' + OS.pad2(Math.floor(t.off)) + ':' + OS.pad2(Math.round((t.off % 1) * 60)) + (F.sched ? ' (tenant hours)' : '') : 'Shut today'; })()],
        ['Floor controller', fcText(B, n), fcLed(B, n) === 'on' ? 'good' : 'bad'],
        ['Head end sees it', B.net.node('FC-' + n).status.toUpperCase(), B.net.node('FC-' + n).status === 'ok' ? 'good' : 'bad'],
        ['FCUs answering', F.trunkUp('N') + F.trunkUp('S') + ' of 10', F.trunkUp('N') + F.trunkUp('S') < 10 ? 'bad' : 'good'],
        ['Floor power', f1(F.kw) + ' kW'],
        ['Leak detection', F.leakWet ? 'WET' : 'Dry', F.leakWet ? 'bad' : ''],
        ['Supply damper', F.fireDamper ? f0(F.damper * 100) + ' %' : 'FIRE CLOSED', F.fireDamper ? '' : 'bad'],
      ]) + `<p class="note">The floor panel is the floor's brain: the floor controller routes to both FCU trunks and wires up the leak cable, water valve, supply damper and meters. Try pouring water on the leak cable, or switching off the panel's 24 V, and watch what happens.</p>`,
    };
  }

  /* ---------- Chillers ---------- */
  function chw(B) {
    const C = B.chw;
    const Gt = {
      flow: () => (C.q > 0.5 ? 'on' : ''), c1run: () => runCls(C.c1), c2run: () => runCls(C.c2),
      c1load: () => C.c1.load, c2load: () => C.c2.load, c1t: () => f0(C.c1.Q) + ' kW', c2t: () => f0(C.c2.Q) + ' kW',
      c1led: () => (C.c1.lockout ? 'red' : C.c1.run ? 'on' : ''), c2led: () => (C.c2.lockout ? 'red' : C.c2.run ? 'on' : ''),
      tf: () => f1(C.T) + ' °C', tr: () => f1(C.Tr) + ' °C', hm: () => f0(C.hm.kw) + ' kW', hmled: () => (B.sim.t - C.hm.pulse < 2 ? 'on' : ''),
      en: () => (C.enable ? 'ENABLED' : C.demand ? 'DEMAND — WAITING' : 'OFF — NO DEMAND'),
      oat: () => f1(B.oat) + ' °C outside',
    };
    const unit = (x, id, k) => `<g data-eq="${id}" class="fan" data-c="${k}run"><rect class="hit" x="${x - 6}" y="70" width="292" height="244"/><rect class="box" x="${x}" y="120" width="280" height="180" rx="6"/>
      ${[0, 1, 2].map((i) => `<g transform="translate(${x + 50 + i * 90} 104)"><circle r="30" fill="#0d1a1e" stroke="#5f8188" stroke-width="3"/><g class="blades">${blades(26)}</g></g>`).join('')}
      ${T(x + 16, 160, id, 'ttl')}${led(x + 256, 154, k + 'led')}${V(x + 16, 196, 'st:' + id, 'small')}${V(x + 16, 226, k + 't', 'val big')}
      <rect x="${x + 16}" y="248" width="248" height="8" rx="4" fill="#22333a"/><rect x="${x + 16}" y="248" height="8" rx="4" width="0" fill="#52b6ff" data-w="${k}load" data-w0="248"/>${T(x + 16, 280, 'capacity', 'small')}</g>`;
    let s = unit(60, 'CH-01', 'c1') + unit(400, 'CH-02', 'c2');
    s += pipe('M300 300V380H780M890 380H930V560', 'cf', 'flow') + pipe('M640 300V380', 'cf', 'flow');
    s += pipe('M780 380V340H890V380M780 380V420H890V380', 'cf', 'flow');
    s += pipe('M970 560V470H140V300M480 470V300', 'cr', 'flow');
    s += pump(835, 340, 'P3A', 'P3A') + pump(835, 420, 'P3B', 'P3B');
    s += chip(770, 504, 110, 'DUTY/STBY', 'DS-P3') + chip(760, 34, 150, 'CHW STRATEGY', 'CHW');
    s += sensor(700, 380, 'CHW', 'tf', 'Flow temp') + sensor(620, 470, 'CHW', 'tr', 'Return temp', false);
    s += meter(330, 470, 'HM-02', 'Cooling meter', 'hm', 'hmled');
    s += T(950, 590, 'Building', 'small', 'middle');
    s += `<g transform="translate(60 40)">${T(0, 0, 'COOLING PLANT', 'small')}${V(0, 24, 'en', 'val')}${V(300, 24, 'oat', 'small')}</g>`;
    return {
      key: 'chw', title: 'Chillers', level: 'Roof · chilled water', w: 1000, h: 600, svg: svgWrap(1000, 600, s), G: Gt,
      equips: () => ['CHW', 'CH-01', 'CH-02', 'DS-P3', 'P3A', 'P3B', 'HM-02'],
      trends: [[{ key: 'chw.T' }, { key: 'oat' }], [{ key: 'chw.kw' }]],
      side: () => kv([
        ['Plant', C.enable ? 'Enabled' : 'Off', C.enable ? 'good' : ''],
        ['Cooling demand', C.demand ? 'Yes' : 'No'],
        ['Flow / return', f1(C.T) + ' / ' + f1(C.Tr) + ' °C'],
        ['Cooling', f0(C.hm.kw) + ' kW'],
        ['Chillers', [C.c1, C.c2].map((c) => c.id + ' ' + stateText(c)).join(' · ')],
      ]) + `<p class="note">Any FCU or the AHU asking for cooling for 5 minutes brings the plant on. It goes off after 15 minutes with no demand.</p>`,
    };
  }

  /* ---------- LV switchroom ---------- */
  function lv(B) {
    const E = B.lv;
    const live = (on, ess) => (on ? 'live' + (ess ? ' ess' : '') : 'dead');
    const Gt = {
      mains: () => live(E.mains), ess: () => live(E.ok('ess'), true), gen: () => live(E.gen === 'RUNNING', true),
      fl: () => live(E.ok('floors')), chw: () => live(E.ok('chw')), ahu: () => live(E.ok('ahu')),
      kw: () => f0(E.kw) + ' kW', genT: () => E.gen, fuel: () => E.fuel, fuelT: () => 'fuel ' + f0(E.fuel) + ' %',
      genRun: () => (E.gen === 'RUNNING' ? 'run' : E.gen === 'FAULT' ? 'fault' : ''),
      mainsT: () => (E.mains ? 'MAINS HEALTHY' : 'MAINS FAILED'), mainsCls: () => (E.mains ? 'val big good' : 'val big bad'),
      atsT: () => (E.mains ? 'on mains' : E.gen === 'RUNNING' ? 'on generator' : 'no supply'),
      kwFl: () => f0(B.floors.reduce((s, f) => s + f.kw, 0)) + ' kW', kwChw: () => f0(B.chw.c1.kwe + B.chw.c2.kwe + B.chw.pa.elecKw + B.chw.pb.elecKw) + ' kW',
      kwAhu: () => f0(B.ahu.kwe) + ' kW', kwHeat: () => f1(B.lthw.p1a.elecKw + B.lthw.p1b.elecKw + B.lthw.p2a.elecKw + B.lthw.p2b.elecKw + 0.8) + ' kW',
      kwWater: () => f1(B.water.bp1.elecKw + B.water.bp2.elecKw + B.sump.pa.elecKw + B.sump.pb.elecKw) + ' kW',
      restart: () => (E.mains && E.restoreT < 160 ? 'Staggered restart: ' + f0(E.restoreT) + ' s' : ''),
    };
    const feeder = (x, l1, l2, key, kwKey) => `<path d="M${x} 300V380" data-c="${key}" stroke-width="3"/><rect x="${x - 9}" y="324" width="18" height="18" fill="#0d1a1e" stroke="#8aa4a9" stroke-width="2"/>${T(x, 404, l1, 'lbl w', 'middle')}${l2 ? T(x, 422, l2, 'small', 'middle') : ''}${kwKey ? V(x, 442, kwKey, 'small', 'middle') : ''}`;
    let s = '';
    s += `<g data-eq="LV"><rect class="hit" x="90" y="20" width="220" height="250"/><circle cx="150" cy="56" r="22" fill="none" stroke="#8aa4a9" stroke-width="2.5"/><circle cx="150" cy="84" r="22" fill="none" stroke="#8aa4a9" stroke-width="2.5"/>${T(184, 62, 'Mains supply', 'lbl w')}${T(184, 82, '11 kV / 400 V transformer', 'small')}
      <path d="M150 106V300" stroke-width="4" data-c="mains"/><rect x="138" y="140" width="24" height="24" fill="#0d1a1e" stroke="#8aa4a9" stroke-width="2"/>${T(172, 158, 'Main breaker', 'small')}
      <circle cx="150" cy="214" r="17" fill="#0d1a1e" stroke="#8aa4a9" stroke-width="2.5"/>${T(150, 219, 'M', 'lbl w', 'middle')}${V(176, 210, 'kw', 'val big')}${T(176, 232, 'incomer meter', 'small')}</g>`;
    s += `<path d="M50 300H600" stroke-width="6" data-c="mains"/>${T(50, 290, 'MAIN BOARD — NON-ESSENTIAL', 'small')}`;
    s += `<path d="M640 300H1080" stroke-width="6" data-c="ess"/>${T(720, 290, 'ESSENTIAL BOARD', 'small')}`;
    s += `<path d="M580 300V250H700V300" stroke-width="4" data-c="mains" fill="none"/>${T(640, 242, 'changeover', 'small', 'middle')}${V(640, 226, 'atsT', 'small', 'middle')}`;
    s += `<g data-eq="GEN-01" class="fan" data-c="genRun"><rect class="hit" x="830" y="20" width="250" height="190"/><circle cx="900" cy="80" r="40" fill="#0d1a1e" stroke="#8aa4a9" stroke-width="3"/><g transform="translate(900 80)"><g class="blades">${blades(30)}</g></g>${T(900, 87, 'G', 'ttl', 'middle')}
      ${T(950, 66, 'Generator', 'lbl w')}${V(950, 88, 'genT', 'val')}<rect x="950" y="100" width="100" height="8" rx="4" fill="#22333a"/><rect x="950" y="100" width="0" height="8" rx="4" fill="#f6b73c" data-w="fuel" data-w0="100"/>${V(950, 128, 'fuelT', 'small')}
      <path d="M900 120V250H700" stroke-width="4" data-c="gen" fill="none"/></g>`;
    s += feeder(100, 'Floors', '1–8', 'fl', 'kwFl') + feeder(220, 'Chillers', '', 'chw', 'kwChw') + feeder(340, 'AHU-01', '', 'ahu', 'kwAhu') + feeder(460, 'Lifts', '2, 3, 5, 6', 'fl', '');
    s += feeder(690, 'Heating', 'plant', 'ess', 'kwHeat') + feeder(800, 'Water', '& drains', 'ess', 'kwWater') + feeder(910, 'Lifts', '1 & 4', 'ess', '') + feeder(1020, 'Fire, BMS', 'on UPS', 'ess', '');
    s += `<g transform="translate(50 500)"><text data-t="mainsT" data-c="mainsCls" class="val big" x="0" y="0">--</text>${V(0, 30, 'restart', 'val')}</g>`;
    return {
      key: 'lv', title: 'LV switchroom', level: 'Basement 2 · electrical', w: 1100, h: 560, svg: svgWrap(1100, 560, s), G: Gt,
      equips: () => ['LV', 'GEN-01'], trends: [[{ key: 'kw' }, { key: 'gas' }]],
      side: () => kv([
        ['Mains', E.mains ? 'Healthy' : 'FAILED', E.mains ? 'good' : 'bad'],
        ['Generator', E.gen, E.gen === 'FAULT' ? 'bad' : E.gen === 'RUNNING' ? 'warnc' : ''],
        ['Incomer', f0(E.kw) + ' kW'],
        ['Today', f0(E.today) + ' kWh'],
        ['Gas (boilers)', f0(B.gasKw) + ' kW'],
      ]) + `<p class="note">If the mains fails, the generator starts and carries the essential board only. When the mains returns, the BMS brings the rest back in stages: floors after 30 s, the AHU after 90 s and the chillers after 150 s.</p>`,
    };
  }

  /* ---------- Water services ---------- */
  function water(B) {
    const W = B.water;
    const Gt = {
      inFlow: () => (W.flow > 1 ? 'on' : ''), outFlow: () => (W.draw > 1 ? 'on' : ''),
      lvl: () => W.level, lvlT: () => f0(W.level) + ' %', flowT: () => f1(W.flow) + ' L/min', press: () => f1(W.press) + ' bar',
      pulse: () => (B.sim.t - W.pulse < 1.5 ? 'on' : ''), total: () => f0(W.total / 1000) + ' m³',
      night: () => (W.nightT > 1800 ? 'ALARM — water used out of hours' : B.sim.hour >= 1 && B.sim.hour < 5 ? 'Watching: ' + f0(W.nightT / 60) + ' min above 8 L/min' : 'Active 01:00–05:00'),
      ovf: () => (W.overflow ? 'on' : ''),
    };
    B.floors.forEach((f) => {
      Gt['wv' + f.n] = () => (f.valveOpen > 0.95 ? '#48e3c9' : f.valveOpen < 0.05 ? '#ff5a50' : '#f6b73c');
      Gt['lk' + f.n] = () => (f.leakWet ? 'red' : '');
    });
    const tankX = [300, 480];
    let s = '';
    s += pipe('M10 120H290', 'cw', 'inFlow');
    s += `<g data-eq="WM-01"><rect class="hit" x="100" y="80" width="140" height="90"/><circle cx="140" cy="120" r="20" fill="#0d1a1e" stroke="#8aa4a9" stroke-width="2.5"/>${T(140, 126, 'M', 'lbl w', 'middle')}<circle class="led" cx="156" cy="104" r="5" data-c="pulse"/>${T(166, 98, 'Water meter', 'small')}${V(166, 152, 'flowT', 'val')}${V(166, 172, 'total', 'small')}</g>`;
    s += T(10, 104, 'Mains in', 'small');
    tankX.forEach((x, i) => {
      s += `<g data-eq="CWST"><rect class="hit" x="${x - 6}" y="134" width="172" height="252"/><rect x="${x}" y="140" width="160" height="240" fill="#0c171b" stroke="#8aa4a9" stroke-width="2.5"/><rect class="water" x="${x + 2}" y="142" width="156" height="236" data-lvl="lvl" data-y0="142" data-h0="236"/>${T(x + 80, 166, 'Tank ' + (i + 1), 'lbl w', 'middle')}</g>`;
    });
    s += pipe('M290 120H560V140', 'cw', 'inFlow') + V(400, 424, 'lvlT', 'val big') + T(400, 444, 'tank level', 'small');
    s += pipe('M640 160H660V200', 'cw', 'ovf') + T(668, 210, 'overflow', 'small');
    s += pipe('M380 380V460H700M560 380V460', 'cw', 'outFlow');
    s += pipe('M700 460V420H820V460M700 460V500H820V460M820 460H900', 'cw', 'outFlow') + pipe('M900 548V96', 'cw', 'outFlow');
    s += pump(760, 420, 'BP-1', 'BP-1') + pump(760, 500, 'BP-2', 'BP-2');
    s += sensor(860, 460, 'WTR', 'press', 'Booster', true);
    B.floors.forEach((f, i) => {
      const y = 530 - i * 60;
      s += `<g data-eq="WV-${f.n}"><rect class="hit" x="904" y="${y - 20}" width="94" height="40"/><path d="M900 ${y}H960" stroke="#1f6f85" stroke-width="5"/><rect x="926" y="${y - 8}" width="16" height="16" rx="3" data-fill="wv${f.n}" fill="#48e3c9"/>${T(966, y + 5, 'L' + f.n, 'small')}<circle class="led" cx="986" cy="${y}" r="4" data-c="lk${f.n}"/></g>`;
    });
    s += `<g transform="translate(20 470)">${T(0, 0, 'OUT-OF-HOURS FLOW CHECK', 'small')}${V(0, 24, 'night', 'val')}${T(0, 48, 'More than 8 L/min for 30 min between 01:00 and 05:00 = leak alarm.', 'small')}</g>`;
    return {
      key: 'water', title: 'Water services', level: 'Basement 2 · cold water', w: 1000, h: 560, svg: svgWrap(1000, 560, s), G: Gt,
      equips: () => ['WTR', 'WM-01', 'CWST', 'BP-1', 'BP-2', ...B.floors.map((f) => 'WV-' + f.n)],
      trends: [[{ key: 'water.flow' }], [{ key: 'water.lvl' }]],
      side: () => kv([
        ['Tank level', f0(W.level) + ' %', W.level < 20 ? 'bad' : ''],
        ['Incoming flow', f1(W.flow) + ' L/min'],
        ['Used today', f1(W.today / 1000) + ' m³'],
        ['Booster set', W.boosterOK ? f1(W.press) + ' bar' : 'STOPPED', W.boosterOK ? '' : 'bad'],
        ['Mains water', W.mainsOK ? 'On' : 'OFF', W.mainsOK ? '' : 'bad'],
      ]) + `<p class="note">The meter sends a pulse every 10 litres. The BMS counts the pulses to work out flow — that is how it spots water running at night when nobody is in.</p>`,
    };
  }

  /* ---------- Sump ---------- */
  function sump(B) {
    const S = B.sump;
    const Gt = {
      lvl: () => S.level, lvlT: () => f0(S.level) + ' %', meas: () => 'sensor reads ' + f0(S.meas) + ' %',
      out: () => (S.pa.run || S.pb.run ? 'on' : ''), inF: () => (S.inflow > 1 ? 'on' : ''),
      hi: () => (S.level > 90 ? 'red' : ''), inT: () => 'inflow ' + f0(S.inflow) + ' L/min',
    };
    const lvY = (p) => 538 - (p / 100) * 376;
    let s = `<path d="M40 160H300V540H700V160H960" fill="none" stroke="#6b8a90" stroke-width="4"/><rect class="water" x="302" y="162" width="396" height="376" data-lvl="lvl" data-y0="162" data-h0="376"/>`;
    [[20, 'duty stops'], [60, 'duty starts'], [80, 'standby joins'], [90, 'high level alarm']].forEach(([p, t]) => {
      s += `<path d="M700 ${lvY(p)}H760" stroke="${p === 90 ? '#ff5a50' : '#f6b73c'}" stroke-width="2" stroke-dasharray="4 4"/>${T(766, lvY(p) + 5, p + ' % ' + t, 'small')}`;
    });
    s += pipe('M40 220H300', 'dr', 'inF') + T(40, 206, 'Drains in', 'small') + V(40, 248, 'inT', 'small');
    s += pipe('M420 470V90H930M580 470V90', 'dr', 'out') + T(930, 76, 'To sewer', 'small', 'end');
    s += `<g data-eq="SP-1" data-c="run:SP-1" class="pump"><rect class="hit" x="384" y="452" width="72" height="90"/><rect class="body" x="396" y="470" width="48" height="64" rx="6"/>${T(420, 506, 'SP-1', 'lbl w', 'middle')}${V(420, 526, 'st:SP-1', 'small', 'middle')}</g>`;
    s += `<g data-eq="SP-2" data-c="run:SP-2" class="pump"><rect class="hit" x="544" y="452" width="72" height="90"/><rect class="body" x="556" y="470" width="48" height="64" rx="6"/>${T(580, 506, 'SP-2', 'lbl w', 'middle')}${V(580, 526, 'st:SP-2', 'small', 'middle')}</g>`;
    s += `<g data-eq="LS-01"><rect class="hit" x="630" y="120" width="60" height="320"/><path d="M660 140V420" stroke="#8aa4a9" stroke-width="3"/><rect x="650" y="420" width="20" height="26" rx="4" fill="#0d1a1e" stroke="#8aa4a9" stroke-width="2"/>${T(660, 132, 'LS-01', 'small', 'middle')}
      <circle cx="340" cy="${lvY(90)}" r="9" fill="#0d1a1e" stroke="#ff5a50" stroke-width="2"/><circle class="led" cx="340" cy="${lvY(90) - 22}" r="5" data-c="hi"/>${T(356, lvY(90) + 5, 'high float', 'small')}</g>`;
    s += `<g transform="translate(40 330)">${V(0, 0, 'lvlT', 'val big')}${T(0, 22, 'actual level', 'small')}${V(0, 50, 'meas', 'small')}</g>`;
    return {
      key: 'sump', title: 'Sump pit', level: 'Basement 3 · drainage', w: 1000, h: 580, svg: svgWrap(1000, 580, s), G: Gt,
      equips: () => ['SUMP', 'SP-1', 'SP-2', 'LS-01'], trends: [[{ key: 'sump.lvl' }]],
      side: () => kv([
        ['Level', f0(S.level) + ' %', S.level > 85 ? 'bad' : ''],
        ['Sensor reading', f0(S.meas) + ' %'],
        ['Inflow', f0(S.inflow) + ' L/min'],
        ['SP-1', stateText(S.pa), S.pa.trip ? 'bad' : ''],
        ['SP-2', stateText(S.pb), S.pb.trip ? 'bad' : ''],
      ]) + `<div class="acts">${act('eq:SUMP', 'Sump control')}</div><p class="note">The gap between start (60 %) and stop (20 %) is hysteresis. Without it the pump would start and stop every few seconds.</p>`,
    };
  }

  /* ---------- Hot water plant: calorifier, secondary loop, pasteurisation ---------- */
  // Stored hot water colour: cold feed blue, through purple, to hot red-orange above 60 °C.
  const hotColor = (t) => {
    const k = OS.clamp((t - 10) / 55, 0, 1);
    return `rgb(${Math.round(29 + 200 * k)},${Math.round(79 - 20 * k + 30 * Math.max(0, k - 0.75))},${Math.round(143 - 110 * k)})`;
  };
  function dhw(B) {
    const D = B.dhw, L = B.lthw, P0 = D.past;
    const ok = (b) => (b ? 'ok' : 'bad');
    const Gt = {
      tt: () => f1(D.Tmeas) + ' °C', tb: () => f1(D.Tb) + ' °C', tf: () => f1(D.Tf) + ' °C', tr: () => f1(D.Tr) + ' °C',
      cold: () => 'cold feed ' + f0(D.cold) + ' °C', lthw: () => 'LTHW ' + f0(L.T) + ' °C', draw: () => f1(D.draw * 60) + ' L/min in use',
      pv: () => D.valveAct,
      cTop: () => hotColor(D.Tt), cMid: () => hotColor((D.Tt + D.Tb) / 2), cBot: () => hotColor(D.Tb),
      priFlow: () => (D.pp.run && D.valveAct > 5 ? 'on' : ''), secFlow: () => (D.qsec > 0.01 ? 'on' : ''),
      destFlow: () => (D.dp.run ? 'on' : ''), coldFlow: () => (D.draw > 0.01 ? 'on' : ''),
      call: () => (D.call ? 'charging' : 'charged'),
      pastS: () => (P0.active ? `RUNNING — held ${f0(P0.holdT / 60)} of 60 min` : 'next: Monday 02:00'),
      pastBar: () => (P0.active ? P0.holdT / 36 : 0),
      pastLast: () => (P0.last == null ? 'no cycle run yet' : (P0.lastOk ? 'last: passed ' : 'last: FAILED ') + B.sim.dayNameOf(P0.last) + ' ' + OS.hhmm(P0.last)),
      r1: () => (D.Tt >= 60 ? '✓' : '✗') + ' Stored at 60 °C or more (top ' + f0(D.Tt) + ' °C)', r1c: () => ok(D.Tt >= 60),
      r2: () => (D.Tr >= 50 ? '✓' : '✗') + ' Return at 50 °C or more (' + f0(D.Tr) + ' °C)', r2c: () => ok(D.Tr >= 50),
      r3: () => (P0.last != null && P0.lastOk ? '✓ Pasteurised this week' : P0.last == null ? '· Pasteurisation due Monday 02:00' : '✗ Last pasteurisation failed'), r3c: () => (P0.last == null ? '' : ok(P0.lastOk)),
    };
    // Calorifier vessel, coloured by the temperature of each layer.
    let s = `<defs><clipPath id="calclip"><rect x="420" y="110" width="140" height="390" rx="42"/></clipPath></defs>
      <g clip-path="url(#calclip)"><rect x="420" y="110" width="140" height="170" data-fill="cTop"/><rect x="420" y="280" width="140" height="90" data-fill="cMid"/><rect x="420" y="370" width="140" height="130" data-fill="cBot"/></g>
      <g data-eq="DHW"><rect class="hit" x="416" y="106" width="148" height="398"/><rect x="420" y="110" width="140" height="390" rx="42" fill="none" stroke="#8aa4a9" stroke-width="3"/>${T(490, 226, 'Calorifier', 'lbl w', 'middle')}${T(490, 246, '1500 L', 'small', 'middle')}${V(490, 268, 'call', 'small', 'middle')}${V(490, 420, 'tb', 'val', 'middle')}${T(490, 440, 'bottom', 'small', 'middle')}</g>`;
    // LTHW primary: header → P4 → 2-port valve → coil, and back to the boilers.
    s += pipe('M30 120H330V305H440', 'lf', 'priFlow') + pipe('M440 350H30', 'lr', 'priFlow');
    s += `<path d="M440 305L460 320L480 305L500 320L520 305L540 320V335L520 350L500 335L480 350L460 335L440 350" fill="none" stroke="#ff8a5c" stroke-width="3"/>`;
    s += T(30, 100, 'From the boilers', 'small') + V(30, 82, 'lthw', 'small') + T(30, 376, 'Back to the boilers', 'small');
    s += pump(150, 120, 'P4', 'P4 primary') + valve(260, 120, 'DHW.PV', 'pv', '2-port valve');
    // Cold feed in at the bottom.
    s += pipe('M30 480H420', 'cw', 'coldFlow') + T(30, 470, 'Cold feed from the tanks', 'small') + V(30, 506, 'cold', 'small');
    // Destratification pump: top to bottom, for pasteurisation.
    s += pipe('M560 150H610V470H560', 'hw', 'destFlow', true) + pump(610, 330, 'P6', 'P6 destrat');
    // Secondary loop: out of the top, round the building, back through the balancing valve and pumps.
    s += pipe('M490 110V84H940V560', 'hw', 'secFlow') + pipe('M940 560H490V500', 'hr', 'secFlow') + pipe('M910 560V640H780V560', 'hr', 'secFlow');
    s += `<g data-eq="DHW"><rect class="hit" x="756" y="116" width="208" height="104"/><rect class="box" x="760" y="120" width="200" height="96" rx="6"/>${T(772, 142, 'Outlets on every floor', 'lbl w')}${T(772, 162, 'basins and tea points; mixing', 'small')}${T(772, 178, 'valves blend it to 41 °C', 'small')}${V(772, 202, 'draw', 'small')}</g>`;
    s += sensor(700, 84, 'DHW', 'tf', 'HWS flow') + sensor(720, 560, 'DHW', 'tr', 'HWS return');
    s += pump(860, 560, 'P5A', 'P5A') + pump(845, 640, 'P5B', 'P5B') + valve(640, 560, 'DHW.BV', 'bvp', 'balancing valve', true);
    Gt.bvp = () => (D.bv.faults.balShut ? 3 : D.bv.hpos() == null ? 100 : D.bv.hpos());
    s += sensor(420, 152, 'DHW.TT', 'tt', 'top (control)');
    // Pasteurisation and the legionella rules.
    s += `<g data-eq="DHW"><rect class="hit" x="26" y="186" width="288" height="148"/><rect class="box" x="30" y="190" width="280" height="140" rx="6"/>${T(42, 212, 'PASTEURISATION', 'lbl w')}${V(42, 236, 'pastS', 'small')}
      <rect x="42" y="248" width="256" height="8" rx="4" fill="#22333a"/><rect x="42" y="248" height="8" rx="4" width="0" fill="#ff7b3f" data-w="pastBar" data-w0="256"/>
      ${V(42, 278, 'pastLast', 'small')}${T(42, 300, 'Whole calorifier at 60 °C or more', 'small')}${T(42, 316, 'for an hour, destrat pump running', 'small')}</g>`;
    s += `<g transform="translate(30 540)">${T(0, 0, 'LEGIONELLA RULES', 'lbl w')}<text class="small" x="0" y="22" data-t="r1" data-c="r1c">--</text><text class="small" x="0" y="42" data-t="r2" data-c="r2c">--</text><text class="small" x="0" y="62" data-t="r3" data-c="r3c">--</text></g>`;
    return {
      key: 'dhw', title: 'Hot water plant', level: 'Basement 3 · domestic hot water', w: 1000, h: 700, svg: svgWrap(1000, 700, s), G: Gt,
      equips: () => ['DHW', 'DHW.TT', 'DHW.PV', 'DHW.BV', 'P4', 'P5A', 'P5B', 'DS-P5', 'P6'],
      trends: [[{ key: 'dhw.tt' }, { key: 'dhw.tb' }], [{ key: 'dhw.tr' }]],
      side: () => kv([
        ['Calorifier top', f1(D.Tt) + ' °C', D.Tt < 60 ? 'bad' : ''],
        ['Calorifier bottom', f1(D.Tb) + ' °C'],
        ['HWS return', f1(D.Tr) + ' °C', D.Tr < 50 ? 'bad' : 'good'],
        ['Primary valve', f0(D.valveAct) + ' %' + (D.call ? ' (charging)' : '')],
        ['Secondary pumps', D.qsec > 0.01 ? (D.sa.run ? 'P5A' : 'P5B') + ' running' : 'NOT CIRCULATING', D.qsec > 0.01 ? '' : 'bad'],
        ['Pasteurisation', P0.active ? 'running' : P0.last == null ? 'due Monday 02:00' : P0.lastOk ? 'passed' : 'FAILED', P0.last != null && !P0.lastOk ? 'bad' : ''],
      ]) + `<div class="acts">${act('eq:DHW', 'Calorifier panel')}${P0.active ? '' : act('dhw-past', 'Start pasteurisation')}</div><p class="note">Legionella grows in water between 20 and 45 °C. So the calorifier stores water above 60 °C, the loop keeps it moving and coming back above 50 °C, and once a week the whole vessel is pasteurised. It is tempting to switch the loop off at night to save energy: don’t.</p>`,
    };
  }

  /* ---------- Comms room: duty/standby close-control cooling ---------- */
  function comms(B) {
    const C = B.comms, Lv = B.lv;
    const unitT = (u, i) => (u.iso ? 'ISOLATED' : u.trip ? 'TRIPPED' : u.run ? `COOLING ${f0(u.Q)} kW` : u.cmd ? (u.asc > 0 ? `RESTART IN ${f0(180 - u.asc)} s` : 'CALLED') : C.duty === i ? 'DUTY' : 'STANDBY');
    const Gt = {
      t: () => f1(C.T) + ' °C', tcls: () => (C.T > 27 ? 'bad' : C.T < 15 ? '' : 'ok'),
      sp: () => 'setpoint ' + f1(C.o('SP', C.sp)) + ' °C', meas: () => 'sensor reads ' + f1(C.Tmeas) + ' °C',
      it: () => f0(C.it) + ' kW of servers', ups: () => (Lv.mains ? 'mains' : Lv.gen === 'RUNNING' ? 'on the generator' : 'on the UPS battery'),
      pw: () => (Lv.ok('ess') ? (Lv.mains ? 'on' : 'amber') : 'red'), pwT: () => (Lv.mains ? 'Essential board: mains' : Lv.gen === 'RUNNING' ? 'Essential board: generator' : 'Essential board: NO POWER'),
      fa: () => (C.a.run ? 'run' : C.a.trip ? 'fault' : ''), fb: () => (C.b.run ? 'run' : C.b.trip ? 'fault' : ''),
      ua: () => unitT(C.a, 0), ub: () => unitT(C.b, 1),
      la: () => (C.a.run ? 'on' : C.a.trip || C.fail[0] ? 'red' : C.a.cmd ? 'amber' : ''), lb: () => (C.b.run ? 'on' : C.b.trip || C.fail[1] ? 'red' : C.b.cmd ? 'amber' : ''),
      hts: () => (C.assist ? 'red' : ''), htsT: () => (C.assist ? 'High temp stat MADE: both units on' : 'High temp stat (27 °C) normal'),
      airA: () => (C.a.run ? 'on' : ''), airB: () => (C.b.run ? 'on' : ''), hot: () => 'on',
    };
    let s = `<rect x="40" y="110" width="920" height="400" rx="8" fill="#0a1316" stroke="#22363c"/>`;
    // Racks with blinking lights; cold air in at the front, hot air out of the back.
    for (let k = 0; k < 4; k++) {
      const x = 330 + k * 90;
      s += `<rect x="${x}" y="170" width="70" height="280" rx="4" fill="#10191c" stroke="#3a5258" stroke-width="2"/>`;
      for (let r = 0; r < 9; r++) s += `<rect x="${x + 8}" y="${182 + r * 30}" width="54" height="20" rx="2" fill="#16252a"/><circle class="rackled" cx="${x + 54}" cy="${192 + r * 30}" r="2.5" style="animation-delay:${((k * 9 + r) * 0.37) % 2}s"/>`;
    }
    s += T(500, 476, 'Comms racks · servers run on the UPS, so their heat never stops', 'small', 'middle');
    s += pipe('M220 300H320', 'cf', 'airA') + pipe('M780 300H680', 'cf', 'airB') + pipe('M500 160V128', 'dr', 'hot');
    const unit = (x, id, i, fk, lk, uk) => `<g data-eq="${id}"><rect class="hit" x="${x - 4}" y="146" width="168" height="308"/><rect class="box" x="${x}" y="150" width="160" height="300" rx="6"/>${T(x + 12, 174, id, 'ttl')}${led(x + 140, 168, lk)}
      ${T(x + 12, 196, 'Close-control unit', 'small')}${V(x + 12, 432, uk, 'small')}</g>${fan(x + 80, 300, 44, id, fk, i ? 'evaporator fan' : 'evaporator fan')}`;
    s += unit(60, 'AC-1', 0, 'fa', 'la', 'ua') + unit(780, 'AC-2', 1, 'fb', 'lb', 'ub');
    s += `<g data-eq="COMMS"><rect class="hit" x="396" y="16" width="208" height="92"/><text class="val big" x="500" y="58" text-anchor="middle" data-t="t" data-c="tcls">--</text>${V(500, 80, 'sp', 'small', 'middle')}${V(500, 98, 'meas', 'small', 'middle')}</g>`;
    s += sensor(280, 140, 'TT-COMMS', 'tm', 'sensor', false);
    Gt.tm = () => f1(C.Tmeas) + ' °C';
    s += `<g data-eq="COMMS">${led(60, 540, 'hts')}${V(76, 545, 'htsT', 'small')}</g>`;
    s += `<g data-eq="LV">${led(60, 570, 'pw')}${V(76, 575, 'pwT', 'small')}</g>`;
    s += `<g transform="translate(600 528)">${T(0, 16, 'UPS', 'lbl w')}${V(44, 16, 'it', 'small')}${T(0, 36, 'Supply now:', 'small')}${V(80, 36, 'ups', 'small')}</g>`;
    return {
      key: 'comms', title: 'Comms room', level: 'Basement 1 · critical cooling', w: 1000, h: 600, svg: svgWrap(1000, 600, s), G: Gt,
      equips: () => ['COMMS', 'AC-1', 'AC-2', 'TT-COMMS'],
      trends: [[{ key: 'comms.t' }], [{ key: 'comms.q' }]],
      side: () => kv([
        ['Room', f1(C.T) + ' °C', C.T > 27 ? 'bad' : ''],
        ['Setpoint', `<span class="stepper sm"><button data-act="crsp:-0.5" aria-label="Lower setpoint">−</button><b>${f1(C.o('SP', C.sp))} °C</b><button data-act="crsp:0.5" aria-label="Raise setpoint">+</button></span>`],
        ['Duty unit', C.duty ? 'AC-2' : 'AC-1'],
        ['AC-1', unitT(C.a, 0), C.fail[0] ? 'bad' : ''],
        ['AC-2', unitT(C.b, 1), C.fail[1] ? 'bad' : ''],
        ['Cooling power', f1(C.a.kwe + C.b.kwe) + ' kW electrical'],
      ]) + `<div class="acts">${act('eq:COMMS', 'Cooling control')}</div><p class="note">Duty/standby: if the duty unit fails, the standby takes over after 5 minutes. Compressors wait 3 minutes between starts, so a power cut means a few warm minutes. At 27 °C a separate thermostat runs both. Servers are happy up to about 27 °C at their inlets: every degree warmer you run the room saves about 3 % of the cooling power.</p>`,
    };
  }

  /* ---------- Small rooms ---------- */
  function bins(B) {
    const Bn = B.bins;
    const Gt = {
      fr: () => (Bn.fan.run ? (Bn.fan.proven ? 'run' : 'fault') : ''), af: () => (Bn.fan.proven ? 'on' : Bn.failed ? 'red' : ''),
      door: () => (Bn.door ? 'Door OPEN' : 'Door shut'), dl: () => (Bn.door ? 'amber' : ''), runOn: () => 'run-on ' + f0(Bn.runOn / 60) + ' min',
      air: () => (Bn.fan.proven ? 'on' : ''), smell: () => (Bn.odour > 0.6 ? 'It smells in here' : Bn.odour > 0.3 ? 'A bit whiffy' : 'Fresh enough'),
    };
    let s = `<rect x="40" y="110" width="920" height="380" rx="8" fill="#0a1316" stroke="#22363c"/>`;
    [200, 330, 460, 590].forEach((x) => { s += `<path d="M${x - 50} 300h100l-8 170h-84z" fill="#1d3329" stroke="#3f6b52" stroke-width="2"/><rect x="${x - 56}" y="286" width="112" height="16" rx="3" fill="#2a4a38"/>`; });
    s += pipe('M700 230H900V90', 'dr', 'air') + fan(760, 230, 40, 'EF-BIN', 'fr', 'EF-BIN extract fan') + T(900, 80, 'To outside', 'small', 'end');
    s += `<g data-eq="BINS">${led(850, 300, 'af')}${T(866, 305, 'air flow switch', 'small')}${V(866, 330, 'runOn', 'small')}</g>`;
    s += `<g data-eq="BIN-DOOR"><rect class="hit" x="44" y="180" width="60" height="200"/><rect x="48" y="190" width="40" height="190" fill="#16252a" stroke="#5f8188" stroke-width="2"/>${led(68, 172, 'dl')}${V(110, 200, 'door', 'small')}</g>`;
    s += `<g transform="translate(110 540)">${V(0, 0, 'smell', 'lbl w')}</g>`;
    return {
      key: 'bins', title: 'Bin store', level: 'Basement 2 · extract', w: 1000, h: 580, svg: svgWrap(1000, 580, s), G: Gt,
      equips: () => ['BINS', 'EF-BIN', 'BIN-DOOR'], trends: [],
      side: () => kv([['Fan', Bn.fan.run ? (Bn.fan.proven ? 'running' : 'NO AIR FLOW') : 'off', Bn.failed ? 'bad' : ''], ['Door', Bn.door ? 'open' : 'shut'], ['Run-on left', f0(Bn.runOn / 60) + ' min']]) + `<div class="acts">${act('eq:BINS', 'Extract control')}</div><p class="note">The door switch starts the fan; it runs on for 15 minutes after the door shuts, and for 10 minutes every hour anyway. An air flow switch proves it is really moving air: a fan with a snapped belt still “runs”.</p>`,
    };
  }
  function dry(B) {
    const D = B.dry;
    const Gt = { t: () => f1(D.T) + ' °C', h1: () => (D.kw > 0 ? 'run' : ''), hk: () => (D.kw > 0 ? 'Heaters ON · 6 kW' : 'Heaters off'), sch: () => (D.inHours ? 'In schedule' : 'Out of schedule'), glow: () => (D.kw > 0 ? 0.9 : 0) };
    let s = `<rect x="40" y="110" width="920" height="380" rx="8" fill="#0a1316" stroke="#22363c"/><path d="M120 170H880" stroke="#5f8188" stroke-width="3"/>`;
    [170, 260, 350, 440, 530, 620, 710, 800].forEach((x, i) => { s += `<path d="M${x} 170v20M${x - 22} 190h44l-6 ${70 + (i % 3) * 18}h-32z" fill="${['#2d4f6b', '#4a3b5e', '#3b5e46'][i % 3]}" stroke="#16252a"/>`; });
    s += `<g data-eq="DRY">${[300, 620].map((x) => `<rect x="${x}" y="400" width="120" height="50" rx="6" fill="#1a1412" stroke="#6b4a3a" stroke-width="2"/><rect x="${x + 6}" y="406" width="108" height="38" rx="4" fill="#ff6a3c" data-op="glow" opacity="0"/>`).join('')}<rect class="hit" x="290" y="390" width="460" height="70"/></g>`;
    s += `<g data-eq="DRY"><text class="val big" x="500" y="80" text-anchor="middle" data-t="t">--</text>${V(500, 102, 'hk', 'small', 'middle')}${V(500, 530, 'sch', 'small', 'middle')}</g>`;
    return {
      key: 'dry', title: 'Cycle store · drying room', level: 'Basement 1 · drying room', w: 1000, h: 560, svg: svgWrap(1000, 560, s), G: Gt,
      equips: () => ['DRY'], trends: [[{ key: 'dry.t' }]],
      side: () => kv([['Room', f1(D.T) + ' °C'], ['Heaters', D.kw > 0 ? 'ON' : 'off'], ['Schedule', 'weekdays 06:00–09:30, 16:00–19:30']]) + `<div class="acts">${act('eq:DRY', 'Drying room heating')}</div><p class="note">Six kilowatts of heaters to dry cyclists’ kit, only when they need it: before work and after. Left on all night, they would burn about 50 kWh for nobody.</p>`,
    };
  }
  function change(B) {
    const C = B.chg;
    const Gt = {
      rh: () => f0(C.rh) + ' % RH', fr: () => (C.ahuFan.run ? (C.ahuFan.proven ? 'run' : 'fault') : ''), spd: () => (C.fanSpd ? 'fans ' + C.fanSpd + ' %' + (C.fanSpd > 50 ? ' (boost)' : '') : 'AHU off'),
      sat: () => 'supply ' + f1(C.Tsa) + ' °C', steam: () => (C.showers ? 0.8 : 0), pipe: () => f1(C.Tpm) + ' °C', pipeC: () => (C.frozen ? 'bad' : C.Tp < 2 ? '' : 'ok'),
      th: () => (C.thOn ? 'Trace heating ON (cold outside)' : 'Trace heating off'), oat: () => 'outside ' + f1(B.oat) + ' °C',
    };
    C.th.forEach((c, k) => { Gt['th' + k] = () => (c.healthy ? 'on' : C.thOn ? 'red' : ''); });
    let s = `<rect x="40" y="110" width="560" height="300" rx="8" fill="#0a1316" stroke="#22363c"/>`;
    [120, 230, 340, 450].forEach((x) => { s += `<path d="M${x} 130v24h18M${x + 10} 156h22l-4 6h-14z" stroke="#8aa4a9" stroke-width="2" fill="#8aa4a9"/><path d="M${x + 14} 166v40M${x + 20} 166v48M${x + 26} 166v36" stroke="#3aa6c9" stroke-dasharray="3 5" data-op="steam" opacity="0"/>`; });
    s += `<g data-eq="CHG"><text class="val big" x="320" y="300" text-anchor="middle" data-t="rh">--</text>${T(320, 322, 'humidity', 'small', 'middle')}</g>`;
    s += `<rect x="640" y="110" width="320" height="300" rx="8" fill="#0a1316" stroke="#22363c"/>${T(656, 134, 'AHU-02', 'lbl w')}` + fan(800, 230, 46, 'AHU-02', 'fr', 'supply and extract') + `<g data-eq="CHG">${V(656, 360, 'spd', 'small')}${V(656, 380, 'sat', 'small')}</g>`;
    // Trace heated pipework along the cold ramp wall.
    s += `<rect x="40" y="440" width="920" height="150" rx="8" fill="#070d10" stroke="#22363c"/>${T(56, 464, 'Ramp wall void: water pipes with trace heating', 'lbl w')}${V(56, 484, 'oat', 'small')}`;
    s += pipe('M60 540H940', 'cw', '');
    C.th.forEach((c, k) => { const x = 100 + k * 290; s += `<g data-eq="TH-${k + 1}"><rect class="hit" x="${x - 10}" y="500" width="250" height="70"/><path d="M${x} 530q20-14 40 0t40 0t40 0t40 0t40 0" fill="none" stroke="#ff8a5c" stroke-width="2" opacity=".7"/>${led(x + 220, 512, 'th' + k)}${T(x, 516, 'Circuit ' + (k + 1), 'small')}</g>`; });
    s += `<g data-eq="TT-PIPE">${T(700, 470, 'pipe', 'small')}<text class="val" x="740" y="470" data-t="pipe" data-c="pipeC">--</text></g><g data-eq="CHG">${V(56, 582, 'th', 'small')}</g>`;
    return {
      key: 'change', title: 'Changing rooms', level: 'Basement 1 · AHU and trace heating', w: 1000, h: 610, svg: svgWrap(1000, 610, s), G: Gt,
      equips: () => ['CHG', 'AHU-02', 'TH-1', 'TH-2', 'TH-3', 'TT-PIPE'], trends: [[{ key: 'chg.rh' }], [{ key: 'chg.tp' }]],
      side: () => kv([['Humidity', f0(C.rh) + ' %'], ['AHU', C.fanSpd ? C.fanSpd + ' %' : 'off'], ['Trace heating', C.thOn ? 'on' : 'off'], ['Pipe', f1(C.Tp) + ' °C' + (C.frozen ? ' FROZEN' : ''), C.Tp < 2 ? 'bad' : '']]) + `<div class="acts">${act('eq:CHG', 'Changing rooms control')}</div><p class="note">When the showers steam the place up, a humidistat boosts the extract. Pipes in the cold ramp wall have trace heating: an ambient stat turns it on below 3 °C, and each circuit reports “healthy”. Lose a circuit in a cold snap and its pipe freezes.</p>`,
    };
  }

  /* ---------- Lifts ---------- */
  function lifts(B) {
    const Lf = B.lifts;
    const Gt = {};
    const lvY = (i) => 540 - i * 42;
    let s = '';
    OS.LEVEL_NAMES.forEach((n, i) => { s += `<path d="M90 ${lvY(i) + 18}H960" stroke="#16252a"/>${T(70, lvY(i) + 6, n, 'small', 'end')}`; });
    Lf.cars.forEach((c, k) => {
      const x = 130 + k * 140;
      Gt['car' + k] = () => `translate(${x} ${lvY(c.pos)})`;
      Gt['carC' + k] = () => (c.state === 'IN SERVICE' ? '#ffd46b' : c.state === 'FIRE RECALL' ? '#ff5a50' : '#4a5559');
      Gt['carT' + k] = () => c.state;
      s += `<rect x="${x - 26}" y="30" width="52" height="536" fill="#0a1215" stroke="#22363c"/>${T(x, 22, c.id + (c.ess ? ' · ess' : ''), 'lbl w', 'middle')}`;
      s += `<g data-tr="car${k}"><rect x="-22" y="-18" width="44" height="36" rx="3" data-fill="carC${k}" fill="#ffd46b"/></g>`;
      s += V(x, 586, 'carT' + k, 'small', 'middle');
    });
    return {
      key: 'lifts', title: 'Lift motor room', level: 'Roof · lift monitoring', w: 1000, h: 600, svg: svgWrap(1000, 600, s), G: Gt,
      equips: () => ['LIFTS'], trends: [],
      side: () => kv(Lf.cars.map((c) => [c.id, c.state, c.state === 'IN SERVICE' ? '' : 'bad'])) + `<div class="acts">${act('eq:LIFTS', 'Lift monitoring panel')}</div><p class="note">The BMS only watches the lifts. On a fire alarm they all return to ground and park with their doors open.</p>`,
    };
  }

  /* ---------- Fire panel (HTML) ---------- */
  function fire(B) {
    const Fi = B.fire;
    const zones = ['B3', 'B2', 'B1', 'G', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8', 'RF'];
    // Cause & effect: each row is Done, In progress, NOT DONE, or not needed for this zone.
    const ce = () => {
      const a = Fi.active;
      const since = a ? B.sim.t - Fi.t : 0;
      const row = (txt, state, note = '') => {
        const map = { idle: ['idle', 'Standing by'], na: ['idle', 'Not required'], ok: ['ok', 'Done'], wip: ['idle', 'In progress'], no: ['no', 'NOT DONE'] };
        const [cls, label] = map[a ? state : 'idle'];
        return `<tr><td>${txt}</td><td class="${cls}">${label}</td><td class="legend-note">${note}</td></tr>`;
      };
      const st = (done, grace = 60) => (done ? 'ok' : since < grace ? 'wip' : 'no');
      // FCUs the fire stop cannot reach: their floor controller is cut off, or they cannot hear it.
      const lost = B.zones.filter((z) => !(z.f.peer && B.net.localOK(z.id) && B.net.osPowered('OS-04')));
      const offline = [...new Set(lost.map((z) => 'L' + z.f.n))];
      const fcuOff = B.zones.every((z) => z.fanAct === 0);
      const liftsHome = B.lifts.cars.every((c) => c.fault || c.state === 'NO POWER' || (c.state === 'FIRE RECALL' && Math.abs(c.pos - 3) < 0.05));
      return `<table class="ce"><tbody>
        ${row('AHU-01 stops and its dampers close', st(B.ahu.sf < 1 && B.ahu.dmp < 0.05, 45), 'hard-wired relay')}
        ${row('Floor fire dampers close', st(B.floors.every((f) => !f.fireDamper || f.damper < 0.15), 40), 'fire panel')}
        ${row('FCU fans stop', st(fcuOff, 20), offline.length ? `BMS broadcast — cannot reach ${lost.length} FCUs on ${offline.join(', ')}` : 'BMS broadcast')}
        ${row('Lifts return to ground', st(liftsHome, 60), 'lift controllers')}
        ${row('Plant room gas valve closes', Fi.zone === 'B3' ? st(!Fi.gasOK, 5) : 'na', 'plant room fires only')}
        ${row('Café kitchen gas closes', B.kit.gas ? st(false, 5) : 'ok', 'kitchen interlock panel')}
        ${row('Everyone leaves the building', B.evac > 0.97 ? 'ok' : 'wip', f0(B.evac * 100) + ' % out')}
      </tbody></table>`;
    };
    const kit = () => {
      const K = B.kit, lamp = (on, cls, label, eq) => `<button class="klamp ${on ? cls : ''}" data-eq="${eq}"><i></i>${label}</button>`;
      return `<div class="kpanel">${lamp(K.ef.proven || K.ef.faults.psStuck, 'g', 'Extract proved', 'KEF')}${lamp(K.sf.proven, 'g', 'Supply proved', 'KSF')}${lamp(K.gas, 'g', 'Gas on', 'KGV')}${lamp(!!K.trip, 'r', 'Tripped', 'KIT')}${lamp(K.co2 > 2800, 'a', 'CO₂ ' + f0(K.co2), 'KIT')}</div>
        <p class="legend-note">${K.gas ? 'Gas on.' : K.proving > 0 ? 'Proving the pipework… ' + f0(K.proving) + ' s' : K.trip ? 'Tripped: ' + K.trip + '.' : 'Gas off.'}</p>
        <div class="acts">${K.gas ? '' : act('kit-reset', 'Press the gas reset button', K.trip ? 'warn' : '')}${act('eq:KIT', 'Interlock panel')}</div>`;
    };
    return {
      key: 'fire', title: 'Reception', level: 'Ground · fire panel and café', html: true,
      render: () => `<div class="html-view">
        <h3 class="sec">Fire alarm panel</h3>
        <div class="firepanel">${zones.map((z) => `<div class="fz ${Fi.active && Fi.zone === z ? 'on' : ''}"><i></i>${z}</div>`).join('')}</div>
        <div class="acts">
          ${Fi.active ? (Fi.silenced ? '' : act('fire-silence', 'Silence sounders', 'warn')) + act('fire-reset', 'Reset panel', 'danger') : `<label class="row-ctl"><span>Test: break a glass on</span><select id="fire-zone">${zones.map((z) => `<option ${z === 'L2' ? 'selected' : ''}>${z}</option>`).join('')}</select>${act('fire-test', 'Activate', 'danger')}</label>`}
        </div>
        <h3 class="sec">Cause &amp; effect</h3>
        <div id="ce-live">${ce()}</div>
        <p class="note">The fire panel tells the building what to do. The BMS input is fail-safe: the contact opens on fire, so a broken wire also looks like a fire.</p>
        <h3 class="sec">Café kitchen · gas interlock</h3>
        <div id="kit-live">${kit()}</div>
        <p class="note">Gas only flows with the canopy extract and the supply fan both proved by their pressure switches. Any trip — a fan, the red knock-off button, high CO₂, a fire alarm — shuts the gas and stays shut until someone presses reset. Before it opens, the panel checks the pipework holds pressure: an appliance tap left on fails that test.</p>
      </div>`,
      live: () => ({ '#ce-live': ce(), '#kit-live': kit() }),
      equips: () => ['FIRE', 'GSV-01', 'KIT', 'KEF', 'KSF', 'KGV', ...B.floors.map((f) => 'FD-' + f.n)], trends: [],
      side: () => kv([
        ['Panel', Fi.active ? 'FIRE — zone ' + Fi.zone : 'Normal', Fi.active ? 'bad' : 'good'],
        ['Sounders', Fi.active ? (Fi.silenced ? 'Silenced' : 'SOUNDING') : 'Off'],
        ['Evacuation', B.evac > 0.05 ? f0(B.evac * 100) + ' % out' : 'Building normal'],
        ['Plant room gas', B.gasOK ? 'Open' : 'CLOSED', B.gasOK ? '' : 'bad'],
        ['Café kitchen gas', B.kit.gas ? 'On' : B.kit.trip ? 'TRIPPED' : 'Off', B.kit.trip ? 'bad' : ''],
      ]) + `<p class="note">After a reset, check that everything really came back: AHU, floor dampers, the plant room gas valve if the fire was in the plant room, and the café gas, which always needs its own reset.</p>`,
    };
  }

  /* ---------- Head end (HTML) ---------- */
  function head(B, ui) {
    const tab = ui.headTab || 'alarms';
    const hm = (h) => OS.pad2(Math.floor(h)) + ':' + OS.pad2(Math.round((h % 1) * 60));
    const sw = (on, a, label) => `<button class="switch ${on ? 'on' : ''}" data-act="${a}" aria-label="${label}" aria-pressed="${on ? 'true' : 'false'}"></button>`;
    const step = (a, val, label) => `<span class="stepper"><button data-act="${a}:-0.5" aria-label="Lower ${label}">−</button><b>${val}</b><button data-act="${a}:0.5" aria-label="Raise ${label}">+</button></span>`;
    const alarmsHtml = () => {
      const list = B.sim.alarms.list.slice(0, 80);
      if (!list.length) return '<p class="note">No alarms. The building is healthy.</p>';
      return `<ul class="alist">${list.map((a) => `<li class="${a.active ? '' : 'cleared'} ${a.ack ? '' : 'unack'}"><span class="tm">${OS.hhmm(a.t)}</span><i class="pr pr${a.pri}"></i><span class="tx">${a.text}${a.active ? '' : ' · cleared ' + OS.hhmm(a.tClear)}</span>${a.loc ? `<button class="go" data-act="go:${a.loc}">Go</button>` : '<span></span>'}</li>`).join('')}</ul>`;
    };
    const energyHtml = () => {
      const st = B.sim.stats, E = B.effStats, A = B.ahu;
      const cost = st.elecCost + st.gasKwh * 0.07, co2 = st.kwh * 0.207 + st.gasKwh * 0.183, tar = B.tariff;
      const max = Math.max(10, ...B.floors.map((f) => f.kw));
      const watch = B.energyWatch();
      return `<div class="grid2">
        <div class="tile"><small>Electricity now</small><b>${f0(B.lv.kw)} kW</b><span>${f0(st.kwh)} kWh since you arrived</span></div>
        <div class="tile"><small>Gas now</small><b>${f0(B.gasKw)} kW</b><span>${f0(st.gasKwh)} kWh since you arrived${B.gasKw > 1 ? ' · boilers ' + f0(B.boilerEta * 100) + ' %' : ''}</span></div>
        <div class="tile"><small>Cost since you arrived</small><b>£${f0(cost)}</b><span>${f0(co2)} kg CO₂ · electricity now ${f0(tar.p * 100)}p/kWh (${tar.band}), gas 7p</span></div>
        <div class="tile"><small>Peak demand today</small><b${B.peak.kw > B.eff.kwLimit ? ' class="bad"' : ''}>${f0(B.peak.kw)} kW</b><span>${B.peak.kw ? 'half hour from ' + OS.hhmm(B.peak.at) : 'no full half hour yet'} · red band peak ${B.peak.redKw ? f0(B.peak.redKw) + ' kW' : '—'} (limit ${f0(B.eff.kwLimit)})${B.shed.stage ? ' · <b class="warn">shedding</b>' : ''}</span></div>
        <div class="tile"><small>Heat meter</small><b>${f0(B.lthw.hm.kw)} kW</b><span>${f0(B.lthw.hm.today)} kWh today</span></div>
        <div class="tile"><small>Cooling meter</small><b>${f0(B.chw.hm.kw)} kW</b><span>${f0(B.chw.hm.today)} kWh today</span></div>
        <div class="tile"><small>Water</small><b>${f1(B.water.bmsFlow)} L/min</b><span>${f1(B.water.bmsToday / 1000)} m³ today</span></div>
      </div>
      <h3 class="sec">Energy watch</h3>
      ${watch.length ? `<ul class="alist watch">${watch.map((x) => `<li><span class="tm">${x.pri === 1 ? 'LOOK' : 'NOTE'}</span><i class="pr pr${x.pri}"></i><span class="tx">${x.text}</span>${x.loc ? `<button class="go" data-act="go:${x.loc}">Go</button>` : '<span></span>'}</li>`).join('')}</ul>` : '<p class="note">Nothing to question right now. The strategies are doing their jobs.</p>'}
      <h3 class="sec">What the strategies saved since you arrived</h3>
      <div class="bars sav">
        <div class="bar"><span>Heat recovery</span><i style="width:${Math.min(100, E.hrKwh / 15)}%"></i><em>${f0(E.hrKwh)} kWh</em></div>
        <div class="bar"><span>Night cooling</span><i style="width:${Math.min(100, E.purgeKwh / 5)}%"></i><em>${f0(E.purgeKwh)} kWh</em></div>
        <div class="bar"><span>CO₂ fresh air</span><i style="width:${Math.min(100, E.dcvKwh * 2)}%"></i><em>${f0(E.dcvKwh)} kWh</em></div>
        <div class="bar"><span>Condensing</span><i style="width:${Math.min(100, E.condKwh / 5)}%"></i><em>${f0(E.condKwh)} kWh gas</em></div>
        <div class="bar"><span>Chiller lockout</span><i style="width:${Math.min(100, E.chLockKwh * 2)}%"></i><em>${f0(E.chLockKwh)} kWh</em></div>
        <div class="bar warnbar"><span>FCUs fighting</span><i style="width:${Math.min(100, E.fightKwh * 4)}%"></i><em>${f1(E.fightKwh)} kWh lost</em></div>
      </div>
      <p class="legend-note">Heat recovery: heat the wheel gave the fresh air for free (now ${f0(Math.max(0, A.Qhr))} kW). Night cooling: heat flushed out of the offices with night air. CO₂ fresh air: fan energy saved against running the AHU at full air all day. Condensing: gas saved by keeping the boiler return cool enough to condense (now ${f0(B.boilerEta * 100)} % efficient). Chiller lockout: chiller and pump power not used while a lone warm zone was asking.</p>
      <h3 class="sec">Floor sub-meters</h3><div class="bars">${B.floors.slice().reverse().map((f) => !B.net.commsOK(f.node) ? `<div class="bar"><span>Level ${f.n}</span><i style="width:0"></i><em class="bad">no comms</em></div>` : `<div class="bar"><span>Level ${f.n}</span><i style="width:${OS.clamp((100 * f.emSeen.kw) / max, 0, 100) || 0}%"></i><em${!f.emReplies || f.emSwapped ? ' class="bad"' : ''}>${Math.abs(f.emSeen.kw) > 1e5 || (f.emSeen.kw !== 0 && Math.abs(f.emSeen.kw) < 0.01) ? f.emSeen.kw.toExponential(2) : f1(f.emSeen.kw)} kW${f.emReplies ? '' : ' (frozen)'}</em></div>`).join('')}</div>`;
    };
    const effHtml = () => {
      const E = B.eff, P = B.purge, A = B.ahu;
      const why = (k, ok, label) => `<span class="cond ${ok ? 'ok' : ''}">${ok ? '✓' : '✗'} ${label}</span>`;
      const c = P.cond || {};
      const row = (title, note, ctl, cls = '') => `<div class="row ${cls}"><span><b>${title}</b><br><span class="legend-note">${note}</span></span>${ctl}</div>`;
      return `<p class="note">Most of the money in a building goes on heating, cooling and fans. These strategies cut it without making anyone uncomfortable. Switch one off, speed up time and watch what it costs.</p><div class="sched">
        ${row('Optimum start', 'Works out how long each floor needs to warm up (or cool down) and starts it just early enough. It learns each floor’s rate every morning.', sw(B.sched.opt, 'opt', 'Optimum start'))}
        <div class="opttable">${B.floors.filter((f) => !f.vacant).map((f) => `<div><b>L${f.n}</b><span>${f.optStart ? (f.optMode === 'cool' ? 'pre-cooling' : 'warming up') : f.optNeed > 0.05 ? 'needs ' + OS.dur(f.optNeed * 3600) : '—'}</span><span>${f1(f.rateH)} K/h</span></div>`).join('')}</div>
        ${row('Optimum stop', 'In the last half hour, lets a comfortable floor drift to closing time instead of heating or cooling it.', sw(E.optStop, 'eff:optStop', 'Optimum stop'))}
        ${row('Standby when empty', 'A zone nobody has been in for 20 minutes widens its band to ±2 K, and its fan stops in the deadband.', sw(E.standby, 'eff:standby', 'Standby when empty'))}
        ${row('Night setback (heating)', 'Overnight and at weekends, heat only if the offices fall below this.', step('setb', f1(E.setback) + ' °C', 'setback'))}
        ${row('Night setup (cooling)', 'Overnight, cool only if the offices rise above this.', step('setu', f1(E.setup) + ' °C', 'setup'))}
        ${row('Heat recovery wheel', `Takes heat from the air leaving the building and gives it to the fresh air coming in. Now: ${f0(A.wheel)} %, ${f0(A.Qhr)} kW.`, sw(E.heatRecovery, 'eff:heatRecovery', 'Heat recovery'))}
        ${row('CO₂-controlled fresh air', `Floor dampers open as CO₂ rises, and the AHU static pressure setpoint is trimmed down to match. Now: ${f0(A.dspSpNow)} Pa.`, sw(E.dcv, 'eff:dcv', 'CO₂ control'))}
        ${row('Supply air reset', `Cooler supply air when most FCUs are cooling, warmer when most are heating. Now: ${f1(A.satSpNow)} °C.`, sw(E.satReset, 'eff:satReset', 'Supply air reset'))}
        ${row('Weather compensation', `The colder it is outside, the hotter the heating water: 75 °C at −3 °C, 40 °C at 18 °C. Cooler water means a cooler return, so the condensing boilers condense. Now: ${f0(B.lthw.sp)} °C flow, ${f0(B.lthw.Tr)} °C return, ${f0(B.boilerEta * 100)} % efficient.`, sw(E.wcomp, 'eff:wcomp', 'Weather compensation'))}
        ${row('Chiller lockout', `Below this outside temperature the chillers stay off unless 8 or more FCUs need cooling: the fresh air cools for free. Above it, two FCUs must ask before a chiller starts. Now: ${B.coolCalls} FCU${B.coolCalls === 1 ? '' : 's'} asking.`, `<span class="ctl2">${sw(E.chLock, 'eff:chLock', 'Chiller lockout')}${step('chlt', f0(E.chLockT) + ' °C', 'lockout temperature')}</span>`, 'two')}
        ${row('Demand limiting', `In the 16:00–19:00 red band, when electricity costs most and the peak half hour is charged for, keep the building under a kW limit. Over it for 2 minutes: hold the lag chiller off, then let the FCUs drift 1 K warmer before they cool. If the offices get too warm, it gives the load back. Now: ${f0(B.kw1 || B.kw)} kW${B.shed.stage ? `, <b class="warn">shedding stage ${B.shed.stage}</b>` : B.shed.tooWarm && B.tariff.band === 'red band' ? ', not shedding: offices too warm' : ''}.`, `<span class="ctl2">${sw(E.demandLimit, 'eff:demandLimit', 'Demand limiting')}<span class="stepper"><button data-act="kwl:-10" aria-label="Lower the kW limit">−</button><b>${f0(E.kwLimit)} kW</b><button data-act="kwl:10" aria-label="Raise the kW limit">+</button></span></span>`, 'two')}
        ${row('Night cooling', `After a hot day, flush the building with cool night air (AHU plus motorised vents) so tomorrow starts cooler. ${P.active ? '<b class="ok">Running now.</b>' : ''}`, sw(E.purge, 'eff:purge', 'Night cooling'))}
        <div class="conds">${why('enabled', c.enabled, 'switched on')}${why('night', c.night, 'between 22:00 and opening')}${why('hotDay', c.hotDay, 'hot day (over 23 °C)')}${why('warm', c.warm, 'offices warm')}${why('cooler', c.cooler, 'outside 3 K cooler')}${why('notCold', c.notCold, 'outside above 12 °C')}${why('empty', c.empty, 'building empty')}</div>
      </div>`;
    };
    const schedHtml = () => {
      const days = (k) => `<span class="days">${OS.DAYS.map((d, i) => `<button class="${B.sched[k].days[i] ? 'on' : ''}" data-act="day:${k}:${i}" aria-label="${OS.DAYS_LONG[i]}">${d[0]}</button>`).join('')}</span>`;
      const st = (k, l) => `<div class="row sch"><span><b>${l}</b><br>${days(k)}</span>
        <span class="stepper"><button data-act="sch:${k}:on:-0.5" aria-label="Earlier start">−</button><b>${hm(B.sched[k].on)}</b><button data-act="sch:${k}:on:0.5" aria-label="Later start">+</button></span>
        <span class="stepper"><button data-act="sch:${k}:off:-0.5" aria-label="Earlier stop">−</button><b>${hm(B.sched[k].off)}</b><button data-act="sch:${k}:off:0.5" aria-label="Later stop">+</button></span></div>`;
      const d0 = B.today - B.sim.day; // this week's Monday
      const hol = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => {
        const d = d0 + i, wd = OS.DAYS[((d % 7) + 7) % 7];
        return `<button class="${B.isHoliday(d) ? 'on' : ''} ${d === B.today ? 'today' : ''}" data-act="hol:${d}">${i >= 7 ? 'next ' : ''}${wd}</button>`;
      }).join('');
      const floors = B.floors.filter((f) => !f.vacant).map((f) => {
        const t = f.sched || B.sched.fcu;
        return `<div class="row fl"><span><b>Level ${f.n}</b> <span class="legend-note">${f.tenant}${f.sched ? ' · own hours' : ''}</span></span>
          <span class="stepper sm"><button data-act="fsch:${f.n}:on:-0.5" aria-label="Earlier start">−</button><b>${hm(t.on)}</b><button data-act="fsch:${f.n}:on:0.5" aria-label="Later start">+</button></span>
          <span class="stepper sm"><button data-act="fsch:${f.n}:off:-0.5" aria-label="Earlier stop">−</button><b>${hm(t.off)}</b><button data-act="fsch:${f.n}:off:0.5" aria-label="Later stop">+</button></span>
          ${f.sched ? `<button class="btn small" data-act="fsch:${f.n}:reset">Use building hours</button>` : ''}</div>`;
      }).join('');
      return `<div class="sched">${st('ahu', 'AHU-01 time schedule')}${st('fcu', 'FCU occupied time (building)')}${st('lights', 'Lighting time schedule')}
        <h3 class="sec">Holidays</h3><p class="legend-note">A holiday keeps the whole building in setback all day, whatever the schedules say.</p><div class="days hol">${hol}</div>
        <h3 class="sec">Tenant hours</h3><p class="legend-note">Each floor follows the building FCU time unless the tenant has their own hours.</p>${floors}
        <h3 class="sec">Other settings</h3>
        <div class="row"><span><b>FCU setpoint</b><br><span class="legend-note">Whole building</span></span><span></span>${step('fsp', f1(B.fcuSp) + ' °C', 'setpoint')}</div>
        <div class="row"><span><b>Leak auto-isolate</b><br><span class="legend-note">Close a floor's water valve on a leak alarm</span></span><span></span>${sw(B.autoIsolate, 'iso', 'Leak auto-isolate')}</div></div>`;
    };
    const ovrHtml = () => {
      const list = B.overrides(), hand = B.handList();
      const fmt = (v) => (v === true ? 'ON' : v === false ? 'OFF' : typeof v === 'number' ? f1(v) : String(v));
      let h = list.length
        ? `<p class="note">Points forced from the head end. They stay like this until someone releases them.</p><ul class="alist">${list.map((o) => `<li><span class="tm">${o.tag}</span><i class="pr pr2"></i><span class="tx">${o.name} — held at <b>${fmt(o.v)}</b></span><button class="go" data-act="rel:${o.id}|${o.tag}">Release</button></li>`).join('')}</ul>`
        : '<p class="note">Nothing is in override at the BMS.</p>';
      h += `<h3 class="sec">Changed by hand on site (${hand.length})</h3>`;
      h += hand.length
        ? `<p class="legend-note">The BMS cannot see most of these. It only sees what they cause.</p><ul class="alist">${hand.map((o) => `<li><span class="tm">HAND</span><i class="pr pr3"></i><span class="tx">${o.name}: ${o.note}</span><button class="go" data-act="hand:${o.id}|${o.key}">Put back</button></li>`).join('')}</ul><div class="acts"><button class="btn small" data-act="handall">Put everything back</button></div>`
        : '<p class="legend-note">Nothing. Open any piece of kit and use its Hands-on controls to shut a valve, switch off an isolator or unplug a sensor.</p>';
      return h;
    };
    // Every controller and its I/O, as the head end sees them over the network.
    const ctlListHtml = () => {
      const io = B.io, net = B.net;
      if (!io) return '';
      const st = (id) => { const nd = net.node(id); return nd ? nd.status : 'ok'; };
      const chip = (s) => `<i class="cst ${s}">${s === 'ok' ? 'OK' : s === 'flaky' ? 'FLAKY' : 'OFFLINE'}</i>`;
      const touched = (id) => io.changes().filter((c) => c.t.ctl === id).length;
      const ch = io.changes();
      let h = ch.length
        ? `<div class="he-banner"><b>Wiring not as drawn (${ch.length}).</b> ${ch.slice(0, 4).map((c) => esc(c.text)).join(' ')}${ch.length > 4 ? ' …' : ''}</div>`
        : '';
      h += '<h3 class="sec">Outstations</h3><div class="ctlgrid">';
      for (const c of io.list.filter((c) => net.node(c.id).kind === 'os')) {
        const nd = net.node(c.id), n = touched(c.id);
        h += `<button class="ctlcard" data-act="ctl:${c.id}"><b>${c.id}</b>${chip(st(c.id))}<span>${esc(nd.name.split('·')[1] || '')}</span><small>${c.terms.filter((t) => !t.spare).length} points wired${n ? ` · <em>${n} not as drawn</em>` : ''}</small></button>`;
      }
      h += '</div><h3 class="sec">Floor controllers and their FCUs</h3><div class="ctlfloors">';
      for (let f = 8; f >= 1; f--) {
        const id = 'FC-' + f, n = touched(id);
        const fcus = B.floor(f).zones.map((z) => `<button class="fdot ${st(z.id)}${touched(z.id) ? ' warn' : ''}" data-act="ctl:${z.id}" title="${z.id}" aria-label="${z.id}">${z.z}</button>`).join('');
        h += `<div class="ctlrow"><button class="ctlcard sm" data-act="ctl:${id}"><b>${id}</b>${chip(st(id))}${n ? '<em>wiring</em>' : ''}</button><div class="fdots">${fcus}</div></div>`;
      }
      return h + '</div>';
    };
    // A decoded poll: what the head end sent to one device, how it got there, and what came back.
    const devInst = (nd) => nd.kind === 'fcu' ? 10000 + nd.floor * 100 + (nd.trunk.wing === 'S' ? 10 : 0) + nd.idx + 1 : nd.kind === 'fc' ? 2000 + nd.floor : nd.kind === 'os' ? 1000 + +nd.id.slice(3) : nd.kind === 'router' ? 1010 : 1;
    const objOf = (nd) => {
      if (nd.kind === 'fcu') { const z = B.zone(nd.id); return ['analog-input,1', 'room temperature', f1(z.Tmeas) + ' (REAL, °C)']; }
      if (nd.id === 'OS-01') return ['analog-input,1', 'LTHW flow temperature', f1(B.lthw.Tm) + ' (REAL, °C)'];
      if (nd.id === 'OS-02') return ['analog-input,1', 'booster set pressure', f1(B.water.press) + ' (REAL, bar)'];
      if (nd.id === 'OS-03') return ['analog-input,1', 'AHU supply air temperature', f1(B.ahu.satMeas) + ' (REAL, °C)'];
      if (nd.id === 'OS-04') return ['binary-input,1', 'fire alarm input', (B.fire.bmsFire ? 'active' : 'inactive') + ' (ENUMERATED)'];
      return ['device,' + devInst(nd), 'system-status', 'operational (ENUMERATED)'];
    };
    const pktHtml = () => {
      const net = B.net, nd = net.node(ui.pktDev) || net.node('FCU-4-S2');
      const pk = [...net.packets].reverse().find((x) => x.to === nd.id);
      if (!pk) return '<p class="note">Waiting for the head end to poll this device…</p>';
      const [obj, objName, val] = objOf(nd);
      const path = net.short(pk.path).join(' → ');
      const rows = [];
      rows.push(['Poll', `#${pk.n} at ${OS.hhmm(pk.t)} · route ${path}`]);
      if (nd.kind === 'switch') {
        rows.push(['Sent', 'ICMP echo request (ping). A switch does not speak BACnet, so the head end just pings it.']);
      } else {
        rows.push(['BACnet/IP', `UDP port 47808 · BVLC Original-Unicast-NPDU from the head end (device 1)`]);
        if (nd.kind === 'fc' || nd.kind === 'fcu') rows.push(['Router', `RTR-01 passes it onto the riser MS/TP trunk (network 2, 76,800 baud)`]);
        if (nd.kind === 'fcu') rows.push(['MS/TP frame', `FC-${nd.floor} → MAC ${nd.mac} on floor trunk ${nd.trunk.id} (network ${100 + nd.floor * 10 + (nd.trunk.wing === 'S' ? 2 : 1)}) · preamble 55 FF · type 5, Data Expecting Reply · header CRC OK`]);
        else if (nd.kind === 'fc') rows.push(['MS/TP frame', `RTR-01 (MAC 0) → MAC ${nd.mac} · preamble 55 FF · type 5, Data Expecting Reply · header CRC OK`]);
        rows.push(['Request', `Confirmed ReadProperty, invoke ID ${pk.n % 256} · object ${obj} (${objName}) · property present-value`]);
      }
      if (pk.ok) rows.push(['Reply', nd.kind === 'switch' ? 'ICMP echo reply' : `Complex-ACK · present-value = ${val}`, 'good']);
      else if (pk.reach < pk.path.length - 1) rows.push(['Reply', `None. The request never got past ${pk.path[pk.reach]}: the link to ${pk.path[pk.reach + 1]} is down. The head end gives up after 3 tries and counts a miss.`, 'bad']);
      else rows.push(['Reply', net.silent(nd) ? 'None. The frame reached it, but the device never answered: a dead controller, the wrong baud rate, swapped polarity, or its supply switched off.' : 'Lost: the reply was garbled on a noisy line (CRC error). Check terminators, addresses and cable.', 'bad']);
      return `<div class="pkt">${rows.map(([k, v, c]) => `<div class="pktrow ${c || ''}"><span>${k}</span><p>${v}</p></div>`).join('')}</div>`;
    };
    const netSvg = () => {
      // HEAD → switch → outstations; router → floor controllers daisy-chained up the riser.
      const pos = { HEAD: [80, 430], 'SW-01': [200, 430], 'OS-01': [330, 560], 'OS-02': [330, 500], 'OS-03': [330, 60], 'OS-04': [330, 370], 'RTR-01': [430, 470] };
      for (let n = 1; n <= 8; n++) pos['FC-' + n] = [560, 440 - n * 46];
      let s = '';
      const line = (a, b, cls) => { const [x1, y1] = pos[a], [x2, y2] = pos[b]; s += `<path class="${cls}" d="M${x1} ${y1}H${(x1 + x2) / 2}V${y2}H${x2}" fill="none"/>`; };
      line('HEAD', 'SW-01', 'nl'); ['OS-01', 'OS-02', 'OS-03', 'OS-04', 'RTR-01'].forEach((id) => line('SW-01', id, 'nl'));
      s += `<path class="nt" d="M430 470H560V${pos['FC-8'][1]}" fill="none"/>`;
      const col = (st) => (st === 'ok' ? '#48e3c9' : st === 'flaky' ? '#f6b73c' : '#ff5a50');
      for (const nd of B.net.backbone) {
        const [x, y] = pos[nd.id];
        s += `<g data-eq="NET:${nd.id}" style="cursor:pointer"><rect x="${x - 34}" y="${y - 16}" width="${nd.kind === 'fc' ? 190 : 108}" height="32" rx="6" fill="#0b1417" stroke="${col(nd.status)}" stroke-width="2"/><text x="${x - 26}" y="${y + 5}" fill="#fff" font-size="14" font-weight="600">${nd.id}</text></g>`;
        if (nd.kind === 'fc') {
          const F = B.floor(nd.floor);
          F.zones.forEach((z, i) => { s += `<circle data-eq="${z.id}" cx="${x + 30 + i * 12 + (i > 4 ? 8 : 0)}" cy="${y}" r="4.5" fill="${col(B.net.node(z.id).status)}" style="cursor:pointer"/>`; });
        }
      }
      s += `<g id="pkts"></g>`;
      return `<svg class="netsvg sv" viewBox="0 0 760 600">${s}<style>.nl{stroke:rgba(72,227,201,.5);stroke-width:2}.nt{stroke:rgba(246,183,60,.7);stroke-width:2;stroke-dasharray:6 4}</style><text x="600" y="476" class="small">MS/TP trunk up the riser</text><text x="20" y="30" class="small">IP network</text><text x="590" y="${pos['FC-8'][1] - 26}" class="small">FCUs: north · south</text></svg>`;
    };
    const body = () => {
      if (tab === 'alarms') return `<div class="acts">${act('ackall', 'Acknowledge all')}</div><div id="he-live">${alarmsHtml()}</div>`;
      if (tab === 'net') {
        const opts = B.net.nodes.filter((n) => n.id !== 'HEAD').map((n) => `<option value="${n.id}" ${n.id === (ui.pktDev || 'FCU-4-S2') ? 'selected' : ''}>${n.id}</option>`).join('');
        return `<p class="note">The head end polls every device in turn. Each floor controller is also a router to its two FCU trunks: the dots next to it are its ten FCUs. Tap a device to ping it, trace the route to it, or inspect it.</p>${netSvg()}
          <h3 class="sec">Last poll, decoded</h3><p class="legend-note">Pick a device to see what the head end sends it and what comes back. <select data-pkt aria-label="Device to watch">${opts}</select></p><div id="he-pkt">${pktHtml()}</div>`;
      }
      if (tab === 'energy') return `<div id="he-live">${energyHtml()}</div>`;
      if (tab === 'eff') return effHtml();
      if (tab === 'sched') return schedHtml();
      if (tab === 'ovr') return `<div id="he-live">${ovrHtml()}</div>`;
      if (tab === 'io') return `<p class="note">Every controller in the building, with its terminals and what is on them. Tap one to see its I/O: the signal on each terminal and what the BMS makes of it. From here you can only look. To move a core or put a meter on a terminal, go to the controller and open its panel.</p><div id="he-live">${ctlListHtml()}</div>`;
      return '';
    };
    const banner = () => (B.net.headUp ? '' : `<div class="he-banner"><b>No network connection.</b> This PC cannot reach anything: every device shows offline and no new alarms can arrive. The building is still running on its own controllers. <button data-eq="NET:HEAD">Check the cable</button></div>`);
    return {
      key: 'head', title: 'BMS head end', level: 'Ground · security office', html: true,
      render: () => `<div class="html-view"><div class="he-tabs">${[['alarms', 'Alarms'], ['net', 'Network'], ['energy', 'Energy'], ['eff', 'Strategies'], ['sched', 'Schedules'], ['io', 'Controllers'], ['ovr', 'Overrides (' + (B.overrides().length + B.handList().length) + ')']].map(([k, l]) => `<button data-act="htab:${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join('')}</div><div id="he-banner">${banner()}</div>${body()}</div>`,
      live: () => Object.assign({ '#he-banner': banner() }, tab === 'alarms' ? { '#he-live': alarmsHtml() } : tab === 'energy' ? { '#he-live': energyHtml() } : tab === 'ovr' ? { '#he-live': ovrHtml() } : tab === 'io' ? { '#he-live': ctlListHtml() } : tab === 'net' ? { '#he-pkt': pktHtml() } : {}),
      netPos: tab === 'net',
      equips: () => B.net.backbone.map((n) => 'NET:' + n.id), trends: [[{ key: 'kw' }, { key: 'gas' }], [{ key: 'lthw.kw' }, { key: 'chw.kw' }], [{ key: 'ahu.qhr' }, { key: 'ahu.kwe' }], [{ key: 'avgT' }, { key: 'oat' }], [{ key: 'water.flow' }]],
      side: () => kv([
        ['Active alarms', B.sim.alarms.count(), B.sim.alarms.count() ? 'bad' : 'good'],
        ['Unacknowledged', B.sim.alarms.unacked()],
        ['Open tickets', B.sim.tickets.open.length],
        ['Devices offline', B.net.nodes.filter((n) => n.status === 'offline').length],
        ['Points in override', B.overrides().length, B.overrides().length ? 'warnc' : ''],
        ['Changed by hand', B.handList().length, B.handList().length ? 'warnc' : ''],
        ['Energy watch', B.energyWatch().length + ' to look at', B.energyWatch().length ? 'warnc' : 'good'],
        ['Comfort today', B.comfort == null ? '--' : f0(B.comfort) + ' %'],
      ]) + `<p class="note">This is the BMS front end. Everything you see in the building also arrives here as points, alarms and trends.</p>`,
    };
  }

  /* ---------- Training room: the signal bench (HTML + SVG) ---------- */
  // Two drawings of the same rig: landscape for wide screens, portrait for phones.
  const BENCH_TERMS = [
    { id: 'AO1', name: 'AO1', sub: '0–10 V out', short: '0–10 V', key: 'aoV' },
    { id: 'AI1', name: 'AI1', sub: '0–10 V in', short: '0–10 V', key: 'fbV' },
    { id: 'AI2', name: 'AI2', sub: '10k thermistor', short: '10k NTC', key: 'aiT' },
    { id: 'AI3', name: 'AI3', sub: '4–20 mA in', short: '4–20 mA', key: 'mA', pkey: 'mA1' },
    { id: 'DI1', name: 'DI1', sub: 'volt-free in', short: 'volt-free', key: 'dps', led: 'dpsLed' },
    { id: 'DO1', name: 'DO1', sub: 'relay out', short: 'relay', key: 'do1', led: 'do1Led' },
    { id: 'SUP', name: '24 V', sub: 'AC supply in', short: 'AC supply', key: 'sup', pkey: 'sup1' },
  ];
  const BENCH_ROWS = { AO1: 76, AI1: 124, AI2: 180, AI3: 228, DI1: 276, DO1: 336, SUP: 392 };
  const BENCH_COLS = { AO1: 34, AI1: 88, AI2: 142, AI3: 196, DI1: 250, DO1: 304, SUP: 358 };
  const termDot = (x, y) => `<circle cx="${x}" cy="${y}" r="6" fill="#c9b13a" stroke="#6b5a14" stroke-width="2"/>`;
  const wireLine = (d, col, key) => `<path d="${d}" stroke="${col}" stroke-width="3" fill="none"/>${key ? `<path class="sig" d="${d}" data-c="${key}"/>` : ''}`;
  const coilSvg = (x, y, w, h) => {
    let z = `M${x + w / 2} ${y + 4}`;
    for (let yy = y + 4; yy < y + h - 10; yy += 10) z += `l${w / 3} 5l${-w / 3} 5`;
    return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#141f23" stroke="#6b8a90" stroke-width="2"/><rect x="${x + 2}" y="${y + 2}" width="${w - 4}" height="${h - 4}" fill="#ff7b3f" data-op="coilGlow" opacity="0"/><path d="${z}" fill="none" stroke="#ff7b3f" stroke-width="2"/>`;
  };
  const fanSvg = (x, y, r) => `<g class="fan" data-c="fanRun" transform="translate(${x} ${y})"><circle r="${r}" fill="#0d1a1e" stroke="#5f8188" stroke-width="3"/><g class="blades">${blades(r - 6)}</g><circle r="6" fill="#5f8188"/></g>`;
  const valveV = (x, y) => `<g transform="translate(${x} ${y})"><path d="M-8 -12L8 12H-8L8 -12z" fill="#0d1a1e" stroke="#6b8a90" stroke-width="2"/></g>`;
  const valveH = (x, y) => `<g transform="translate(${x} ${y})"><path d="M-12 -8L12 8V-8L-12 8z" fill="#0d1a1e" stroke="#6b8a90" stroke-width="2"/></g>`;

  function benchRigLand() {
    const R = BENCH_ROWS;
    let g = `<rect x="16" y="16" width="236" height="408" rx="8" fill="#0e1a1e" stroke="#48636a" stroke-width="2"/>${T(32, 38, 'OUTSTATION', 'ttl')}${T(32, 54, 'I/O module · terminals', 'small')}`;
    for (const t of BENCH_TERMS) {
      const y = R[t.id];
      g += T(32, y - 2, t.name, 'lbl w') + T(32, y + 15, t.sub, 'small') + V(206, y + 5, t.key, 'val', 'end') + (t.led ? led(214, y - 14, t.led) : '') + termDot(226, y);
    }
    // Wires.
    g += wireLine(`M232 ${R.AO1}H540`, '#e0b83a', 'wAO') + wireLine(`M232 ${R.AI1}H540`, '#e6e6e6', 'wAI1') + wireLine(`M232 ${R.AI2}H322`, '#52b6ff');
    g += wireLine(`M232 ${R.AI3}H318`, '#5ee38a', 'wAI3') + wireLine(`M232 ${R.DI1}H318`, '#ff9f45') + wireLine(`M232 ${R.DO1}H330`, '#ff5a50', 'wDO') + wireLine(`M232 ${R.SUP}H333`, '#8d8d8d');
    // Actuator on the valve. The valve feeds the heating coil.
    g += `<rect class="box" x="540" y="52" width="122" height="96" rx="6"/>${T(550, 46, 'Valve actuator', 'small')}${T(550, 80, 'Y', 'small')}${T(550, 128, 'U', 'small')}
      <rect x="566" y="94" width="86" height="8" rx="4" fill="#22333a"/><rect x="566" y="94" height="8" rx="4" width="0" fill="#e0b83a" data-w="pos" data-w0="86"/>${V(566, 86, 'posT', 'small')}${V(566, 120, 'dipA', 'small')}${V(566, 136, 'dipB', 'small')}`;
    g += `<path d="M662 100H688" stroke="#8aa4a9" stroke-width="4"/><path class="pipe lf" d="M696 24V168" style="stroke-width:6"/><path class="flow lf" d="M696 24V168" data-c="hot"/>${valveV(696, 100)}${T(706, 40, 'LTHW', 'small')}`;
    // Duct: air comes in on the right, through the coil and the fan, past the sensors on the left.
    g += `<rect class="duct" x="300" y="160" width="440" height="140"/><path class="air" d="M732 252H306" data-c="air"/>${T(740, 314, '← air in', 'small', 'end')}${T(306, 152, '← supply air', 'small')}`;
    g += coilSvg(680, 168, 32, 124) + T(674, 286, 'coil', 'small', 'end');
    g += fanSvg(560, 228, 48);
    g += `<g><circle cx="330" cy="180" r="7" fill="#0d1a1e" stroke="#52b6ff" stroke-width="2"/>${T(344, 178, 'Duct sensor', 'small')}${V(344, 196, 'ohm', 'small')}${V(430, 178, 'gun', 'small')}</g>`;
    g += `<rect x="318" y="216" width="44" height="24" rx="3" fill="#0d1a1e" stroke="#5ee38a" stroke-width="2"/>${T(340, 232, 'DPT', 'small', 'middle')}${T(370, 232, '0–500 Pa', 'small')}${V(370, 248, 'pa', 'small')}`;
    g += `<rect x="318" y="264" width="44" height="24" rx="3" fill="#0d1a1e" stroke="#ff9f45" stroke-width="2"/>${T(340, 280, 'DPS', 'small', 'middle')}${T(370, 280, 'airflow switch', 'small')}`;
    // Fan starter: contactor, overload, motor.
    g += `<rect class="box" x="330" y="318" width="90" height="44" rx="4"/>${T(338, 336, 'Contactor', 'small')}${V(338, 354, 'cont', 'small')}${led(408, 350, 'contCls')}`;
    g += `<path d="M420 340H440" stroke="#8aa4a9" stroke-width="2"/><rect class="box" x="440" y="318" width="80" height="44" rx="4"/>${T(448, 336, 'Overload', 'small')}${V(448, 354, 'ol', 'small')}`;
    g += `<path d="M520 340H538" stroke="#8aa4a9" stroke-width="2"/><circle cx="560" cy="340" r="22" fill="#0d1a1e" stroke="#8aa4a9" stroke-width="2.5"/>${T(560, 346, 'M', 'lbl w', 'middle')}${V(590, 345, 'motor', 'small')}<path d="M560 318V280" stroke="#6b8a90" stroke-width="3" stroke-dasharray="5 4"/>`;
    g += `<g><circle cx="344" cy="392" r="11" fill="none" stroke="#8aa4a9" stroke-width="2"/><circle cx="360" cy="392" r="11" fill="none" stroke="#8aa4a9" stroke-width="2"/>${T(380, 388, 'Transformer 230 / 24 V AC', 'small')}${T(380, 404, 'powers the actuator and the contactor coil', 'small')}</g>`;
    // Meter probes on the chosen terminal.
    g += `<g data-tr="probe"><path d="M226 0L248 -26" stroke="#ff5a50" stroke-width="3"/><circle cx="226" cy="0" r="5" fill="#ff5a50"/><path d="M240 12L262 -10" stroke="#222" stroke-width="3"/><circle cx="240" cy="12" r="5" fill="#111" stroke="#888"/></g>`;
    return `<svg class="sv rig land" viewBox="0 0 760 440" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Wiring of the signal bench">${g}</svg>`;
  }

  function benchRigPort() {
    const C = BENCH_COLS, ty = 116;
    let g = `<rect x="8" y="8" width="384" height="120" rx="8" fill="#0e1a1e" stroke="#48636a" stroke-width="2"/>${T(20, 32, 'OUTSTATION', 'ttl')}${T(20, 48, 'I/O module · terminals', 'small')}`;
    for (const t of BENCH_TERMS) {
      const x = C[t.id];
      g += T(x, 68, t.name, 'lbl w', 'middle') + V(x, 86, t.pkey || t.key, 'val sm', 'middle') + T(x, 101, t.short, 'tiny', 'middle') + (t.led ? led(x + 24, 63, t.led) : '') + termDot(x, ty);
    }
    const down = (x, y2, col, key) => wireLine(`M${x} ${ty + 6}V${y2}`, col, key);
    g += down(C.AO1, 152, '#e0b83a', 'wAO') + down(C.AI1, 152, '#e6e6e6', 'wAI1') + down(C.AI2, 329, '#52b6ff') + down(C.AI3, 324, '#5ee38a', 'wAI3');
    g += down(C.DI1, 324, '#ff9f45') + down(C.DO1, 152, '#ff5a50', 'wDO') + down(C.SUP, 150, '#8d8d8d');
    // Actuator and valve.
    g += `<rect class="box" x="10" y="152" width="104" height="88" rx="6"/>${T(C.AO1, 167, 'Y', 'small', 'middle')}${T(C.AI1, 167, 'U', 'small', 'middle')}${T(62, 188, 'Actuator', 'lbl w', 'middle')}
      <rect x="20" y="196" width="84" height="8" rx="4" fill="#22333a"/><rect x="20" y="196" height="8" rx="4" width="0" fill="#e0b83a" data-w="pos" data-w0="84"/>${V(62, 220, 'posT', 'small', 'middle')}${V(62, 235, 'dipA', 'small', 'middle')}`;
    g += `<path d="M34 240V258" stroke="#8aa4a9" stroke-width="4"/><path class="pipe lf" d="M2 270H66V338" style="stroke-width:6"/><path class="flow lf" d="M2 270H66V338" data-c="hot"/>${valveH(34, 270)}${T(76, 290, 'LTHW', 'small')}`;
    // Duct: air left to right, coil first, then the sensors, then the fan.
    g += `<rect class="duct" x="8" y="336" width="384" height="120"/><path class="air" d="M14 428H386" data-c="air"/>${T(10, 474, 'air in →', 'small')}${T(392, 474, 'supply air →', 'small', 'end')}`;
    g += coilSvg(52, 342, 28, 108);
    g += `<circle cx="${C.AI2}" cy="336" r="7" fill="#0d1a1e" stroke="#52b6ff" stroke-width="2"/><path d="M${C.AI2} 343V360" stroke="#52b6ff" stroke-width="2"/>${V(C.AI2, 378, 'ohm', 'small', 'middle')}${T(C.AI2, 393, 'sensor', 'small', 'middle')}`;
    g += `<rect x="178" y="324" width="36" height="24" rx="3" fill="#0d1a1e" stroke="#5ee38a" stroke-width="2"/>${T(C.AI3, 340, 'DPT', 'small', 'middle')}${V(C.AI3, 366, 'pa', 'small', 'middle')}`;
    g += `<rect x="232" y="324" width="36" height="24" rx="3" fill="#0d1a1e" stroke="#ff9f45" stroke-width="2"/>${T(C.DI1, 340, 'DPS', 'small', 'middle')}${T(C.DI1, 366, 'airflow', 'small', 'middle')}`;
    g += fanSvg(342, 396, 40);
    // Starter: contactor, overload, motor; transformer under the supply terminal.
    g += `<rect class="box" x="266" y="152" width="78" height="44" rx="4"/>${T(272, 169, 'Contactor', 'small')}${V(272, 188, 'cont', 'small')}${led(336, 184, 'contCls')}`;
    g += `<path d="M305 196V208" stroke="#8aa4a9" stroke-width="2"/><rect class="box" x="266" y="208" width="78" height="40" rx="4"/>${T(272, 224, 'Overload', 'small')}${V(272, 242, 'ol', 'small')}`;
    g += `<path d="M305 248V262" stroke="#8aa4a9" stroke-width="2"/><circle cx="305" cy="280" r="18" fill="#0d1a1e" stroke="#8aa4a9" stroke-width="2.5"/>${T(305, 286, 'M', 'lbl w', 'middle')}${V(330, 286, 'motor', 'small')}<path d="M314 296L334 356" stroke="#6b8a90" stroke-width="3" stroke-dasharray="5 4"/>`;
    g += `<circle cx="${C.SUP}" cy="158" r="8" fill="none" stroke="#8aa4a9" stroke-width="2"/><circle cx="${C.SUP}" cy="172" r="8" fill="none" stroke="#8aa4a9" stroke-width="2"/>`;
    g += `<g data-tr="probeP"><circle r="11" fill="none" stroke="#ff5a50" stroke-width="2.5"/><path d="M8 8L20 20" stroke="#ff5a50" stroke-width="3"/></g>`;
    return `<svg class="sv rig port" viewBox="0 0 400 486" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Wiring of the signal bench">${g}</svg>`;
  }

  /* ---------- Training room: the wiring bench ---------- */
  function wiringView(B, ui) {
    const W = B.wiring, WC = OS.Wiring;
    const short = { G: 'G 24V~', G0: 'G0 0V', DC: '+24V DC' };
    const CW = 420, cx = 96, dx = 300;
    const pos = {};
    let s = '';
    // Outstation terminal strip.
    s += `<rect x="6" y="10" width="${cx + 6}" height="${WC.CTRL.length * 34 + 30}" rx="8" fill="#0d1a1e" stroke="#3a5258"/>${T(14, 28, 'OUTSTATION', 'small')}`;
    WC.CTRL.forEach(([id, name], i) => {
      const y = 50 + i * 34;
      pos[id] = [cx, y];
      s += `<g class="wterm ${ui.wSel === id || ui.wProbe === id ? 'sel' : ''}" data-act="wt:${id}"><rect class="hit" x="8" y="${y - 15}" width="${cx + 14}" height="30"/>${T(14, y + 4, short[id] || id, 'lbl w')}<circle cx="${cx}" cy="${y}" r="9"/><title>${name}</title></g>`;
    });
    // Field devices.
    let y = 24;
    const devName = { TS: 'Temp sensor', PT: 'Pressure transmitter', VA: 'Valve actuator', FS: 'Fan starter', AF: 'Air flow switch' };
    WC.DEVICES.forEach((d) => {
      const h = 30 + d.terms.length * 30;
      s += `<rect x="${dx - 6}" y="${y - 6}" width="${CW - dx}" height="${h}" rx="8" fill="#0d1a1e" stroke="#3a5258"/>${T(dx + 14, y + 12, devName[d.id], 'small')}`;
      d.terms.forEach(([id, lab], k) => {
        const ty = y + 36 + k * 30;
        pos[id] = [dx, ty];
        s += `<g class="wterm ${ui.wSel === id || ui.wProbe === id ? 'sel' : ''}" data-act="wt:${id}"><rect class="hit" x="${dx - 14}" y="${ty - 14}" width="${CW - dx + 8}" height="28"/><circle cx="${dx}" cy="${ty}" r="9"/>${T(dx + 16, ty + 4, lab, 'lbl w')}<title>${d.name}</title></g>`;
      });
      y += h + 12;
    });
    // Wires, coloured by what is on them.
    const f = W.nets();
    const col = (t) => (f(t) === f('G') ? '#ff6a5c' : f(t) === f('G0') ? '#5aa0ff' : f(t) === f('DC') ? '#f6b73c' : '#d9e3e5');
    W.wires.forEach(([a, b], i) => {
      const [x1, y1] = pos[a], [x2, y2] = pos[b];
      const bend = x1 === x2 ? (x1 === cx ? 70 : -70) : 0;
      const d = bend ? `M${x1} ${y1}C${x1 + bend} ${y1} ${x2 + bend} ${y2} ${x2} ${y2}` : `M${x1} ${y1}C${x1 + 100} ${y1} ${x2 - 100} ${y2} ${x2} ${y2}`;
      s += `<g class="wire" data-act="ww:${i}"><path d="${d}" stroke="transparent" stroke-width="16" fill="none"/><path d="${d}" stroke="${col(a)}" stroke-width="3.5" fill="none"/></g>`;
    });
    const H = Math.max(WC.CTRL.length * 34 + 50, y + 4);
    const svg = `<svg class="sv wsvg" viewBox="0 0 ${CW} ${H}" xmlns="http://www.w3.org/2000/svg">${s}</svg>`;
    const Gt = {
      fan: () => (W.fanRun ? 'Fan RUNNING' : 'Fan stopped'), stroke: () => 'Actuator at ' + f0(W.pos * 100) + ' %' + (W.vaPower || W.vaReversed ? '' : ' (no power)'),
      duct: () => 'Thermometer in the duct: ' + f1(W.ductT) + ' °C', gauge: () => 'Gauge on the duct: ' + f0(W.duP || 0) + ' Pa',
      done: () => (W.allDone ? 'Commissioned: every point checked.' : Object.keys(W.done).filter((k) => W.done[k]).length + ' of 6 points checked'),
      probs: () => W.problems().join(' '),
      mread: () => (ui.wLast ? W.measure(ui.wLast[0], ui.wLast[1]).text : '--'),
    };
    const rows = WC.SCHEDULE.map((p) => {
      const isUI = /^UI/.test(p.pt);
      Gt['r:' + p.pt] = () => (isUI ? W.read[p.pt] ? W.read[p.pt].text : '—' : p.pt === 'AO1' ? f0(W.ao) + ' % = ' + (W.ao / 10).toFixed(1) + ' V' : W.do1 ? 'relay ON' : 'relay off');
      Gt['k:' + p.pt] = () => (W.done[p.pt] ? 'ok' : '');
      const c = W.cfg[p.pt];
      const types = isUI ? `<div class="seg wseg">${Object.entries(WC.UI_TYPES).map(([k, l]) => `<button data-act="wcfg:${p.pt}:${k}" class="${c.type === k ? 'on' : ''}">${l}</button>`).join('')}</div>` + (c.type === 'v' || c.type === 'ma' ? `<div class="seg wseg sm">${[[0, 100], [0, 500], [0, 1000]].map(([lo, hi]) => `<button data-act="wsc:${p.pt}:${lo}:${hi}" class="${c.lo === lo && c.hi === hi ? 'on' : ''}">scale ${lo}–${hi}</button>`).join('')}</div>` : '') : '';
      return `<div class="wrow"><div><b>${p.pt}</b> ${p.desc}<br><span class="legend-note">should be: ${p.want === 'ntc' ? '10k NTC' : p.want === 'v' ? '0–10 V, 0–100 %' : p.want === 'ma' ? '4–20 mA, 0–500 Pa' : p.want === 'di' ? 'digital' : p.want === 'ao' ? '0–10 V out' : 'relay'}</span></div>${types}<div class="wread"><span data-t="r:${p.pt}">--</span><i class="wtick" data-c="k:${p.pt}">✓</i></div></div>`;
    }).join('');
    const ctl = ui.wSel && WC.CTRL.find((c) => c[0] === ui.wSel);
    const dev = ui.wSel && !ctl && WC.DEVICES.find((d) => d.terms.some((t) => t[0] === ui.wSel));
    const selName = ctl ? `${ctl[0]} (${ctl[1]})` : dev ? `${dev.name}, terminal ${dev.terms.find((t) => t[0] === ui.wSel)[1]}` : '';
    return {
      key: 'bench', sub: 'wiring', title: 'Training room', level: 'Ground · wiring bench', html: true, G: Gt,
      render: () => `<div class="html-view"><div class="he-tabs"><button data-act="btab:signal">Signal bench</button><button data-act="btab:wire" class="on">Wiring bench</button></div>
        <p class="note">${ui.wMeter ? 'Meter on. Tap a terminal for the red probe, then another for the black. The wires stay as they are.' : `Wire this little air handling unit to the outstation, set up each input, then commission it point by point. Tap a terminal, then another, to run a wire; tap a wire to take it off. ${ui.wSel ? `<b class="warn">Picked ${esc(selName)} — tap where it goes.</b>` : ''}`}</p>
        <div class="wbench"><div class="wdiag">${svg}<div class="wstate"><span data-t="fan">--</span><span data-t="stroke">--</span><span data-t="duct">--</span><span data-t="gauge">--</span></div></div>
        <div class="wside"><h3 class="sec">Test it</h3><div class="seg wseg">${[0, 50, 100].map((v) => `<button data-act="wao:${v}" class="${W.ao === v ? 'on' : ''}">AO1 ${v} %</button>`).join('')}</div>
          <div class="seg wseg"><button data-act="wdo:0" class="${!W.do1 ? 'on' : ''}">Relay 1 off</button><button data-act="wdo:1" class="${W.do1 ? 'on' : ''}">Relay 1 on</button></div>
          <div class="seg wseg"><button data-act="wmode:wire" class="${ui.wMeter ? '' : 'on'}">Tap to wire</button><button data-act="wmode:meter" class="${ui.wMeter ? 'on' : ''}">Tap to measure</button></div>
          ${ui.wMeter ? `<div class="meter"><div class="mdisp" data-t="mread">--</div><div class="mnote">${ui.wProbe ? 'Red probe on ' + esc(ui.wProbe) + '. Tap where the black probe goes.' : ui.wLast ? 'Across ' + esc(ui.wLast[0]) + ' and ' + esc(ui.wLast[1]) + '.' : 'Tap a terminal for the red probe, then another for the black.'}</div></div>` : ''}
          <h3 class="sec">Point-to-point checks</h3>${rows}<p class="legend-note"><b data-t="done">--</b></p><p class="bad wprob" data-t="probs"></p>
          <div class="acts">${act('wreset', 'Start again', 'warn')}</div></div></div></div>`,
      live: () => ({}),
      equips: () => [], trends: [],
      side: () => `<h3 class="sec">The wiring bench</h3><p class="note">A point-to-point check is how a commissioning engineer proves every point: the BMS reading matches what is really there, and every output does what it says. Here the I/O schedule says what each terminal should be. The outstation has been set up wrong on purpose in places — find them.</p>
        <h3 class="sec">Good to know</h3><ul class="wtips"><li>A 2-wire 4–20 mA transmitter needs loop power: + to the 24 V DC, − to the input.</li><li>The actuator is numbered like most: 1 is 0 V (⊥), 2 is 24 V AC (~), 3 is the 0–10 V signal in, 5 is the feedback out. Keep the 24 V AC the same way round on every device on one transformer: G to ~, G0 to ⊥.</li><li>The air flow switch is a changeover: C to NO makes when the air is proved. Wire it to NC and it says air flow when there is none.</li><li>The relay is volt-free: it switches the 24 V AC to the starter coil. Normally open, or the fan runs when the BMS says off.</li><li>Red wires carry 24 V AC, blue 0 V, orange 24 V DC.</li><li>Meter across an open relay contact and you read the full 24 V AC: the coil carries the 0 V through to the far side. Across a closed contact you read 0 V.</li></ul>`,
    };
  }

  function benchView(B, ui) {
    if (ui.benchTab === 'wire' && B.wiring) return wiringView(B, ui);
    const b = B.bench;
    const Gt = {
      aoV: () => b.aoV.toFixed(2) + ' V', aoPct: () => f0(b.aoPct) + ' %', fbV: () => b.fbV.toFixed(2) + ' V', fbPct: () => f0(b.fbPct) + ' %',
      pos: () => b.pos * 100, posT: () => 'stroke ' + f0(b.pos * 100) + ' %',
      aiT: () => (b.aiT <= -39.9 ? '−40.0 °C' : b.aiT >= 149.9 ? '150.0 °C' : f1(b.aiT) + ' °C'),
      ohm: () => (b.lift ? 'lifted' : !isFinite(b.ohms) ? 'OL' : (b.ohms / 1000).toFixed(2) + ' kΩ'),
      mA: () => b.mA.toFixed(2) + ' mA', mA1: () => b.mA.toFixed(1) + ' mA', pa: () => f0(b.paRead) + ' Pa', sup: () => '24 V AC', sup1: () => '24 V',
      dps: () => (b.dps ? 'CLOSED' : 'OPEN'), dpsLed: () => (b.dps ? 'on' : ''), do1: () => (b.fanCmd ? 'ON' : 'OFF'), do1Led: () => (b.fanCmd ? 'on' : ''),
      cont: () => (b.contactor ? 'pulled in' : 'open'), contCls: () => (b.contactor ? 'on' : ''),
      fanRun: () => (b.fanSpd > 0.05 && !b.f('belt') ? 'run' : b.motor && b.f('belt') ? 'fault' : ''),
      motor: () => (b.motor ? 'running' : 'stopped'), ol: () => (b.f('overload') ? 'TRIPPED' : 'ok'),
      air: () => (b.P > 30 ? 'on' : ''), coilGlow: () => (b.P > 30 ? b.pos * 0.8 : b.pos * 0.3), hot: () => (b.pos > 0.02 ? 'on' : ''),
      wAO: () => (b.aoV > 0.05 ? 'on' : ''), wAI1: () => (b.fbV > 0.05 ? 'on' : ''), wAI3: () => (b.mA > 0.5 ? 'on' : ''), wDO: () => (b.coilV ? 'on' : ''),
      dipA: () => (b.f('dip210') ? '2–10 V' : '0–10 V') + ' · ' + (b.f('rev') ? 'reverse' : 'direct'), dipB: () => 'DIP switches',
      probe: () => `translate(0 ${BENCH_ROWS[b.meterPt]})`, probeP: () => `translate(${BENCH_COLS[b.meterPt]} 116)`,
      gun: () => (b.gun > 0.3 ? 'heat gun!' : b.gun < -0.3 ? 'freeze spray!' : ''),
      mText: () => b.meter().text, mUnit: () => b.meter().unit, mNote: () => b.meter().note || '',
      p: () => f1(b.p), i: () => f1(b.i), d: () => f1(b.d), out: () => f0(b.out) + ' %', sp: () => f1(b.sp) + ' °C',
      kp: () => f1(b.kp), ti: () => f0(b.ti) + ' s', td: () => f1(b.td) + ' s', fanBtn: () => (b.fanCmd ? 'Fan: ON' : 'Fan: OFF'),
      score: () => `Mysteries solved: ${b.score.right} · wrong guesses: ${b.score.wrong}`,
      mysT: () => (!b.mystery ? '' : b.mystery.answered ? 'Solved! ' + OS.BENCH_FAULTS.find((x) => x.key === b.mystery.key).tell : 'A fault is hidden on the bench. Drive the HMI, use the meter, and work out what it is.'),
    };
    ['VDC', 'VAC', 'MA', 'OHM'].forEach((m) => (Gt['mm' + m] = () => (b.meterMode === m ? 'on' : '')));
    OS.BENCH_POINTS.forEach((pt) => (Gt['pt' + pt.id] = () => (b.meterPt === pt.id ? 'on' : '')));
    [0, 0.5, 1, 4].forEach((v) => (Gt['spd' + String(v).replace('.', '')] = () => (b.speed === v ? 'on' : '')));
    OS.BENCH_FAULTS.forEach((fx) => (Gt['f' + fx.key] = () => (b.f(fx.key) ? 'on' : '')));
    Gt.modeMAN = () => (b.mode === 'MAN' ? 'on' : '');
    Gt.modeAUTO = () => (b.mode === 'AUTO' ? 'on' : '');

    const seg = (items) => `<div class="seg">${items.map(([act, label, key]) => `<button data-act="${act}" data-c="${key}">${label}</button>`).join('')}</div>`;
    const auto = b.mode === 'AUTO';
    const mys = b.mystery;
    const faultsHtml = mys
      ? `<p class="note" data-t="mysT"></p>${mys.answered ? '' : `<div class="flist2">${OS.BENCH_FAULTS.map((fx) => `<button class="fbtn" data-act="bench:ans:${fx.key}">${fx.name}</button>`).join('')}</div>`}<div class="acts"><button class="btn small primary" data-act="bench:mys">New mystery</button><button class="btn small" data-act="bench:endmys">Back to the open bench</button></div>`
      : `<p class="note">Switch a fault on and see what it does at the terminals. Or let the bench hide one for you.</p><div class="flist2">${OS.BENCH_FAULTS.map((fx) => `<button class="fbtn tog" data-act="bench:f:${fx.key}" data-c="f${fx.key}">${fx.name}</button>`).join('')}</div><div class="acts"><button class="btn small primary" data-act="bench:mys">Mystery fault</button><button class="btn small" data-act="bench:reset">Reset bench</button></div>`;
    const hmi = `<section class="hmi"><h3 class="sec">HMI</h3>
          ${seg([['bench:mode:MAN', 'Manual', 'modeMAN'], ['bench:mode:AUTO', 'Auto (PID)', 'modeAUTO']])}
          ${auto
            ? `<div class="row-ctl"><span>Setpoint</span><span class="stepper"><button data-act="bench:sp:-0.5" aria-label="Lower setpoint">−</button><b data-t="sp"></b><button data-act="bench:sp:0.5" aria-label="Raise setpoint">+</button></span></div>
               <div class="tunes"><button class="btn small" data-act="bench:tune:slow">Sluggish</button><button class="btn small" data-act="bench:tune:good">Good</button><button class="btn small" data-act="bench:tune:fast">Too aggressive</button></div>
               <div class="tune"><span>Gain Kp <b data-t="kp"></b></span><span class="stepper sm"><button data-act="bench:kp:-1" aria-label="Lower gain">−</button><button data-act="bench:kp:1" aria-label="Raise gain">+</button></span>
                 <span>Integral Ti <b data-t="ti"></b></span><span class="stepper sm"><button data-act="bench:ti:-5" aria-label="Shorter integral time">−</button><button data-act="bench:ti:5" aria-label="Longer integral time">+</button></span>
                 <span>Derivative Td <b data-t="td"></b></span><span class="stepper sm"><button data-act="bench:td:-0.5" aria-label="Less derivative">−</button><button data-act="bench:td:0.5" aria-label="More derivative">+</button></span></div>
               <dl class="kv pid"><dt>P term</dt><dd data-t="p"></dd><dt>I term</dt><dd data-t="i"></dd><dt>D term</dt><dd data-t="d"></dd><dt>Output → AO1</dt><dd data-t="out"></dd></dl>
               <p class="legend-note">Auto only heats once the DPS proves airflow. Start the fan.</p>`
            : `<label class="slider"><span>Valve command <b data-t="aoPct"></b></span><input type="range" min="0" max="100" step="1" value="${b.man}" data-bench="man" aria-label="Valve command"></label>`}
          <button class="btn" data-act="bench:fan"><span data-t="fanBtn"></span></button>
          <dl class="kv"><dt>AO1 out</dt><dd data-t="aoV"></dd><dt>Valve feedback</dt><dd data-t="fbPct"></dd><dt>Duct temperature</dt><dd data-t="aiT"></dd><dt>Duct pressure</dt><dd data-t="pa"></dd><dt>Airflow (DPS)</dt><dd data-t="dps"></dd></dl>
          <div class="row-ctl"><span>Bench speed</span>${seg([['bench:speed:0', 'Hold', 'spd0'], ['bench:speed:0.5', '½×', 'spd05'], ['bench:speed:1', '1×', 'spd1'], ['bench:speed:4', '4×', 'spd4']])}</div>
        </section>`;
    const dmm = `<section class="dmm"><h3 class="sec">Multimeter</h3>
          <div class="lcd"><b data-t="mText"></b><small data-t="mUnit"></small></div>
          ${seg([['bench:mm:VDC', 'V DC', 'mmVDC'], ['bench:mm:VAC', 'V AC', 'mmVAC'], ['bench:mm:MA', 'mA', 'mmMA'], ['bench:mm:OHM', 'Ω', 'mmOHM']])}
          <p class="note mnote" data-t="mNote"></p>
          <div class="ptlist">${OS.BENCH_POINTS.map((pt) => `<button data-act="bench:pt:${pt.id}" data-c="pt${pt.id}">${pt.label}</button>`).join('')}</div>
          <div class="acts"><label class="chk"><input type="checkbox" data-bench="lift" ${b.lift ? 'checked' : ''}> Lift the sensor wires</label></div>
          <div class="acts"><button class="btn small" data-act="bench:gun:1">Heat gun</button><button class="btn small" data-act="bench:gun:-1">Freeze spray</button></div>
        </section>`;
    const rig = `<section class="rigwrap">${benchRigLand()}${benchRigPort()}</section>`;
    const fault = `<section class="bfault"><h3 class="sec">${mys ? 'Mystery fault' : 'Faults'}</h3>${faultsHtml}<p class="legend-note" data-t="score"></p></section>`;
    const trend = `<section class="btrend"><h3 class="sec">Trend</h3><canvas class="chart" id="bench-trend"></canvas><p class="legend-note"><i class="sw" style="background:#ff7b3f"></i>valve command <i class="sw" style="background:#48e3c9"></i>feedback <i class="sw" style="background:#f6b73c"></i>duct temperature <i class="sw dash"></i>setpoint</p></section>`;
    return {
      key: 'bench', title: 'Training room', level: 'Ground · signal bench', html: true, G: Gt,
      render: () => `<div class="html-view bench-host">${B.wiring ? '<div class="he-tabs"><button data-act="btab:signal" class="on">Signal bench</button><button data-act="btab:wire">Wiring bench</button></div>' : ''}<div class="bench"><div class="bcol l">${hmi}${dmm}</div><div class="bcol r">${rig}${trend}${fault}</div></div></div>`,
      live: () => ({}),
      afterLive: () => drawBenchTrend(b),
      equips: () => [], trends: [],
      side: () => `<h3 class="sec">The signal bench</h3><p class="note">One outstation wired to real field devices, slowed down so you can follow a signal all the way round: HMI → AO1 volts → actuator stroke → feedback volts → AI1.</p>
        <h3 class="sec">Try this</h3><ul class="goals tries">
          <li><i></i><span>Set the valve to 50 %. Read AO1 with the meter on V DC, then the feedback on AI1. Why does the feedback lag?</span></li>
          <li><i></i><span>Lift the sensor wires and read the thermistor in ohms. Hit it with the heat gun and watch the ohms fall. That is NTC: Negative Temperature Coefficient.</span></li>
          <li><i></i><span>Start the fan and read the 4–20 mA loop on AI3. Then try V DC across the same input.</span></li>
          <li><i></i><span>Switch to Auto, start the fan and try the three tunings. Watch the trend.</span></li>
          <li><i></i><span>Turn on "Fan overload tripped", then "Contactor coil open". Which one leaves 24 V AC across the coil?</span></li>
          <li><i></i><span>Play a mystery fault and find it without guessing.</span></li></ul>`,
    };
  }
  function drawBenchTrend(b) {
    const c = document.getElementById('bench-trend');
    if (!c || !c.clientWidth) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const x = c.getContext('2d');
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, w, h);
    const H = b.hist;
    const t1 = H.length ? H[H.length - 1].t : 0, t0 = H.length ? Math.max(H[0].t, t1 - 180) : 0;
    const X = (t) => 36 + ((t - t0) / Math.max(1, t1 - t0)) * (w - 72);
    const yP = (v) => 12 + (1 - v / 100) * (h - 30);
    const yT = (v) => 12 + (1 - (OS.clamp(v, 10, 50) - 10) / 40) * (h - 30);
    x.font = '600 12px "Barlow Condensed", sans-serif';
    x.fillStyle = '#6d878c';
    x.strokeStyle = 'rgba(255,255,255,0.06)';
    [0, 50, 100].forEach((v) => { x.beginPath(); x.moveTo(36, yP(v)); x.lineTo(w - 36, yP(v)); x.stroke(); x.fillText(v + '%', 4, yP(v) + 4); });
    x.fillStyle = '#f6b73c';
    x.textAlign = 'right';
    [10, 30, 50].forEach((v) => x.fillText(v + '°', w - 2, yT(v) + 4));
    x.textAlign = 'left';
    if (H.length < 2) return;
    const line = (get, y, col, dash) => {
      x.strokeStyle = col; x.lineWidth = 2; x.setLineDash(dash ? [5, 4] : []);
      x.beginPath();
      let first = true;
      for (const s of H) { if (s.t < t0) continue; const px = X(s.t), py = y(get(s)); if (first) { x.moveTo(px, py); first = false; } else x.lineTo(px, py); }
      x.stroke();
    };
    line((s) => s.sp, yT, '#52b6ff', true);
    line((s) => s.cmd, yP, '#ff7b3f');
    line((s) => s.fb, yP, '#48e3c9');
    line((s) => s.T, yT, '#f6b73c');
    x.setLineDash([]);
  }

  OS.VIEWS = { energy, ahu, wing: wingView, core: coreView, chw, lv, water, sump, dhw, comms, bins, dry, change, lifts, fire, head, bench: benchView };
})(typeof window !== 'undefined' ? window : globalThis);
