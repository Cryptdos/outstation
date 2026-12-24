/* Outstation — room views. Each returns live SVG (or HTML) bound to the simulation. */
(function (G) {
  const OS = G.OS;
  const { f0, f1, f2 } = OS;

  /* ---------- Generic helpers ---------- */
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
      gasOpen: () => (B.fire.gasOK ? 100 : 0),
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
      bypass: () => 100 * OS.clamp(0.02 / (B.lthwConductance() + 0.02), 0, 1),
      oat: () => f1(B.oatSensor) + ' °C outside',
      compDot: () => `translate(${30 + ((OS.clamp(B.oatSensor, -5, 20) + 5) / 25) * 220} ${116 - ((OS.clamp(L.sp, 40, 85) - 40) / 45) * 82})`,
      enable: () => (L.enable ? (L.demand ? 'HEAT DEMAND' : 'FROST PROTECTION') : 'PLANT OFF'),
      gasled: () => (B.fire.gasOK ? 'on' : 'red'),
    };
    // Weather compensation inset: −3 °C → 80 °C, 18 °C → 50 °C.
    const cx = (o) => 30 + ((o + 5) / 25) * 220, cy = (t) => 116 - ((t - 40) / 45) * 82;
    const comp = `<g transform="translate(14 10)"><rect x="0" y="0" width="270" height="140" rx="6" fill="#0a1316" stroke="#22363c"/>${T(12, 22, 'WEATHER COMPENSATION', 'small')}
      <path d="M30 116H250M30 116V30" stroke="#33494f"/><path d="M${cx(-5)} ${cy(80)}H${cx(-3)}L${cx(18)} ${cy(50)}H${cx(20)}" stroke="#ff7b3f" stroke-width="2.5" fill="none"/>
      ${T(30, 132, '−5', 'small', 'middle')}${T(250, 132, '20 °C outside', 'small', 'end')}${T(26, 34, '85', 'small', 'end')}${T(26, 118, '40', 'small', 'end')}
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
        ['Compensated setpoint', f1(L.sp) + ' °C'],
        ['Heat output', f0(L.hm.kw) + ' kW'],
        ['Index DP', f1(L.dp) + ' / ' + f0(L.o('DPSP', L.dpSp)) + ' kPa'],
        ['System pressure', f2(L.pu.P) + ' bar', L.pu.P < 1.1 ? 'bad' : ''],
        ['Gas valve', B.fire.gasOK ? 'Open' : 'CLOSED', B.fire.gasOK ? '' : 'bad'],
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
      sat: () => f1(A.satMeas) + ' °C', eat: () => f1(A.Teat) + ' °C', dsp: () => f0(A.P) + ' Pa', thc: () => f1(A.Thc) + ' °C',
      oat: () => f1(B.oatSensor) + ' °C', pfdp: () => f0(A.dpPanel) + ' Pa', bfdp: () => f0(A.dpBag) + ' Pa',
      pfled: () => (A.dpPanel > 150 ? 'amber' : ''), bfled: () => (A.dpBag > 250 ? 'amber' : ''),
      sfdp: () => f0(A.fanDP) + ' Pa', sfled: () => (A.sfProven ? 'on' : ''), efled: () => (A.efProven ? 'on' : ''),
      frost: () => (A.frostTrip ? 'red' : 'on'), frostT: () => (A.frostTrip ? 'TRIPPED' : f1(A.Thc) + ' °C'),
      sfspd: () => f0(A.sf) + ' %', efspd: () => f0(A.ef) + ' %', q: () => 'air flow ' + f2(A.Q) + ' m³/s',
      mode: () => A.modeText,
      seqX: () => `translate(${480 + 2.4 * (A.seqOut == null ? 50 : A.seqOut)} 0)`,
      seqShow: () => A.seqOut != null,
      seqT: () => (A.seqOut == null ? 'idle' : f0(A.seqOut) + ' %'),
      spT: () => 'setpoint ' + f1(A.o('SATSP', A.satSp)) + ' °C',
      dspspT: () => 'setpoint ' + f0(A.o('DSPSP', A.dspSp)) + ' Pa',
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
    // Ducts: extract on top, supply below.
    s += `<rect class="duct" x="40" y="96" width="940" height="96"/><rect class="duct" x="40" y="300" width="860" height="120"/>`;
    s += `<path class="air" d="M970 144H40" data-c="eair"/><path class="air" d="M20 360H895" data-c="air"/>`;
    s += T(40, 88, '← Exhaust to outside', 'small') + T(980, 88, '← Extract from floors', 'small', 'end');
    s += T(40, 294, 'Fresh air in →', 'small') + T(906, 356, 'To', 'lbl w') + T(906, 376, 'floors →', 'lbl w');
    s += `<path d="M48 102v84M56 102v84M48 306v108M56 306v108" stroke="#4e666c" stroke-width="2"/>`;
    s += damper(100, 144, 76, 'AHU-01.DMP', 'dmpRot') + damper(100, 360, 96, 'AHU-01.DMP', 'dmpRot');
    s += filterBox(150, 310, 28, 100, 'AHU-01.PF') + filterBox(214, 310, 50, 100, 'AHU-01.BF', true);
    s += `<g data-eq="AHU-01.PF"><rect class="hit" x="136" y="236" width="60" height="56"/>${V(140, 256, 'pfdp', 'small')}${T(146, 272, 'DPS', 'small')}${led(164, 286, 'pfled')}</g>`;
    s += `<g data-eq="AHU-01.BF"><rect class="hit" x="206" y="236" width="64" height="56"/>${V(214, 256, 'bfdp', 'small')}${T(222, 272, 'DPS', 'small')}${led(240, 286, 'bfled')}</g>`;
    s += `<g data-eq="AHU-01.HC"><rect class="hit" x="310" y="300" width="50" height="128"/>${coil(318, 306, 34, 108, '#ff7b3f')}</g>`;
    s += `<g data-eq="AHU-01.FS"><rect class="hit" x="346" y="236" width="64" height="184"/><path d="M376 304l8 8-8 8 8 8-8 8 8 8-8 8 8 8-8 8 8 8-8 8 8 8-8 8" fill="none" stroke="#c9d6d8" stroke-width="2" stroke-dasharray="3 3"/>${V(352, 256, 'frostT', 'small')}${T(352, 272, 'Frost stat', 'small')}${led(377, 286, 'frost')}</g>`;
    s += `<g data-eq="AHU-01.CC"><rect class="hit" x="400" y="300" width="50" height="128"/>${coil(408, 306, 34, 108, '#52b6ff')}</g>`;
    s += pipe('M326 610V414', 'lf', 'hFlow') + pipe('M344 414V610', 'lr', 'hFlow');
    s += pipe('M416 610V414', 'cf', 'cFlow') + pipe('M434 414V610', 'cr', 'cFlow');
    s += valve(326, 500, 'AHU-01.HC', 'hv') + valve(416, 560, 'AHU-01.CC', 'cv');
    s += T(316, 604, 'LTHW', 'small', 'end') + T(444, 604, 'CHW', 'small');
    s += fan(560, 360, 40, 'AHU-01.SF', 'sfRun', 'Supply fan') + fan(560, 144, 32, 'AHU-01.EF', 'efRun', 'Extract fan');
    s += V(608, 404, 'sfspd') + V(600, 180, 'efspd');
    s += `<g data-eq="AHU-01.SF"><rect class="hit" x="540" y="236" width="80" height="56"/>${V(560, 256, 'sfdp', 'small')}${T(560, 272, 'DPS', 'small')}${led(574, 286, 'sfled')}</g>`;
    s += `<g data-eq="AHU-01.EF">${led(600, 110, 'efled')}${T(612, 115, 'DPS', 'small')}</g>`;
    s += sensor(700, 300, 'AHU-01.SAT', 'sat', 'Supply air') + V(672, 444, 'spT', 'small');
    s += sensor(820, 300, 'AHU-01.DSP', 'dsp', 'Static pressure') + V(792, 444, 'dspspT', 'small');
    s += sensor(820, 96, 'AHU-01', 'eat', 'Extract air');
    s += sensor(70, 268, 'OAT-01', 'oat', 'Outside air');
    s += V(520, 444, 'q', 'small');
    // Sequence bar: one PI output drives cooling, deadband and heating.
    s += `<g transform="translate(0 478)">${T(480, 0, 'SEQUENCE PI', 'small')}${V(570, 0, 'seqT', 'small')}
      <g class="seqbar"><rect x="480" y="10" width="108" height="16" fill="#1d4d73"/><rect x="588" y="10" width="24" height="16" fill="#2b3a3f"/><rect x="612" y="10" width="108" height="16" fill="#7a2f1e"/></g>
      ${T(534, 46, 'cooling', 'small', 'middle')}${T(600, 46, 'dead', 'small', 'middle')}${T(666, 46, 'heating', 'small', 'middle')}
      <g data-tr="seqX" data-show="seqShow"><path d="M0 6l-8-12h16z" fill="#f6b73c"/><path d="M0 8V30" stroke="#f6b73c" stroke-width="2"/></g></g>`;
    s += `<g transform="translate(760 478)">${T(0, 0, 'FLOOR SUPPLY DAMPERS', 'small')}${B.floors.map((f, i) => `<g data-eq="FD-${f.n}"><rect class="hit" x="${i * 27 - 2}" y="8" width="26" height="40"/><rect x="${i * 27}" y="12" width="22" height="22" rx="3" data-fill="fd${f.n}" fill="#3a4a50"/>${T(i * 27 + 11, 48, 'L' + f.n, 'small', 'middle')}</g>`).join('')}</g>`;
    s += `<g transform="translate(40 470)">${T(0, 0, 'SEQUENCE STEP', 'small')}${V(0, 24, 'mode', 'val')}</g>`;
    return {
      key: 'ahu', title: 'AHU-01', level: 'Roof · office fresh air', w: 1000, h: 620,
      svg: svgWrap(1000, 620, s), G: Gt,
      equips: () => ['AHU-01', 'AHU-01.DMP', 'AHU-01.PF', 'AHU-01.BF', 'AHU-01.HC', 'AHU-01.FS', 'AHU-01.CC', 'AHU-01.SF', 'AHU-01.EF', 'AHU-01.SAT', 'AHU-01.DSP', 'OAT-01'],
      trends: [
        [{ key: 'ahu.sat' }, { key: 'ahu.satsp', dash: true }, { key: 'ahu.thc' }, { key: 'oat' }],
        [{ key: 'ahu.hv' }, { key: 'ahu.cv' }, { key: 'ahu.sf' }],
        [{ key: 'ahu.P' }, { key: 'ahu.dspsp', dash: true }],
        [{ key: 'ahu.pf' }, { key: 'ahu.bf' }],
      ],
      side: () => kv([
        ['Sequence', A.modeText, A.frostTrip || A.fault ? 'bad' : A.mode === 'RUN' ? 'good' : ''],
        ['Panel switch', A.hoa, A.hoa !== 'AUTO' ? 'warnc' : ''],
        ['Supply air', f1(A.satMeas) + ' °C (sp ' + f1(A.o('SATSP', A.satSp)) + ')'],
        ['Air flow', f2(A.Q) + ' m³/s'],
        ['Duct static', f0(A.P) + ' Pa (sp ' + A.o('DSPSP', A.dspSp) + ')'],
        ['Air off heating coil', f1(A.Thc) + ' °C', A.Thc < 6 ? 'bad' : ''],
        ['Heat / cool', f0(A.Qh) + ' / ' + f0(A.Qc) + ' kW'],
      ]) + `<div class="acts">${A.frostTrip ? act('ahu-frost', 'Reset frost stat', 'warn') : ''}${A.fault ? act('ahu-fault', 'Reset AHU fault', 'warn') : ''}${act('eq:AHU-01', 'AHU panel & points')}</div>
      <p class="note">The supply fan holds the duct static pressure. When floors close their dampers, pressure rises and the fan slows down. One PI loop drives the heating and cooling valves in sequence.</p>`,
    };
  }

  /* ---------- Office floor ---------- */
  function floorView(B, n) {
    const F = B.floor(n);
    const Gt = {};
    const zoneBox = { NW: [40, 40, 460, 210], NE: [500, 40, 460, 210], SW: [40, 390, 460, 210], SE: [500, 390, 460, 210] };
    const rnd = OS.rng(n * 97 + 5);
    let s = `<rect x="40" y="40" width="920" height="560" fill="#0c1417"/>`;
    let glass = '';
    for (const z of F.zones) {
      const [x, y, w, h] = zoneBox[z.z];
      const k = z.z;
      const north = z.z[0] === 'N';
      Gt['fill' + k] = () => tempColor(z.T, B.fcuSp + z.adj);
      Gt['glow' + k] = () => z.light * 0.16;
      Gt['t' + k] = () => f1(z.Tmeas) + ' °C';
      Gt['m' + k] = () => z.mode + (z.comms ? '' : ' · NO COMMS');
      Gt['sp' + k] = () => 'SP ' + f1(z.sp) + ' · heat ' + f0(z.hv) + ' % · cool ' + f0(z.cv) + ' %';
      Gt['co2' + k] = () => 'CO₂ ' + f0(z.co2) + ' ppm · ' + f0(z.people) + ' people';
      Gt['fcu' + k] = () => (z.fanAct > 0 ? 'run' : '') + (z.faults.fanFail ? ' fault' : '');
      Gt['coil' + k] = () => (z.Qh > 0.3 ? '#ff7b3f' : z.Qc > 0.3 ? '#52b6ff' : '#3a4a50');
      Gt['win' + k] = () => (z.window ? 'glass open' : 'glass');
      Gt['comms' + k] = () => (z.comms ? 'on' : 'red');
      s += `<g data-eq="${z.id}"><rect class="zone" x="${x}" y="${y}" width="${w}" height="${h}" data-fill="fill${k}"/>`;
      s += `<rect class="glow" x="${x}" y="${y}" width="${w}" height="${h}" data-op="glow${k}" opacity="0"/>`;
      for (let i = 0; i < 14; i++) {
        const px = x + 30 + rnd() * (w - 60), py = y + 70 + rnd() * (h - 110);
        Gt[`p${k}${i}`] = ((ii) => () => ii < Math.round(z.people * 0.7))(i);
        s += `<g data-show="p${k}${i}"><circle class="person" cx="${px}" cy="${py}" r="5"/><path class="person" d="M${px - 6} ${py + 15}v-4a6 6 0 0112 0v4z" opacity=".8"/></g>`;
      }
      const fy = north ? y + 14 : y + h - 30;
      for (let i = 0; i < 3; i++) {
        const fx = x + 60 + i * 140;
        s += `<g class="fan ${''}" data-c="fcu${k}"><rect x="${fx}" y="${fy}" width="84" height="16" rx="3" fill="#0d1a1e" stroke="#5f8188" stroke-width="2"/><rect x="${fx + 6}" y="${fy + 5}" width="40" height="6" rx="2" data-fill="coil${k}" fill="#3a4a50"/><g transform="translate(${fx + 66} ${fy + 8})"><g class="blades">${blades(7)}</g></g></g>`;
      }
      const ly = north ? y + 52 : y + 36;
      s += T(x + 14, ly, 'FCU ' + n + '-' + k, 'lbl w') + V(x + 14, ly + 26, 't' + k, 'val big');
      s += V(x + 14, ly + 46, 'm' + k, 'small') + V(x + 14, ly + 64, 'sp' + k, 'small') + V(x + 14, ly + 82, 'co2' + k, 'small');
      s += `<circle class="led" cx="${x + w - 20}" cy="${ly - 6}" r="5" data-c="comms${k}"/>`;
      s += '</g>';
      for (let i = 0; i < 4; i++) glass += `<line x1="${x + 14 + i * (w / 4)}" y1="${north ? 40 : 600}" x2="${x + (i + 1) * (w / 4) - 8}" y2="${north ? 40 : 600}" class="glass" data-c="win${k}"/>`;
      if (!north) {
        Gt['sun' + k] = () => B.sim.sun(z.orient) * 0.9;
        for (let i = 0; i < 6; i++) s += `<line class="sunray" x1="${x + 40 + i * 70}" y1="636" x2="${x + 60 + i * 70}" y2="608" data-op="sun${k}"/>`;
      }
    }
    // Walls.
    s += `<rect class="wall" x="40" y="40" width="920" height="560"/><path class="wall" d="M40 250H960M40 390H960M500 40V250M500 390V600"/>` + glass;
    // Core.
    Gt.leakCls = () => (F.leakWet ? 'red' : 'on');
    Gt.leakT = () => (F.leakWet ? 'LEAK!' : 'dry');
    Gt.leakFill = () => (F.leakWet ? 'rgba(82,182,255,0.35)' : 'rgba(0,0,0,0)');
    Gt.wv = () => F.valveOpen * 100;
    Gt.wvT = () => (F.valveOpen > 0.95 ? 'water ON' : F.valveOpen < 0.05 ? 'water OFF' : 'moving');
    Gt.fcled = () => { const st = B.net.node('FC-' + n).status; return st === 'ok' ? 'on' : st === 'flaky' ? 'amber' : 'red'; };
    Gt.fcT = () => B.net.node('FC-' + n).status.toUpperCase();
    Gt.ltgT = () => F.lightMode;
    Gt.ltgled = () => (F.lightMode !== 'AUTO' || F.ltg.faults.ovrStuck ? 'amber' : F.zones.some((z) => z.light > 0) ? 'on' : '');
    Gt.em = () => f1(F.kw) + ' kW';
    Gt.hmf = () => f0(F.heatKwh) + ' kWh';
    Gt.fdRot = () => F.damper * 82;
    Gt.fdT = () => (!F.fireDamper ? 'FIRE CLOSED' : f0(F.damper * 100) + ' % open');
    Gt.wFlow = () => (F.leakFlow > 0.5 ? 'on' : '');
    const stairs = (x0) => `<g><rect x="${x0}" y="262" width="94" height="116" fill="#111b1f" stroke="#2b444c"/>${[0, 1, 2, 3, 4, 5, 6].map((i) => `<path d="M${x0 + 4} ${270 + i * 15}H${x0 + 90}" stroke="#22363c"/>`).join('')}${T(x0 + 47, 330, 'Stairs', 'small', 'middle')}</g>`;
    s += stairs(52);
    s += `<g data-eq="LEAK-${n}"><rect class="hit" x="154" y="258" width="180" height="124"/><rect x="158" y="262" width="172" height="116" fill="#0f1a1e" stroke="#2b444c"/><rect x="158" y="262" width="172" height="116" data-fill="leakFill" fill="rgba(0,0,0,0)"/>
      ${T(170, 284, 'WCs', 'lbl w')}<path d="M168 366H320" stroke="#f6b73c" stroke-width="3" stroke-dasharray="6 5"/>${T(170, 356, 'leak cable', 'small')}${led(314, 280, 'leakCls')}${V(220, 284, 'leakT', 'val')}</g>`;
    s += `<g><rect x="342" y="262" width="128" height="116" fill="#111b1f" stroke="#2b444c"/><rect x="352" y="276" width="50" height="88" fill="#0b1316" stroke="#4e666c"/><rect x="410" y="276" width="50" height="88" fill="#0b1316" stroke="#4e666c"/><path d="M377 276v88M435 276v88" stroke="#4e666c"/>${T(406, 374, 'Lifts', 'small', 'middle')}</g>`;
    s += `<rect x="480" y="258" width="358" height="124" fill="#0f191c" stroke="#2b444c"/>${T(488, 274, 'RISER CUPBOARD', 'small')}`;
    s += box(488, 282, 78, 42, 'NET:FC-' + n, 'FC-' + n, led(552, 296, 'fcled') + V(496, 316, 'fcT', 'small'));
    s += box(574, 282, 78, 42, 'LTG-' + n, 'Lights', led(638, 296, 'ltgled') + V(582, 316, 'ltgT', 'small'));
    s += meter(684, 303, 'EM-' + n) + V(706, 300, 'em', 'small') + T(706, 316, 'power', 'small');
    s += meter(684, 356, 'HMF-' + n) + V(706, 353, 'hmf', 'small') + T(706, 369, 'heat', 'small');
    s += pipe('M512 382V338', 'cw', 'wFlow') + valve(512, 364, 'WV-' + n, 'wv', '', true) + V(532, 358, 'wvT', 'small') + T(532, 374, 'water valve', 'small');
    s += damper(780, 330, 34, 'FD-' + n, 'fdRot') + V(830, 362, 'fdT', 'small', 'end') + T(830, 376, 'supply damper', 'small', 'end');
    s += stairs(850);
    s += T(40, 26, 'NORTH', 'small') + T(960, 26, F.vacant ? 'Vacant — to let' : F.tenant, 'lbl w', 'end');
    s += `<g transform="translate(500 20)"><path d="M0 -8l6 14h-12z" fill="#8aa4a9"/>${T(0, 18, 'N', 'small', 'middle')}</g>`;
    s += T(500, 632, 'SOUTH', 'small', 'middle');
    return {
      key: 'floor', floor: n, title: 'Level ' + n, level: F.vacant ? 'Vacant floor' : F.tenant, w: 1000, h: 640,
      svg: svgWrap(1000, 640, s), G: Gt,
      equips: () => [...F.zones.map((z) => z.id), 'LTG-' + n, 'LEAK-' + n, 'WV-' + n, 'FD-' + n, 'EM-' + n, 'HMF-' + n, 'NET:FC-' + n],
      trends: [
        F.zones.map((z) => ({ key: z.id + '.T', label: z.z })),
        F.zones.map((z) => ({ key: z.id + '.hv', label: z.z + ' heat' })),
        F.zones.map((z) => ({ key: z.id + '.co2', label: z.z })),
        [{ key: `L${n}.kw` }],
      ],
      side: () => kv([
        ['Tenant', F.vacant ? 'Vacant' : F.tenant],
        ['Occupied mode', F.occupiedNow() ? (F.optStart && !B.inSched('fcu') ? 'Yes (optimum start)' : 'Yes') : 'No'],
        ['People', f0(F.zones.reduce((s, z) => s + z.people, 0))],
        ['Average temperature', f1(F.avgT()) + ' °C'],
        ['Floor power', f1(F.kw) + ' kW'],
        ['Lighting', F.lightMode, F.lightMode !== 'AUTO' ? 'warnc' : ''],
        ['Floor controller', B.net.node('FC-' + n).status.toUpperCase(), B.net.node('FC-' + n).status === 'ok' ? 'good' : 'bad'],
        ['Leak detection', F.leakWet ? 'WET' : 'Dry', F.leakWet ? 'bad' : ''],
        ['Supply damper', F.fireDamper ? f0(F.damper * 100) + ' %' : 'FIRE CLOSED', F.fireDamper ? '' : 'bad'],
      ]) + `<p class="note">Each zone has an FCU controller on the floor network. Tap a zone to see its points, open a window or turn the tenant's setpoint knob. The riser cupboard holds the floor controller, meters, water valve and supply damper.</p>`,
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
      const offline = B.floors.filter((f) => !B.net.commsOK(f.node)).map((f) => 'L' + f.n);
      const fcuOff = B.zones.every((z) => z.fanAct === 0);
      const liftsHome = B.lifts.cars.every((c) => c.fault || c.state === 'NO POWER' || (c.state === 'FIRE RECALL' && Math.abs(c.pos - 3) < 0.05));
      return `<table class="ce"><tbody>
        ${row('AHU-01 stops and its dampers close', st(B.ahu.sf < 1 && B.ahu.dmp < 0.05, 45), 'hard-wired relay')}
        ${row('Floor fire dampers close', st(B.floors.every((f) => !f.fireDamper || f.damper < 0.15), 40), 'fire panel')}
        ${row('FCU fans stop', st(fcuOff, 20), offline.length ? 'BMS broadcast — cannot reach ' + offline.join(', ') : 'BMS broadcast')}
        ${row('Lifts return to ground', st(liftsHome, 60), 'lift controllers')}
        ${row('Plant room gas valve closes', Fi.zone === 'B3' ? st(!Fi.gasOK, 5) : 'na', 'plant room fires only')}
        ${row('Everyone leaves the building', B.evac > 0.97 ? 'ok' : 'wip', f0(B.evac * 100) + ' % out')}
      </tbody></table>`;
    };
    return {
      key: 'fire', title: 'Reception', level: 'Ground · fire alarm panel', html: true,
      render: () => `<div class="html-view">
        <h3 class="sec">Fire alarm panel</h3>
        <div class="firepanel">${zones.map((z) => `<div class="fz ${Fi.active && Fi.zone === z ? 'on' : ''}"><i></i>${z}</div>`).join('')}</div>
        <div class="acts">
          ${Fi.active ? (Fi.silenced ? '' : act('fire-silence', 'Silence sounders', 'warn')) + act('fire-reset', 'Reset panel', 'danger') : `<label class="row-ctl"><span>Test: break a glass on</span><select id="fire-zone">${zones.map((z) => `<option ${z === 'L2' ? 'selected' : ''}>${z}</option>`).join('')}</select>${act('fire-test', 'Activate', 'danger')}</label>`}
        </div>
        <h3 class="sec">Cause &amp; effect</h3>
        <div id="ce-live">${ce()}</div>
        <p class="note">The fire panel tells the building what to do. The BMS input is fail-safe: the contact opens on fire, so a broken wire also looks like a fire.</p>
      </div>`,
      live: () => ({ '#ce-live': ce() }),
      equips: () => ['FIRE', 'GSV-01', ...B.floors.map((f) => 'FD-' + f.n)], trends: [],
      side: () => kv([
        ['Panel', Fi.active ? 'FIRE — zone ' + Fi.zone : 'Normal', Fi.active ? 'bad' : 'good'],
        ['Sounders', Fi.active ? (Fi.silenced ? 'Silenced' : 'SOUNDING') : 'Off'],
        ['Evacuation', B.evac > 0.05 ? f0(B.evac * 100) + ' % out' : 'Building normal'],
        ['Gas valve', Fi.gasOK ? 'Open' : 'CLOSED', Fi.gasOK ? '' : 'bad'],
      ]) + `<p class="note">After a reset, check that everything really came back: AHU, floor dampers and the gas valve if the fire was in the plant room.</p>`,
    };
  }

  /* ---------- Head end (HTML) ---------- */
  function head(B, ui) {
    const tab = ui.headTab || 'alarms';
    const alarmsHtml = () => {
      const list = B.sim.alarms.list.slice(0, 80);
      if (!list.length) return '<p class="note">No alarms. The building is healthy.</p>';
      return `<ul class="alist">${list.map((a) => `<li class="${a.active ? '' : 'cleared'} ${a.ack ? '' : 'unack'}"><span class="tm">${OS.hhmm(a.t)}</span><i class="pr pr${a.pri}"></i><span class="tx">${a.text}${a.active ? '' : ' · cleared ' + OS.hhmm(a.tClear)}</span>${a.loc ? `<button class="go" data-act="go:${a.loc}">Go</button>` : '<span></span>'}</li>`).join('')}</ul>`;
    };
    const energyHtml = () => {
      const max = Math.max(10, ...B.floors.map((f) => f.kw));
      return `<div class="grid2">
        <div class="tile"><small>Incomer</small><b>${f0(B.lv.kw)} kW</b><span>${f0(B.lv.today)} kWh today</span></div>
        <div class="tile"><small>Gas (boilers)</small><b>${f0(B.gasKw)} kW</b><span>${f0(B.sim.stats.gasKwh)} kWh since start</span></div>
        <div class="tile"><small>Heat meter</small><b>${f0(B.lthw.hm.kw)} kW</b><span>${f0(B.lthw.hm.today)} kWh today</span></div>
        <div class="tile"><small>Cooling meter</small><b>${f0(B.chw.hm.kw)} kW</b><span>${f0(B.chw.hm.today)} kWh today</span></div>
        <div class="tile"><small>Water</small><b>${f1(B.water.flow)} L/min</b><span>${f1(B.water.today / 1000)} m³ today</span></div>
        <div class="tile"><small>Mechanical plant</small><b>${f0(B.mechKw)} kW</b><span>pumps, fans, chillers, lifts</span></div>
      </div><h3 class="sec">Floor sub-meters</h3><div class="bars">${B.floors.slice().reverse().map((f) => `<div class="bar"><span>Level ${f.n}</span><i style="width:${(100 * f.kw) / max}%"></i><em>${f1(f.kw)} kW</em></div>`).join('')}</div>`;
    };
    const schedHtml = () => {
      const st = (k, l) => `<div class="row"><span><b>${l}</b><br><span class="legend-note">Weekdays</span></span>
        <span class="stepper"><button data-act="sch:${k}:on:-0.5" aria-label="Earlier start">−</button><b>${hm(B.sched[k].on)}</b><button data-act="sch:${k}:on:0.5" aria-label="Later start">+</button></span>
        <span class="stepper"><button data-act="sch:${k}:off:-0.5" aria-label="Earlier stop">−</button><b>${hm(B.sched[k].off)}</b><button data-act="sch:${k}:off:0.5" aria-label="Later stop">+</button></span></div>`;
      return `<div class="sched">${st('ahu', 'AHU-01 time schedule')}${st('fcu', 'FCU occupied time')}${st('lights', 'Lighting time schedule')}
        <div class="row"><span><b>Optimum start</b><br><span class="legend-note">Starts cold floors early so they are warm at opening</span></span><span></span><button class="switch ${B.sched.opt ? 'on' : ''}" data-act="opt" aria-label="Optimum start"></button></div>
        <div class="row"><span><b>FCU setpoint</b><br><span class="legend-note">Whole building</span></span><span></span><span class="stepper"><button data-act="fsp:-0.5" aria-label="Lower">−</button><b>${f1(B.fcuSp)} °C</b><button data-act="fsp:0.5" aria-label="Higher">+</button></span></div>
        <div class="row"><span><b>Leak auto-isolate</b><br><span class="legend-note">Close a floor's water valve on a leak alarm</span></span><span></span><button class="switch ${B.autoIsolate ? 'on' : ''}" data-act="iso" aria-label="Leak auto-isolate"></button></div></div>`;
    };
    const ovrHtml = () => {
      const list = B.overrides();
      if (!list.length) return '<p class="note">Nothing is in override. Every point is under automatic control.</p>';
      const fmt = (v) => (v === true ? 'ON' : v === false ? 'OFF' : typeof v === 'number' ? f1(v) : String(v));
      return `<p class="note">Points forced from the head end. They stay like this until someone releases them.</p><ul class="alist">${list.map((o) => `<li><span class="tm">${o.tag}</span><i class="pr pr2"></i><span class="tx">${o.name} — held at <b>${fmt(o.v)}</b></span><button class="go" data-act="rel:${o.id}|${o.tag}">Release</button></li>`).join('')}</ul>`;
    };
    const hm = (h) => OS.pad2(Math.floor(h)) + ':' + OS.pad2(Math.round((h % 1) * 60));
    const netSvg = () => {
      // HEAD → switch → outstations; router → floor controllers daisy-chained up the riser.
      const pos = { HEAD: [80, 430], 'SW-01': [200, 430], 'OS-01': [330, 560], 'OS-02': [330, 500], 'OS-03': [330, 60], 'OS-04': [330, 370], 'RTR-01': [430, 470] };
      for (let n = 1; n <= 8; n++) pos['FC-' + n] = [560, 440 - n * 46];
      let s = '';
      const line = (a, b, cls) => { const [x1, y1] = pos[a], [x2, y2] = pos[b]; s += `<path class="${cls}" d="M${x1} ${y1}H${(x1 + x2) / 2}V${y2}H${x2}" fill="none"/>`; };
      line('HEAD', 'SW-01', 'nl'); ['OS-01', 'OS-02', 'OS-03', 'OS-04', 'RTR-01'].forEach((id) => line('SW-01', id, 'nl'));
      s += `<path class="nt" d="M430 470H560V${pos['FC-8'][1]}" fill="none"/>`;
      for (const nd of B.net.nodes) {
        const [x, y] = pos[nd.id];
        const col = nd.status === 'ok' ? '#48e3c9' : nd.status === 'flaky' ? '#f6b73c' : '#ff5a50';
        s += `<g data-eq="NET:${nd.id}" style="cursor:pointer"><rect x="${x - 34}" y="${y - 16}" width="${nd.kind === 'fc' ? 170 : 108}" height="32" rx="6" fill="#0b1417" stroke="${col}" stroke-width="2"/><text x="${x - 26}" y="${y + 5}" fill="#fff" font-size="14" font-weight="600">${nd.id}</text>${nd.kind === 'fc' ? `<text x="${x + 40}" y="${y + 5}" fill="#8aa4a9" font-size="13">${OS.f0(nd.ema * 100)} % err</text>` : ''}</g>`;
      }
      s += `<g id="pkts"></g>`;
      return `<svg class="netsvg sv" viewBox="0 0 760 600">${s}<style>.nl{stroke:rgba(72,227,201,.5);stroke-width:2}.nt{stroke:rgba(246,183,60,.7);stroke-width:2;stroke-dasharray:6 4}</style>${T(560, 470, '', '')}<text x="600" y="476" class="small">MS/TP trunk up the riser</text><text x="20" y="30" class="small">IP network</text></svg>`;
    };
    const body = () => {
      if (tab === 'alarms') return `<div class="acts">${act('ackall', 'Acknowledge all')}</div><div id="he-live">${alarmsHtml()}</div>`;
      if (tab === 'net') return `<p class="note">The head end polls every device in turn. Tap a device to ping it, trace the route to it, or inspect it.</p>${netSvg()}`;
      if (tab === 'energy') return `<div id="he-live">${energyHtml()}</div>`;
      if (tab === 'sched') return schedHtml();
      if (tab === 'ovr') return `<div id="he-live">${ovrHtml()}</div>`;
      return '';
    };
    return {
      key: 'head', title: 'BMS head end', level: 'Ground · security office', html: true,
      render: () => `<div class="html-view"><div class="he-tabs">${[['alarms', 'Alarms'], ['net', 'Network'], ['energy', 'Energy'], ['sched', 'Schedules'], ['ovr', 'Overrides (' + B.overrides().length + ')']].map(([k, l]) => `<button data-act="htab:${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>${body()}</div>`,
      live: () => (tab === 'alarms' ? { '#he-live': alarmsHtml() } : tab === 'energy' ? { '#he-live': energyHtml() } : tab === 'ovr' ? { '#he-live': ovrHtml() } : {}),
      netPos: tab === 'net',
      equips: () => B.net.nodes.map((n) => 'NET:' + n.id), trends: [[{ key: 'kw' }, { key: 'gas' }], [{ key: 'lthw.kw' }, { key: 'chw.kw' }], [{ key: 'water.flow' }]],
      side: () => kv([
        ['Active alarms', B.sim.alarms.count(), B.sim.alarms.count() ? 'bad' : 'good'],
        ['Unacknowledged', B.sim.alarms.unacked()],
        ['Open tickets', B.sim.tickets.open.length],
        ['Devices offline', B.net.nodes.filter((n) => n.status === 'offline').length],
        ['Points in override', B.overrides().length, B.overrides().length ? 'warnc' : ''],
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

  function benchView(B, ui) {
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
      render: () => `<div class="html-view bench-host"><div class="bench"><div class="bcol l">${hmi}${dmm}</div><div class="bcol r">${rig}${trend}${fault}</div></div></div>`,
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

  OS.VIEWS = { energy, ahu, floor: floorView, chw, lv, water, sump, lifts, fire, head, bench: benchView };
})(typeof window !== 'undefined' ? window : globalThis);
