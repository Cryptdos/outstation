/* Outstation — on site. The first-person scenes you drill down into: the inside of a control panel, drawn from the
   controller's own terminals, and the tools you work on it with: a screwdriver for the cores, a jumper lead and a
   multimeter with two probes you place. The laptop (js/laptop.js) shows what the controller makes of it all. */
(function (G) {
  const OS = G.OS;
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const PITCH = 16, SCR = 5, MOD_H = 118, PAD = 12, M = 34;
  const SUP_H = 150, RAIL_H = 244;
  // Core colours: an input or analogue output is a red/black instrument pair; a relay switches a brown core.
  const SIGCOL = { UI: '#c8372d', AO: '#e3892c', DO: '#8a4b23' };
  const ZCOL = '#1b1b1b';
  const PINLAB = { s: '', m: '⊥', c: 'C', no: 'NO', l: 'L', me: 'M', h: 'H' };

  /* ---------- The panel, worked out from the controller's terminals ---------- */
  function modulesOf(B, id) {
    const io = B.io, c = io.ctl[id], nd = B.net.node(id);
    if (nd.kind === 'fcu') return [{ kind: 'FCU', terms: c.terms }];
    const mods = [{ kind: 'CPU' }];
    const ui = c.terms.filter((t) => t.io === 'UI'), ao = c.terms.filter((t) => t.io === 'AO'), dq = c.terms.filter((t) => t.io === 'DO');
    for (let i = 0; i < ui.length; i += 8) mods.push({ kind: 'UI', terms: ui.slice(i, i + 8) });
    for (let i = 0; i < ao.length; i += 4) mods.push({ kind: 'AO', terms: ao.slice(i, i + 4) });
    let cur = null, n = 0;
    for (const t of dq) {
      const k = t.sig === 'mv' ? 3 : 1;
      if (!cur || n + k > 4) { cur = { kind: 'DO', terms: [] }; mods.push(cur); n = 0; }
      cur.terms.push(t);
      n += k;
    }
    return mods;
  }
  // A terminal's screws: its signal (or relay contacts) and its 0 V (or relay common).
  const screwsOf = (io, t) => io.pinsOf(t);
  // The pin a terminal's own core lands on.
  const sigPin = (t) => (t.sig === 'mv' ? 'l' : t.io === 'DO' ? 'no' : 's');

  function layout(B, id) {
    const io = B.io, nd = B.net.node(id);
    const L = { id, kind: nd.kind, pins: {}, chan: {}, hits: [], mods: modulesOf(B, id), rails: [], parts: {} };
    if (nd.kind === 'fcu') return layoutFcu(B, id, L);
    const maxW = nd.kind === 'os' ? 1110 : 880;
    for (const m of L.mods) m.w = m.kind === 'CPU' ? (nd.kind === 'fc' ? 230 : 150) : m.terms.reduce((n, t) => n + screwsOf(io, t).length, 0) * PITCH + 2 * PAD;
    // Spread the modules evenly over as few rails as fit.
    const total = L.mods.reduce((n, m) => n + m.w + 6, 0), nr = Math.ceil(total / maxW), lim = Math.max(maxW, total / nr + 150);
    let rail = null;
    for (const m of L.mods) {
      if (!rail || rail.w + m.w + 6 > lim) { rail = { mods: [], w: 0 }; L.rails.push(rail); }
      m.x = rail.w;
      rail.mods.push(m);
      rail.w += m.w + 6;
    }
    L.w = Math.max(760, ...L.rails.map((r) => r.w)) + 2 * M + 30;
    L.h = M + SUP_H + L.rails.length * RAIL_H + 70;
    L.rails.forEach((r, i) => {
      r.y = M + SUP_H + i * RAIL_H;
      r.x0 = M + 30;
      for (const m of r.mods) {
        m.x += r.x0;
        m.y = r.y;
        m.sy = m.y + MOD_H - 13; // screw row
        m.duct = m.y + MOD_H + 52; // top of the trunking below
        if (m.kind === 'CPU') continue;
        let x = m.x + PAD + PITCH / 2;
        for (const t of m.terms) {
          const ch = { t, mod: m, x0: x - PITCH / 2, pins: [] };
          for (const p of screwsOf(io, t)) {
            L.pins[t.key + '.' + p] = { x, y: m.sy, t, part: p };
            ch.pins.push({ p, x });
            x += PITCH;
          }
          ch.x1 = x - PITCH / 2;
          ch.sx = L.pins[t.key + '.' + sigPin(t)].x;
          L.chan[t.key] = ch;
        }
      }
    });
    // The supply terminals along the top.
    const sx = M + 420;
    io.supplies(id).forEach((s, i) => { L.pins[id + ':' + s] = { x: sx + i * 30, y: M + 112, sup: s }; });
    return L;
  }
  // An FCU's controller: one housing with all its terminals along the bottom, in a box on the side of the unit.
  function layoutFcu(B, id, L) {
    const io = B.io, c = io.ctl[id];
    const m = L.mods[0];
    m.x = M + 190;
    m.y = M + 70;
    const n = c.terms.reduce((k, t) => k + screwsOf(io, t).length, 0) + 2 + 3;
    m.w = n * PITCH + 2 * PAD + 30;
    m.sy = m.y + 150 - 13;
    m.duct = m.y + 150 + 56;
    L.w = m.x + m.w + M + 30;
    L.h = m.duct + 120;
    let x = m.x + PAD + PITCH / 2;
    for (const s of ['G', 'G0']) { L.pins[id + ':' + s] = { x, y: m.sy, sup: s }; x += PITCH; }
    x += 8;
    for (const t of c.terms) {
      const ch = { t, mod: m, x0: x - PITCH / 2, pins: [] };
      for (const p of screwsOf(io, t)) { L.pins[t.key + '.' + p] = { x, y: m.sy, t, part: p }; ch.pins.push({ p, x }); x += PITCH; }
      ch.x1 = x - PITCH / 2;
      ch.sx = L.pins[t.key + '.' + sigPin(t)].x;
      L.chan[t.key] = ch;
    }
    L.comX = x + 10; // the MS/TP terminals
    L.rails = [{ mods: [m], y: m.y, x0: m.x, w: m.w }];
    return L;
  }

  /* ---------- Drawing ---------- */
  const T = (x, y, s, cls = '', extra = '') => `<text x="${x}" y="${y}" class="${cls}" ${extra}>${esc(s)}</text>`;
  const screw = (x, y, cls = '') => `<g class="scr ${cls}"><circle cx="${x}" cy="${y}" r="${SCR}"/><path class="slot" d="M${x - 3.4} ${y + 1.3}l6.8 -2.6"/></g>`;
  function defs() {
    return `<defs>
      <linearGradient id="pnBack" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#cfd3cb"/><stop offset="1" stop-color="#b3b8b0"/></linearGradient>
      <linearGradient id="pnMod" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3f4ef"/><stop offset="1" stop-color="#dcdfd7"/></linearGradient>
      <linearGradient id="pnRail" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e3e7ea"/><stop offset=".5" stop-color="#b9c0c4"/><stop offset="1" stop-color="#d7dcdf"/></linearGradient>
      <linearGradient id="pnDuct" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a3a9ad"/><stop offset="1" stop-color="#868c90"/></linearGradient>
      <linearGradient id="pnBlack" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a3f42"/><stop offset="1" stop-color="#1e2224"/></linearGradient>
      <radialGradient id="ledG" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#d8ffd9"/><stop offset=".45" stop-color="#4be36b"/><stop offset="1" stop-color="#4be36b" stop-opacity="0"/></radialGradient>
    </defs>`;
  }
  function led(x, y, key, col = 'g') { return `<circle class="led ${col}" cx="${x}" cy="${y}" r="3.3" data-c="${key}"/>`; }

  function drawPanel(B, id, S) {
    const io = B.io, nd = B.net.node(id), L = layout(B, id);
    const on = io.powered(id);
    let s = defs();
    // The enclosure.
    s += `<rect x="4" y="4" width="${L.w - 8}" height="${L.h - 8}" rx="8" fill="#575d59"/><rect x="14" y="14" width="${L.w - 28}" height="${L.h - 28}" rx="4" fill="url(#pnBack)"/>`;
    s += `<g class="mnt">${[[24, 24], [L.w - 24, 24], [24, L.h - 24], [L.w - 24, L.h - 24]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5"/>`).join('')}</g>`;
    if (L.kind === 'fcu') s += drawFcuBox(B, id, L, S);
    else {
      s += drawSupply(B, id, L, S);
      for (const r of L.rails) s += drawRail(B, id, L, r, S);
      // The gland plate the cables come in through.
      const gy = L.h - 56;
      s += `<rect x="30" y="${gy}" width="${L.w - 60}" height="30" rx="3" fill="#8e958f" stroke="#6f7671"/>`;
      for (let x = 60; x < L.w - 50; x += 46) s += `<circle cx="${x}" cy="${gy + 15}" r="9" fill="#3d4245" stroke="#22272a" stroke-width="2"/><circle cx="${x}" cy="${gy + 15}" r="4" fill="#15191b"/>`;
    }
    s += drawCores(B, id, L, S);
    s += drawJumpers(B, id, L);
    // The selected channel: a ring around its screws.
    if (S.sel && L.chan[S.sel]) {
      const ch = L.chan[S.sel], y = ch.mod.sy;
      s += `<rect class="selring" x="${ch.x0 + 1}" y="${y - 12}" width="${ch.x1 - ch.x0 - 2}" height="24" rx="5"/>`;
    }
    L.svg = `<svg class="pnl ${on ? '' : 'dead'}" viewBox="0 0 ${L.w} ${L.h}" width="${L.w}" height="${L.h}" xmlns="http://www.w3.org/2000/svg">${s}</svg>`;
    return L;
  }

  function drawSupply(B, id, L, S) {
    const io = B.io, nd = B.net.node(id), y = M + 18;
    const iso = powerEq(B, id).hand.iso;
    let s = '';
    // The panel's label plate.
    const title = nd.kind === 'os' ? nd.name.replace('Outstation ', '') : `Floor control panel FCP-${nd.floor}`;
    s += `<rect x="${L.w - 330}" y="${y - 2}" width="290" height="40" rx="2" fill="#f7f7f2" stroke="#9aa09a"/>${T(L.w - 318, y + 16, id, 'pl-b')}${T(L.w - 318, y + 31, title.toUpperCase(), 'pl-s')}`;
    s += `<rect x="${L.w - 330}" y="${y + 46}" width="120" height="30" rx="2" fill="#ffd400" stroke="#8a7400"/><path d="M${L.w - 318} ${y + 70}l9 -16 9 16z" fill="none" stroke="#111" stroke-width="2"/>${T(L.w - 296, y + 66, '230 V', 'pl-w')}`;
    // DIN rail for the supply gear.
    s += `<rect x="${M + 10}" y="${y + 26}" width="480" height="34" fill="url(#pnRail)" stroke="#8e969a"/>`;
    // F1: the incoming breaker (the controller's power). Tap to switch it.
    const bx = M + 26;
    s += `<g class="hot mcb ${iso ? 'off' : 'on'}"><rect x="${bx}" y="${y}" width="40" height="88" rx="3" fill="#f4f4f0" stroke="#8d938e"/><rect x="${bx + 12}" y="${y + 22}" width="16" height="40" rx="3" fill="#cfd2cc"/>
      <rect class="lever" x="${bx + 13}" y="${iso ? y + 42 : y + 24}" width="14" height="18" rx="2" fill="#1a1a1a"/>${T(bx + 20, y + 15, iso ? 'OFF' : 'ON', 'pl-c ' + (iso ? 'red' : 'grn'))}${T(bx + 20, y + 80, 'F1', 'pl-c')}</g>`;
    L.hits.push({ kind: 'mcb', x: bx, y, w: 40, h: 88 });
    L.parts.mcb = { x: bx + 20, y: y + 44 };
    // The 230/24 V transformer.
    const tx = bx + 58;
    s += `<rect x="${tx}" y="${y - 4}" width="112" height="96" rx="4" fill="url(#pnBlack)"/><rect x="${tx + 10}" y="${y + 18}" width="92" height="40" rx="2" fill="#2b3134"/>${T(tx + 56, y + 34, '230 V / 24 V AC', 'pl-c lt')}${T(tx + 56, y + 49, '100 VA', 'pl-c lt')}`;
    // F2: the 24 V fuse, with its blown indicator.
    const fx = tx + 128, blown = !!io.fuse[id];
    s += `<g class="hot fuse ${blown ? 'blown' : ''}"><rect x="${fx}" y="${y}" width="34" height="88" rx="3" fill="#d6d9d3" stroke="#8d938e"/><rect x="${fx + 7}" y="${y + 20}" width="20" height="46" rx="3" fill="#bfc3bd" stroke="#8d938e"/><rect x="${fx + 12}" y="${y + 28}" width="10" height="30" rx="2" fill="${blown ? '#3a2a24' : '#e9e4c9'}"/>
      <circle cx="${fx + 17}" cy="${y + 12}" r="4" class="led r ${blown ? 'on' : ''}"/>${T(fx + 17, y + 80, 'F2', 'pl-c')}</g>`;
    L.hits.push({ kind: 'fuse', x: fx, y, w: 34, h: 88 });
    L.parts.fuse = { x: fx + 17, y: y + 44 };
    let px = fx + 50;
    if (nd.kind === 'os') {
      s += `<rect x="${px}" y="${y - 4}" width="76" height="96" rx="4" fill="#e7e9e4" stroke="#8d938e"/>${T(px + 38, y + 22, 'PSU', 'pl-c')}${T(px + 38, y + 38, '24 V DC', 'pl-c')}${T(px + 38, y + 52, '1.3 A', 'pl-c')}${led(px + 38, y + 70, 'pwr')}`;
      px += 92;
    }
    // The supply terminals: G (24 V AC), G0 (0 V) and, on an outstation, DC for the 4–20 mA loops.
    for (const sup of io.supplies(id)) {
      const P = L.pins[id + ':' + sup];
      P.x = px + 14;
      s += `<rect x="${px}" y="${y + 4}" width="28" height="84" rx="2" fill="${sup === 'G0' ? '#2f5fae' : sup === 'DC' ? '#d33' : '#6a7075'}" stroke="#41474b"/>${T(px + 14, y + 22, sup, 'pl-c lt')}` + screw(P.x, P.y);
      px += 30;
    }
    return s;
  }

  function drawRail(B, id, L, r, S) {
    const io = B.io;
    let s = '';
    const x0 = r.x0 - 20, x1 = r.x0 + r.w + 14;
    s += `<rect x="${x0}" y="${r.y + MOD_H / 2 - 17}" width="${x1 - x0}" height="34" fill="url(#pnRail)" stroke="#8e969a"/>`;
    for (let x = x0 + 10; x < x1 - 10; x += 26) s += `<rect x="${x}" y="${r.y + MOD_H / 2 - 4}" width="14" height="8" rx="3" fill="#7d858a"/>`;
    for (const m of r.mods) s += m.kind === 'CPU' ? drawCpu(B, id, L, m, S) : drawIoMod(B, id, L, m, S);
    // The trunking the cores run down into.
    const d = r.mods[0].duct;
    L.rails.dy = d;
    s += `<g class="duct"><rect x="${x0}" y="${d}" width="${x1 - x0}" height="52" fill="url(#pnDuct)" stroke="#6d7377"/>`;
    for (let x = x0 + 6; x < x1 - 6; x += 12) s += `<rect x="${x}" y="${d}" width="6" height="14" fill="#7a8085"/>`;
    s += `<rect x="${x0}" y="${d + 16}" width="${x1 - x0}" height="36" fill="#9ba1a6" opacity=".55"/></g>`;
    return s;
  }

  function drawCpu(B, id, L, m, S) {
    const nd = B.net.node(id), x = m.x, y = m.y;
    let s = `<g class="pm cpu"><rect x="${x}" y="${y}" width="${m.w}" height="${MOD_H}" rx="4" fill="url(#pnMod)" stroke="#979d97"/>`;
    s += `<rect x="${x + 5}" y="${y + 5}" width="${m.w - 10}" height="20" rx="2" fill="#2a3336"/>${T(x + 12, y + 19, id, 'pm-n')}${T(x + m.w - 10, y + 19, nd.kind === 'os' ? 'BACnet/IP' : 'BACnet MS/TP', 'pm-s', 'text-anchor="end"')}`;
    const leds = [['PWR', 'pwr', 'g'], ['RUN', 'run', 'g'], ['FLT', 'flt', 'r'], ['COM', 'com', 'a']];
    leds.forEach(([lab, k, c], i) => { s += led(x + 18 + i * 30, y + 40, k, c) + T(x + 18 + i * 30, y + 56, lab, 'pm-l'); });
    if (nd.kind === 'os') {
      // Ethernet to the network switch, and the service port your laptop is plugged into.
      s += `<rect x="${x + 16}" y="${y + 68}" width="30" height="24" rx="2" fill="#1d2326"/><rect x="${x + 21}" y="${y + 73}" width="20" height="14" fill="#3a4246"/>${T(x + 31, y + 104, 'ETH', 'pm-l')}`;
      s += `<path d="M${x + 31} ${y + 68}C${x + 31} ${y + 40} ${x + 40} ${y - 30} ${x + 60} ${y - 60}" stroke="#2f7fd1" stroke-width="5" fill="none" stroke-linecap="round"/>`;
      s += `<rect x="${x + 64}" y="${y + 72}" width="22" height="14" rx="2" fill="#1d2326"/>${T(x + 75, y + 104, 'SERVICE', 'pm-l')}`;
      s += `<path d="M${x + 75} ${y + 86}C${x + 75} ${y + 120} ${x + 140} ${y + 130} ${x + 170} ${y + 160}" stroke="#4f5559" stroke-width="5" fill="none" stroke-linecap="round" class="svc"/>`;
    } else {
      // A floor controller: the riser comes in, and two FCU trunks go out to the wings.
      [['RISER', 'riser'], ['TRUNK N', 'N'], ['TRUNK S', 'S']].forEach(([lab, k], i) => {
        const px = x + 16 + i * 70;
        s += `<rect x="${px}" y="${y + 68}" width="56" height="26" rx="2" fill="#3b4247"/>` + [0, 1, 2].map((j) => screw(px + 10 + j * 18, y + 81)).join('') + T(px + 28, y + 106, lab, 'pm-l');
        s += `<path d="M${px + 10} ${y + 86}V${m.duct + 6}M${px + 28} ${y + 86}V${m.duct + 6}" stroke="${['#7b3fb0', '#e07b1a', '#e07b1a'][i]}" stroke-width="3"/><path d="M${px + 46} ${y + 86}V${m.duct + 6}" stroke="#9aa" stroke-width="2"/>`;
        if (k !== 'riser') { L.pins[id + ':' + k + '+'] = { x: px + 10, y: y + 81, sup: k + '+', bus: true }; L.pins[id + ':' + k + '-'] = { x: px + 28, y: y + 81, sup: k + '-', bus: true }; }
      });
      const fc = B.net.node(id);
      if (fc.id === 'FC-8') {
        // The top floor ends the riser: its end-of-line terminator.
        const hand = fc.eq.hand.net, out = hand === 'noterm' || !!fc.eq.faults.noTerm;
        s += `<g class="hot term ${out ? 'out' : ''}"><rect x="${x + 20}" y="${y + 122}" width="40" height="16" rx="3" fill="#3b4247"/>${out ? '' : `<rect x="${x + 28}" y="${y + 125}" width="24" height="10" rx="3" fill="#c9a26b"/><path d="M${x + 33} ${y + 125}v10M${x + 38} ${y + 125}v10M${x + 44} ${y + 125}v10" stroke="#6b3d1d" stroke-width="1.5"/>`}${T(x + 70, y + 134, out ? 'EOL 120 Ω — removed' : 'EOL 120 Ω', 'pm-l', 'text-anchor="start"')}</g>`;
        L.hits.push({ kind: 'term', x: x + 18, y: y + 118, w: 44, h: 24, eq: fc.eq.id, opt: 'noterm' });
      }
    }
    return s + '</g>';
  }

  function drawIoMod(B, id, L, m, S) {
    const io = B.io, x = m.x, y = m.y;
    const first = m.terms[0], last = m.terms[m.terms.length - 1];
    const title = m.kind === 'UI' ? 'Universal inputs' : m.kind === 'AO' ? 'Analogue outputs 0–10 V' : 'Relay outputs 24 V AC';
    let s = `<g class="pm io-${m.kind}"><rect x="${x}" y="${y}" width="${m.w}" height="${MOD_H}" rx="4" fill="url(#pnMod)" stroke="#979d97"/>`;
    s += `<rect x="${x + 5}" y="${y + 5}" width="${m.w - 10}" height="20" rx="2" fill="#2a3336"/>${T(x + 12, y + 19, `${first.name.replace(/\d.*$/, '')} ${first.num}–${last.sig === 'mv' ? last.num + 2 : last.num}`, 'pm-n')}${T(x + m.w - 10, y + 19, title, 'pm-s', 'text-anchor="end"')}`;
    // Terminal block.
    s += `<rect x="${x + 4}" y="${m.sy - 12}" width="${m.w - 8}" height="24" rx="2" fill="#3b4247"/>`;
    for (const t of m.terms) {
      const ch = L.chan[t.key];
      const cx = (ch.x0 + ch.x1) / 2;
      // The channel: its LED, its number and, for relays, the relay itself.
      s += `<rect x="${ch.x0 + 2}" y="${y + 30}" width="${ch.x1 - ch.x0 - 4}" height="${MOD_H - 46}" rx="2" class="chbg ${t.spare ? 'spare' : ''}" data-ch="${t.key}"/>`;
      if (t.io === 'DO') {
        const n = t.sig === 'mv' ? 3 : 1;
        for (let k = 0; k < n; k++) {
          const rx = t.sig === 'mv' ? ch.pins[k + 1].x - 7 : cx - 9;
          s += `<rect x="${rx}" y="${y + 52}" width="${t.sig === 'mv' ? 14 : 18}" height="22" rx="2" fill="#2f63b5"/>`;
        }
        if (t.sig === 'mv') ['l', 'me', 'h'].forEach((p, k) => { s += led(ch.pins[k + 1].x, y + 40, `led:${t.key}:${p}`); });
        else s += led(cx, y + 40, 'led:' + t.key);
      } else s += led(cx, y + 40, 'led:' + t.key, t.io === 'AO' ? 'a' : 'g');
      s += T(cx, y + 92, t.name, 'pm-ch');
      for (const P of ch.pins) {
        s += T(P.x, m.sy - 15, PINLAB[P.p] || (t.io === 'AO' ? 'Y' : '•'), 'pm-p');
        s += screw(P.x, m.sy, (io.coreOn(t.key) || P.p === 'm' || P.p === 'c') ? '' : P.p === sigPin(t) || (t.sig === 'mv' && P.p !== 'c') ? 'empty' : '');
      }
      // Relays share their common with the panel's 24 V AC: a brass link comb along the C screws.
      if (t.io === 'DO') s += `<rect x="${ch.pins[0].x - 4}" y="${m.sy + 7}" width="8" height="5" rx="1" fill="#b48f3c"/>`;
    }
    return s + '</g>';
  }

  // The FCU's controller box: its fused spur, its transformer and the controller with every terminal on one strip.
  function drawFcuBox(B, id, L, S) {
    const io = B.io, nd = B.net.node(id), z = nd.eq, m = L.mods[0];
    let s = '';
    const iso = z.hand.iso;
    // The fused spur on the wall by the unit: its switch is the FCU's isolator.
    s += `<g class="hot spur ${iso ? 'off' : 'on'}"><rect x="${M + 10}" y="${M + 40}" width="110" height="110" rx="6" fill="#f2f2ee" stroke="#9aa09a"/><rect x="${M + 34}" y="${M + 60}" width="26" height="44" rx="4" fill="${iso ? '#5a1d19' : '#d43c2f'}"/>
      <rect x="${M + 72}" y="${M + 62}" width="30" height="20" rx="3" fill="#ddd" stroke="#999"/>${T(M + 87, M + 76, '3 A', 'pl-c')}${T(M + 65, M + 125, iso ? 'OFF' : 'ON', 'pl-c ' + (iso ? 'red' : 'grn'))}${T(M + 65, M + 140, 'FUSED SPUR', 'pl-c')}</g>`;
    L.hits.push({ kind: 'spur', x: M + 10, y: M + 40, w: 110, h: 110 });
    // The controller.
    s += `<rect x="${m.x - 16}" y="${m.y - 50}" width="${m.w + 32}" height="${m.duct - m.y + 90}" rx="6" fill="#c7cbc4" stroke="#8e948e"/>`;
    s += `<g class="pm fcu"><rect x="${m.x}" y="${m.y}" width="${m.w}" height="150" rx="5" fill="url(#pnMod)" stroke="#979d97"/>`;
    s += `<rect x="${m.x + 6}" y="${m.y + 6}" width="${m.w - 12}" height="22" rx="2" fill="#2a3336"/>${T(m.x + 14, m.y + 21, id, 'pm-n')}${T(m.x + m.w - 12, m.y + 21, 'FCU controller · BACnet MS/TP', 'pm-s', 'text-anchor="end"')}`;
    [['PWR', 'pwr', 'g'], ['RUN', 'run', 'g'], ['FLT', 'flt', 'r'], ['COM', 'com', 'a']].forEach(([lab, k, c], i) => { s += led(m.x + 22 + i * 32, m.y + 46, k, c) + T(m.x + 22 + i * 32, m.y + 62, lab, 'pm-l'); });
    s += `<rect x="${m.x + 4}" y="${m.sy - 12}" width="${m.w - 8}" height="24" rx="2" fill="#3b4247"/>`;
    for (const sup of ['G', 'G0']) { const P = L.pins[id + ':' + sup]; s += T(P.x, m.sy - 15, sup, 'pm-p') + screw(P.x, m.sy); }
    for (const t of io.ctl[id].terms) {
      const ch = L.chan[t.key], cx = (ch.x0 + ch.x1) / 2;
      s += `<rect x="${ch.x0 + 2}" y="${m.y + 74}" width="${ch.x1 - ch.x0 - 4}" height="44" rx="2" class="chbg ${t.spare ? 'spare' : ''}" data-ch="${t.key}"/>`;
      if (t.sig === 'mv') ['l', 'me', 'h'].forEach((p, k) => { s += led(ch.pins[k + 1].x, m.y + 86, `led:${t.key}:${p}`); });
      else s += led(cx, m.y + 86, 'led:' + t.key, t.io === 'AO' ? 'a' : 'g');
      s += T(cx, m.y + 110, t.name, 'pm-ch');
      for (const P of ch.pins) s += T(P.x, m.sy - 15, PINLAB[P.p] || (t.io === 'AO' ? 'Y' : '•'), 'pm-p') + screw(P.x, m.sy, (io.coreOn(t.key) || P.p === 'm' || P.p === 'c') ? '' : 'empty');
      if (t.io === 'DO') s += `<rect x="${ch.pins[0].x - 4}" y="${m.sy + 7}" width="8" height="5" rx="1" fill="#b48f3c"/>`;
    }
    // MS/TP: the trunk in and out, a pluggable block.
    const hn = z.hand.net, unplug = hn === 'unplug', swap = hn === 'swap' || !!z.faults.polarity;
    const cx = L.comX;
    s += T(cx + 24, m.sy - 15, 'MS/TP  +  −  ⏚', 'pm-p');
    s += `<g class="hot plug ${unplug ? 'out' : ''}" ${unplug ? `transform="translate(14 46)"` : ''}><rect x="${cx}" y="${m.sy - 11}" width="58" height="22" rx="3" fill="#2f8f4e" stroke="#1e5f33"/>${[0, 1, 2].map((j) => screw(cx + 11 + j * 18, m.sy)).join('')}
      <path d="M${cx + 11} ${m.sy + 5}V${m.duct + 8}" stroke="${swap ? '#f2f2f2' : '#e07b1a'}" stroke-width="3"/><path d="M${cx + 29} ${m.sy + 5}V${m.duct + 8}" stroke="${swap ? '#e07b1a' : '#f2f2f2'}" stroke-width="3"/><path d="M${cx + 47} ${m.sy + 5}V${m.duct + 8}" stroke="#a7b0b0" stroke-width="2"/></g>`;
    L.hits.push({ kind: 'plug', x: cx - 4, y: m.sy - 14, w: 66, h: 28 });
    // Its + and − screws take the meter's probes (the plug moves when it is pulled out).
    const po = unplug ? [14, 46] : [0, 0];
    L.pins[id + ':MS+'] = { x: cx + 11 + po[0], y: m.sy + po[1], sup: 'MS+', bus: true };
    L.pins[id + ':MS-'] = { x: cx + 29 + po[0], y: m.sy + po[1], sup: 'MS-', bus: true };
    L.hits.push({ kind: 'swap', x: cx + 4, y: m.sy + 14, w: 50, h: 40 });
    L.parts.plug = { x: cx + 29, y: m.sy };
    if (nd.idx === 4) {
      const out = hn === 'noterm' || !!z.faults.noTerm;
      s += `<g class="hot term ${out ? 'out' : ''}"><rect x="${cx + 4}" y="${m.y + 80}" width="50" height="18" rx="3" fill="#3b4247"/>${out ? '' : `<rect x="${cx + 13}" y="${m.y + 84}" width="32" height="10" rx="3" fill="#c9a26b"/><path d="M${cx + 20} ${m.y + 84}v10M${cx + 27} ${m.y + 84}v10M${cx + 34} ${m.y + 84}v10" stroke="#6b3d1d" stroke-width="1.5"/>`}${T(cx + 29, m.y + 112, out ? 'EOL — removed' : 'EOL 120 Ω', 'pm-l')}</g>`;
      L.hits.push({ kind: 'term', x: cx + 2, y: m.y + 76, w: 54, h: 26, eq: z.id, opt: 'noterm' });
    }
    s += '</g>';
    // The trunking under the controller.
    s += `<rect x="${m.x - 10}" y="${m.duct}" width="${m.w + 20}" height="50" fill="url(#pnDuct)" stroke="#6d7377"/>`;
    for (let x = m.x - 4; x < m.x + m.w + 4; x += 12) s += `<rect x="${x}" y="${m.duct}" width="6" height="14" fill="#7a8085"/>`;
    s += `<rect x="${m.x - 10}" y="${m.duct + 16}" width="${m.w + 20}" height="34" fill="#9ba1a6" opacity=".55"/>`;
    return s;
  }

  // Cores: the 0 V and common cores stay put; each terminal's own core can be pulled out, left hanging, or pushed into
  // another terminal. Its ferrule still carries its own number, which is how you spot one in the wrong place.
  function drawCores(B, id, L, S) {
    const io = B.io;
    let back = '', front = '';
    for (const k in L.chan) {
      const ch = L.chan[k], t = ch.t, m = ch.mod, d = m.duct;
      // The fixed cores: 0 V (black) on inputs and outputs, the relay common's link.
      for (const P of ch.pins) if (P.p === 'm' && !t.spare) back += `<path class="core" d="M${P.x} ${m.sy + 4}V${d + 8}" stroke="${ZCOL}"/>`;
      if (t.spare) continue;
      const cid = io.cidOf(t), at = io.where(cid);
      if (S.carry === cid) continue; // in your hand: drawn by the overlay
      const col = SIGCOL[t.io];
      const hx = ch.sx;
      if (t.sig === 'mv') {
        // A fan-speed plug: three cores on one plug.
        if (at) {
          front += `<rect x="${ch.pins[1].x - 8}" y="${m.sy - 9}" width="${PITCH * 2 + 16}" height="18" rx="3" fill="#2f8f4e" opacity=".85"/>`;
          ['#8a4b23', ZCOL, '#7d8488'].forEach((c, j) => { back += `<path class="core" d="M${ch.pins[j + 1].x} ${m.sy + 4}V${d + 8}" stroke="${c}"/>`; });
        } else {
          const lx = ch.pins[2].x, ly = m.sy + 34;
          front += `<g class="loose"><path class="core" d="M${ch.pins[1].x} ${d + 8}C${ch.pins[1].x} ${d - 10} ${lx - 16} ${ly + 16} ${lx - 16} ${ly + 6}" stroke="#8a4b23"/><path class="core" d="M${ch.pins[2].x} ${d + 8}C${ch.pins[2].x} ${d - 10} ${lx} ${ly + 16} ${lx} ${ly + 6}" stroke="${ZCOL}"/><path class="core" d="M${ch.pins[3].x} ${d + 8}C${ch.pins[3].x} ${d - 10} ${lx + 16} ${ly + 16} ${lx + 16} ${ly + 6}" stroke="#7d8488"/><rect x="${lx - 24}" y="${ly - 6}" width="48" height="14" rx="3" fill="#2f8f4e"/></g>`;
          L.pins['core:' + cid] = { x: lx, y: ly, cid, core: true };
        }
        continue;
      }
      if (!at) {
        // Hanging loose under its empty terminal, bare copper showing.
        const lx = hx + 5, ly = m.sy + 30;
        front += `<g class="loose"><path class="core" d="M${hx} ${d + 8}C${hx} ${d - 8} ${lx} ${ly + 22} ${lx} ${ly + 10}" stroke="${col}"/>${ferrule(lx, ly + 2, t.name)}<path class="cu" d="M${lx} ${ly - 2}V${ly - 9}"/></g>`;
        L.pins['core:' + cid] = { x: lx, y: ly - 7, cid, core: true };
      } else if (at === t.key) {
        back += `<path class="core" d="M${hx} ${m.sy + 4}V${d + 8}" stroke="${col}"/>` + ferrule(hx, m.sy + 16, t.name);
      } else {
        // In another terminal: from its own slot in the trunking across to wherever it has been put.
        const P = L.pins[at + '.' + sigPin(io.byKey[at])];
        if (!P) continue;
        front += `<path class="core" d="M${hx} ${d + 8}C${hx} ${d - 30} ${P.x} ${P.y + 46} ${P.x} ${P.y + 4}" stroke="${col}"/>` + ferrule(P.x, P.y + 16, t.name);
      }
    }
    return back + front;
  }
  const ferrule = (x, y, lab) => `<rect class="fer" x="${x - 4}" y="${y - 2}" width="8" height="15" rx="2"/><text class="fert" x="${x}" y="${y + 5.5}" transform="rotate(90 ${x} ${y + 5.5})">${esc(lab)}</text>`;

  function drawJumpers(B, id, L) {
    let s = '';
    for (const j of B.io.jumps) {
      const a = L.pins[j.a], b = L.pins[j.b];
      if (!a || !b) continue;
      const mx = (a.x + b.x) / 2, my = Math.max(a.y, b.y) + 26 + Math.abs(a.x - b.x) * 0.12;
      s += `<g class="jump"><path d="M${a.x} ${a.y + 6}Q${mx} ${my} ${b.x} ${b.y + 6}" stroke="#d32f2f" stroke-width="3.2" fill="none" stroke-linecap="round"/>${clip(a.x, a.y)}${clip(b.x, b.y)}</g>`;
      L.hits.push({ kind: 'jump', x: a.x - 7, y: a.y - 8, w: 14, h: 22, id: j.id });
      L.hits.push({ kind: 'jump', x: b.x - 7, y: b.y - 8, w: 14, h: 22, id: j.id });
    }
    return s;
  }
  const clip = (x, y) => `<path d="M${x - 4} ${y + 12}l1 -12h6l1 12z" fill="#e53935" stroke="#8e1b1b"/><path d="M${x - 3} ${y}l1 -4h4l1 4" fill="#c9ccce" stroke="#777"/>`;

  // The kit that powers a controller: the outstation's supply, the floor panel's 24 V, the FCU's isolator.
  function powerEq(B, id) {
    const nd = B.net.node(id);
    return nd.kind === 'fc' ? B.eq['FCP-' + nd.floor] : nd.eq;
  }

  /* ---------- Live lights ---------- */
  function liveG(B, id, L) {
    const io = B.io, nd = B.net.node(id);
    const G2 = {};
    const on = () => io.powered(id);
    G2.pwr = () => (on() ? 'on' : '');
    G2.run = () => (on() && !(nd.kind === 'fcu' && nd.eq.faults.ctrlDead) ? 'on blink-slow' : '');
    G2.flt = () => (on() && (Object.keys(io.dead).some((k) => k.startsWith(id + ':')) || (nd.kind !== 'fcu' && nd.eq.faults && nd.eq.faults.portDead)) ? 'on' : '');
    G2.com = () => {
      if (!on()) return '';
      if (nd.kind === 'fcu') return B.net.localOK(id) ? 'on blink' : '';
      return nd.status === 'ok' || nd.status === 'stale' ? 'on blink' : '';
    };
    for (const k in L.chan) {
      const t = L.chan[k].t;
      if (t.spare) continue;
      if (t.io === 'DO') {
        if (t.sig === 'mv') for (const p of ['l', 'me', 'h']) G2[`led:${k}:${p}`] = () => (io.relayClosed(t, p) && on() ? 'on' : '');
        else G2['led:' + k] = () => (io.relayClosed(t, 'no') && on() ? 'on' : '');
      } else if (t.io === 'AO') G2['led:' + k] = () => (on() && (io.value(t) || 0) > 2 ? 'on dim' + Math.min(4, Math.ceil((io.value(t) || 0) / 25)) : '');
      else if (t.sig === 'contact' || t.sig === 'pulse') G2['led:' + k] = () => (on() && io.raw(t, io.value(t)) ? 'on' : '');
      else G2['led:' + k] = () => (on() && io.stateOf(k) === '' && !io.dead[k] ? '' : '');
    }
    return G2;
  }

  /* ---------- The scene controller ---------- */
  const S = (OS.Scene = {
    open: false, kind: null, id: null, L: null, ver: -1, tool: 'hand', sel: null, carry: null, leadA: null, stack: [],
    Z: { s: 1, x: 0, y: 0 }, opened: new Set(), meter: null, B: null, place: null, eqId: null,
  });
  const H = () => OS.Hands;
  const say = (t, o) => { if (H()) H().say(t, o); };

  function els() {
    if ($('#scene')) return;
    const sec = document.createElement('section');
    sec.id = 'scene';
    sec.className = 'view';
    sec.hidden = true;
    sec.setAttribute('aria-label', 'On site');
    sec.innerHTML = `<div class="scene-wrap" id="sc-wrap">
        <div id="sc-stage"></div>
        <svg id="sc-over" xmlns="http://www.w3.org/2000/svg"></svg>
        <div id="sc-meter" hidden></div>
        <div id="sc-step" aria-hidden="true"><svg viewBox="0 0 60 26"><path d="M8 6l22 13L52 6" stroke="currentColor" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
      </div>`;
    $('#stage').appendChild(sec);
    setupPointer($('#sc-wrap'));
    G.addEventListener('resize', () => { if (S.open) { fit(false); drawOver(); } });
    // The phone's back gesture steps back, as Escape does.
    G.addEventListener('popstate', () => { clearTimeout(S.backT); if (S.open && S.depth > 0) { S.depth--; S.up(true); } });
  }
  const TOOLS = [
    ['hand', 'Hand', '<path d="M8 13V6a1.5 1.5 0 013 0v5M11 11V4.5a1.5 1.5 0 013 0V11M14 11V5.5a1.5 1.5 0 013 0V13M17 13v-3a1.5 1.5 0 013 0v4c0 4-2.5 7-7 7s-6-2-8-6l-1.5-3a1.5 1.5 0 012.6-1.5L8 13"/>'],
    ['driver', 'Screwdriver', '<path d="M14.5 4.5l5 5M17 7l-7.5 7.5M9.5 14.5l-2 2M6 18l-2 2M7.5 16.5l2 2"/><rect x="12.5" y="2.5" width="4" height="9" rx="1.5" transform="rotate(45 14.5 7)"/>'],
    ['lead', 'Jumper lead', '<path d="M5 6l3 3M5 6l-1 4 3-1M19 18l-3-3M19 18l1-4-3 1M8 9c3 8 5 0 8 6"/>'],
    ['meter', 'Meter', '<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><rect x="8.5" y="5" width="7" height="4" rx="1"/><circle cx="12" cy="14" r="3"/><path d="M12 14l1.6-1.6"/>'],
    ['laptop', 'Laptop', '<rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2 19h20"/>'],
  ];
  S.TOOLS = TOOLS;
  function drawTray() { if (H()) H().drawBag(); }
  // The bag says which tool is in your hand.
  S.toolChanged = (k) => pickTool(k, true);
  S.meterAway = () => { if (S.meter) S.meter.clear(); S.probeAt = {}; S.helpOn = false; if ($('#sc-meter')) $('#sc-meter').hidden = true; hideHelp(); drawOver(); };
  function pickTool(k, fromBag) {
    if (k === 'laptop') { if (OS.Laptop) OS.Laptop.toggle(); drawTray(); return; }
    S.tool = k;
    if (H() && !fromBag && H().tool !== k) { H().tool = k; H().drawBag(); }
    S.carry = null;
    S.leadA = null;
    if (!S.open) return;
    $('#sc-meter').hidden = k !== 'meter' && !(S.meter && (S.meter.red || S.meter.black));
    if (k === 'meter' && (S.kind === 'panel' || S.kind === 'field')) drawMeter();
    $('#sc-wrap').dataset.tool = k;
    render(true);
  }
  S.pickTool = (k) => pickTool(k);

  S.init = () => { els(); };
  // Going one step deeper: remember it, so the phone's back gesture comes back out.
  function deeper() { try { history.pushState({ os: (S.depth || 0) + 1 }, ''); S.depth = (S.depth || 0) + 1; } catch (e) { /* sandboxed: no back gesture */ } }
  function show(kind) {
    els();
    S.open = true;
    S.kind = kind;
    $('#overview').hidden = true;
    $('#room').hidden = true;
    $('#scene').hidden = false;
    document.body.classList.add('in-scene');
    document.body.dataset.scene = kind;
    if (OS.UI.closeSheet) OS.UI.closeSheet();
  }
  // Walk forward into a part of what you see: the view swells towards it, then the new view takes over.
  function walk(poly, then) {
    const st = $('#sc-stage'), reduce = G.matchMedia && G.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!poly || reduce || !S.L) return then();
    const xs = poly.map((q) => q[0]), ys = poly.map((q) => q[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const r = $('#sc-wrap').getBoundingClientRect(), k = OS.clamp(Math.min(r.width / Math.max(40, (Math.max(...xs) - Math.min(...xs)) * S.Z.s), r.height / Math.max(40, (Math.max(...ys) - Math.min(...ys)) * S.Z.s)) * 0.55, 1.3, 3.2);
    const ns = S.Z.s * k;
    st.classList.add('walk');
    S.Z.x = r.width / 2 - cx * ns; S.Z.y = r.height / 2 - cy * ns; S.Z.s = ns;
    applyZ();
    st.style.opacity = '0.25';
    setTimeout(() => { st.classList.remove('walk'); st.style.opacity = ''; then(); }, 260);
  }

  // Stand in a room (or a cupboard, a ceiling void, at a desk): what you see from the doorway.
  S.openPlace = (id, opts = {}) => {
    const B = OS.UI.B;
    if (!B || !OS.Rooms || !OS.Rooms.has(id)) return false;
    if (!opts.keep) { S.stack = []; S.depth = 0; }
    show('place');
    S.B = B;
    if (!S.meter || S.meter.B !== B) S.meter = new OS.Meter(B);
    S.place = id;
    S.eqId = null;
    S.id = null;
    S.sel = null;
    S.key = '';
    if (OS.Laptop) OS.Laptop.connect(null);
    render(true);
    fit(false, opts.look);
    const def = OS.Rooms.places[id];
    B.visited.add(def.key || id);
    if (B.st) B.st['place:' + id] = true;
    // Up in the ceiling over a fan coil: you are standing at that unit.
    if (/^void:/.test(id) && B.st) { const z = id.slice(5); B.st['kit:' + z] = true; B.st['open:fcu'] = true; if (OS.Laptop && !OS.Laptop.conn) OS.Laptop.pick = z; }
    if (!opts.quiet && OS.Site && OS.Site.notes) {
      const cell = OS.LAYOUT.flatMap((r) => r.cells).find((c) => c.id === id);
      const n = cell ? OS.Site.notes(B, cell) : [];
      const lines = n.length ? n.slice(0, 2) : [def.enter || 'You look around ' + (def.title || 'the room').toLowerCase() + '.'];
      // The first time on a phone: the room is wider than the screen.
      const r = $('#sc-wrap').getBoundingClientRect();
      if (r.width < r.height && !S.toldLook) { S.toldLook = true; lines.push('Drag to look around the room.'); }
      say(lines, { title: def.title });
    }
    return true;
  };
  // Stand in front of a piece of kit: in the room it is in, close enough to work its switches.
  S.openKit = (id, opts = {}) => {
    const B = OS.UI.B, spot = /^rs:/.test(id), eq = B && (B.eq[id] || (spot ? { id, name: 'The room sensor', type: 'spot', hands: {}, loc: S.place } : null));
    if (!eq) return;
    // Where you stand to see it: here, if it is in this room; else its own room (a fan coil: the ceiling over it).
    const home = eq.type === 'fcu' ? 'void:' + id : eq.loc, inHere = S.place && S.L && S.L.boxes && S.L.boxes[id];
    const here = inHere && OS.Rooms.has(S.place) ? S.place : home && OS.Rooms && OS.Rooms.has(home) ? home : S.place && OS.Rooms && OS.Rooms.has(S.place) ? S.place : null;
    if (!opts.keep) S.stack = [];
    if (here && here !== S.place) { S.place = here; S.stack = []; }
    S.B = B;
    if (!S.meter || S.meter.B !== B) S.meter = new OS.Meter(B);
    const go = () => {
      show(here ? 'kit' : 'kitold');
      S.eqId = id;
      S.id = eq.node && B.io && B.io.ctl[eq.node] ? eq.node : null;
      S.sel = null;
      S.carry = null;
      S.leadA = null;
      S.key = '';
      if (B.st && !spot) { B.st['open:' + eq.type] = true; B.st['kit:' + id] = true; }
      render(true);
      fit(false);
      if (OS.Laptop && !spot) { OS.Laptop.connect(null); if (S.id) OS.Laptop.pick = S.id; OS.Laptop.showEq(id, true); }
      if (spot && B.st) B.st['kit:' + id.slice(3)] = true;
      if (spot) { const z = B.eq[id.slice(3)]; if (!opts.quiet && z) say([`${z.id}'s room sensor. Its knob nudges the setpoint either way.`, `The label on it says ${OS.Kit.sensorLabel ? OS.Kit.sensorLabel(z) : '10k NTC'}.`], { quick: true }); }
      else if (!opts.quiet) say(/^(netnode|fcp)$/.test(eq.type) ? `${eq.name}. The door handle takes your panel key.` : eq.name + (eq.hoa !== undefined || Object.keys(eq.hands || {}).length ? '. Its switches work by hand.' : '.'), { quick: true });
    };
    if (S.open && S.kind === 'place' && opts.from) { deeper(); walk(opts.from, go); } else { if (S.open && !opts.keep) deeper(); go(); }
  };
  // Open a controller's panel: the inside of it, door open, with your tools.
  S.openPanel = (id, opts = {}) => {
    const B = OS.UI.B;
    if (!B || !B.io || !B.io.ctl[id]) return;
    if (!opts.keep) S.stack = [];
    if (S.open && S.kind !== 'panel') deeper();
    show('panel');
    S.B = B;
    if (!S.meter || S.meter.B !== B) S.meter = new OS.Meter(B);
    if (S.id !== id) S.meter.clear();
    S.id = id;
    S.sel = opts.focus || null;
    S.carry = null;
    S.leadA = null;
    S.ver = -1;
    S.key = '';
    if (B.st) { B.st['panel:' + id] = true; B.st['ctlL:' + id] = true; }
    S.opened.add(id);
    render(true);
    pickTool(opts.tool || (H() ? H().tool : S.tool));
    fit(false);
    if (opts.focus) setTimeout(() => focusChan(opts.focus), 60);
    if (opts.probe && S.meter) { S.meter.setMode(opts.mode || 'vdc'); S.meter.place('red', opts.probe[0]); S.meter.place('black', opts.probe[1]); $('#sc-meter').hidden = false; drawMeter(); }
    // Plugged into the service port, the laptop shows this controller's I/O.
    if (OS.Laptop) { OS.Laptop.app = 'io'; OS.Laptop.connect(id, 'service'); }
    if (OS.Laptop && opts.laptop) OS.Laptop.open(opts.laptop);
    const nd = B.net.node(id);
    if (!opts.quiet) say(nd.kind === 'fcu' ? `${id}'s controller box, cover off.` : `${nd.kind === 'fc' ? 'FCP-' + nd.floor : id}, door open. Your laptop plugs into the service port.`, { quick: true });
  };
  // The kit's own terminal box: the field end of every BMS core that comes to it, for checking terminations.
  S.openField = (id) => {
    const B = OS.UI.B, eq = B && B.eq[id];
    if (!eq || !B.io || !B.io.termsOf(id).length) return;
    if (S.open && S.kind !== 'field') deeper();
    show('field');
    S.B = B;
    if (!S.meter || S.meter.B !== B) S.meter = new OS.Meter(B);
    S.meter.clear();
    S.eqId = id; S.id = eq.node || null; S.sel = null; S.carry = null; S.leadA = null; S.key = ''; S.probeAt = {};
    if (B.st) B.st['field:' + id] = true;
    render(true);
    pickTool(H() ? H().tool : S.tool);
    fit(false);
    say(`${id}'s BMS terminals, cover off. Each core’s ferrule says where its other end lands. Your screwdriver lifts a signal core here.`, { quick: true });
  };
  // Which controller pin each field terminal is on the same circuit as. The signal core (the one that carries the
  // point: a contact's 1, an actuator's Y, a coil's A1, a transmitter's −) can be lifted here; then its terminal is
  // the device's own ('fdev:') and the core's bare end hangs below it ('fcore:').
  const SIGIX = { contact: 0, pulse: 0, ntc: 0, pot: 0, vin: 0, ma: 1, ao: 2, relay: 0, mv: 0 };
  const sensOf = (eq) => eq && eq.type !== 'fcu' && Object.keys(eq.hands || {}).find((k) => eq.hands[k].kind === 'sens');
  function fieldRows(B, id) {
    const io = B.io;
    return io.termsOf(id).filter((t) => !t.spare).map((t) => {
      const cid = io.cidOf(t), at = io.where(cid), sig = t.sig, ctl = t.ctl, sKey = at ? at + '.s' : 'core:' + cid;
      const T = sig === 'ao' ? [['1 ⊥', ctl + ':G0'], ['2 ~', ctl + ':G'], ['3 Y', sKey]] : sig === 'relay' || sig === 'mv' ? [['A1', (at || t.key) + '.no'], ['A2', ctl + ':G0']] : sig === 'ma' ? [['+', ctl + ':DC'], ['−', sKey]] : [['1', sKey], ['2', t.key + '.m']];
      const dev = t.eq && B.eq[t.eq], sk = sensOf(dev), ix = SIGIX[sig] != null ? SIGIX[sig] : 0;
      const lifted = !!io.flift[cid] || !!(sk && dev.hand[sk] === 'open');
      if (lifted) T[ix] = [T[ix][0], 'fdev:' + cid];
      return { t, cid, T, ix, lifted, sk, panelLifted: !at };
    });
  }
  function drawField(B, id) {
    const rows = fieldRows(B, id), W = 560, rh = 86, H = 110 + rows.length * rh, pins = {};
    let s = `<svg class="kit" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg"><rect x="10" y="10" width="${W - 20}" height="${H - 20}" rx="10" fill="#c9cdc6" stroke="#6f756f" stroke-width="4"/><rect x="26" y="24" width="${W - 52}" height="34" rx="3" fill="#f4f4ef" stroke="#999"/>${T(W / 2, 47, id + ' · BMS TERMINALS', 'k-plate c dark')}`;
    rows.forEach((r, i) => {
      const y = 74 + i * rh, col = SIGCOL[r.t.io] || '#c8372d';
      s += `<rect x="30" y="${y}" width="${W - 60}" height="${rh - 8}" rx="4" fill="#dfe2dc" stroke="#9aa09a"/>${T(44, y + 22, r.t.desc || r.t.tag, 'k-s dark')}${T(44, y + 40, r.t.sig === 'ao' ? '0–10 V signal, 24 V AC supply' : r.t.sig === 'relay' || r.t.sig === 'mv' ? 'coil, switched 24 V AC' : r.t.sig === 'ma' ? '4–20 mA, loop powered' : r.t.sig === 'contact' || r.t.sig === 'pulse' ? 'volt-free contact' : 'sensor', 'k-s dim')}${T(44, y + 58, 'other end: ' + r.t.ctl + ' ' + r.t.name + (r.panelLifted ? ' (lifted there)' : ''), 'k-s ' + (r.panelLifted ? 'warn' : 'dark'))}${r.lifted ? T(44, y + 74, 'core lifted here', 'k-s warn') : ''}`;
      r.T.forEach(([lab, io], j) => {
        const x = 330 + j * 70, pid = 'f' + i + '_' + j, sig = j === r.ix;
        s += `<rect x="${x - 26}" y="${y + 6}" width="52" height="48" rx="3" fill="#3a6fb7" stroke="#1d3d6a"/>${T(x, y + 21, lab, 'k-s c lt')}<g class="scr"><circle cx="${x}" cy="${y + 36}" r="7"/><path class="slot" d="M${x - 4.6} ${y + 37.8}l9.2 -3.6"/></g>`;
        if (sig && r.lifted) {
          // The core out of its terminal, bare end showing, hanging off to one side.
          const ex = x - 22, ey = y + rh - 14;
          s += `<path d="M${x} ${y + rh - 8}C${x} ${y + 62} ${ex + 6} ${ey + 8} ${ex} ${ey}" stroke="${col}" stroke-width="5" fill="none"/><rect x="${ex - 4}" y="${ey - 9}" width="8" height="10" rx="2" fill="#d6902e" stroke="#7a4f10"/>`;
          pins['f' + i + '_c'] = { x: ex, y: ey - 6, io: 'fcore:' + r.cid, row: i, core: true };
        } else s += `<path d="M${x} ${y + 42}V${y + rh - 8}" stroke="${j === r.ix ? col : '#1b1b1b'}" stroke-width="5"/>`;
        pins[pid] = { x, y: y + 36, io, row: i, sig };
      });
    });
    return { w: W, h: H, svg: s + '</svg>', pins, hits: [], chan: {}, parts: {}, field: true, rows };
  }

  // What a tap on a thing does, when it is not a switch: look at it, read its plate, ring its service number.
  function kitAct(a, eid) {
    const B = S.B, eq = B.eq[eid || S.eqId];
    if (!eq) return;
    if (a === 'panel') {
      const ts = B.io.termsOf(eq.id);
      if (ts.length) { S.stack.push({ kind: S.kind, id: eq.id }); S.openPanel(ts[0].ctl, { focus: ts[0].key, keep: true }); }
      return;
    }
    if (a === 'inspect') {
      if (B.st) B.st['insp:' + eq.id] = true;
      say(eq.inspect(), { title: 'You look ' + eq.id + ' over', more: OS.Explain ? () => OS.Explain.kit(eq) : null });
      return;
    }
    if (a === 'repair') {
      if (B.trail) B.trail.act(`Called a specialist out to ${eq.id}`, { eq: eq.id });
      const r = eq.repair();
      say(r.text, { title: r.ok ? 'The engineer fixes it' : 'No fault found', bad: !r.ok, good: r.ok });
      render(true);
      return;
    }
    if (a === 'info') {
      const info = (OS.INFO && OS.INFO[eq.type]) || {};
      say(info.what ? [info.what, 'On the BMS: ' + info.bms] : [eq.name], { title: (info.title || eq.type) + ' · ' + eq.id, more: OS.Explain ? () => OS.Explain.kit(eq) : null });
    }
  }
  S.kitAct = (a) => kitAct(a);
  // Back: from a panel to what it was opened from, from kit to the room, from the room out to the building.
  S.up = (fromHistory) => {
    if (!fromHistory && S.depth > 0) {
      // Step back through the browser's history so the phone's back gesture agrees; if it never comes back, step anyway.
      try { history.back(); S.backT = setTimeout(() => { if (S.depth > 0) { S.depth--; S.up(true); } }, 250); return; } catch (e) { S.depth = 0; }
    }
    const prev = S.stack.pop();
    if (prev && (prev.kind === 'kit' || prev.kind === 'kitold') && S.B && (S.B.eq[prev.id] || /^rs:/.test(prev.id))) return S.openKit(prev.id, { keep: true, quiet: true });
    if (S.kind === 'field' && S.eqId) { const back = S.stack.length && S.stack[S.stack.length - 1].kind === 'kit' ? S.stack.pop().id : S.eqId; S.stack = S.stack.filter((x) => x.id !== back); return S.openKit(back, { keep: true, quiet: true }); }
    if (S.kind !== 'place' && S.place && OS.Rooms.has(S.place)) return S.openPlace(S.place, { keep: true, quiet: true });
    if (prev && prev.kind === 'place' && OS.Rooms.has(prev.id)) return S.openPlace(prev.id, { keep: true, quiet: true });
    const def = S.place && OS.Rooms.places[S.place];
    if (def && def.parent && OS.Rooms.has(def.parent)) return S.openPlace(def.parent, { quiet: true });
    S.close();
  };
  S.close = (silent) => {
    S.stack = [];
    if (!S.open) return;
    S.open = false;
    if (S.meter) { S.meter.clear(); }
    $('#scene').hidden = true;
    document.body.classList.remove('in-scene');
    delete document.body.dataset.scene;
    $('#sc-meter').hidden = true;
    if (OS.Laptop) OS.Laptop.connect(null);
    S.kind = null;
    S.place = null;
    if (silent) return;
    OS.UI.toOverview();
  };
  S.reset = () => { if (S.open) S.close(true); S.opened = new Set(); S.meter = null; };

  // Draw (or redraw after something changed) what you are looking at.
  function handKey() {
    const B = S.B;
    let k = '';
    for (const id in B.eq) { const e = B.eq[id]; if ((S.place && e.loc !== S.place) || (!e.hand || !Object.keys(e.hand).length) && e.hoa === undefined && !e.faults) continue; k += id + JSON.stringify(e.hand || 0) + (e.hoa || '') + (e.manualClosed ? 1 : 0) + (e.faults && (e.faults.polarity || e.faults.noTerm) ? 1 : 0) + ';'; }
    return k;
  }
  function render(force) {
    if (!S.open) return;
    const B = S.B, io = B.io;
    if (S.kind === 'place' || S.kind === 'kit') {
      const r = $('#sc-wrap').getBoundingClientRect(), portrait = r.width < r.height;
      const k2 = [S.kind, S.place, S.eqId, handKey(), portrait, io ? io.ver : 0, B.fire.active, S.tool].join('|');
      if (!force && k2 === S.key) return;
      S.key = k2;
      // A room is wider than a phone: you look around it. Close up, the view is the shape of the screen.
      const asp = r.width && r.height ? r.width / r.height : 1.6, kitView = S.kind === 'kit';
      const W = kitView ? (asp >= 1 ? 1600 : Math.round(1600 * asp)) : 1600, Hh = kitView ? (asp >= 1 ? Math.round(1600 / asp) : 1600) : 1000;
      const D = OS.Rooms.render(B, S.place, { W, H: Hh, focus: kitView ? S.eqId : null });
      if (!D) return;
      S.L = { w: D.W, h: D.H, pins: {}, chan: {}, hits: D.hits, parts: {}, poly: true, boxes: D.boxes };
      const st = $('#sc-stage');
      st.innerHTML = D.svg;
      st.style.width = D.W + 'px';
      st.style.height = D.H + 'px';
      S.binder = OS.UI.makeBinder(st, B, D.G);
      S.binder();
      applyZ();
      drawOver();
      return;
    }
    if (S.kind === 'field') {
      const k2 = ['field', S.eqId, io.ver, S.tool, JSON.stringify(S.probeAt || {}), JSON.stringify((B.eq[S.eqId] || {}).hand || {})].join('|');
      if (!force && k2 === S.key) return;
      S.key = k2;
      S.L = drawField(B, S.eqId);
      for (const k of ['red', 'black']) { const pid = S.probeAt && S.probeAt[k]; if (!pid) continue; const P = S.L.pins[pid]; if (P) { if (S.meter[k] !== P.io) S.meter.place(k, P.io); } else { S.meter.place(k, null); delete S.probeAt[k]; } }
      const st = $('#sc-stage');
      st.innerHTML = S.L.svg; st.style.width = S.L.w + 'px'; st.style.height = S.L.h + 'px';
      S.binder = () => {};
      applyZ(); drawOver();
      return;
    }
    if (S.kind === 'kitold') {
      const eq = B.eq[S.eqId], portrait = $('#sc-wrap').getBoundingClientRect().width < 620;
      const k2 = [JSON.stringify(eq.hand), eq.hoa, portrait, (eq.actions ? eq.actions() : []).filter((a) => a.show !== false).map((a) => a.label).join(), S.sel].join('|');
      if (!force && k2 === S.key) return;
      S.key = k2;
      const D = OS.Kit.draw(B, eq, portrait);
      S.L = { w: D.w, h: D.h, pins: {}, chan: {}, hits: D.hits, parts: {} };
      const st = $('#sc-stage');
      st.innerHTML = D.svg;
      st.style.width = D.w + 'px';
      st.style.height = D.h + 'px';
      S.binder = OS.UI.makeBinder(st, B, D.G);
      S.binder();
      applyZ();
      drawOver();
      return;
    }
    const key = io.ver + '|' + S.sel + '|' + S.carry + '|' + (powerEq(B, S.id).hand.iso ? 1 : 0) + '|' + JSON.stringify(B.net.node(S.id).eq.hand.net || '') + '|' + (io.fuse[S.id] ? 1 : 0);
    if (!force && key === S.key) return;
    S.key = key;
    S.L = drawPanel(B, S.id, S);
    const st = $('#sc-stage');
    st.innerHTML = S.L.svg;
    st.style.width = S.L.w + 'px';
    st.style.height = S.L.h + 'px';
    S.binder = OS.UI.makeBinder(st, B, liveG(B, S.id, S.L));
    S.binder();
    applyZ();
    drawOver();
  }

  /* ---------- Pan and zoom ---------- */
  // In a room you look around it: the view always fills the screen. A panel or a sheet of kit fits inside it.
  const coverS = () => { const r = $('#sc-wrap').getBoundingClientRect(), L = S.L; return r.width && L ? Math.max(r.width / L.w, r.height / L.h) : 1; };
  function clampZ() {
    const L = S.L, Z = S.Z;
    if (!L || !L.poly) return;
    const r = $('#sc-wrap').getBoundingClientRect(), c = coverS();
    if (Z.s < c) Z.s = c;
    Z.x = OS.clamp(Z.x, r.width - L.w * Z.s, 0);
    Z.y = OS.clamp(Z.y, r.height - L.h * Z.s, 0);
  }
  function applyZ() { clampZ(); const Z = S.Z; $('#sc-stage').style.transform = `translate(${Z.x}px,${Z.y}px) scale(${Z.s})`; }
  function fit(anim, look) {
    const r = $('#sc-wrap').getBoundingClientRect(), L = S.L;
    if (!r.width || !L) return;
    if (L.poly) {
      const s = coverS(), lx = look == null ? 0.5 : look;
      zoomTo({ s, x: r.width / 2 - L.w * s * lx, y: (r.height - L.h * s) / 2 }, anim);
      return;
    }
    const pad = 10, bottom = 10;
    const s = Math.min((r.width - 2 * pad) / L.w, (r.height - bottom - pad) / L.h);
    zoomTo({ s, x: (r.width - L.w * s) / 2, y: pad + Math.max(0, (r.height - bottom - pad - L.h * s) / 2) }, anim);
  }
  function zoomTo(z, anim) {
    const st = $('#sc-stage');
    if (anim) { st.classList.add('anim'); setTimeout(() => st.classList.remove('anim'), 380); }
    Object.assign(S.Z, z);
    applyZ();
    drawOver();
  }
  function zoomBy(k, cx, cy) {
    const r = $('#sc-wrap').getBoundingClientRect(), Z = S.Z;
    if (cx == null) { cx = r.width / 2; cy = r.height / 2; }
    const ns = OS.clamp(Z.s * k, 0.15, 6);
    Z.x = cx - ((cx - Z.x) * ns) / Z.s;
    Z.y = cy - ((cy - Z.y) * ns) / Z.s;
    Z.s = ns;
    applyZ();
    drawOver();
  }
  // Zoom so a channel and its neighbours fill the view, big enough to work on with a finger.
  function focusChan(key) {
    const L = S.L, ch = L && L.chan[key];
    if (!ch) return;
    S.sel = key;
    render(true);
    const r = $('#sc-wrap').getBoundingClientRect();
    const s = OS.clamp(Math.min(r.width / 420, (r.height - 90) / 300, 2.2), 0.6, 2.2);
    const cx = (ch.x0 + ch.x1) / 2, cy = ch.mod.sy;
    zoomTo({ s, x: r.width / 2 - cx * s, y: (r.height - 80) * 0.45 - cy * s }, true);
  }
  S.focus = (key) => { if (S.open) focusChan(key); };
  // Where a pin is on the screen (for tests and hints): client coordinates.
  S.screenOf = (pin) => { const P = S.L && S.L.pins[pin]; if (!P) return null; const r = $('#sc-wrap').getBoundingClientRect(), q = toScreen(P.x, P.y); return { x: r.left + q.x, y: r.top + q.y }; };
  // What a tap at a screen point would land on (for tests).
  S.applyZ = () => applyZ();
  S.refit = () => fit(true);
  S.hitAtScreen = (x, y) => { const h = hitAt(x, y); return h ? { act: h.act, eq: h.eq, terms: h.terms, kind: h.kind, low: !!h.low } : null; };
  S.screenOfHit = (kind) => { const h = S.L && S.L.hits.find((x) => x.kind === kind); if (!h) return null; const r = $('#sc-wrap').getBoundingClientRect(), q = toScreen(h.x + h.w / 2, h.y + h.h / 2); return { x: r.left + q.x, y: r.top + q.y }; };
  S.pickTool = (k) => pickTool(k);
  // A kit control on the screen, and the kit's own buttons (for tests).
  // Where a tap target is on screen; in a room, look round until it is in view (for tests and hints).
  const centreOf = (h) => { if (!h.poly) return { x: h.x + h.w / 2, y: h.y + h.h / 2 }; const xs = h.poly.map((q) => q[0]), ys = h.poly.map((q) => q[1]); return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 }; };
  S.screenOfAct = (act, eqId) => {
    const hs = S.L ? S.L.hits.filter((x) => x.act === act && (!eqId || x.eq === eqId)) : [];
    if (!hs.length) return null;
    const area = (h) => { if (!h.poly) return h.w * h.h; const xs = h.poly.map((q) => q[0]), ys = h.poly.map((q) => q[1]); return (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys)); };
    const h = hs.sort((a, b) => area(a) - area(b))[0], c = centreOf(h), r = $('#sc-wrap').getBoundingClientRect();
    let q = toScreen(c.x, c.y);
    if (S.L.poly && (q.x < 30 || q.x > r.width - 30 || q.y < 30 || q.y > r.height - 30)) { S.Z.x += r.width / 2 - q.x; S.Z.y += r.height / 2 - q.y; applyZ(); q = toScreen(c.x, c.y); }
    const hit = hitAt(r.left + q.x, r.top + q.y);
    return { x: r.left + q.x, y: r.top + q.y, ok: !!hit && hit.act === act };
  };
  S.kitActs = () => { if (!S.L) return []; return S.L.hits.filter((h) => /^act:/.test(h.act || '')).map((h) => { const eq = S.B.eq[h.eq || S.eqId]; return { act: h.act, eq: eq && eq.id, label: eq ? ((eq.actions() || [])[+h.act.slice(4)] || {}).label : '' }; }); };
  const toScene = (cx, cy) => { const r = $('#sc-wrap').getBoundingClientRect(); return { x: (cx - r.left - S.Z.x) / S.Z.s, y: (cy - r.top - S.Z.y) / S.Z.s }; };
  const toScreen = (x, y) => ({ x: S.Z.x + x * S.Z.s, y: S.Z.y + y * S.Z.s });

  /* ---------- What is under your finger ---------- */
  function hitAt(cx, cy) {
    const L = S.L;
    if (!L) return null;
    if (L.poly) {
      // What you touched: a target your finger is on beats one it is only near; then the nearer thing; then the closest.
      const p = toScene(cx, cy), pad = Math.max(4, 12 / S.Z.s);
      let best = null, bk = null;
      for (const h of L.hits) {
        const xs = h.poly.map((q) => q[0]), ys = h.poly.map((q) => q[1]);
        const ax = Math.min(...xs), bx = Math.max(...xs), ay = Math.min(...ys), by = Math.max(...ys);
        if (p.x < ax - pad || p.x > bx + pad || p.y < ay - pad || p.y > by + pad) continue;
        const inside = p.x >= ax && p.x <= bx && p.y >= ay && p.y <= by;
        const k = [h.low ? 1 : 0, inside ? 0 : 1, h.d, Math.hypot(p.x - (ax + bx) / 2, p.y - (ay + by) / 2)];
        if (!bk || k[0] < bk[0] || (k[0] === bk[0] && (k[1] < bk[1] || (k[1] === bk[1] && (k[2] < bk[2] - 1e-6 || (Math.abs(k[2] - bk[2]) <= 1e-6 && k[3] < bk[3])))))) { best = h; bk = k; }
      }
      return best;
    }
    const p = toScene(cx, cy), rad = Math.max(7, 20 / S.Z.s);
    // Probes first (they sit on top, in screen space) — but only when you are holding the meter.
    const r = $('#sc-wrap').getBoundingClientRect();
    for (const k of S.tool === 'meter' ? ['red', 'black'] : []) {
      const pin = S.meter && S.meter[k], P = L.field ? S.probeAt && L.pins[S.probeAt[k]] : pin && L.pins[pin];
      if (!P) continue;
      const q = toScreen(P.x, P.y);
      if (Math.hypot(cx - r.left - (q.x + 16), cy - r.top - (q.y + 30)) < 24) return { kind: 'probe', probe: k };
    }
    if (S.tool === 'meter') {
      let bp = null, bpd = rad;
      for (const name in L.pins) { const P = L.pins[name]; if (!P.bus) continue; const d = Math.hypot(P.x - p.x, P.y - p.y); if (d < bpd) { bpd = d; bp = name; } }
      if (bp) return { kind: 'pin', pin: bp };
    }
    for (const h of L.hits) if (p.x >= h.x && p.x <= h.x + h.w && p.y >= h.y && p.y <= h.y + h.h) return h;
    let best = null, bd = rad;
    for (const name in L.pins) {
      const P = L.pins[name], d = Math.hypot(P.x - p.x, P.y - p.y);
      if (d < bd) { bd = d; best = name; }
    }
    return best ? { kind: L.pins[best].core ? 'core' : 'pin', pin: best } : null;
  }

  function setupPointer(wrap) {
    const pts = new Map();
    let g = null; // the gesture in progress
    wrap.addEventListener('pointerdown', (e) => {
      if (!S.open || e.target.closest('#sc-meter')) return;
      if (e.target.closest('#sc-step')) { S.stepTap = true; return; }
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) g = { x0: e.clientX, y0: e.clientY, Z: { ...S.Z }, moved: false, hit: hitAt(e.clientX, e.clientY), id: e.pointerId };
      else if (g) { g.pinch = { d: dist(), Z: { ...S.Z }, c: mid() }; g.moved = true; g.hit = null; }
    });
    const dist = () => { const a = [...pts.values()]; return Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y); };
    const mid = () => { const a = [...pts.values()], r = wrap.getBoundingClientRect(); return { x: (a[0].x + a[1].x) / 2 - r.left, y: (a[0].y + a[1].y) / 2 - r.top }; };
    wrap.addEventListener('pointermove', (e) => {
      if (!g || !pts.has(e.pointerId)) {
        if (S.carry || S.leadA) { S.ptr = { x: e.clientX, y: e.clientY }; drawOver(); }
        return;
      }
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
      if (!g.moved && Math.hypot(dx, dy) < 7) return;
      if (!g.moved) { g.moved = true; try { wrap.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ } }
      S.ptr = { x: e.clientX, y: e.clientY };
      if (g.pinch && pts.size >= 2) {
        const ns = OS.clamp((g.pinch.Z.s * dist()) / Math.max(10, g.pinch.d), 0.15, 6), c = mid(), c0 = g.pinch.c;
        S.Z.s = ns;
        S.Z.x = c.x - ((c0.x - g.pinch.Z.x) * ns) / g.pinch.Z.s;
        S.Z.y = c.y - ((c0.y - g.pinch.Z.y) * ns) / g.pinch.Z.s;
        applyZ();
        drawOver();
        return;
      }
      // Dragging a core or a probe; otherwise pan.
      if (g.hit && dragStart(g)) { drawOver(); return; }
      S.Z.x = g.Z.x + dx;
      S.Z.y = g.Z.y + dy;
      applyZ();
      drawOver();
    });
    const end = (e) => {
      if (S.stepTap) { S.stepTap = false; if (e.target.closest && e.target.closest('#sc-step')) S.up(); return; }
      if (!pts.has(e.pointerId)) return;
      pts.delete(e.pointerId);
      if (!g) return;
      if (pts.size) return;
      const gg = g;
      g = null;
      if (gg.drag) dragEnd(gg, e.clientX, e.clientY);
      else if (!gg.moved) tap(gg.hit, e.clientX, e.clientY);
    };
    wrap.addEventListener('pointerup', end);
    wrap.addEventListener('pointercancel', (e) => { pts.delete(e.pointerId); if (!pts.size) { if (g && g.drag) { S.drag = null; drawOver(); } g = null; } });
    wrap.addEventListener('wheel', (e) => {
      if (!S.open || e.target.closest('#sc-meter')) return;
      e.preventDefault();
      const r = wrap.getBoundingClientRect();
      zoomBy(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
  }
  // A drag can pick up a probe, or (with the screwdriver) a core.
  function dragStart(g) {
    if (g.drag) return true;
    const h = g.hit;
    if (h.kind === 'probe') { g.drag = { probe: h.probe }; S.drag = g.drag; return true; }
    if (S.tool === 'driver' && (h.kind === 'core' || h.kind === 'pin')) {
      const cid = coreAt(h);
      if (!cid) return false;
      act(`Pulled ${coreName(cid)} out`, () => { const at = S.B.io.where(cid); if (at) S.B.io.pull(cid); }, cid);
      S.carry = cid;
      g.drag = { core: cid };
      S.drag = g.drag;
      render(true);
      return true;
    }
    return false;
  }
  function dragEnd(g, cx, cy) {
    const h = hitAt(cx, cy);
    S.drag = null;
    if (g.drag.probe) {
      if (h && (h.kind === 'pin' || h.kind === 'core')) placeProbe(g.drag.probe, h.pin);
      else { S.meter.place(g.drag.probe, null); if (S.probeAt) delete S.probeAt[g.drag.probe]; }
      drawMeter();
      drawOver();
      return;
    }
    if (g.drag.core) { dropCore(g.drag.core, h); }
  }
  // The core belonging to a terminal screw or a loose end.
  function coreAt(h) {
    const io = S.B.io;
    if (h.kind === 'core') return S.L.pins[h.pin].cid;
    const P = S.L.pins[h.pin];
    if (!P || !P.t || P.part === 'm' || P.part === 'c') return null;
    return io.coreOn(P.t.key);
  }
  const coreName = (cid) => { const t = S.B.io.byKey[S.B.io.home[cid]]; return t ? `the ${t.name} core (${t.dev}, ${t.tag})` : 'the core'; };
  function dropCore(cid, h) {
    const io = S.B.io;
    S.carry = null;
    if (h && (h.kind === 'pin') && S.L.pins[h.pin].t) {
      const P = S.L.pins[h.pin], key = P.t.key;
      if (P.part === 'm' || P.part === 'c') { hint('That is the 0 V (or common) screw. The core lands on the signal screw.'); render(true); return; }
      const occ = io.coreOn(key);
      if (occ && occ !== cid) { hint(`${P.t.name} already has a core in it. Pull that one out first.`); render(true); return; }
      const ok = act(`Landed ${coreName(cid)} in ${P.t.name}`, () => io.push(cid, key), cid);
      if (!ok) hint('It will not go in there.');
      S.sel = key;
    }
    render(true);
    if (OS.Laptop) OS.Laptop.focus(S.sel);
  }
  function placeProbe(which, pin) {
    const m = S.meter;
    // In a kit's terminal box, a probe on a field terminal is on that circuit's controller pin.
    if (S.L && S.L.field) { const P = pin && S.L.pins[pin]; m.place(which, P ? P.io : null); if (P) S.probeAt[which] = pin; else delete S.probeAt[which]; drawMeter(); drawOver(); return; }
    m.place(which, pin);
    drawMeter();
  }
  // Something was done by hand: start following its knock-on effects.
  function act(text, fn, cid) {
    const B = S.B;
    if (B.trail) B.trail.act(text, { eq: cid ? cid.split('|')[0] : undefined, loc: B.net.node(S.id).loc });
    return fn();
  }

  function tap(h, cx, cy) {
    const B = S.B, io = B.io, tool = S.tool;
    if (S.kind === 'place' || S.kind === 'kit') return tapWorld(h, cx, cy);
    if (S.kind === 'field') {
      if (h && h.kind === 'probe') { S.meter.place(h.probe, null); delete S.probeAt[h.probe]; drawMeter(); drawOver(); return; }
      const P = h && h.pin && S.L.pins[h.pin];
      if (!P) return;
      if (tool === 'meter') { const m = S.meter, which = !m.red ? 'red' : !m.black ? 'black' : S.nextProbe || 'red'; m.place(which, P.io); S.probeAt[which] = h.pin; S.nextProbe = which === 'red' ? 'black' : 'red'; drawMeter(); drawOver(); return; }
      const r = S.L.rows[P.row], term = r && r.T[r.ix];
      if (tool === 'driver') {
        if (!r || !(P.sig || P.core)) return say(`Lift the core that carries the signal: terminal ${term ? term[0] : '1'}. That breaks the circuit at the device.`, { quick: true });
        const dev = B.eq[r.t.eq], on = !r.lifted;
        const text = on ? `You undo terminal ${term[0]} on ${r.t.eq} and lift its core out.` : `You land the core back in terminal ${term[0]} on ${r.t.eq} and tighten it.`;
        if (B.trail) B.trail.act(text, { eq: r.t.eq, loc: dev && dev.loc });
        if (r.sk) { if (on) dev.hand[r.sk] = 'open'; else delete dev.hand[r.sk]; if (B.st) B.st['hand:' + dev.id] = true; }
        else io.fieldLift(r.cid, on);
        if (B.st) B.st['flift:' + r.cid] = on;
        say(text, { quick: true, more: OS.Explain ? () => OS.Explain.lifted(B, r.t, on) : null });
        render(true);
        return;
      }
      if (tool === 'lead') return say('Bridge terminals at the panel end: this box is for lifting cores and checking.', { quick: true });
      return say(P.core ? `The core lifted off ${r.t.eq}. Its other end is ${io.pinName(r.T[r.ix][1].startsWith('fdev:') ? (io.where(r.cid) || r.t.key) + '.s' : r.T[r.ix][1])} at ${r.t.ctl}.` : `The other end of this core is ${io.pinName(P.io)} at ${S.B.eq[S.eqId].node || r.t.ctl}.`, { quick: true, more: OS.Explain ? () => OS.Explain.terminal(B, r.t.key) : null });
    }
    if (S.kind === 'kitold') {
      if (!h || h.kind !== 'kit') return;
      const eq = B.eq[S.eqId];
      if (h.act === 'body') return kitAct('inspect');
      if (h.act === 'panel') return kitAct('panel');
      // A part of a bigger unit: go one level down, to stand in front of it.
      if (h.act.startsWith('eq:')) { const id = h.act.slice(3); if (B.eq[id]) { S.stack.push({ kind: 'kit', id: eq.id }); S.openKit(id, { keep: true }); } return; }
      const before = JSON.stringify([eq.hand, eq.hoa]);
      let text = '';
      if (B.trail) B.trail.act('…', { eq: eq.id, loc: eq.loc });
      try { text = OS.Kit.act(B, eq, h.act); } catch (e) { text = ''; }
      if (B.trail && B.trail.cur) B.trail.cur.text = text || 'Worked ' + eq.id + ' by hand';
      if (B.st && JSON.stringify([eq.hand, eq.hoa]) !== before) B.st['hand:' + eq.id] = true;
      if (text && /— /.test(text)) hint(text.split('— ').pop());
      render(true);
      return;
    }
    // Switches and plugs work with your hand whatever tool you are holding.
    if (h && h.kind === 'probe') { S.meter.place(h.probe, null); drawMeter(); drawOver(); return; }
    if (h && ['mcb', 'spur', 'fuse', 'plug', 'term', 'swap'].includes(h.kind) && !(h.kind === 'swap' && tool !== 'driver')) { operate(h); return; }
    if (h && h.kind === 'jump' && (tool === 'lead' || tool === 'hand')) {
      act('Took a jumper lead off', () => io.dropJump(h.id));
      render(true);
      return;
    }
    if (tool === 'meter') {
      if (h && (h.kind === 'pin' || h.kind === 'core')) {
        const m = S.meter, which = !m.red ? 'red' : !m.black ? 'black' : S.nextProbe || 'red';
        placeProbe(which, h.pin);
        S.nextProbe = which === 'red' ? 'black' : 'red';
        drawOver();
      }
      return;
    }
    if (tool === 'lead') {
      if (!h || h.kind !== 'pin') { S.leadA = null; drawOver(); return; }
      if (!S.leadA) { S.leadA = h.pin; S.ptr = { x: cx, y: cy }; drawOver(); hint('Now tap the other screw.'); return; }
      const a = S.leadA;
      S.leadA = null;
      if (a === h.pin) { drawOver(); return; }
      act(`Jumpered ${io.pinName(a)} to ${io.pinName(h.pin)}`, () => io.addJump(a, h.pin));
      render(true);
      return;
    }
    if (tool === 'driver') {
      if (S.carry) { dropCore(S.carry, h); return; }
      if (!h) return;
      const cid = coreAt(h);
      if (h.kind === 'core') { S.carry = cid; S.ptr = { x: cx, y: cy }; render(true); hint('Now tap the terminal to land it in.'); return; }
      if (cid) {
        act(`Pulled ${coreName(cid)} out`, () => io.pull(cid), cid);
        S.sel = io.byKey[io.home[cid]].key;
        render(true);
        screwTurn(h.pin);
        if (OS.Laptop) OS.Laptop.focus(S.sel);
      }
      return;
    }
    // The hand: find it on the laptop.
    if (h && (h.kind === 'pin' || h.kind === 'core')) {
      const P = S.L.pins[h.pin];
      const key = P.t ? P.t.key : P.cid ? io.home[P.cid] : null;
      S.sel = key;
      render(true);
      if (key && OS.Laptop) OS.Laptop.focus(key);
      if (P.sup) say(P.sup === 'G' ? 'G: the 24 V AC from the transformer.' : P.sup === 'G0' ? 'G0: 0 V. Every input’s ⊥ is joined to it inside.' : 'DC: +24 V DC that powers the 4–20 mA loops.', { quick: true, more: OS.Explain ? () => OS.Explain.terminal(B, h.pin) : null });
      else if (key) { const t = io.byKey[key]; say(t.spare ? `${t.name}: spare.` : `${t.name}: ${t.dev} — ${t.desc}.`, { quick: true, more: OS.Explain ? () => OS.Explain.terminal(B, key) : null }); }
    }
  }

  /* ---------- In a room, or close up to kit ---------- */
  const TOOLACT = { water: { leak: /pour water/i }, spray: { froststat: /freeze/i } };
  function tapWorld(h, cx, cy) {
    const B = S.B, tool = S.tool;
    if (!h) {
      if (tool === 'thermo') return thermo(null);
      if (S.kind === 'kit') { const r = $('#sc-wrap').getBoundingClientRect(); if (cy - r.top > r.height * 0.82) return S.up(); }
      return;
    }
    const a = h.act || '';
    if (h.terms) return termTap(h);
    const eid = h.eq || (/^(kit|look|plate|sticker):/.test(a) ? a.split(':').slice(1).join(':') : null);
    if (tool === 'thermo') return thermo(eid && (B.eq[eid] || (/^rs:/.test(eid) ? B.eq[eid.slice(3)] : null)));
    if ((tool === 'water' || tool === 'spray') && eid && B.eq[eid]) {
      const eq = B.eq[eid], re = (TOOLACT[tool] || {})[eq.type];
      if (S.kind === 'place') return S.openKit(eid, { from: h.poly });
      const i = re ? (eq.actions ? eq.actions() : []).findIndex((x) => re.test(x.label)) : -1;
      if (i < 0) return say(tool === 'water' ? 'Best not pour water on that.' : 'Freeze spray is for frost thermostats.', { quick: true });
      return handAct({ act: 'act:' + i, eq: eid, say: tool === 'water' ? 'You pour some water onto it.' : 'You give the capillary a long blast of freeze spray.' });
    }
    // From one piece of kit to a part of it (a section of the AHU): Back comes up a level at a time.
    if (a.startsWith('page:')) {
      const m = B.eq[a.slice(5)], pages = m && OS.Props.pagesOf && OS.Props.pagesOf(m);
      if (!pages) return;
      m.page = ((m.page || 0) + 1) % pages.length;
      const [lab, fn] = pages[m.page];
      if (S.binder) S.binder();
      return say(`You press the button on ${m.id}. ${lab[0] + lab.slice(1).toLowerCase()}: ${fn()}.`, { quick: true, more: OS.Explain ? () => OS.Explain.kit(m) : null });
    }
    if (a.startsWith('gauge:')) {
      const g = B.eq[a.slice(6)];
      if (!g || !OS.Props.gaugeBar) return;
      const bar = OS.Props.gaugeBar(g), sys = g.service === 'LTHW' && B.pu ? B.pu.P : 1.6;
      return say(`The gauge on ${g.id}'s delivery reads ${OS.f1(bar)} bar.`, { quick: true, more: OS.Explain ? () => OS.Explain.gauge(g, bar, sys) : null });
    }
    if (a.startsWith('field:')) { if (h.say) say(h.say, { quick: true }); S.stack.push({ kind: 'kit', id: S.eqId }); return S.openField(a.slice(6)); }
    if (a.startsWith('kit:') && S.kind === 'kit' && S.eqId) { S.stack.push({ kind: 'kit', id: S.eqId }); return S.openKit(a.slice(4), { keep: true }); }
    if (a.startsWith('kit:')) return S.openKit(a.slice(4), { from: h.poly });
    if (a.startsWith('spot:')) { if (h.say) say(h.say, { quick: true }); return S.openKit(a.slice(5), { from: h.poly, quiet: false }); }
    if (a.startsWith('screen:')) { if (h.say) say(h.say, { quick: true }); return OS.UI.openScreen(S.place); }
    if (a.startsWith('look:')) return kitAct('inspect', a.slice(5));
    if (a.startsWith('plate:')) return kitAct('info', a.slice(6));
    if (a.startsWith('sticker:')) return callOut(a.slice(8));
    if (a.startsWith('panel:')) { if (h.say) say(h.say, { quick: true }); S.stack.push({ kind: S.kind, id: S.eqId }); return S.openPanel(a.slice(6), { keep: true, quiet: !!h.say }); }
    if (a === 'exit') return S.close();
    if (a.startsWith('go:')) { const to = a.slice(3); if (OS.Rooms.has(to)) return S.openPlace(to); S.close(true); return OS.UI.goLoc(to); }
    if (a.startsWith('place:')) { if (h.say) say(h.say, { quick: true }); S.stack.push({ kind: 'place', id: S.place }); deeper(); return S.openPlace(a.slice(6), { keep: true, quiet: !!h.say }); }
    if (a.startsWith('callpoint:')) return OS.UI.doAct(a);
    if (a === 'about') { const def = OS.Rooms.places[S.place] || {}; return say(def.about || aboutOf(S.place), { title: (def.title || '') + ' · schematic' }); }
    if (/^(hoa|iso|shut|pos|opt|act):/.test(a) && h.eq) return handAct(h);
    if (a.startsWith('do:') && OS.UI.doAct) return OS.UI.doAct(a.slice(3));
  }
  // The room's note, from its BMS view, for the framed schematic on the wall.
  function aboutOf(id) {
    try {
      const cell = OS.LAYOUT.flatMap((r) => r.cells).find((c) => c.id === id), v = OS.VIEWS[cell.view](S.B, OS.UI, cell);
      const m = /<p class="note">([\s\S]*?)<\/p>/.exec(v.side ? v.side() : '');
      return m ? m[1].replace(/<[^>]+>/g, '') : v.title;
    } catch (e) { return 'A schematic of the plant in this room.'; }
  }
  // Working something by hand: the switch, lever or button does what it would, and its knock-on effects follow.
  function handAct(h) {
    const B = S.B, eq = B.eq[h.eq];
    if (!eq) return;
    if (h.needMan && (eq.hand[h.needMan] == null)) return say('The knob will not turn: press the declutch button first.', { quick: true });
    const before = JSON.stringify([eq.hand, eq.hoa]);
    let text = '';
    // Working an FCU's knob, window or detector: the laptop (if not plugged in somewhere) follows that unit.
    if (eq.type === 'fcu' && OS.Laptop && !OS.Laptop.conn) OS.Laptop.pick = eq.id;
    if (B.trail) B.trail.act('…', { eq: eq.id, loc: eq.loc });
    try { text = OS.Kit.act(B, eq, h.act); } catch (e) { text = ''; }
    if (B.trail && B.trail.cur) B.trail.cur.text = text || 'Worked ' + eq.id + ' by hand';
    if (B.st && JSON.stringify([eq.hand, eq.hoa]) !== before) B.st['hand:' + eq.id] = true;
    const res = text && /— /.test(text) ? text.split('— ').pop() : '';
    say(h.say ? (res && /^act:/.test(h.act) ? [h.say, res] : h.say) : res || text, { quick: true });
    render(true);
  }
  // A sensor's terminals: the screwdriver lifts a core or lands it again, the jumper lead bridges the two.
  function termTap(h) {
    const B = S.B, eq = B.eq[h.eq], k = h.terms, d = (eq.hands || {})[k] || {}, cur = eq.hand[k];
    const canShort = d.kind === 'sens' && (d.opts || ['open', 'short']).includes('short');
    // With the meter: open the head up to put the probes on its terminals.
    if (S.tool === 'meter' && B.io && B.io.termsOf(eq.id).length) { S.stack.push({ kind: 'kit', id: S.eqId }); return S.openField(eq.id); }
    if (S.tool === 'driver') return handAct({ act: `opt:${k}:${cur === 'open' ? '' : 'open'}`, eq: eq.id, say: cur === 'open' ? 'You land the core back in terminal 1 and tighten the screw.' : 'You undo terminal 1 and lift the core out.' });
    if (S.tool === 'lead') {
      if (!canShort) return say('No point bridging that one.', { quick: true });
      return handAct({ act: `opt:${k}:${cur === 'short' ? '' : 'short'}`, eq: eq.id, say: cur === 'short' ? 'You unclip the jumper lead.' : 'You clip the jumper lead across terminals 1 and 2.' });
    }
    const tk = B.io && B.io.termsOf(eq.id).find((x) => !x.spare);
    say(cur === 'open' ? 'One core is out of its terminal. Your screwdriver will land it again.' : cur === 'short' ? 'Someone has clipped a lead across the terminals.' : 'Two cores in terminals 1 and 2. Your screwdriver lifts one; a jumper lead bridges them.', { quick: true, more: tk && OS.Explain ? () => OS.Explain.terminal(B, tk.key) : null });
  }
  // Your thermometer, pointed at something (or at the room).
  function thermo(eq) {
    const B = S.B, K = OS.Kit;
    if (eq && K.trueOf) { const v = K.trueOf(eq); if (v != null) return say(`Your thermometer at ${eq.id}: ${OS.f1(v)} ${/DSP|DPT/.test(eq.id) ? 'Pa' : /LS-/.test(eq.id) ? '%' : '°C'}.`, { quick: true, more: OS.Explain ? () => OS.Explain.thermo(eq) : null }); }
    if (eq && eq.type === 'boiler') return say(`The flow off ${eq.id} is ${OS.f1(eq.Tf != null ? eq.Tf : B.lthw.T)} °C.`, { quick: true });
    if (eq && eq.type === 'fcu') return say(`It is ${OS.f1(eq.T)} °C under ${eq.id}.`, { quick: true });
    const def = OS.Rooms.places[S.place] || {};
    const t = def.temp ? def.temp(B) : null;
    say(t != null ? `Your thermometer: ${OS.f1(t)} °C in here.` : 'Nothing much to measure there.', { quick: true });
  }
  // Ring the number on the service sticker: an engineer comes and has a look.
  function callOut(id) {
    const B = S.B, eq = B.eq[id], UI = OS.UI;
    if (!eq || !H()) return;
    const who = eq.type === 'boiler' ? 'the boiler engineer' : eq.type === 'filter' ? 'the filter contractor' : eq.type === 'lifts' ? 'the lift engineer' : 'a specialist';
    H().app = 'call';
    H().phoneShow(`<div class="ph-call"><div class="ph-av">☎</div><b>Service line</b><p>Number from the sticker on ${OS.Props ? id : id}</p><p class="note">Ask ${who} to come and look at ${id}? A callout that finds nothing counts against you.</p><div class="acts"><button class="btn" data-m="close">Not yet</button><button class="btn primary" data-m="call">Call them</button></div></div>`, null, 'Phone');
    UI.modalHandler = (m) => { if (m === 'call') { H().phoneClose(); kitAct('repair', id); } };
  }
  function screwTurn(pin) {
    const P = S.L.pins[pin];
    if (!P) return;
    const q = toScreen(P.x, P.y), r = document.createElement('div');
    r.className = 'twist';
    r.style.left = q.x + 'px';
    r.style.top = q.y + 'px';
    $('#sc-wrap').appendChild(r);
    setTimeout(() => r.remove(), 600);
  }
  // Switches, fuses, plugs and terminators.
  function operate(h) {
    const B = S.B, io = B.io, nd = B.net.node(S.id);
    if (h.kind === 'mcb' || h.kind === 'spur') {
      const eq = powerEq(B, S.id), off = !eq.hand.iso;
      act(`${off ? 'Switched off' : 'Switched on'} ${h.kind === 'spur' ? 'the FCU’s fused spur' : 'the panel supply (F1)'}`, () => { eq.hand.iso = off || undefined; if (!off) delete eq.hand.iso; }, eq.id);
      if (B.st) B.st['hand:' + eq.id + ':iso'] = true;
    } else if (h.kind === 'fuse') {
      if (!io.fuse[S.id]) { hint('F2 is fine: the indicator is out.'); return; }
      const ok = act('Put a new fuse in F2', () => io.fixFuse(S.id));
      hint(ok ? 'New fuse in. The controller powers up.' : 'Bang — it blew straight away. Something is still shorting the 24 V.');
    } else if (h.kind === 'plug') {
      const z = nd.eq, out = z.hand.net === 'unplug';
      act(out ? 'Plugged the MS/TP connector back in' : 'Unplugged the MS/TP connector', () => { if (out) delete z.hand.net; else z.hand.net = 'unplug'; }, z.id);
    } else if (h.kind === 'swap') {
      const z = nd.eq, sw = z.hand.net === 'swap';
      if (z.hand.net === 'unplug') { hint('Plug the connector in first.'); return; }
      if (z.faults.polarity) act('Swapped the MS/TP + and − cores back the right way round', () => { z.faults.polarity = false; }, z.id);
      else act(sw ? 'Swapped the MS/TP cores back' : 'Swapped the MS/TP + and − cores', () => { if (sw) delete z.hand.net; else z.hand.net = 'swap'; }, z.id);
    } else if (h.kind === 'term') {
      const eq = B.eq[h.eq], out = eq.hand.net === h.opt;
      if (eq.faults.noTerm) act('Fitted a new 120 Ω end-of-line terminator', () => { eq.faults.noTerm = false; }, eq.id);
      else act(out ? 'Put the end-of-line terminator back' : 'Took the end-of-line terminator off', () => { if (out) delete eq.hand.net; else eq.hand.net = h.opt; }, eq.id);
    }
    render(true);
  }

  function hint(text) { if (text) say(text, { quick: true }); }
  S.hint = hint;

  /* ---------- The overlay: probes and their leads, a core in your hand, a jumper half-clipped ---------- */
  function jackPos() {
    const mw = $('#sc-meter'), r = $('#sc-wrap').getBoundingClientRect();
    if (!mw || mw.hidden) return null;
    const m = mw.getBoundingClientRect();
    return { red: { x: m.left - r.left + m.width * 0.68, y: m.top - r.top + m.height - 10 }, black: { x: m.left - r.left + m.width * 0.32, y: m.top - r.top + m.height - 10 } };
  }
  function drawOver() {
    const ov = $('#sc-over');
    if (!ov || !S.open || !S.L) return;
    const r = $('#sc-wrap').getBoundingClientRect();
    ov.setAttribute('viewBox', `0 0 ${r.width} ${r.height}`);
    let s = '';
    const J = jackPos();
    if (S.meter && J) {
      for (const k of ['black', 'red']) {
        const pin = S.meter[k], col = k === 'red' ? '#e0301e' : '#161616';
        const P = S.drag && S.drag.probe === k && S.ptr ? (() => { const q = toScene(S.ptr.x, S.ptr.y); return { x: q.x, y: q.y }; })() : S.L.field ? S.probeAt && S.L.pins[S.probeAt[k]] : pin && S.L.pins[pin];
        const j = J[k];
        if (P) {
          const q = toScreen(P.x, P.y);
          s += `<path d="M${j.x} ${j.y}C${j.x} ${j.y + 60} ${q.x + 34} ${q.y + 130} ${q.x + 26} ${q.y + 50}" stroke="${col}" stroke-width="4" fill="none" stroke-linecap="round" opacity=".92"/>`;
          s += `<g class="probe"><path d="M${q.x} ${q.y}l6 12" stroke="#d6dcdf" stroke-width="2.6" stroke-linecap="round"/><path d="M${q.x + 3} ${q.y + 11}l8 -4 3 6 -8 4z" fill="#222"/><path d="M${q.x + 6} ${q.y + 16}l8 -4 16 32 -8 4z" fill="${col}" stroke="#000" stroke-width=".8"/><path d="M${q.x + 3} ${q.y + 19}l13 -6.5" stroke="${col}" stroke-width="3" stroke-linecap="round"/><circle cx="${q.x}" cy="${q.y}" r="4" fill="none" stroke="${k === 'red' ? '#ff8a7a' : '#9fe7d9'}" stroke-width="1.8"/></g>`;
        } else {
          // Parked in the meter's jack, hanging.
          s += `<path d="M${j.x} ${j.y}c0 20 ${k === 'red' ? 18 : -18} 30 ${k === 'red' ? 26 : -26} 22" stroke="${col}" stroke-width="4" fill="none" stroke-linecap="round"/>`;
        }
      }
    }
    if (S.carry && S.ptr) {
      const t = S.B.io.byKey[S.B.io.home[S.carry]], q = { x: S.ptr.x - r.left, y: S.ptr.y - r.top };
      const col = SIGCOL[t.io];
      s += `<g class="held"><path d="M${q.x} ${q.y + 8}c0 30 -10 50 -6 90" stroke="${col}" stroke-width="${Math.max(2.5, 3.2 * S.Z.s)}" fill="none" stroke-linecap="round"/><path d="M${q.x} ${q.y}v9" stroke="#d48b2a" stroke-width="${Math.max(2, 2.6 * S.Z.s)}"/></g>`;
    }
    if (S.leadA && S.ptr) {
      const P = S.L.pins[S.leadA], a = toScreen(P.x, P.y), b = { x: S.ptr.x - r.left, y: S.ptr.y - r.top };
      s += `<path d="M${a.x} ${a.y}Q${(a.x + b.x) / 2} ${Math.max(a.y, b.y) + 40} ${b.x} ${b.y}" stroke="#d32f2f" stroke-width="3.5" fill="none" stroke-dasharray="7 5"/>`;
    }
    ov.innerHTML = s;
  }

  /* ---------- The multimeter ---------- */
  const DIAL = [['off', 'OFF', -100], ['vac', 'V~', -50], ['vdc', 'V⎓', 0], ['ohm', 'Ω', 50], ['ma', 'mA', 100]];
  function drawMeter() {
    const el = $('#sc-meter'), m = S.meter;
    if (!el || !m) return;
    const ang = (DIAL.find((d) => d[0] === m.mode) || DIAL[2])[2];
    el.innerHTML = `<svg viewBox="0 0 150 230" class="mtr" xmlns="http://www.w3.org/2000/svg">
      <rect x="3" y="3" width="144" height="224" rx="18" fill="#f0b323" stroke="#8a6410" stroke-width="2"/>
      <rect x="11" y="11" width="128" height="208" rx="12" fill="#2b3033"/>
      <rect x="20" y="20" width="110" height="54" rx="6" fill="#a9b89a" stroke="#56634c" stroke-width="2"/>
      <text x="26" y="34" class="mlcd-s" id="mtr-flag"></text>
      <text x="124" y="64" class="mlcd" id="mtr-val" text-anchor="end">----</text>
      <text x="124" y="34" class="mlcd-s" id="mtr-unit" text-anchor="end"></text>
      <g transform="translate(75 128)">
        <circle r="34" fill="#1a1d1f" stroke="#555c60" stroke-width="2"/>
        ${DIAL.map(([k, l, a]) => { const rad = ((a - 90) * Math.PI) / 180, x = Math.cos(rad) * 47, y = Math.sin(rad) * 47; return `<g class="dpos ${m.mode === k ? 'on' : ''}" data-mode="${k}"><circle cx="${x}" cy="${y}" r="13" fill="transparent"/><text x="${x}" y="${y + 4}" text-anchor="middle">${l}</text></g>`; }).join('')}
        <g transform="rotate(${ang})"><rect x="-8" y="-30" width="16" height="60" rx="7" fill="#33393c" stroke="#6f777b"/><path d="M0 -28v12" stroke="#f0b323" stroke-width="3" stroke-linecap="round"/></g>
      </g>
      <circle cx="48" cy="207" r="9" fill="#111" stroke="#666" stroke-width="2"/><circle cx="102" cy="207" r="9" fill="#111" stroke="#b33" stroke-width="2"/>
      <text x="48" y="192" class="mjack" text-anchor="middle">COM</text><text x="102" y="192" class="mjack" text-anchor="middle">VΩ mA</text>
    </svg><button class="mhelp" data-mhelp="1" aria-label="What does this reading mean?">?</button>${m.fuseOK ? '' : '<button class="btn small mfuse" data-mfuse="1">Change the fuse</button>'}`;
    for (const d of el.querySelectorAll('.dpos')) d.onclick = (e) => { e.stopPropagation(); m.setMode(d.dataset.mode); drawMeter(); };
    el.querySelector('[data-mhelp]').onclick = (e) => { e.stopPropagation(); S.helpOn = !S.helpOn; if (S.helpOn) showHelp(); else hideHelp(); };
    const fb = el.querySelector('[data-mfuse]');
    if (fb) fb.onclick = () => { m.replaceFuse(); drawMeter(); };
    el.hidden = false;
    updMeter();
    drawOver();
  }
  // The card beside the meter: what its reading means, kept up to date while it is open.
  function showHelp() {
    let c = $('#sc-mhelp');
    if (!c) { c = document.createElement('div'); c.id = 'sc-mhelp'; $('#sc-wrap').appendChild(c); c.onclick = () => { S.helpOn = false; hideHelp(); }; }
    const ex = OS.Explain && OS.Explain.reading(S.B, S.meter);
    if (!ex) return;
    const h = `<b>${esc(ex.title)}</b>${ex.lines.map((l) => `<p>${esc(l)}</p>`).join('')}`;
    if (c.dataset.h !== h) { c.innerHTML = h; c.dataset.h = h; }
    c.hidden = false;
  }
  function hideHelp() { const c = $('#sc-mhelp'); if (c) c.hidden = true; }
  function updMeter() {
    const m = S.meter, el = $('#mtr-val');
    if (!m || !el || $('#sc-meter').hidden) { hideHelp(); return; }
    if (S.helpOn) showHelp();
    const r = m.read();
    el.textContent = m.mode === 'off' ? '' : r.text;
    $('#mtr-unit').textContent = m.mode === 'off' ? '' : r.unit || '';
    $('#mtr-flag').textContent = r.flag === 'fuse' ? 'FUSE' : r.live ? '⚡ LIVE' : r.beep ? '•))' : m.mode === 'ma' ? 'DC' : m.mode === 'vac' ? 'AC' : '';
    if (r.flag === 'fuse') { drawMeter(); hint('Pop. The meter on mA across a supply is a dead short: its fuse has blown.'); }
  }

  /* ---------- Every frame ---------- */
  S.frame = () => {
    if (!S.open) return;
    render(false);
    if (S.binder) S.binder();
    updMeter();
    if (S.meter && (S.meter.red || S.meter.black)) drawOver();
  };
})(typeof window !== 'undefined' ? window : globalThis);
