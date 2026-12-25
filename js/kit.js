/* Outstation — plant close up. Tap a piece of kit in a room and you are standing in front of it: the pump, the
   valve, the fan, drawn as they are, with their own switches, levers, handwheels and lamps to operate by hand.
   What the BMS makes of it is on the laptop (Points); its wiring is in its controller's panel. */
(function (G) {
  const OS = G.OS;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const { f0, f1, clamp } = OS;

  // Software objects (duty/standby, schedules, summaries) have nothing to stand in front of: they open on the laptop.
  const LOGICAL = new Set(['ds', 'chw', 'dhw', 'comms', 'changing', 'bins', 'lifts']);
  const ART = {
    pump: 'pump', boiler: 'boiler', chiller: 'chiller', crac: 'unit', fan: 'fan', hrwheel: 'wheel',
    'coil-h': 'valve', 'coil-c': 'valve', dhwvalve: 'valve', balvalve: 'valve', lthw: 'valve',
    damper: 'damper', firedamper: 'damper', sensor: 'sensor', levelsensor: 'sensor', froststat: 'sensor', dpt: 'dpt',
    isovalve: 'lever', gasvalve: 'lever', water: 'lever', kgasvalve: 'lever', tank: 'tank', fcu: 'fcu', filter: 'filter',
    elecmeter: 'meter', heatmeter: 'meter', watermeter: 'meter', pressunit: 'unit', generator: 'unit',
  };
  const K = (OS.Kit = {});
  K.physical = (eq) => !!eq && !LOGICAL.has(eq.type);

  /* ---------- Live values, read the same way whatever the kit ---------- */
  const pts = (eq) => { try { return eq.points(); } catch (e) { return []; } };
  const ptv = (eq, re) => { const p = pts(eq).find((x) => re.test(x.tag)); try { return p ? p.get() : undefined; } catch (e) { return undefined; } };
  const running = (eq) => {
    if (eq.type === 'fcu') return (eq.fanAct || 0) > 0;
    if (eq.run !== undefined) return !!eq.run;
    const v = ptv(eq, /^(RUN|.*-RUN|PROV|.*DPS|ON)$/);
    return v === true || (typeof v === 'number' && v > 0);
  };
  const tripped = (eq) => !!(eq.trip || eq.lockout || (eq.faults && (eq.faults.overload || eq.faults.seized)));
  const posOf = (eq, k) => {
    const h = eq.hpos ? eq.hpos(k || 'pos') : null;
    if (h != null) return h;
    if (eq.type === 'fcu') return k === 'posC' ? eq.cv : eq.hv;
    const p = pts(eq).find((x) => x.kind === 'AO' || /POS|VLV|-V$/.test(x.tag));
    let v;
    try { v = p ? p.get() : 0; } catch (e) { v = 0; }
    return typeof v === 'number' ? v : v ? 100 : 0;
  };
  const firstAI = (eq) => {
    const p = pts(eq).find((x) => x.kind === 'AI');
    if (!p) return null;
    let v;
    try { v = p.get(); } catch (e) { v = undefined; }
    return typeof v === 'number' ? { v, u: p.units || '' } : null;
  };
  const fmt = (r) => (!r ? '' : (Math.abs(r.v) >= 100 ? f0(r.v) : f1(r.v)) + (r.u ? ' ' + r.u : ''));
  // What the label on a temperature sensor says: the kind actually fitted, not what the drawings show.
  const sensorType = (eq, tag) => {
    const io = eq.B.io;
    if (!io) return '';
    const t = tag ? io.at(eq.id + '|' + tag) : io.termsOf(eq.id).find((x) => x.io === 'UI' && x.sig === 'ntc');
    return t && t.sig === 'ntc' ? OS.CURVES[io.devOf(t)].name : '';
  };

  /* ---------- Drawing helpers ---------- */
  const T = (x, y, s, cls = '', extra = '') => `<text x="${x}" y="${y}" class="${cls}" ${extra}>${esc(s)}</text>`;
  function defs() {
    return `<defs>
      <linearGradient id="kWall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a3237"/><stop offset="1" stop-color="#1b2125"/></linearGradient>
      <linearGradient id="kFloor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a4247"/><stop offset="1" stop-color="#262c30"/></linearGradient>
      <linearGradient id="kSteel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c9d1d5"/><stop offset=".5" stop-color="#8f999e"/><stop offset="1" stop-color="#b8c1c5"/></linearGradient>
      <linearGradient id="kBlue" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#1d5aa0"/><stop offset=".5" stop-color="#3b86d6"/><stop offset="1" stop-color="#1d5aa0"/></linearGradient>
      <linearGradient id="kGreen" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2d6b3a"/><stop offset=".5" stop-color="#4aa35e"/><stop offset="1" stop-color="#2d6b3a"/></linearGradient>
      <linearGradient id="kCase" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e5e8e2"/><stop offset="1" stop-color="#b9beb6"/></linearGradient>
      <linearGradient id="kRed" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8e2a20"/><stop offset=".5" stop-color="#c8463a"/><stop offset="1" stop-color="#8e2a20"/></linearGradient>
      <linearGradient id="kPipeH" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7a2a1d"/><stop offset=".45" stop-color="#c24a35"/><stop offset="1" stop-color="#6a2318"/></linearGradient>
      <linearGradient id="kPipeC" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#173d63"/><stop offset=".45" stop-color="#3a78b4"/><stop offset="1" stop-color="#143656"/></linearGradient>
      <linearGradient id="kPipeG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7d6a12"/><stop offset=".45" stop-color="#e0c23a"/><stop offset="1" stop-color="#6d5c10"/></linearGradient>
      <linearGradient id="kDuct" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a9b2b7"/><stop offset=".5" stop-color="#d7dde0"/><stop offset="1" stop-color="#9aa3a8"/></linearGradient>
    </defs>`;
  }
  const pipe = (x1, y1, x2, y2, fill = 'url(#kPipeH)', r = 13) => (y1 === y2 ? `<rect x="${Math.min(x1, x2)}" y="${y1 - r}" width="${Math.abs(x2 - x1)}" height="${2 * r}" fill="${fill}"/>` : `<rect x="${x1 - r}" y="${Math.min(y1, y2)}" width="${2 * r}" height="${Math.abs(y2 - y1)}" fill="${fill}"/>`);
  // What a calibrated thermometer (or a dipstick) would read next to a sensor: the real value, whatever the BMS says.
  const TRUE = { 'TT-LTHW': (B) => B.lthw.T, 'AHU-01.SAT': (B) => B.ahu.Tsa, 'OAT-01': (B) => B.oat, 'DHW.TT': (B) => B.dhw.Tt, 'TT-COMMS': (B) => B.comms.T, 'TT-PIPE': (B) => B.chg.Tp, 'LS-01': (B) => B.sump.level, 'AHU-01.FS': (B) => B.ahu.Thc };
  K.trueOf = (eq) => { const f = TRUE[eq.id]; try { return f ? f(eq.B) : null; } catch (e) { return null; } };
  const lamp = (x, y, key, col, lab) => `<g><circle cx="${x}" cy="${y}" r="9" class="klamp ${col}" data-c="${key}"/><circle cx="${x - 3}" cy="${y - 3}" r="2.5" fill="#fff" opacity=".35"/>${lab ? T(x, y + 24, lab, 'k-s c') : ''}</g>`;
  const lcd = (x, y, w, key, lab) => `<g><rect x="${x}" y="${y}" width="${w}" height="30" rx="3" fill="#0d1a13" stroke="#000"/><text x="${x + w - 8}" y="${y + 22}" class="k-lcd" text-anchor="end" data-t="${key}">--</text>${lab ? T(x + 6, y - 5, lab, 'k-s') : ''}</g>`;

  /* ---------- The kit itself, by kind ---------- */
  // Each draws into a 560 × 460 box with its own live values, through ctx.g(name, fn) → a binder key.
  const KINDS = {
    pump(eq, c) {
      const run = c.g('run', () => (running(eq) ? 'on' : '') + (eq.spd > 66 ? ' fast' : eq.spd > 0 && eq.spd < 40 ? ' slow' : ''));
      let s = `<rect x="40" y="370" width="480" height="24" rx="3" fill="#3b4246"/><rect x="60" y="394" width="20" height="50" fill="#2b3134"/><rect x="480" y="394" width="20" height="50" fill="#2b3134"/>`;
      // Suction into the eye of the pump from the left; discharge out of the top of the casing.
      s += pipe(0, 285, 150, 285) + pipe(250, 190, 560, 190);
      s += `<rect x="222" y="140" width="56" height="70" fill="url(#kRed)" stroke="#5a1a12" stroke-width="2"/>`;
      // The casing (volute), with the impeller seen spinning through a sight glass.
      s += `<circle cx="220" cy="285" r="92" fill="url(#kRed)" stroke="#5a1a12" stroke-width="3"/><circle cx="220" cy="285" r="56" fill="#3a1410" stroke="#5a1a12" stroke-width="3"/>`;
      s += `<g class="kspin" data-c="${run}" style="transform-origin:220px 285px">${[0, 60, 120, 180, 240, 300].map((a) => `<path d="M220 285l${(48 * Math.cos((a * Math.PI) / 180)).toFixed(1)} ${(48 * Math.sin((a * Math.PI) / 180)).toFixed(1)}" stroke="#d6745f" stroke-width="7" stroke-linecap="round"/>`).join('')}<circle cx="220" cy="285" r="12" fill="#8e2a20"/></g>`;
      s += `<rect x="185" y="372" width="70" height="10" fill="#5a1a12"/>`;
      // Coupling guard and motor.
      s += `<rect x="312" y="256" width="58" height="60" fill="url(#kSteel)" stroke="#555"/><rect x="370" y="236" width="160" height="100" rx="10" fill="url(#kBlue)" stroke="#123a66" stroke-width="2"/>${[0, 1, 2, 3, 4, 5, 6].map((i) => `<path d="M${384 + i * 20} 238v96" stroke="#123a66" stroke-width="2" opacity=".6"/>`).join('')}<rect x="420" y="218" width="60" height="20" rx="3" fill="#1d4a80"/>${T(450, 292, (eq.kw || 2.2) + ' kW', 'k-plate c')}<rect x="370" y="336" width="160" height="34" fill="#2b3134"/>`;
      // Its differential pressure switch, proving flow across the pump.
      s += `<rect x="60" y="110" width="76" height="60" rx="6" fill="#d8dcd5" stroke="#777"/>${T(98, 132, 'DPS', 'k-s c dark')}<circle cx="98" cy="150" r="7" class="klamp g" data-c="${c.g('prov', () => (eq._prov || eq.proven ? 'on' : ''))}"/><path d="M72 170C72 220 90 260 100 272M124 170C124 186 200 176 250 180" stroke="#c9ced1" stroke-width="3" fill="none"/>`;
      if (eq.vsd) s += `<rect x="320" y="24" width="170" height="134" rx="6" fill="#30363a" stroke="#111"/>${T(405, 46, 'INVERTER', 'k-s c lt')}${lcd(336, 58, 138, c.g('hz', () => (running(eq) ? f1((eq.spd || 0) * 0.5) + ' Hz' : '0.0 Hz')))}<circle cx="356" cy="122" r="9" class="klamp g" data-c="${run}"/>${T(356, 146, 'RUN', 'k-s c lt')}<circle cx="404" cy="122" r="9" class="klamp r" data-c="${c.g('trip', () => (tripped(eq) ? 'on' : ''))}"/>${T(404, 146, 'FAULT', 'k-s c lt')}`;
      else s += `<g>${lamp(370, 80, run, 'g', 'RUN')}${lamp(420, 80, c.g('trip', () => (tripped(eq) ? 'on' : '')), 'r', 'TRIP')}</g>`;
      return s;
    },
    boiler(eq, c) {
      const fire = c.g('fire', () => (eq.fire > 0 ? 1 : 0));
      let s = `<rect x="150" y="20" width="260" height="420" rx="8" fill="url(#kCase)" stroke="#888" stroke-width="2"/><rect x="170" y="50" width="220" height="110" rx="6" fill="#2a3134"/>`;
      s += lcd(190, 70, 120, c.g('tf', () => f1(eq.Tf != null ? eq.Tf : eq.B.lthw.T || 0) + ' °C'), '') + `${lamp(340, 85, c.g('lock', () => (eq.lockout ? 'on' : '')), 'r', '')}${T(340, 112, 'LOCKOUT', 'k-s c lt')}${lamp(370, 85, c.g('burn', () => (eq.fire > 0 ? 'on' : '')), 'a', '')}${T(370, 140, 'BURNER', 'k-s c lt')}`;
      s += `<rect x="215" y="200" width="130" height="110" rx="10" fill="#120806" stroke="#555" stroke-width="3"/><g data-show="${fire}" class="kflame"><path d="M280 300c-40-20-30-60 0-86 30 26 40 66 0 86z" fill="#ff9a2e" opacity=".9"/><path d="M280 300c-18-10-14-34 0-48 14 14 18 38 0 48z" fill="#ffe28a"/></g>`;
      s += `<circle cx="210" cy="370" r="30" fill="#f4f4f0" stroke="#666" stroke-width="3"/><path d="M210 370l${c.raw('-14 -18')}" stroke="#c62828" stroke-width="3" data-tr="${c.g('pressRot', () => `rotate(${clamp(((eq.B.pu ? eq.B.pu.P : 1.5) / 4) * 270 - 135, -135, 135)} 210 370)`)}"/>${T(210, 415, 'bar', 'k-s c dark')}`;
      s += pipe(410, 120, 560, 120) + pipe(410, 360, 560, 360, 'url(#kPipeC)') + `<path d="M410 90v60" stroke="#f0c23a" stroke-width="10"/>`;
      return s;
    },
    chiller(eq, c) {
      const run = c.g('run', () => (running(eq) ? 'on' : ''));
      let s = `<rect x="30" y="140" width="500" height="250" rx="8" fill="#d9ddd8" stroke="#888" stroke-width="2"/>`;
      for (let i = 0; i < 3; i++) s += `<circle cx="${120 + i * 160}" cy="140" r="58" fill="#2f363a" stroke="#666" stroke-width="3"/><g class="kspin" data-c="${run}" style="transform-origin:${120 + i * 160}px 140px">${[0, 90, 180, 270].map((a) => `<path d="M${120 + i * 160} 140l${(50 * Math.cos((a * Math.PI) / 180)).toFixed(1)} ${(50 * Math.sin((a * Math.PI) / 180)).toFixed(1)}" stroke="#aab3b8" stroke-width="10" stroke-linecap="round"/>`).join('')}</g>`;
      for (let x = 40; x < 520; x += 12) s += `<path d="M${x} 210v170" stroke="#9aa2a6" stroke-width="1.4"/>`;
      s += `<rect x="360" y="230" width="150" height="110" rx="6" fill="#2a3134"/>${lcd(375, 250, 120, c.g('lwt', () => f1(eq.B.chw.T || 0) + ' °C'))}${lamp(395, 312, run, 'g')}${lamp(440, 312, c.g('lock', () => (eq.lockout ? 'on' : '')), 'r')}`;
      return s + pipe(0, 420, 200, 420, 'url(#kPipeC)') + pipe(360, 420, 560, 420, 'url(#kPipeC)');
    },
    fan(eq, c) {
      const run = c.g('run', () => (running(eq) ? 'on' : ''));
      let s = `<path d="M110 250a140 140 0 1 1 250 90h100v-90h-80" fill="#b4bcc0" stroke="#5d666b" stroke-width="3"/><circle cx="240" cy="250" r="96" fill="#5d666b"/>`;
      s += `<g class="kspin" data-c="${run}" style="transform-origin:240px 250px">${Array.from({ length: 12 }, (_, i) => { const a = (i * 30 * Math.PI) / 180; return `<path d="M${(240 + 30 * Math.cos(a)).toFixed(1)} ${(250 + 30 * Math.sin(a)).toFixed(1)}L${(240 + 88 * Math.cos(a + 0.3)).toFixed(1)} ${(250 + 88 * Math.sin(a + 0.3)).toFixed(1)}" stroke="#c9d0d4" stroke-width="7" stroke-linecap="round"/>`; }).join('')}</g>`;
      s += `<rect x="150" y="400" width="200" height="30" fill="#3b4246"/><rect x="380" y="330" width="110" height="80" rx="10" fill="url(#kBlue)"/><path d="M240 250L430 370" stroke="#222" stroke-width="5"/>`;
      return s + `<g>${lamp(470, 120, run, 'g', 'RUN')}</g>`;
    },
    wheel(eq, c) {
      const run = c.g('run', () => (running(eq) ? 'on' : ''));
      return `<rect x="60" y="20" width="440" height="420" rx="6" fill="#c3cacd" stroke="#666"/><circle cx="280" cy="230" r="190" fill="#8a9296" stroke="#444" stroke-width="4"/><g class="kspin slow" data-c="${run}" style="transform-origin:280px 230px">${Array.from({ length: 16 }, (_, i) => `<path d="M280 230l${(186 * Math.cos((i * 22.5 * Math.PI) / 180)).toFixed(1)} ${(186 * Math.sin((i * 22.5 * Math.PI) / 180)).toFixed(1)}" stroke="#6d757a" stroke-width="3"/>`).join('')}<circle cx="280" cy="230" r="30" fill="#444"/></g><rect x="420" y="380" width="70" height="44" rx="6" fill="url(#kBlue)"/>`;
    },
    valve(eq, c) {
      const k = (eq.hands && Object.keys(eq.hands).find((x) => eq.hands[x].kind === 'pos')) || 'pos';
      const pos = c.g('pos', () => `translate(0 ${-0.6 * clamp(posOf(eq, k), 0, 100)})`);
      const cold = /coil-c|chw/.test(eq.type) || /cool/i.test(eq.name);
      let s = pipe(0, 330, 560, 330, cold ? 'url(#kPipeC)' : 'url(#kPipeH)', 16);
      s += `<path d="M210 300h140l-20 30 20 30h-140l20 -30z" fill="#6d757a" stroke="#333" stroke-width="2"/><rect x="262" y="160" width="36" height="140" fill="#9aa3a8"/>`;
      s += `<g data-tr="${pos}"><rect x="275" y="180" width="10" height="90" fill="#dfe5e8"/></g>`;
      s += `<rect x="200" y="40" width="160" height="130" rx="10" fill="#e8e9e3" stroke="#777" stroke-width="2"/>${T(280, 64, 'ACTUATOR', 'k-s c dark')}${T(280, 80, '24 V AC · 0–10 V', 'k-s c dark')}`;
      s += `<rect x="218" y="96" width="124" height="14" rx="7" fill="#bfc4bc"/><rect x="218" y="96" height="14" rx="7" fill="#f0b323" data-w="${c.g('posw', () => clamp(posOf(eq, k), 0, 100))}" data-w0="124" width="0"/>${T(280, 136, '', 'k-plate c dark', `data-t="${c.g('post', () => f0(posOf(eq, k)) + ' % open')}"`)}`;
      return s;
    },
    damper(eq, c) {
      const k = (eq.hands && Object.keys(eq.hands).find((x) => eq.hands[x].kind === 'pos')) || 'pos';
      let s = `<rect x="40" y="110" width="480" height="250" fill="url(#kDuct)" stroke="#6b7479" stroke-width="3"/><rect x="70" y="135" width="420" height="200" fill="#1d2326"/>`;
      // Seen from the front, a blade turning on its spindle shows its full face when shut and only its edge when open.
      for (let i = 0; i < 5; i++) {
        const y = 155 + i * 40;
        s += `<g data-tr="${c.g('blade' + i, () => { const k2 = Math.max(0.08, Math.cos((clamp(posOf(eq, k), 0, 100) / 100) * Math.PI / 2)); return `matrix(1 0 0 ${k2.toFixed(3)} 0 ${(y * (1 - k2)).toFixed(2)})`; })}"><rect x="75" y="${y - 19}" width="410" height="38" fill="#a8b1b6" stroke="#6d767b"/><path d="M75 ${y}h410" stroke="#7e878c" stroke-width="3"/></g>`;
      }
      s += `<path d="M280 120v230" stroke="#5d666b" stroke-width="4" opacity=".0"/>`;
      s += `<rect x="500" y="200" width="56" height="90" rx="8" fill="#e8e9e3" stroke="#777"/>${T(528, 312, '', 'k-plate c', `data-t="${c.g('post', () => f0(posOf(eq, k)) + ' %')}"`)}`;
      return s;
    },
    sensor(eq, c) {
      const duct = /SAT|OAT|ROOM|PIPE|COMMS/.test(eq.id) && !/LTHW|DHW/.test(eq.id);
      let s = duct ? `<rect x="0" y="260" width="560" height="160" fill="url(#kDuct)" stroke="#6b7479" stroke-width="3"/>` : pipe(0, 360, 560, 360, 'url(#kPipeH)', 30);
      s += `<rect x="268" y="${duct ? 200 : 220}" width="24" height="${duct ? 160 : 120}" fill="#c9d0d4" stroke="#666"/><rect x="200" y="70" width="160" height="140" rx="10" fill="#e3e6e0" stroke="#777" stroke-width="2"/>`;
      s += `<rect x="215" y="85" width="130" height="80" rx="4" fill="#cfd3cc"/>${eq.type === 'levelsensor' ? T(280, 192, '4–20 mA', 'k-s c dark') : T(280, 192, '', 'k-s c dark', `data-t="${c.g('stype', () => sensorType(eq) || '10k NTC')}"`)}`;
      s += `<circle cx="250" cy="125" r="8" fill="#c9d0d4" stroke="#666"/><circle cx="310" cy="125" r="8" fill="#c9d0d4" stroke="#666"/>`;
      // Its two wires, from the terminals down the cable gland — loose or bridged when someone has been at it.
      const h = eq.hand && eq.hand.sens;
      s += h === 'open' ? `<path d="M250 210c-20 30-50 40-80 30" stroke="#c8372d" stroke-width="4" fill="none"/><path d="M310 210c20 30 50 40 80 26" stroke="#1d1d1d" stroke-width="4" fill="none"/><circle cx="170" cy="240" r="4" fill="#d6902e"/><circle cx="390" cy="236" r="4" fill="#d6902e"/>`
        : `<path d="M250 133v77" stroke="#c8372d" stroke-width="4"/><path d="M310 133v77" stroke="#1d1d1d" stroke-width="4"/>${h === 'short' ? '<path d="M250 150h60" stroke="#c9b13a" stroke-width="4"/>' : ''}`;
      const r = firstAI(eq);
      if (r && K.trueOf(eq) != null) s += `<g><rect x="408" y="64" width="138" height="100" rx="8" fill="#f0b323" stroke="#7a5a10"/>${T(477, 84, eq.type === 'levelsensor' ? 'DIPSTICK' : 'YOUR THERMOMETER', 'k-s c dark')}${lcd(420, 94, 114, c.g('true', () => { const t = K.trueOf(eq); return t != null ? f1(t) + ' ' + ((firstAI(eq) || {}).u || '') : '—'; }))}${T(477, 150, 'compare with the BMS', 'k-s c dark')}</g>`;
      return s;
    },
    dpt(eq, c) {
      let s = pipe(0, 380, 560, 380, 'url(#kPipeH)', 22);
      s += `<rect x="190" y="70" width="180" height="160" rx="10" fill="#dfe2dc" stroke="#777" stroke-width="2"/>${T(280, 100, 'DIFF. PRESSURE', 'k-s c dark')}${T(280, 116, 'TRANSMITTER 4–20 mA', 'k-s c dark')}`;
      s += `<path d="M230 230c0 60-80 80-90 150M330 230c0 60 80 80 90 150" stroke="#c9ced1" stroke-width="5" fill="none"/>`;
      return s;
    },
    lever(eq, c) {
      const k = Object.keys(eq.hands || {}).find((x) => eq.hands[x].kind === 'shut') || 'shut';
      const gas = /gas/.test(eq.type);
      let s = pipe(0, 300, 560, 300, gas ? 'url(#kPipeG)' : 'url(#kPipeC)', 22);
      s += `<rect x="220" y="250" width="120" height="100" rx="14" fill="#8a7a3a" stroke="#4d4320" stroke-width="3"/><circle cx="280" cy="250" r="16" fill="#555"/>`;
      s += `<g data-tr="${c.g('lever', () => (eq.hand[k] ? 'rotate(-90 280 250)' : ''))}"><rect x="280" y="240" width="200" height="20" rx="8" fill="${gas ? '#f0c23a' : '#d43c2f'}" stroke="#333"/></g>`;
      if (eq.type === 'gasvalve' || eq.type === 'kgasvalve') s += `<rect x="60" y="120" width="120" height="90" rx="8" fill="#2b3134"/>${T(120, 150, 'SOLENOID', 'k-s c lt')}${lamp(120, 180, c.g('open', () => (ptv(eq, /OPEN/) ? 'on' : '')), 'g')}`;
      return s;
    },
    tank(eq, c) {
      return `<rect x="60" y="40" width="440" height="380" rx="10" fill="#3a5d6e" stroke="#244150" stroke-width="3"/><rect x="74" y="54" width="412" height="352" fill="#16303b"/><rect x="74" y="54" width="412" height="352" fill="url(#gWater)" opacity=".75" data-lvl="${c.g('lvl', () => { const r = firstAI(eq); return r ? r.v : 50; })}" data-y0="54" data-h0="352"/>${T(280, 230, '', 'k-plate c lt', `data-t="${c.g('lvlt', () => fmt(firstAI(eq)))}"`)}`;
    },
    fcu(eq, c) {
      // The FCU above the ceiling: its casing, fan, coils and the two valve actuators, the room sensor cable,
      // the fused spur and the controller box.
      const run = c.g('run', () => (running(eq) ? 'on' : '') + (eq.fanAct >= 3 ? ' fast' : eq.fanAct === 1 ? ' slow' : ''));
      let s = `<rect x="0" y="420" width="560" height="40" fill="#e9ebe6"/>${Array.from({ length: 8 }, (_, i) => `<path d="M${i * 70} 420v40" stroke="#bfc3bc"/>`).join('')}`;
      s += `<rect x="40" y="170" width="380" height="180" rx="6" fill="#b9c0c3" stroke="#5d666b" stroke-width="3"/><circle cx="130" cy="260" r="60" fill="#5d666b"/><g class="kspin" data-c="${run}" style="transform-origin:130px 260px">${Array.from({ length: 8 }, (_, i) => `<path d="M130 260l${(52 * Math.cos((i * 45 * Math.PI) / 180)).toFixed(1)} ${(52 * Math.sin((i * 45 * Math.PI) / 180)).toFixed(1)}" stroke="#c9d0d4" stroke-width="7" stroke-linecap="round"/>`).join('')}</g>`;
      s += `<path d="M230 190v140M250 190v140M270 190v140" stroke="#c24a35" stroke-width="5"/><path d="M310 190v140M330 190v140M350 190v140" stroke="#3a78b4" stroke-width="5"/>`;
      for (const [k, x, col, lab] of [['posH', 250, '#c24a35', 'HEAT'], ['posC', 330, '#3a78b4', 'COOL']]) {
        s += `<rect x="${x - 16}" y="350" width="32" height="40" fill="${col}"/><rect x="${x - 26}" y="388" width="52" height="30" rx="6" fill="#e8e9e3" stroke="#777"/>${T(x, 406, '', 'k-s c dark', `data-t="${c.g('p' + k, () => f0(posOf(eq, k)) + '%')}"`)}${T(x, 436, lab, 'k-s c dark')}`;
      }
      s += `<rect x="440" y="40" width="100" height="120" rx="6" fill="#c7cbc4" stroke="#8e948e"/>${T(490, 64, 'CONTROLLER', 'k-s c dark')}${lamp(470, 92, c.g('pwr', () => (eq.B.io && eq.B.io.powered(eq.id) ? 'on' : '')), 'g', 'PWR')}${lamp(510, 92, c.g('com', () => (eq.B.net.localOK(eq.id) ? 'on blink' : '')), 'a', 'COM')}`;
      c.hit({ kind: 'kit', act: 'panel', x: 440, y: 40, w: 100, h: 120 });
      s += `<path d="M490 160C490 250 450 300 420 300" stroke="#e07b1a" stroke-width="4" fill="none"/><path d="M452 160C452 190 470 200 470 214" stroke="#f2f2f2" stroke-width="3" fill="none"/>`;
      // In the room below: the wall sensor (its label says what kind it is) and your own thermometer beside it.
      s += `<rect x="432" y="196" width="124" height="216" rx="8" fill="#ece9df" stroke="#a49f90"/>${T(494, 214, 'IN THE ROOM', 'k-s c dark')}`;
      s += `<rect x="458" y="224" width="72" height="72" rx="9" fill="#fbfbf7" stroke="#9a9a92" stroke-width="2"/>${Array.from({ length: 4 }, (_, i) => `<path d="M474 ${240 + i * 8}h40" stroke="#c9c9c0" stroke-width="3" stroke-linecap="round"/>`).join('')}${T(494, 290, '', 'k-s c dark', `data-t="${c.g('rtype', () => sensorType(eq, 'RT') || '10k NTC')}"`)}`;
      s += `<rect x="440" y="306" width="108" height="98" rx="8" fill="#f0b323" stroke="#7a5a10"/>${T(494, 324, 'THERMOMETER', 'k-s c dark')}${lcd(450, 332, 88, c.g('rtrue', () => f1(eq.T) + ' °C'))}${T(494, 392, 'vs the BMS', 'k-s c dark')}`;
      s += `<rect x="40" y="40" width="380" height="30" rx="4" fill="#3b4246"/>${T(230, 61, 'SUPPLY AIR →  TO THE ROOM', 'k-s c lt')}`;
      return s;
    },
    filter(eq, c) {
      let s = `<rect x="60" y="60" width="440" height="340" fill="#cfd5d8" stroke="#6b7479" stroke-width="3"/>`;
      for (let i = 0; i < 6; i++) s += `<rect x="${80 + i * 70}" y="80" width="56" height="300" rx="4" fill="#efe6c9" stroke="#b9ab7a" data-fill="${c.g('dirt', () => { const d = clamp(eq.dirt || 0, 0, 1); const v = Math.round(239 - d * 150); return `rgb(${v},${Math.round(v * 0.96)},${Math.round(v * 0.84)})`; })}"/>`;
      const blk = Object.keys(eq.hands || {}).find((x) => eq.hands[x].kind === 'toggle');
      if (blk) s += `<g data-show="${c.g('sheet', () => (eq.hand[blk] ? '1' : ''))}"><rect x="70" y="70" width="420" height="320" fill="#e7f1f3" opacity=".55" stroke="#9fb9bf"/>${T(280, 230, 'plastic sheet taped over the face', 'k-s c dark')}</g>`;
      s += `<rect x="510" y="120" width="40" height="160" rx="6" fill="#f4f4f0" stroke="#777"/><rect x="522" y="140" width="16" height="120" fill="#ddd"/><rect x="522" y="140" width="16" fill="#c62828" data-lvl="${c.g('dp', () => { const v = ptv(eq, /DP|PRESS/); return typeof v === 'number' ? clamp(v / 4, 0, 100) : (eq.dirt || 0) * 100; })}" data-y0="140" data-h0="120" height="0"/>${T(530, 300, 'Pa', 'k-s c lt')}`;
      return s;
    },
    meter(eq, c) {
      return `<rect x="170" y="60" width="220" height="300" rx="12" fill="#e9ebe6" stroke="#777" stroke-width="2"/>${T(280, 92, eq.type === 'elecmeter' ? 'ELECTRICITY METER' : eq.type === 'heatmeter' ? 'HEAT METER' : 'WATER METER', 'k-s c dark')}${lcd(195, 110, 170, c.g('lcd', () => fmt(firstAI(eq)) || '—'))}<circle cx="215" cy="190" r="6" class="klamp r" data-c="${c.g('pulse', () => (Math.floor(eq.B.sim.t / 2) % 2 ? 'on' : ''))}"/>${T(240, 194, 'imp/kWh', 'k-s dark')}<rect x="230" y="290" width="100" height="40" rx="4" fill="#3b4246"/>${T(280, 315, eq.type === 'elecmeter' ? 'Modbus RTU' : 'M-Bus', 'k-s c lt')}`;
    },
    unit(eq, c) {
      const run = c.g('run', () => (running(eq) ? 'on' : ''));
      return `<rect x="80" y="30" width="400" height="400" rx="8" fill="url(#kCase)" stroke="#888" stroke-width="2"/><rect x="110" y="60" width="200" height="80" rx="6" fill="#2a3134"/>${lcd(126, 84, 168, c.g('v', () => fmt(firstAI(eq)) || '—'))}${lamp(360, 90, run, 'g', 'RUN')}${lamp(420, 90, c.g('trip', () => (tripped(eq) ? 'on' : '')), 'r', 'FAULT')}${Array.from({ length: 10 }, (_, i) => `<path d="M110 ${200 + i * 20}h340" stroke="#a7ada6" stroke-width="3"/>`).join('')}`;
    },
    cabinet(eq, c) {
      const run = c.g('run', () => (running(eq) ? 'on' : ''));
      return `<rect x="110" y="30" width="340" height="400" rx="6" fill="#c4c9c2" stroke="#6f756f" stroke-width="3"/><rect x="130" y="52" width="300" height="40" fill="#f7f7f2" stroke="#9aa09a"/>${T(280, 78, eq.name.length > 34 ? eq.id : eq.name, 'k-plate c dark')}${lamp(200, 140, run, 'g', 'ON')}${lamp(260, 140, c.g('flt', () => (eq.hasFault && eq.hasFault() && tripped(eq) ? 'on' : '')), 'r', 'FAULT')}<rect x="420" y="200" width="14" height="70" rx="7" fill="#2b3134"/>`;
    },
  };

  /* ---------- The controls you can put your hand on ---------- */
  function widgets(eq, c) {
    const out = [];
    // The local starter switch.
    if (eq.hoa !== undefined) out.push({ h: 150, draw: (x, y, w) => {
      let s = `<rect x="${x}" y="${y}" width="${w}" height="140" rx="8" class="kw-plate"/>${T(x + w / 2, y + 20, 'HAND · OFF · AUTO', 'k-s c')}<circle cx="${x + w / 2}" cy="${y + 78}" r="30" fill="#1e2326" stroke="#555" stroke-width="3"/>`;
      s += `<g data-tr="${c.g('hoa', () => `rotate(${eq.hoa === 'HAND' ? -60 : eq.hoa === 'OFF' ? 0 : 60} ${x + w / 2} ${y + 78})`)}"><rect x="${x + w / 2 - 6}" y="${y + 50}" width="12" height="56" rx="5" fill="#3b4246"/><path d="M${x + w / 2} ${y + 52}v14" stroke="#f0b323" stroke-width="4"/></g>`;
      [['HAND', -60], ['OFF', 0], ['AUTO', 60]].forEach(([v, a]) => {
        const r = ((a - 90) * Math.PI) / 180, px = x + w / 2 + Math.cos(r) * 48, py = y + 78 + Math.sin(r) * 48;
        s += `<text x="${px}" y="${py + 4}" class="k-s c ${eq.hoa === v ? 'on' : ''}" text-anchor="middle">${v}</text>`;
        c.hit({ kind: 'kit', act: 'hoa:' + v, x: px - 26, y: py - 16, w: 52, h: 28 });
      });
      return s + T(x + w / 2, y + 132, eq.hoa === 'AUTO' ? 'Runs when the BMS calls it' : eq.hoa === 'HAND' ? 'Runs, whatever the BMS says' : 'Off, whatever the BMS says', 'k-s c dim');
    } });
    for (const k of Object.keys(eq.hands || {})) {
      const d = eq.hands[k], cur = eq.hand[k];
      if (d.kind === 'iso') out.push({ h: 150, draw: (x, y, w) => {
        const off = !!cur;
        c.hit({ kind: 'kit', act: 'iso:' + k, x, y, w, h: 140 });
        return `<rect x="${x}" y="${y}" width="${w}" height="140" rx="8" class="kw-plate"/><rect x="${x + w / 2 - 42}" y="${y + 14}" width="84" height="84" rx="6" fill="#f2c200" stroke="#7a6100" stroke-width="2"/>${T(x + w / 2 - 30, y + 30, 'ON', 'k-s dark')}${T(x + w / 2 + 14, y + 30, 'OFF', 'k-s dark')}<circle cx="${x + w / 2}" cy="${y + 58}" r="22" fill="#c41f1f"/><g transform="rotate(${off ? 90 : 0} ${x + w / 2} ${y + 58})"><rect x="${x + w / 2 - 9}" y="${y + 24}" width="18" height="68" rx="8" fill="#d62a2a" stroke="#6d1010"/></g>` + T(x + w / 2, y + 116, d.label, 'k-s c') + T(x + w / 2, y + 132, off ? 'OFF — no power to it' : 'ON', 'k-s c ' + (off ? 'warn' : 'dim'));
      } });
      else if (d.kind === 'shut') out.push({ h: 120, draw: (x, y, w) => {
        c.hit({ kind: 'kit', act: 'shut:' + k, x, y, w, h: 110 });
        return `<rect x="${x}" y="${y}" width="${w}" height="110" rx="8" class="kw-plate"/><rect x="${x + 10}" y="${y + 40}" width="${w - 20}" height="22" fill="url(#kPipeC)"/><circle cx="${x + w / 2}" cy="${y + 51}" r="16" fill="#6a5d2c"/><g transform="rotate(${cur ? 90 : 0} ${x + w / 2} ${y + 51})"><rect x="${x + w / 2}" y="${y + 43}" width="${w / 2 - 16}" height="16" rx="6" fill="#d43c2f"/></g>` + T(x + w / 2, y + 86, d.label, 'k-s c') + T(x + w / 2, y + 102, cur ? 'SHUT — lever across the pipe' : 'Open — lever along the pipe', 'k-s c ' + (cur ? 'warn' : 'dim'));
      } });
      else if (d.kind === 'pos') out.push({ h: 150, draw: (x, y, w) => {
        const man = cur != null;
        let s = `<rect x="${x}" y="${y}" width="${w}" height="140" rx="8" class="kw-plate"/>${T(x + w / 2, y + 18, d.label, 'k-s c')}`;
        s += `<rect x="${x + 10}" y="${y + 28}" width="56" height="26" rx="6" class="kw-btn ${man ? '' : 'on'}"/>${T(x + 38, y + 46, 'AUTO', 'k-s c')}`;
        c.hit({ kind: 'kit', act: `pos:${k}:`, x: x + 8, y: y + 26, w: 60, h: 30 });
        // The manual override: press and turn the handwheel.
        const cx = x + w / 2 + 30, cy = y + 76, a = ((man ? cur : posOf(eq, k)) / 100) * 270 - 135;
        s += `<circle cx="${cx}" cy="${cy}" r="30" fill="#3b4246" stroke="#1b1f21" stroke-width="3"/><g transform="rotate(${a} ${cx} ${cy})"><rect x="${cx - 4}" y="${cy - 30}" width="8" height="26" rx="3" fill="${man ? '#f0b323' : '#8f999e'}"/></g>`;
        [0, 25, 50, 75, 100].forEach((v, i) => {
          const bx = x + 8 + i * ((w - 16) / 5);
          s += `<rect x="${bx}" y="${y + 112}" width="${(w - 16) / 5 - 4}" height="22" rx="5" class="kw-btn ${man && cur === v ? 'on' : ''}"/>${T(bx + ((w - 16) / 5 - 4) / 2, y + 127, v + '%', 'k-s c')}`;
          c.hit({ kind: 'kit', act: `pos:${k}:${v}`, x: bx, y: y + 110, w: (w - 16) / 5 - 4, h: 26 });
        });
        return s + T(x + 14, y + 82, man ? 'MANUAL' : 'BMS', 'k-s ' + (man ? 'warn' : 'dim')) + T(x + 14, y + 98, f0(posOf(eq, k)) + ' %', 'k-s');
      } });
      else if (d.kind === 'sens' || d.kind === 'opt' || d.kind === 'toggle') {
        const opts = d.kind === 'sens' ? [['', 'Connected'], ['open', 'Wires off'], ...((d.opts || ['open', 'short']).includes('short') ? [['short', 'Shorted']] : [])]
          : d.kind === 'toggle' ? [['', 'No'], ['1', 'Yes']] : d.opts.map(([v, l]) => [v == null ? '' : v, l]);
        out.push({ h: 50 + opts.length * 30, draw: (x, y, w) => {
          let s = `<rect x="${x}" y="${y}" width="${w}" height="${40 + opts.length * 30}" rx="8" class="kw-plate"/>${T(x + w / 2, y + 20, d.label.length > 34 ? d.label.slice(0, 33) + '…' : d.label, 'k-s c')}`;
          opts.forEach(([v, l], i) => {
            const on = String(cur == null || cur === false ? '' : cur === true ? '1' : cur) === String(v);
            s += `<rect x="${x + 10}" y="${y + 30 + i * 30}" width="${w - 20}" height="24" rx="6" class="kw-btn ${on ? 'on' : ''}"/>${T(x + w / 2, y + 47 + i * 30, l, 'k-s c')}`;
            c.hit({ kind: 'kit', act: `opt:${k}:${v}`, x: x + 10, y: y + 30 + i * 30, w: w - 20, h: 26 });
          });
          return s;
        } });
      }
    }
    // Buttons on the kit itself: tests and local resets. Commands for the BMS are on the laptop.
    const acts = (eq.actions ? eq.actions() : []).map((a, i) => ({ a, i })).filter(({ a }) => a.show !== false && !/^(Swap|Mode|Override|Start|Stop|Ping|Trace)/.test(a.label));
    if (acts.length) out.push({ h: 30 + acts.length * 40, draw: (x, y, w) => {
      let s = `<rect x="${x}" y="${y}" width="${w}" height="${20 + acts.length * 40}" rx="8" class="kw-plate"/>`;
      acts.forEach(({ a, i }, n) => {
        const by = y + 12 + n * 40;
        s += `<circle cx="${x + 26}" cy="${by + 16}" r="14" fill="${/reset/i.test(a.label) ? '#1f6fd1' : /test|pour|spray|hose|drop/i.test(a.label) ? '#e08a1c' : '#3a9b55'}" stroke="#111" stroke-width="2"/>${T(x + 48, by + 20, a.label.length > 26 ? a.label.slice(0, 25) + '…' : a.label, 'k-s')}`;
        c.hit({ kind: 'kit', act: 'act:' + i, x: x + 6, y: by, w: w - 12, h: 32 });
      });
      return s;
    } });
    return out;
  }

  /* ---------- The whole scene ---------- */
  K.draw = (B, eq, portrait) => {
    const hits = [], Gs = {};
    let n = 0;
    const c = {
      g: (name, fn) => { const key = 'k' + n++ + name; Gs[key] = fn; return key; },
      raw: (s) => s,
      hit: (h) => hits.push(h),
    };
    const kind = ART[eq.type] || 'cabinet';
    const W = portrait ? 600 : 1000;
    const art = { x: portrait ? 20 : 20, y: 70, w: portrait ? 560 : 600, h: portrait ? 460 : 500 };
    let s = defs();
    const ws = widgets(eq, c);
    const colW = portrait ? 270 : 150, cols = 2, gx0 = portrait ? 20 : 650, gy0 = portrait ? art.y + art.h + 20 : 70;
    // Lay the controls out in two columns.
    const colY = [gy0, gy0];
    const placed = ws.map((w) => { const ci = colY[0] <= colY[1] ? 0 : 1; const p = { w, x: gx0 + ci * (colW + 16), y: colY[ci] }; colY[ci] += w.h; return p; });
    const H = Math.max(portrait ? art.y + art.h + 20 : art.y + art.h + 30, Math.max(...colY) + 20, portrait ? 700 : 600);
    s += `<rect width="${W}" height="${H}" fill="url(#kWall)"/><rect y="${art.y + art.h - 30}" width="${portrait ? W : 640}" height="${H - (art.y + art.h - 30)}" fill="url(#kFloor)"/>`;
    // The nameplate.
    s += `<rect x="20" y="16" width="${Math.min(W - 40, 420)}" height="40" rx="3" fill="#f4f4ef" stroke="#999"/>${T(32, 34, eq.id, 'k-np')}${T(32, 50, eq.name.toUpperCase(), 'k-nps')}`;
    // The kit, scaled into its box; tap it to look closely.
    const sc = Math.min(art.w / 560, art.h / 460);
    s += `<g transform="translate(${art.x + (art.w - 560 * sc) / 2} ${art.y}) scale(${sc})">${(KINDS[kind] || KINDS.cabinet)(eq, c)}</g>`;
    // Hits from the kit drawing are in its own coordinates: move them into the scene's.
    for (const h of hits) if (h.kind === 'kit' && h.act === 'panel' && !h.placed) { h.x = art.x + (art.w - 560 * sc) / 2 + h.x * sc; h.y = art.y + h.y * sc; h.w *= sc; h.h *= sc; h.placed = true; }
    hits.push({ kind: 'kit', act: 'body', x: art.x + (art.w - 560 * sc) / 2, y: art.y, w: 560 * sc, h: 460 * sc, low: true });
    for (const p of placed) s += p.w.draw(p.x, p.y, colW);
    return { svg: `<svg class="kit" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">${s}</svg>`, w: W, h: H, hits: hits.sort((a, b) => (a.low ? 1 : 0) - (b.low ? 1 : 0)), G: Gs };
  };

  // Something done by hand on the kit.
  K.act = (B, eq, act) => {
    const [what, k, v] = act.split(':');
    const label = (eq.hands[k] || {}).label || k;
    if (what === 'hoa') { eq.hoa = k; return `Turned ${eq.id}’s switch to ${k}`; }
    if (what === 'iso') { if (eq.hand[k]) delete eq.hand[k]; else eq.hand[k] = true; return `${eq.hand[k] ? 'Switched off' : 'Switched on'} ${label.toLowerCase()} on ${eq.id}`; }
    if (what === 'shut') { if (eq.hand[k]) delete eq.hand[k]; else eq.hand[k] = true; return `${eq.hand[k] ? 'Shut' : 'Opened'} ${label.toLowerCase()} on ${eq.id}`; }
    if (what === 'pos') { if (v === '' || v === undefined) delete eq.hand[k]; else eq.hand[k] = +v; return v === '' || v === undefined ? `${eq.id}: ${label.toLowerCase()} back to the BMS` : `${eq.id}: ${label.toLowerCase()} wound to ${v} % by hand`; }
    if (what === 'opt') {
      const d = eq.hands[k];
      if (!v) delete eq.hand[k];
      else eq.hand[k] = d.kind === 'toggle' ? true : v;
      const opt = d.kind === 'sens' ? { open: 'wires off', short: 'shorted', '': 'connected' }[v || ''] : d.kind === 'toggle' ? (v ? 'yes' : 'no') : ((d.opts || []).find((o) => String(o[0] == null ? '' : o[0]) === v) || [v, v])[1];
      return `${eq.id}: ${label.toLowerCase()} — ${String(opt).toLowerCase()}`;
    }
    if (what === 'act') { const a = eq.actions()[+k]; if (!a) return ''; const r = a.fn(); return `${eq.id}: ${a.label.toLowerCase()}${typeof r === 'string' && r ? ' — ' + r : ''}`; }
    return '';
  };
})(typeof window !== 'undefined' ? window : globalThis);
