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
    pump: 'pump', boiler: 'boiler', chiller: 'chiller', crac: 'crac', fan: 'fan', hrwheel: 'wheel',
    'coil-h': 'valve', 'coil-c': 'valve', dhwvalve: 'valve', balvalve: 'valve', lthw: 'valve',
    damper: 'damper', firedamper: 'damper', sensor: 'sensor', levelsensor: 'sensor', froststat: 'sensor', dpt: 'dpt',
    isovalve: 'lever', gasvalve: 'lever', water: 'lever', kgasvalve: 'lever', tank: 'tank', fcu: 'fcu', filter: 'filter',
    elecmeter: 'meter', heatmeter: 'meter', watermeter: 'meter', pressunit: 'pressunit', generator: 'genset',
    ahu: 'ahu', fire: 'fire', lv: 'switchboard', trace: 'trace', kitchen: 'gaspanel', leak: 'leak', lighting: 'lighting', sump: 'sump', door: 'door', dryroom: 'dryroom',
  };
  const K = (OS.Kit = {});
  K.physical = (eq) => !!eq && !LOGICAL.has(eq.type);
  // A piece of kit as you see it across the room: its close-up drawing at a smaller size, live (its getters go into
  // the room's G under a prefix of their own). Its own tap targets are left out: the whole of it is one.
  K.tile = (B, eq, x, y, w, G, pre) => {
    let n = 0;
    const c = { g: (name, fn) => { const key = pre + n++ + name; G[key] = fn; return key; }, raw: (s) => s, hit: () => {} };
    const kind = ART[eq.type] || 'cabinet';
    let body = '';
    try { body = (KINDS[kind] || KINDS.cabinet)(eq, c); } catch (e) { body = ''; }
    return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${(w / 560).toFixed(4)})">${body}</g>`;
  };
  K.defs = () => defs();
  K.defsInner = () => defs().replace(/^\s*<defs>|<\/defs>\s*$/g, '');
  // A kind's drawing on its own, for the face of a box in a room (js/props.js): c = { g, raw, hit }.
  K.art = (eq, c) => { const kind = ART[eq.type] || 'cabinet'; try { return (KINDS[kind] || KINDS.cabinet)(eq, c); } catch (e) { return ''; } };
  K.sensorLabel = (eq) => sensorType(eq) || '10k NTC';
  K.running = (eq) => running(eq);
  K.tripped = (eq) => tripped(eq);
  // Kit drawn with parts you can step into (the AHU's sections, the sump's pumps).
  K.drills = (eq) => !!eq && (eq.type === 'ahu' || eq.type === 'sump');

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
  const TRUE = { 'DPT-01': (B) => B.lthw.dp, 'AHU-01.DSP': (B) => B.ahu.P, 'TT-LTHW': (B) => B.lthw.T, 'AHU-01.SAT': (B) => B.ahu.Tsa, 'OAT-01': (B) => B.oat, 'DHW.TT': (B) => B.dhw.Tt, 'TT-COMMS': (B) => B.comms.T, 'TT-PIPE': (B) => B.chg.Tp, 'LS-01': (B) => B.sump.level, 'AHU-01.FS': (B) => B.ahu.Thc };
  K.trueOf = (eq) => { const f = TRUE[eq.id]; try { return f ? f(eq.B) : null; } catch (e) { return null; } };
  const lamp = (x, y, key, col, lab) => `<g><circle cx="${x}" cy="${y}" r="9" class="klamp ${col}" data-c="${key}"/><circle cx="${x - 3}" cy="${y - 3}" r="2.5" fill="#fff" opacity=".35"/>${lab ? T(x, y + 24, lab, 'k-s c') : ''}</g>`;
  const lcd = (x, y, w, key, lab) => `<g><rect x="${x}" y="${y}" width="${w}" height="30" rx="3" fill="#0d1a13" stroke="#000"/><text x="${x + w - 8}" y="${y + 22}" class="k-lcd" text-anchor="end" data-t="${key}">--</text>${lab ? T(x + 6, y - 5, lab, 'k-s') : ''}</g>`;
  // The same display on a light panel, its label printed dark.
  const lcdD = (x, y, w, key, lab) => lcd(x, y, w, key) + T(x + 2, y - 6, lab, 'k-s dark');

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
      // A pressure transmitter with its own display: what it measures, whatever the BMS makes of its 4–20 mA.
      const io = eq.B.io, t = io && io.termsOf(eq.id).find((x) => x.sig === 'ma'), duct = /DSP/.test(eq.id);
      const u = (t && t.units) || '', span = t ? io.rangeText(io.spanOf(t), u) : '';
      let s = duct ? `<rect x="0" y="300" width="560" height="140" fill="url(#kDuct)" stroke="#6b7479" stroke-width="3"/>` : pipe(0, 380, 560, 380, 'url(#kPipeH)', 22);
      s += `<rect x="180" y="40" width="200" height="200" rx="10" fill="#dfe2dc" stroke="#777" stroke-width="2"/>${T(280, 66, 'PRESSURE TRANSMITTER', 'k-s c dark')}`;
      s += lcd(204, 82, 152, c.g('dpv', () => { const v = K.trueOf(eq); return v != null ? (Math.abs(v) >= 100 ? f0(v) : f1(v)) + ' ' + u : '--'; }));
      s += `<rect x="196" y="128" width="168" height="50" rx="4" fill="#f7f7f2" stroke="#bbb"/>${T(280, 148, 'RANGE ' + span, 'k-s c dark')}${T(280, 166, '= 4–20 mA, loop powered', 'k-s c dark')}`;
      s += T(280, 206, 'its own display', 'k-s c dark') + T(280, 222, 'compare with the BMS', 'k-s c dim');
      s += duct ? `<path d="M240 240v60M320 240c0 30 30 40 30 60" stroke="#4aa3df" stroke-width="4" fill="none"/>` : `<path d="M230 240c0 60-80 80-90 140M330 240c0 60 80 80 90 140" stroke="#c9ced1" stroke-width="5" fill="none"/>`;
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
    /* ---------- Bigger plant and wall panels ---------- */
    // The standby generator on its skid: engine, alternator, radiator, exhaust, and its control panel.
    genset(eq, c) {
      const lv = eq.B.lv, runs = () => lv.gen === 'RUNNING' || lv.gen === 'COOLDOWN' || lv.gen === 'STARTING';
      let s = `<rect x="30" y="360" width="500" height="26" fill="#3b4246"/><rect x="40" y="386" width="20" height="40" fill="#2b3134"/><rect x="500" y="386" width="20" height="40" fill="#2b3134"/>`;
      s += `<rect x="40" y="170" width="110" height="190" rx="6" fill="#4b5458" stroke="#2b3134" stroke-width="3"/>${Array.from({ length: 9 }, (_, i) => `<path d="M52 ${186 + i * 19}h86" stroke="#2b3134" stroke-width="5"/>`).join('')}${T(95, 160, 'RADIATOR', 'k-s c')}`;
      s += `<rect x="160" y="200" width="190" height="160" rx="10" fill="#e8b23a" stroke="#8a6512" stroke-width="3"/>${T(255, 285, 'DIESEL ENGINE', 'k-s c dark')}<rect x="180" y="214" width="150" height="24" rx="4" fill="#c89a2e"/>`;
      s += `<rect x="350" y="236" width="130" height="110" rx="40" fill="url(#kBlue)" stroke="#1f3d63" stroke-width="3"/>${T(415, 296, 'ALTERNATOR', 'k-s c lt')}`;
      s += `<rect x="240" y="96" width="24" height="104" fill="#6b7479"/><rect x="232" y="88" width="40" height="14" rx="3" fill="#59636a"/>`;
      s += `<g data-show="${c.g('smoke', () => (runs() ? '1' : ''))}">${[0, 1, 2].map((i) => `<circle cx="${252 + i * 10}" cy="${70 - i * 18}" r="${10 + i * 4}" fill="#8f979b" opacity="${(0.55 - i * 0.15).toFixed(2)}"/>`).join('')}</g>`;
      s += `<g class="kspin" data-c="${c.g('fan', () => (lv.gen === 'RUNNING' || lv.gen === 'COOLDOWN' ? 'on fast' : lv.gen === 'STARTING' ? 'on slow' : ''))}" style="transform-origin:95px 265px">${Array.from({ length: 6 }, (_, i) => `<path d="M95 265l${(38 * Math.cos((i * 60 * Math.PI) / 180)).toFixed(1)} ${(38 * Math.sin((i * 60 * Math.PI) / 180)).toFixed(1)}" stroke="#9aa3a8" stroke-width="6" stroke-linecap="round" opacity=".8"/>`).join('')}</g>`;
      // Its control panel.
      s += `<rect x="370" y="40" width="160" height="170" rx="6" fill="#d9ddd6" stroke="#7b8179" stroke-width="2"/>${T(450, 60, 'GEN-01 CONTROL', 'k-s c dark')}`;
      s += lcd(382, 70, 136, c.g('st', () => lv.gen));
      [['RUN', 'g', () => (lv.gen === 'RUNNING' || lv.gen === 'COOLDOWN' ? 'on' : lv.gen === 'STARTING' ? 'on blink' : '')], ['FAULT', 'r', () => (lv.gen === 'FAULT' ? 'on' : '')], ['MAINS', 'g', () => (lv.mains ? 'on' : '')]].forEach(([l, col, fn], i) => { s += lamp(400 + i * 50, 124, c.g('gl' + i, fn), col, '') + T(400 + i * 50, 148, l, 'k-s c dark'); });
      s += `<rect x="384" y="160" width="132" height="14" rx="7" fill="#1d2a2e"/><rect x="384" y="160" width="0" height="14" rx="7" fill="#e8b23a" data-w="${c.g('fuel', () => lv.fuel)}" data-w0="132"/>${T(450, 194, '', 'k-s c dark', `data-t="${c.g('fuelt', () => 'FUEL ' + f0(lv.fuel) + ' %  ·  ' + f0(lv.genKw) + ' kW')}"`)}`;
      return s;
    },
    // The pressurisation unit: break tank, make-up pump, gauge, and the expansion vessel beside it.
    pressunit(eq, c) {
      const pu = eq;
      let s = `<rect x="60" y="80" width="260" height="320" rx="8" fill="#e3e6e0" stroke="#7b8179" stroke-width="2"/>${T(190, 104, 'PRESSURISATION UNIT', 'k-s c dark')}`;
      // The gauge, in bar.
      s += `<circle cx="190" cy="180" r="58" fill="#fbfbf7" stroke="#555" stroke-width="3"/>`;
      for (let b = 0; b <= 4; b++) { const a = ((-135 + (b / 4) * 270) * Math.PI) / 180; s += `<path d="M${(190 + 46 * Math.sin(a)).toFixed(1)} ${(180 - 46 * Math.cos(a)).toFixed(1)}L${(190 + 54 * Math.sin(a)).toFixed(1)} ${(180 - 54 * Math.cos(a)).toFixed(1)}" stroke="#333" stroke-width="2"/>${T((190 + 36 * Math.sin(a)).toFixed(1), (184 - 36 * Math.cos(a)).toFixed(1), String(b), 'k-s c dark')}`; }
      s += `<path d="M190 180v-44" stroke="#c62828" stroke-width="4" stroke-linecap="round" data-tr="${c.g('needle', () => `rotate(${(-135 + clamp(pu.P / 4, 0, 1) * 270).toFixed(1)} 190 180)`)}"/><circle cx="190" cy="180" r="6" fill="#333"/>${T(190, 226, 'bar', 'k-s c dark')}`;
      // The break tank and its water.
      s += `<rect x="84" y="262" width="100" height="110" rx="4" fill="#cfd8dc" stroke="#777"/><rect x="86" y="264" width="96" height="0" fill="#4aa3df" opacity=".75" data-lvl="${c.g('tank', () => pu.tank)}" data-y0="264" data-h0="106"/>${T(134, 390, 'BREAK TANK', 'k-s c dark')}`;
      // The make-up pump, turning while it tops up.
      s += `<circle cx="254" cy="318" r="34" fill="#4d6b7f" stroke="#223" stroke-width="2"/><g class="kspin" data-c="${c.g('pump', () => (pu.pump ? 'on' : ''))}" style="transform-origin:254px 318px">${[0, 1, 2, 3].map((i) => `<path d="M254 318l${(26 * Math.cos((i * 90 * Math.PI) / 180)).toFixed(1)} ${(26 * Math.sin((i * 90 * Math.PI) / 180)).toFixed(1)}" stroke="#c9d0d4" stroke-width="6" stroke-linecap="round"/>`).join('')}</g>${T(254, 372, 'MAKE-UP PUMP', 'k-s c dark')}`;
      s += lamp(254, 262, c.g('run', () => (pu.pump ? 'on' : '')), 'g', '') + T(278, 266, 'PUMP', 'k-s dark');
      // The expansion vessel on the system.
      s += `<rect x="380" y="100" width="120" height="260" rx="56" fill="#c62828" stroke="#7a1414" stroke-width="3"/>${T(440, 236, 'EXPANSION', 'k-s c lt')}${T(440, 252, 'VESSEL', 'k-s c lt')}${pipe(320, 380, 540, 380, 'url(#kPipeH)', 10)}<path d="M440 360v20" stroke="#7a1414" stroke-width="10"/>`;
      s += T(190, 250, '', 'k-s c dark', `data-t="${c.g('band', () => 'tops up below ' + f1(pu.lo) + ' bar')}"`);
      return s;
    },
    // A close control unit for the comms room: front panel with its display, and the fans at the bottom.
    crac(eq, c) {
      const u = eq, C = eq.B.comms;
      let s = `<rect x="150" y="20" width="260" height="420" rx="6" fill="#e7e9e4" stroke="#7b8179" stroke-width="3"/><rect x="170" y="44" width="220" height="96" rx="6" fill="#26323a"/>`;
      s += lcd(184, 58, 192, c.g('rt', () => (C ? f1(C.T) + ' °C room' : '--')));
      s += T(280, 118, '', 'k-s c lt', `data-t="${c.g('msg', () => (u.trip ? u.reason.toUpperCase() : u.iso ? 'ISOLATED' : u.run ? 'COOLING ' + f0(u.load) + ' %' : u.asc > 0 ? 'RESTART IN ' + f0(Math.max(0, 180 - u.asc)) + ' s' : 'STANDBY'))}"`);
      [['RUN', 'g', () => (u.run ? 'on' : '')], ['ALARM', 'r', () => (u.trip ? 'on blink' : '')], ['POWER', 'a', () => (u.iso ? '' : 'on')]].forEach(([l, col, fn], i) => { s += lamp(214 + i * 66, 172, c.g('cl' + i, fn), col, '') + T(214 + i * 66, 198, l, 'k-s c dark'); });
      s += `<rect x="176" y="222" width="208" height="90" rx="4" fill="#d3d7d1" stroke="#999"/>${Array.from({ length: 8 }, (_, i) => `<path d="M186 ${232 + i * 10}h188" stroke="#b5bab3" stroke-width="3"/>`).join('')}${T(280, 330, 'RETURN AIR', 'k-s c dark')}`;
      for (const x of [220, 340]) s += `<circle cx="${x}" cy="400" r="34" fill="#3b4246"/><g class="kspin" data-c="${c.g('f', () => (u.run ? 'on' : ''))}" style="transform-origin:${x}px 400px">${Array.from({ length: 6 }, (_, i) => `<path d="M${x} 400l${(28 * Math.cos((i * 60 * Math.PI) / 180)).toFixed(1)} ${(28 * Math.sin((i * 60 * Math.PI) / 180)).toFixed(1)}" stroke="#9aa3a8" stroke-width="5" stroke-linecap="round"/>`).join('')}</g>`;
      s += T(280, 354, 'SUPPLY AIR UNDER THE FLOOR ↓', 'k-s c dark');
      return s;
    },

    // AHU-01 from the roof walkway: both decks with their doors open. Tap a section to stand in front of that part.
    ahu(eq, c) {
      const a = eq, part = (id, x, y, w, h) => c.hit({ kind: 'kit', act: 'eq:' + id, x, y, w, h });
      const spin = (k) => c.g('spin' + k, () => { const v = a[k] || 0; return v > 2 ? 'on' + (v > 75 ? ' fast' : v < 30 ? ' slow' : '') : ''; });
      const dirt = (p) => c.g('dirt', () => { const d = clamp(p.dirt || 0, 0, 1); const v = Math.round(239 - d * 150); return `rgb(${v},${Math.round(v * 0.96)},${Math.round(v * 0.84)})`; });
      let s = T(280, 18, 'TAP A SECTION TO OPEN ITS DOOR', 'k-s c dim');
      s += `<rect x="16" y="34" width="528" height="124" rx="6" fill="#c9cfd2" stroke="#5d666b" stroke-width="3"/><rect x="16" y="184" width="528" height="146" rx="6" fill="#c9cfd2" stroke="#5d666b" stroke-width="3"/>`;
      s += T(536, 30, '← EXTRACT FROM THE FLOORS', 'k-s dim', 'text-anchor="end"') + T(24, 177, 'FRESH AIR IN →', 'k-s dim') + T(536, 346, 'TO THE FLOORS →', 'k-s dim', 'text-anchor="end"');
      // Dampers: blades edge-on, shut when upright.
      const blades = (x, y0, y1) => { let o = ''; const n = 4, st = (y1 - y0) / n; for (let i = 0; i < n; i++) { const y = (y0 + st * (i + 0.5)).toFixed(1); o += `<path d="M${x} ${y - 13}v26" stroke="#59636a" stroke-width="5" stroke-linecap="round" data-tr="${c.g('bl', () => `rotate(${f0(90 * clamp(a.dmp, 0, 1))} ${x} ${y})`)}"/>`; } return o; };
      s += `<rect x="24" y="42" width="44" height="108" fill="#e3e7e8" stroke="#8b9499"/>${blades(46, 46, 146)}<rect x="24" y="192" width="44" height="130" fill="#e3e7e8" stroke="#8b9499"/>${blades(46, 196, 318)}`;
      part('AHU-01.DMP', 20, 38, 52, 290);
      // Filters, panel then bags.
      let zig = 'M82 194';
      for (let y = 204, i = 0; y <= 322; y += 10, i++) zig += `L${i % 2 ? 82 : 108} ${y}`;
      s += `<rect x="78" y="192" width="34" height="130" fill="#efe6c9" stroke="#b9ab7a" data-fill="${dirt(a.pPF)}"/><path d="${zig}" stroke="#a59865" fill="none"/>`;
      s += `<rect x="118" y="192" width="62" height="130" fill="#e9ecd9" stroke="#a9ad86" data-fill="${dirt(a.pBF)}"/>${[0, 1, 2, 3, 4].map((i) => { const y = 196 + i * 25; return `<path d="M120 ${y}L176 ${y + 11}L120 ${y + 22}" fill="#f6f4e6" stroke="#a9ad86"/>`; }).join('')}`;
      part('AHU-01.PF', 76, 188, 38, 138);
      part('AHU-01.BF', 116, 188, 66, 138);
      // The heat wheel's cassette: seen at an angle, turning when it runs.
      s += `<rect x="192" y="38" width="88" height="288" fill="#b7bfc3" stroke="#6b7479" stroke-width="2"/><ellipse cx="236" cy="183" rx="40" ry="134" fill="#8a9296" stroke="#444" stroke-width="3"/>`;
      s += `<g transform="translate(236 183) scale(0.3 1)"><g class="kspin" data-c="${spin('wheel')}" style="transform-origin:0 0">${Array.from({ length: 12 }, (_, i) => `<path d="M0 0l${(130 * Math.cos((i * 30 * Math.PI) / 180)).toFixed(1)} ${(130 * Math.sin((i * 30 * Math.PI) / 180)).toFixed(1)}" stroke="#5f676c" stroke-width="6"/>`).join('')}</g></g><circle cx="236" cy="183" r="9" fill="#444"/>`;
      part('AHU-01.HR', 190, 36, 92, 294);
      // Frost thermostat: its capillary snakes across the face of the heating coil.
      let cap = 'M292 194';
      for (let y = 194; y < 318; y += 12) cap += `q6 6 0 12`;
      s += `<path d="${cap}" stroke="#f4f4f0" stroke-width="2.5" fill="none"/><rect x="284" y="160" width="18" height="22" rx="3" fill="#e4e5df" stroke="#777"/>${T(293, 154, 'FROST', 'k-s c dim')}`;
      s += `<circle cx="293" cy="171" r="4" class="klamp r" data-c="${c.g('fz', () => (a.frostTrip ? 'on blink' : ''))}"/>`;
      part('AHU-01.FS', 282, 156, 22, 170);
      // Coils, tinted by how far open their valves are.
      for (const [x, col, k, lab, id, pid] of [[302, '#c24a35', 'hv', 'HEAT', 'AHU-01.HC', 'LTHW'], [350, '#3a78b4', 'cv', 'COOL', 'AHU-01.CC', 'CHW']]) {
        s += `<rect x="${x}" y="192" width="36" height="130" fill="#d6dadc" stroke="#7c858a"/><rect x="${x}" y="192" width="36" height="130" fill="${col}" data-op="${c.g('op' + k, () => (0.18 + 0.7 * clamp(a[k] || 0, 0, 100) / 100).toFixed(2))}"/>`;
        for (let i = 0; i < 6; i++) s += `<path d="M${x + 4 + i * 6} 194v126" stroke="#f0f0ea" stroke-width="1.5" opacity=".6"/>`;
        s += `${T(x + 18, 208, lab, 'k-s c lt')}${pipe(x + 12, 322, x + 12, 456, col === '#c24a35' ? 'url(#kPipeH)' : 'url(#kPipeC)', 4)}${pipe(x + 24, 322, x + 24, 456, col === '#c24a35' ? 'url(#kPipeH)' : 'url(#kPipeC)', 4)}`;
        s += `<rect x="${x + 1}" y="372" width="34" height="26" rx="4" fill="#e8e9e3" stroke="#777"/>${T(x + 18, 390, '', 'k-s c dark', `data-t="${c.g('v' + k, () => f0(a[k] || 0) + '%')}"`)}${T(x + 18, 418, pid, 'k-s c dim')}`;
        part(id, x - 2, 188, 40, 220);
      }
      // Fans.
      const fan = (cx, cy, r, k) => `<circle cx="${cx}" cy="${cy}" r="${r + 6}" fill="#5d666b"/><g class="kspin" data-c="${spin(k)}" style="transform-origin:${cx}px ${cy}px">${Array.from({ length: 9 }, (_, i) => { const t = (i * 40 * Math.PI) / 180; return `<path d="M${(cx + 10 * Math.cos(t)).toFixed(1)} ${(cy + 10 * Math.sin(t)).toFixed(1)}L${(cx + r * Math.cos(t + 0.35)).toFixed(1)} ${(cy + r * Math.sin(t + 0.35)).toFixed(1)}" stroke="#c9d0d4" stroke-width="6" stroke-linecap="round"/>`; }).join('')}</g>`;
      s += fan(452, 92, 36, 'ef') + T(452, 148, 'EXTRACT FAN', 'k-s c dark') + fan(452, 252, 42, 'sf') + T(452, 318, 'SUPPLY FAN', 'k-s c dark');
      part('AHU-01.EF', 398, 38, 112, 116);
      part('AHU-01.SF', 398, 188, 106, 138);
      // Supply air sensor and the duct static pressure sensor at the outlet.
      s += `<rect x="512" y="196" width="22" height="16" rx="3" fill="#e4e5df" stroke="#777"/><path d="M523 212v34" stroke="#888" stroke-width="4"/>${T(523, 262, 'SAT', 'k-s c dark')}`;
      s += `<rect x="502" y="160" width="40" height="20" rx="3" fill="#e4e5df" stroke="#777"/>${T(522, 174, 'DSP', 'k-s c dark')}<path d="M512 180v14" stroke="#4aa3df" stroke-width="2"/>`;
      part('AHU-01.SAT', 506, 188, 34, 82);
      part('AHU-01.DSP', 498, 156, 46, 28);
      s += T(46, 346, 'DAMPERS', 'k-s c dark') + T(95, 346, 'G4', 'k-s c dark') + T(149, 346, 'F7', 'k-s c dark') + T(236, 346, 'WHEEL', 'k-s c dark');
      // The unit's own control panel.
      const STEP = { OFF: 'Off', PREHEAT: 'Preheat', DAMPERS: 'Opening dampers', START_EF: 'Starting extract', START_SF: 'Starting supply', RUN: 'Running' };
      s += `<rect x="20" y="360" width="250" height="96" rx="6" fill="#d9ddd6" stroke="#7b8179" stroke-width="2"/>${T(30, 378, 'AHU-01 PANEL', 'k-s dark')}`;
      [['RUN', 'g', () => (a.mode === 'RUN' ? 'on' : '')], ['FAULT', 'r', () => (a.fault ? 'on' : '')], ['FROST', 'r', () => (a.frostTrip ? 'on blink' : '')], ['FIRE', 'r', () => (a.B.fire.active ? 'on blink' : '')]].forEach(([l, col, fn], i) => { s += lamp(150 + i * 32, 378, c.g('al' + i, fn), col, ''); s += T(150 + i * 32, 400, l, 'k-s c dark'); });
      s += lcd(30, 412, 100, c.g('tsa', () => f1(a.Tsa) + ' °C'));
      s += T(140, 432, '', 'k-s dark', `data-t="${c.g('step', () => STEP[a.mode] || a.mode)}"`) + T(140, 448, 'supply air ←', 'k-s dim');
      c.hit({ kind: 'kit', act: 'panel', x: 20, y: 360, w: 250, h: 96 });
      return s;
    },
    // The fire alarm panel at reception, with the relay that tells the BMS.
    fire(eq, c) {
      const f = eq, ai = (re) => f.actions().findIndex((x) => re.test(x.label));
      let s = `<rect x="60" y="20" width="440" height="420" rx="12" fill="#b3121f" stroke="#5a0a10" stroke-width="3"/><rect x="80" y="36" width="400" height="34" rx="4" fill="#f4f4ef"/>${T(280, 59, 'FIRE ALARM CONTROL PANEL', 'k-plate c dark')}`;
      s += `<rect x="80" y="82" width="400" height="70" rx="6" fill="#16241c" stroke="#000"/>`;
      s += T(96, 110, '', 'k-lcd', `data-t="${c.g('l1', () => (f.active ? 'FIRE   ZONE ' + f.zone : 'SYSTEM NORMAL'))}"`);
      s += T(96, 138, '', 'k-lcd', `style="font-size:15px" data-t="${c.g('l2', () => (f.active ? (f.silenced ? 'SOUNDERS SILENCED' : 'SOUNDERS ON — EVACUATE') : 'ALL ZONES NORMAL   ' + OS.hhmm(f.B.sim.t)))}"`);
      [['POWER', 'g', () => 'on'], ['FIRE', 'r', () => (f.active ? 'on blink' : '')], ['SILENCED', 'a', () => (f.active && f.silenced ? 'on' : '')], ['TO BMS', 'a', () => (f.active ? 'on' : '')]].forEach(([l, col, fn], i) => { s += lamp(118 + i * 108, 178, c.g('fl' + i, fn), col, ''); s += T(118 + i * 108, 204, l, 'k-s c lt'); });
      s += `<rect x="80" y="216" width="400" height="108" rx="6" fill="#8d0e18"/>${T(92, 234, 'ZONES', 'k-s lt')}`;
      ['B3', 'B2', 'B1', 'G', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8'].forEach((z, i) => {
        const x = 120 + (i % 6) * 64, y = 258 + Math.floor(i / 6) * 44;
        s += `<rect x="${x - 15}" y="${y - 8}" width="30" height="14" rx="3" class="klamp r" data-c="${c.g('z', () => (f.active && f.zone === z ? 'on blink' : ''))}"/>${T(x, y + 22, z, 'k-s c lt')}`;
      });
      const btn = (x, lab, i) => { s += `<rect x="${x}" y="342" width="100" height="40" rx="8" fill="#f2f2ec" stroke="#555"/>${T(x + 50, 367, lab, 'k-s c dark')}`; if (i >= 0) c.hit({ kind: 'kit', act: 'act:' + i, x, y: 342, w: 100, h: 40 }); };
      btn(84, 'SILENCE', ai(/^Silence/));
      btn(194, 'RESET', ai(/^Reset panel/));
      s += `<circle cx="336" cy="362" r="18" fill="#d7d7cf" stroke="#555"/><rect x="332" y="348" width="8" height="28" rx="3" fill="#777" transform="rotate(30 336 362)"/>${T(336, 398, 'ACCESS KEY', 'k-s c lt')}`;
      // The interface relay: its contact opens on fire, and so does a broken wire (fail-safe).
      s += `<rect x="390" y="336" width="90" height="56" rx="5" fill="#e4e5df" stroke="#777"/>${T(435, 356, 'BMS RELAY', 'k-s c dark')}${T(435, 372, 'opens on fire', 'k-s c dark')}`;
      s += f.hand.sens === 'open' ? `<path d="M420 392c-8 26-36 34-64 30" stroke="#f2f2f2" stroke-width="3" fill="none"/><circle cx="356" cy="422" r="3.5" fill="#d6902e"/>` : `<path d="M420 392v68M450 392v68" stroke="#f2f2f2" stroke-width="3"/>`;
      return s;
    },
    // The main LV switchboard: incomer, metering, the generator changeover and the outgoing ways.
    switchboard(eq, c) {
      const lv = eq, B = eq.B;
      let s = `<rect x="14" y="24" width="532" height="410" rx="4" fill="#c4cac3" stroke="#6f756f" stroke-width="3"/>`;
      [[14, 110, 'INCOMER'], [124, 110, 'METERING'], [234, 110, 'CHANGEOVER'], [344, 100, 'ESSENTIAL'], [444, 102, 'GENERAL']].forEach(([x, w, l]) => { s += `<rect x="${x}" y="24" width="${w}" height="410" fill="none" stroke="#6f756f" stroke-width="2"/><rect x="${x + 6}" y="32" width="${w - 12}" height="22" rx="2" fill="#f4f4ef"/>${T(x + w / 2, 47, l, 'k-s c dark')}`; });
      // Incomer breaker: its window shows I or O.
      s += `<rect x="28" y="74" width="82" height="130" rx="4" fill="#2d3336"/><rect x="42" y="88" width="54" height="30" rx="3" fill="#111"/>${T(69, 109, '', 'k-plate c', `data-t="${c.g('acb', () => (lv.iso ? 'O  OFF' : 'I  ON'))}" data-fill="${c.g('acbf', () => (lv.iso ? '#ff6a5d' : '#6ff08a'))}"`)}<rect x="52" y="136" width="34" height="50" rx="5" fill="#d8d8d2"/>`;
      s += lamp(69, 236, c.g('mains', () => (lv.mains ? 'on' : '')), 'g', '') + T(69, 260, 'MAINS', 'k-s c dark');
      // Meters.
      s += lcdD(132, 92, 94, c.g('kw', () => f0(lv.kw) + ' kW'), 'LOAD') + lcdD(132, 158, 94, c.g('volts', () => (lv.mains ? '400 V' : '0 V')), 'VOLTS');
      ['L1', 'L2', 'L3'].forEach((l, i) => { s += lamp(150 + i * 29, 236, c.g('ph', () => (lv.mains ? 'on' : '')), 'g', ''); s += T(150 + i * 29, 260, l, 'k-s c dark'); });
      // Changeover: which supply the essential board is on.
      s += `<circle cx="289" cy="130" r="42" fill="#e7e8e2" stroke="#555" stroke-width="2"/>${T(258, 102, 'MAINS', 'k-s c dark')}${T(322, 102, 'GEN', 'k-s c dark')}${T(289, 186, 'OFF', 'k-s c dark')}`;
      s += `<path d="M289 130v-32" stroke="#c62828" stroke-width="6" stroke-linecap="round" data-tr="${c.g('ats', () => `rotate(${lv.mains ? -48 : lv.gen === 'RUNNING' || lv.gen === 'COOLDOWN' ? 48 : 180} 289 130)`)}"/><circle cx="289" cy="130" r="7" fill="#333"/>`;
      s += lamp(266, 236, c.g('grun', () => (lv.gen === 'RUNNING' || lv.gen === 'COOLDOWN' ? 'on' : lv.gen === 'STARTING' ? 'on blink' : '')), 'g', '') + T(266, 260, 'GEN RUN', 'k-s c dark');
      s += lamp(312, 236, c.g('gflt', () => (lv.gen === 'FAULT' ? 'on' : '')), 'r', '') + T(312, 260, 'GEN FAULT', 'k-s c dark');
      s += `<rect x="248" y="284" width="82" height="40" rx="6" fill="#3b4246"/>${T(289, 309, 'GEN-01 ›', 'k-s c lt')}`;
      c.hit({ kind: 'kit', act: 'eq:GEN-01', x: 248, y: 284, w: 82, h: 40 });
      // Outgoing ways: a lamp on each shows whether it has power.
      const way = (x, y, l, fn) => `<rect x="${x}" y="${y}" width="40" height="42" rx="3" fill="#2d3336"/><rect x="${x + 15}" y="${y + 8}" width="10" height="16" rx="2" fill="#e8e8e2"/><circle cx="${x + 56}" cy="${y + 14}" r="6" class="klamp g" data-c="${c.g('way', fn)}"/>${T(x, y + 56, l, 'k-s dark')}`;
      ['COMMS ROOM', 'LIFTS 1 + 4', 'BMS PANELS', 'FIRE PANEL', 'EM LIGHTING'].forEach((l, i) => { s += way(352, 66 + i * 72, l, () => (lv.ok('ess') ? 'on' : '')); });
      [['FLOORS', 'floors'], ['AHU-01', 'ahu'], ['CHILLERS', 'chw'], ['LIFTS', 'lifts'], ['KITCHEN', 'kit']].forEach(([l, g], i) => { s += way(452, 66 + i * 72, l, () => (lv.ok(g) ? 'on' : '')); });
      return s;
    },
    // A trace heating circuit's panel, and the pipe it keeps from freezing.
    trace(eq, c) {
      const ch = eq.B.chg, heat = () => !!ch && ch.thOn && !eq.iso && !(eq.faults && eq.faults.thTrip);
      let s = `<rect x="40" y="40" width="230" height="330" rx="8" fill="#d9ddd6" stroke="#7b8179" stroke-width="2"/>${T(155, 64, eq.id + ' PANEL', 'k-s c dark')}`;
      s += `<rect x="70" y="84" width="60" height="92" rx="4" fill="#f2f2ec" stroke="#777"/>${T(100, 104, 'RCBO', 'k-s c dark')}<rect x="88" y="114" width="24" height="40" rx="3" fill="#2d3336"/><rect x="92" y="${eq.iso || (eq.faults && eq.faults.thTrip) ? 134 : 118}" width="16" height="16" rx="2" fill="#e05a3a"/><circle cx="100" cy="166" r="5" fill="#ffd23f" stroke="#777"/>`;
      s += `<rect x="160" y="84" width="76" height="92" rx="4" fill="#e8e8e2" stroke="#777"/>${T(198, 104, 'CONTACTOR', 'k-s c dark')}<rect x="176" y="118" width="44" height="40" rx="3" fill="#3b4246"/><rect x="186" y="122" width="24" height="10" rx="2" fill="#9aa3a8" data-tr="${c.g('ct', () => (heat() ? 'translate(0 18)' : ''))}"/>`;
      s += lamp(100, 220, c.g('h', () => (heat() ? 'on' : '')), 'g', '') + T(100, 246, 'HEATING', 'k-s c dark');
      s += lamp(160, 220, c.g('t', () => (eq.faults && eq.faults.thTrip ? 'on' : '')), 'r', '') + T(160, 246, 'RCD TRIP', 'k-s c dark');
      s += lamp(220, 220, c.g('o', () => (eq.iso ? '' : 'on')), 'a', '') + T(220, 246, 'SUPPLY', 'k-s c dark');
      s += lcdD(70, 280, 170, c.g('tp', () => (ch ? f1(ch.Tp) + ' °C pipe' : '--')), 'PIPE SURFACE');
      // The pipe in the cold ramp wall, its heating cable spiralling round it.
      s += pipe(300, 230, 540, 230, 'url(#kPipeC)', 26);
      for (let x = 306; x < 536; x += 18) s += `<path d="M${x} 204c8 18 8 34 0 52" stroke="#e07b1a" stroke-width="3" fill="none" class="ktrace" data-op="${c.g('tc', () => (heat() ? '1' : '0.35'))}"/>`;
      s += `<rect x="300" y="200" width="240" height="60" rx="8" fill="#eef6fb" data-op="${c.g('frost', () => (ch ? clamp((2 - ch.Tp) / 4, 0, 0.75).toFixed(2) : 0))}"/>${T(420, 290, 'RAMP WALL PIPE', 'k-s c dim')}`;
      s += `<path d="M270 220C290 220 290 210 306 206" stroke="#e07b1a" stroke-width="3" fill="none"/>`;
      return s;
    },
    // The café kitchen's gas safety interlock panel on the wall by the cook line.
    gaspanel(eq, c) {
      const k = eq, ai = (re) => k.actions().findIndex((x) => re.test(x.label));
      let s = `<rect x="100" y="24" width="360" height="410" rx="10" fill="#e9ebe6" stroke="#7b8179" stroke-width="3"/><rect x="116" y="38" width="328" height="34" rx="4" fill="#ffd23f"/>${T(280, 61, 'GAS SAFETY INTERLOCK', 'k-plate c dark')}`;
      [['GAS ON', 'g', () => (k.gas ? 'on' : '')], ['PROVING', 'a', () => (k.proving > 0 ? 'on blink' : '')], ['EXTRACT', 'g', () => (k.ef.proven ? 'on' : '')], ['SUPPLY', 'g', () => (k.sf.proven ? 'on' : '')], ['CO₂ HIGH', 'r', () => (k.co2 > 2800 ? 'on blink' : k.co2 > 1500 ? 'on' : '')], ['TRIPPED', 'r', () => (k.trip ? 'on' : '')]].forEach(([l, col, fn], i) => {
        const x = 150 + (i % 3) * 130, y = 104 + Math.floor(i / 3) * 62;
        s += lamp(x, y, c.g('gl' + i, fn), col, '') + T(x, y + 26, l, 'k-s c dark');
      });
      s += lcdD(130, 228, 150, c.g('co2', () => f0(k.co2) + ' ppm'), 'CO₂ AT THE HOB');
      s += `<rect x="130" y="276" width="300" height="24" rx="3" fill="#f7f7f2" stroke="#bbb"/>${T(138, 293, '', 'k-s dark', `data-t="${c.g('why', () => (k.trip ? 'Tripped: ' + k.trip : k.gas ? 'Gas on' : k.proving > 0 ? 'Proving the pipework…' : 'Gas off — press reset'))}"`)}`;
      const ri = ai(/reset/i);
      s += `<circle cx="190" cy="360" r="30" fill="#2e9d4a" stroke="#1b5e2c" stroke-width="3"/>${T(190, 365, 'RESET', 'k-s c lt')}${T(190, 410, 'GAS RESET', 'k-s c dark')}`;
      if (ri >= 0) c.hit({ kind: 'kit', act: 'act:' + ri, x: 156, y: 326, w: 68, h: 68 });
      // The emergency knock-off: pushed in it stays in until twisted out.
      const pushed = !!k.hand.estop;
      s += `<rect x="314" y="326" width="96" height="68" rx="8" fill="#ffd23f" stroke="#8a6d00"/><circle cx="362" cy="360" r="${pushed ? 24 : 28}" fill="${pushed ? '#8f1a14' : '#d32f2f'}" stroke="#5a0a08" stroke-width="3"/>${T(362, 410, pushed ? 'PRESSED — TAP TO TWIST OUT' : 'EMERGENCY KNOCK-OFF', 'k-s c dark')}`;
      c.hit({ kind: 'kit', act: 'opt:estop:' + (pushed ? '' : '1'), x: 314, y: 326, w: 96, h: 68 });
      return s;
    },
    // A floor's WC leak detection panel, and the sensing cable on the floor.
    leak(eq, c) {
      const f = eq.B.floor(+eq.id.split('-')[1]), ai = (re) => eq.actions().findIndex((x) => re.test(x.label));
      let s = `<rect x="170" y="30" width="220" height="190" rx="8" fill="#e9ebe6" stroke="#7b8179" stroke-width="2"/>${T(280, 54, 'LEAK DETECTION', 'k-s c dark')}`;
      [['POWER', 'g', () => 'on'], ['LEAK', 'r', () => (f.leakWet ? 'on blink' : '')], ['CABLE FAULT', 'a', () => (eq.hand.net ? 'on' : '')]].forEach(([l, col, fn], i) => { s += lamp(214 + i * 66, 92, c.g('ll' + i, fn), col, '') + T(214 + i * 66, 118, l, 'k-s c dark'); });
      const ri = ai(/reset/i);
      s += `<rect x="226" y="150" width="108" height="40" rx="8" fill="#f2f2ec" stroke="#555"/>${T(280, 175, 'RESET', 'k-s c dark')}`;
      if (ri >= 0) c.hit({ kind: 'kit', act: 'act:' + ri, x: 226, y: 150, w: 108, h: 40 });
      // The floor of the WC, the cable along it, and a puddle when it is wet.
      s += `<rect x="20" y="330" width="520" height="110" fill="#d9dcd4"/>${Array.from({ length: 9 }, (_, i) => `<path d="M${20 + i * 65} 330v110" stroke="#c4c8bf"/>`).join('')}`;
      s += `<ellipse cx="300" cy="380" rx="120" ry="26" fill="#4aa3df" opacity=".7" data-show="${c.g('wet', () => (f.leakWet ? '1' : ''))}"/>`;
      s += eq.hand.net ? `<path d="M60 370H250" stroke="#ffd23f" stroke-width="5"/><path d="M280 220c0 40-20 60-60 70" stroke="#ffd23f" stroke-width="4" fill="none"/>` : `<path d="M280 220v150M60 370H520" stroke="#ffd23f" stroke-width="5" fill="none"/>`;
      s += T(80, 420, 'SENSING CABLE', 'k-s dark');
      return s;
    },
    // A floor's lighting contactor panel.
    lighting(eq, c) {
      const f = eq.B.floor(+eq.id.split('-')[1]);
      const lit = (w) => () => (!eq.iso && f.zones.some((z) => (w ? z.wing === w : true) && z.light > 0) ? 'on' : '');
      let s = `<rect x="60" y="30" width="440" height="380" rx="8" fill="#d9ddd6" stroke="#7b8179" stroke-width="2"/>${T(280, 56, 'LIGHTING CONTROL — LEVEL ' + f.n, 'k-s c dark')}`;
      [['NORTH', 'N'], ['SOUTH', 'S'], ['CORE', null]].forEach(([l, w], i) => {
        const x = 110 + i * 130, on = c.g('lc' + i, lit(w));
        s += `<rect x="${x}" y="90" width="80" height="120" rx="4" fill="#e8e8e2" stroke="#777"/><rect x="${x + 16}" y="116" width="48" height="56" rx="3" fill="#3b4246"/><rect x="${x + 24}" y="120" width="32" height="12" rx="2" fill="#9aa3a8" data-tr="${c.g('ct' + i, () => (lit(w)() ? 'translate(0 26)' : ''))}"/>${T(x + 40, 196, l, 'k-s c dark')}`;
        s += lamp(x + 40, 244, on, 'g', '') + T(x + 40, 270, 'LIT', 'k-s c dark');
      });
      s += lcdD(110, 310, 180, c.g('mode', () => 'MODE ' + f.lightMode), 'SET FROM THE BMS');
      s += T(320, 330, '', 'k-s dark', `data-t="${c.g('zl', () => f.zones.filter((z) => z.light > 0).length + ' of 10 zones lit')}"`);
      return s;
    },
    // The plant room sump pit in section: the water, the two pumps and the level probe.
    sump(eq, c) {
      const sp = eq;
      let s = T(280, 18, 'TAP A PUMP OR THE LEVEL PROBE', 'k-s c dim');
      s += `<rect x="70" y="90" width="420" height="360" fill="#9a9a92"/><rect x="90" y="110" width="380" height="330" fill="#30373a"/><rect x="60" y="80" width="150" height="14" fill="#7b7b74"/><rect x="350" y="80" width="150" height="14" fill="#7b7b74"/>`;
      s += `<rect x="90" y="110" width="380" height="0" fill="#3a78b4" opacity=".85" data-lvl="${c.g('lvl', () => clamp(sp.level, 0, 100))}" data-y0="110" data-h0="330"/>`;
      for (const [p, l] of [[90, 'HIGH ALARM'], [80, 'ASSIST'], [60, 'DUTY START'], [20, 'STOP']]) { const y = 110 + 330 * (1 - p / 100); s += `<path d="M90 ${y}H470" stroke="#e9f1f2" stroke-dasharray="6 6" opacity=".55"/>${T(476, y + 4, l, 'k-s')}`; }
      for (const [x, p, id] of [[180, sp.pa, 'SP-1'], [300, sp.pb, 'SP-2']]) {
        s += `${pipe(x, 60, x, 398, 'url(#kDuct)', 7)}<rect x="${x - 26}" y="398" width="52" height="40" rx="10" fill="#4d6b7f" stroke="#223" stroke-width="2"/>${T(x, 422, id, 'k-s c lt')}`;
        s += lamp(x + 36, 60, c.g('pr', () => (running(p) ? 'on' : '')), 'g', '');
        c.hit({ kind: 'kit', act: 'eq:' + id, x: x - 32, y: 60, w: 64, h: 384 });
      }
      s += `${pipe(150, 46, 340, 46, 'url(#kDuct)', 7)}${T(250, 36, 'TO DRAIN', 'k-s c dim')}`;
      s += `<path d="M420 80V380" stroke="#222" stroke-width="3"/><rect x="410" y="380" width="20" height="44" rx="6" fill="#d9a53a" stroke="#6b4f12"/>${T(420, 70, 'LS-01', 'k-s c')}`;
      c.hit({ kind: 'kit', act: 'eq:LS-01', x: 396, y: 60, w: 48, h: 372 });
      s += lcd(96, 120, 110, c.g('lv', () => 'dip ' + f0(sp.level) + ' %'));
      return s;
    },
    // The bin store door and its door switch.
    door(eq, c) {
      const bins = eq.B.bins, open = () => !!(bins && bins.door);
      let s = `<rect x="150" y="40" width="260" height="400" fill="#5b5f5a" stroke="#3a3d39" stroke-width="4"/><rect x="164" y="54" width="232" height="386" fill="#2b2f2c"/>`;
      s += `<g data-tr="${c.g('door', () => (open() ? 'matrix(0.28 0 0 1 118.1 0)' : ''))}"><rect x="164" y="54" width="232" height="386" fill="#8a6f4b" stroke="#5a472e" stroke-width="3"/><circle cx="372" cy="250" r="8" fill="#ccc"/></g>`;
      s += `<rect x="250" y="30" width="34" height="14" rx="2" fill="#e8e8e2" stroke="#777"/><rect x="290" y="30" width="34" height="14" rx="2" fill="#e8e8e2" stroke="#777"/>${T(287, 24, 'DOOR SWITCH', 'k-s c')}`;
      if (eq.hand.wedge) s += `<path d="M170 440l40-18v18z" fill="#c9a36b" stroke="#6b4f2a"/>${T(210, 456, 'WEDGED', 'k-s warn')}`;
      s += lamp(470, 120, c.g('dsw', () => (open() ? 'on' : '')), 'a', 'OPEN');
      return s;
    },
    // The drying room's heater panel: time switch, thermostat and the heater itself.
    dryroom(eq, c) {
      const d = eq;
      let s = `<rect x="40" y="40" width="230" height="330" rx="8" fill="#d9ddd6" stroke="#7b8179" stroke-width="2"/>${T(155, 64, 'DRYING ROOM HEATERS', 'k-s c dark')}`;
      // A 24-hour dial with the on periods marked.
      s += `<circle cx="155" cy="150" r="62" fill="#f4f4ef" stroke="#555" stroke-width="2"/>`;
      for (const [a0, a1] of d.sched) { const p = (h) => { const t = (h / 24) * 2 * Math.PI - Math.PI / 2; return [155 + 54 * Math.cos(t), 150 + 54 * Math.sin(t)]; }; const [x0, y0] = p(a0), [x1, y1] = p(a1); s += `<path d="M${x0.toFixed(1)} ${y0.toFixed(1)}A54 54 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}" stroke="#2e9d4a" stroke-width="8" fill="none"/>`; }
      s += `<path d="M155 150v-46" stroke="#c62828" stroke-width="4" stroke-linecap="round" data-tr="${c.g('hand', () => `rotate(${((d.B.sim.hour / 24) * 360).toFixed(1)} 155 150)`)}"/><circle cx="155" cy="150" r="6" fill="#333"/>${T(155, 230, 'TIME SWITCH', 'k-s c dark')}`;
      s += lamp(100, 270, c.g('en', () => (d.en ? 'on' : '')), 'g', '') + T(100, 294, 'ENABLED', 'k-s c dark');
      s += lamp(210, 270, c.g('ht', () => (d.kw > 0 ? 'on' : '')), 'a', '') + T(210, 294, 'HEATING', 'k-s c dark');
      s += lcdD(70, 316, 170, c.g('t', () => f1(d.T) + ' °C room'), 'THERMOSTAT ' + f0(d.sp) + ' °C');
      // The heater on the wall, glowing when it is on.
      s += `<rect x="320" y="120" width="200" height="130" rx="8" fill="#d0d4d6" stroke="#777"/>${Array.from({ length: 8 }, (_, i) => `<path d="M${336 + i * 23} 134v102" stroke="#9aa3a8" stroke-width="6" stroke-linecap="round"/>`).join('')}<rect x="320" y="120" width="200" height="130" rx="8" fill="#ff6a2a" data-op="${c.g('glow', () => (d.kw > 0 ? '0.35' : '0'))}"/>${T(420, 272, '6 kW HEATER', 'k-s c dim')}`;
      return s;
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
    const sc = Math.min(art.w / 560, art.h / 460), n0 = hits.length;
    s += `<g transform="translate(${art.x + (art.w - 560 * sc) / 2} ${art.y}) scale(${sc})">${(KINDS[kind] || KINDS.cabinet)(eq, c)}</g>`;
    // Hits from the kit drawing are in its own coordinates: move them into the scene's.
    for (let i = n0; i < hits.length; i++) { const h = hits[i]; h.x = art.x + (art.w - 560 * sc) / 2 + h.x * sc; h.y = art.y + h.y * sc; h.w *= sc; h.h *= sc; h.placed = true; }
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
