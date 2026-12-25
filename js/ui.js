/* Outstation — user interface: cutaway, room views, equipment sheet, menus. */
(function (G) {
  const OS = G.OS;
  const { f0, f1 } = OS;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Hash routing is a nicety; some sandboxed frames refuse it, so never let it throw.
  const PANEL_ICO = '<svg class="pico" viewBox="0 0 32 32"><rect x="4" y="3" width="24" height="26" rx="2"/><path d="M8 9h16M8 15h16M8 21h16"/><circle cx="11" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="11" cy="18" r="1"/><circle cx="15" cy="18" r="1"/></svg>';
  const setHash = (h) => { try { if (location.hash !== '#' + h) history.replaceState(null, '', '#' + h); } catch (e) { /* ignore */ } };
  const UI = (OS.UI = {
    B: null, view: null, cell: null, sideTab: 'status', span: 6 * 3600, headTab: 'alarms', sel: null, ovrOpen: null,
    netOn: false, Z: { s: 1, x: 0, y: 0, W: 1000, H: 600 }, uiAcc: 0, slowAcc: 0, packets: [], lastPkt: 0, lastHeadPkt: 0,
    onStart: null, // set by main.js
  });

  /* ---------- Binder: data-* attributes → live values ---------- */
  function makeBinder(root, B, Gt) {
    const list = [];
    const val = (key) => {
      if (Gt[key]) return Gt[key]();
      const i = key.indexOf(':');
      if (i > 0) { const p = key.slice(0, i), a = key.slice(i + 1); if (OS.GEN[p]) return OS.GEN[p](B, a, Gt); }
      return undefined;
    };
    for (const el of root.querySelectorAll('[data-t],[data-c],[data-rot],[data-lvl],[data-w],[data-op],[data-fill],[data-show],[data-tr]')) {
      const d = el.dataset;
      if (d.t) list.push(['t', el, d.t]);
      if (d.c) list.push(['c', el, d.c, el.getAttribute('class') || '']);
      if (d.rot) list.push(['rot', el, d.rot, +d.cx, +d.cy]);
      if (d.lvl) list.push(['lvl', el, d.lvl, +d.y0, +d.h0]);
      if (d.w) list.push(['w', el, d.w, +d.w0]);
      if (d.op) list.push(['op', el, d.op]);
      if (d.fill) list.push(['fill', el, d.fill]);
      if (d.show) list.push(['show', el, d.show]);
      if (d.tr) list.push(['tr', el, d.tr]);
    }
    const last = new Map();
    return () => {
      for (const it of list) {
        let v;
        try { v = val(it[2]); } catch (e) { v = undefined; }
        const k = it;
        if (last.get(k) === v) continue;
        last.set(k, v);
        const el = it[1];
        switch (it[0]) {
          case 't': el.textContent = v == null ? '--' : v; break;
          case 'c': el.setAttribute('class', (it[3] + ' ' + (v || '')).trim()); break;
          case 'rot': el.setAttribute('transform', `rotate(${v || 0} ${it[3]} ${it[4]})`); break;
          case 'lvl': { const p = OS.clamp(v || 0, 0, 100) / 100; el.setAttribute('y', it[3] + it[4] * (1 - p)); el.setAttribute('height', it[4] * p); break; }
          case 'w': el.setAttribute('width', (it[3] * OS.clamp(v || 0, 0, 100)) / 100); break;
          case 'op': el.setAttribute('opacity', v || 0); break;
          case 'fill': el.setAttribute('fill', v); break;
          case 'show': el.style.display = v ? '' : 'none'; break;
          case 'tr': el.setAttribute('transform', v); break;
        }
      }
    };
  }
  UI.makeBinder = makeBinder;

  /* ---------- Setup ---------- */
  UI.init = () => {
    document.body.insertAdjacentHTML('afterbegin', OS.DEFS);
    $('#back').onclick = () => UI.closeRoom();
    $$('.tabs button').forEach((b) => (b.onclick = () => { UI.sideTab = b.dataset.tab; UI.renderSide(); }));
    $('#z-in').onclick = () => zoomBy(1.25);
    $('#z-out').onclick = () => zoomBy(0.8);
    $('#z-fit').onclick = () => fit();
    $('#d-goals').onclick = () => UI.goalsModal();
    $('#d-tickets').onclick = () => UI.ticketsModal();
    $('#d-alarms').onclick = () => UI.alarmsModal();
    $('#d-break').onclick = () => UI.breakModal();
    $('#d-net').onclick = () => UI.toggleNet();
    $('#d-guide').onclick = () => UI.guideModal();
    $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') UI.closeModal(); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (OS.Hands && OS.Hands.phoneOpen) OS.Hands.phoneClose();
        else if (!$('#modal').hidden) UI.closeModal();
        else if (!$('#sheet').hidden) UI.closeSheet();
        else if (OS.Laptop && OS.Laptop.isOpen) OS.Laptop.close();
        else if (OS.Scene && OS.Scene.open) OS.Scene.up();
        else if (UI.cell) UI.closeRoom();
      }
    });
    // Clicks inside the schematic and side panel.
    const wrap = $('#schem-wrap');
    wrap.addEventListener('click', onStageClick);
    wrap.addEventListener('change', (e) => { if (e.target.matches('[data-pkt]')) UI.pktDev = e.target.value; });
    wrap.addEventListener('input', (e) => {
      const k = e.target.dataset.bench;
      const b = UI.B && UI.B.bench;
      if (!k || !b) return;
      if (k === 'man') b.man = +e.target.value;
      if (k === 'lift') b.lift = e.target.checked;
    });
    $('#side-body').addEventListener('click', onStageClick);
    $('#r-tools').addEventListener('click', (e) => { const t = e.target.closest('[data-act]'); if (t) doAct(t.dataset.act, t); });
    $('#side-body').addEventListener('input', onOvrInput);
    $('#sheet').addEventListener('click', onSheetClick);
    $('#sheet').addEventListener('input', onOvrInput);
    setupPanZoom(wrap);
    if (OS.Hands) OS.Hands.init();
    if (OS.Scene) OS.Scene.init();
    if (OS.Laptop) OS.Laptop.init();
    G.addEventListener('resize', () => {
      if (UI.cell && UI.view && !(OS.Scene && OS.Scene.open)) {
        // Crossing between phone and desktop widths redraws the room for its new shape.
        if (UI.view.site && ((G.innerWidth || 1200) < 720) !== !!UI.sitePortrait) UI.renderView();
        if (!UI.view.html || UI.view.site) fit();
      }
      UI.layoutOverlay();
    });
    G.addEventListener('hashchange', () => UI.routeHash());
  };

  UI.setBuilding = (B) => {
    UI.B = B;
    UI.closeSheet();
    if (OS.Scene) OS.Scene.reset();
    if (OS.Laptop) OS.Laptop.connect(null);
    UI.packets = [];
    UI.lastPkt = B.net.pollSeq;
    UI.lastHeadPkt = B.net.pollSeq;
    $('#bname').textContent = B.name + (B.scenario ? ' · ' + B.scenario.title : '');
    UI.buildOverview();
    if (UI.cell) {
      const c = UI.cell;
      UI.cell = null;
      UI.openCell(c.id, false);
    }
    UI.updateHud();
    UI.updateOverview(true);
  };

  /* ---------- Overview ---------- */
  UI.buildOverview = () => {
    const B = UI.B;
    let h = '';
    OS.LAYOUT.forEach((row, ri) => {
      if (row.lv === 'B1') h += `<div class="ground"><span>GROUND LEVEL</span></div>`;
      h += `<div class="lvl">${row.lv}<small>${row.name.replace('Level ', 'Lvl ')}</small></div>`;
      for (const c of row.cells) {
        h += `<button class="cell ${c.locked ? 'locked' : ''}" data-cell="${c.id}" aria-label="${esc(c.title + ', ' + row.name)}">
          ${OS.ART[c.icon]()}<span class="tint"></span><span class="dark"></span>
          <span class="top"><span class="t">${esc(c.title)}</span></span><span class="v"></span>
          <span class="s"><span class="sub">${esc(c.sub || '')}</span><span class="pips"></span></span><i class="badge" hidden></i></button>`;
      }
      void ri;
    });
    h += `<div class="shafts" id="shafts"></div><svg id="netlayer" ${UI.netOn ? '' : 'hidden'}></svg>`;
    const el = $('#building');
    el.innerHTML = h;
    el.onclick = (e) => { const c = e.target.closest('.cell'); if (c) UI.openCell(c.dataset.cell, true); };
    UI.cellEls = {};
    $$('.cell', el).forEach((c) => {
      UI.cellEls[c.dataset.cell] = { el: c, v: $('.v', c), pips: $('.pips', c), badge: $('.badge', c), ppl: $$('.ppl', c), last: {} };
    });
    $('#ov-name').textContent = B.name.toUpperCase();
    // Lift shafts: lifts 1 and 2 drawn in the core column.
    UI.cars = [];
    requestAnimationFrame(() => UI.layoutOverlay());
  };

  UI.layoutOverlay = () => {
    const bEl = $('#building');
    if (!bEl || !UI.cellEls) return;
    const top = UI.cellEls['rf-lifts'], bot = UI.cellEls['b3-sump'];
    const core8 = UI.cellEls['L8-c'];
    if (!top || !bot || !core8) return;
    // Layout boxes inside the building, which ignore the zoom animation's transform
    // (getBoundingClientRect would measure the building mid-zoom).
    const box = (el) => {
      let left = 0, t = 0, e = el;
      while (e && e !== bEl) { left += e.offsetLeft; t += e.offsetTop; e = e.offsetParent; }
      return { left, top: t, width: el.offsetWidth, height: el.offsetHeight };
    };
    if (!bEl.offsetWidth) return; // hidden: try again when the overview is shown
    const r8 = box(core8.el);
    const rows = OS.LEVEL_NAMES.map((n) => {
      const id = n === 'B3' ? 'b3-sump' : n === 'B2' ? 'b2-water' : n === 'B1' ? 'b1-change' : n === 'G' ? 'g-head' : n + '-c';
      const r = box(UI.cellEls[id].el);
      return r.top + r.height / 2;
    });
    UI.liftRows = rows;
    const sh = $('#shafts');
    const x1 = r8.left + r8.width * 0.16, x2 = r8.left + r8.width * 0.34;
    sh.style.left = '0px'; sh.style.top = '0px';
    sh.innerHTML = [x1, x2].map((x) => `<div class="shaft" style="left:${x}px;top:${rows[11] - 30}px;height:${rows[0] - rows[11] + 60}px"></div>`).join('') +
      [0, 1].map((i) => `<div class="car" id="car${i}" style="left:${i ? x2 : x1}px;top:${rows[3]}px"></div>`).join('');
    UI.cars = [$('#car0'), $('#car1')];
    // Network overlay node positions.
    const pos = {};
    const centre = (id, dx = 0, dy = 0) => { const r = box(UI.cellEls[id].el); return [r.left + r.width / 2 + dx, r.top + r.height / 2 + dy]; };
    // On a phone the floor tiles are small and the temperature sits mid-tile, so run the trunks lower down.
    const trunkY = bEl.offsetWidth < 600 ? 0.7 : 0.5;
    const coreR = (id) => { const r = box(UI.cellEls[id].el); return [r.left + r.width * 0.78, r.top + r.height * (/^L\d-c$/.test(id) ? trunkY : 0.5)]; };
    pos.HEAD = centre('g-head', -30, 10);
    pos['SW-01'] = centre('g-head', 10, 10);
    pos['RTR-01'] = coreR('g-head');
    pos['OS-01'] = centre('b3-energy');
    pos['OS-02'] = centre('b2-lv');
    pos['OS-03'] = centre('rf-ahu');
    pos['OS-04'] = centre('g-fire');
    for (let n = 1; n <= 8; n++) {
      pos['FC-' + n] = coreR('L' + n + '-c');
      for (const w of ['n', 's']) {
        const r = box(UI.cellEls[`L${n}-${w}`].el);
        const y = pos['FC-' + n][1];
        for (let i = 0; i < 5; i++) {
          const f = (i + 0.5) / 5;
          pos[`FCU-${n}-${w.toUpperCase()}${i + 1}`] = [r.left + r.width * (w === 'n' ? 1 - f : f), y];
        }
      }
    }
    UI.netPos = pos;
    UI.drawNet();
  };

  UI.drawNet = () => {
    const svg = $('#netlayer');
    if (!svg || !UI.netPos) return;
    // An <svg> has no hidden property, so set the attribute itself.
    svg.toggleAttribute('hidden', !UI.netOn);
    if (!UI.netOn) return;
    const P = UI.netPos, B = UI.B;
    const bb = $('#building');
    svg.setAttribute('width', bb.scrollWidth);
    svg.setAttribute('height', bb.scrollHeight);
    let s = '';
    const sw = P['SW-01'];
    const busX = sw[0];
    for (const id of ['OS-01', 'OS-02', 'OS-03', 'OS-04', 'RTR-01']) {
      const p = P[id];
      s += `<path class="link" d="M${sw[0]} ${sw[1]}V${p[1]}H${p[0]}"/>`;
    }
    s += `<path class="link" d="M${P.HEAD[0]} ${P.HEAD[1]}H${sw[0]}"/>`;
    s += `<path class="link trunk" d="M${P['RTR-01'][0]} ${P['RTR-01'][1]}V${P['FC-8'][1]}"/>`;
    for (let n = 1; n <= 8; n++) {
      const fc = P['FC-' + n];
      s += `<path class="link ftrunk" d="M${P[`FCU-${n}-N5`][0]} ${fc[1]}H${P[`FCU-${n}-S5`][0]}"/>`;
    }
    for (const nd of B.net.nodes) {
      const p = P[nd.id];
      if (!p) continue;
      if (nd.kind === 'fcu') s += `<circle class="node fcu ${nd.status}" cx="${p[0]}" cy="${p[1]}" r="4"/>`;
      else s += `<circle class="node ${nd.status}" cx="${p[0]}" cy="${p[1]}" r="7"/><text class="nlabel" x="${p[0] + 10}" y="${p[1] - 8}">${nd.id}</text>`;
    }
    s += '<g id="ovpk"></g>';
    svg.innerHTML = s;
    void busX;
  };

  UI.toggleNet = () => {
    UI.netOn = !UI.netOn;
    $('#d-net').classList.toggle('on', UI.netOn);
    if (UI.cell) UI.closeRoom();
    UI.drawNet();
    UI.toast(UI.netOn ? 'Network overlay on. Dots are the head end polling each device.' : 'Network overlay off.', 'green');
  };

  // Polyline points for a packet's route on a node-position map.
  const routePts = (P, path, reach, overlay) => {
    const pts = [];
    for (let i = 0; i <= reach && i < path.length; i++) {
      const p = P[path[i]];
      if (!p) continue;
      if (pts.length && overlay) {
        const q = pts[pts.length - 1];
        if (q[0] !== p[0] && q[1] !== p[1]) pts.push(path[i].startsWith('FC') && path[i - 1].startsWith('FC') ? [q[0], p[1]] : [q[0], p[1]]);
      }
      pts.push(p);
    }
    return pts;
  };
  function spawnPackets(group, P, overlay, lastKey, keep) {
    const B = UI.B;
    const pk = B.net.packets;
    const now = performance.now();
    let active = UI.packets.filter((p) => p.g === group && now - p.t0 < p.dur).length;
    for (const p of pk) {
      if (p.n <= (UI[lastKey] || 0)) continue;
      UI[lastKey] = p.n;
      if (keep && !keep(p)) continue;
      if (active > 10) continue;
      active++;
      const pts = routePts(P, p.path, p.reach, overlay);
      if (pts.length < 2) continue;
      const el = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      el.setAttribute('r', overlay ? 3.5 : 4.5);
      el.setAttribute('class', 'pkt' + (p.ok ? '' : ' bad'));
      if (!overlay) el.setAttribute('fill', p.ok ? '#e9fffb' : '#ff5a50');
      group.appendChild(el);
      UI.packets.push({ g: group, el, pts, t0: now, dur: 900 + pts.length * 120, ok: p.ok });
    }
  }
  function animPackets() {
    const now = performance.now();
    UI.packets = UI.packets.filter((p) => {
      const k = (now - p.t0) / p.dur;
      if (k >= 1 || !p.el.isConnected) { p.el.remove(); return false; }
      // Out and back for good polls; out and stop for failures.
      const f = p.ok ? (k < 0.5 ? k * 2 : 2 - k * 2) : Math.min(1, k * 1.6);
      const pts = p.pts;
      let L = 0;
      const seg = [];
      for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(d); L += d; }
      let t = f * L, i = 0;
      while (i < seg.length - 1 && t > seg[i]) { t -= seg[i]; i++; }
      const a = pts[i], b = pts[i + 1] || a, u = seg[i] ? t / seg[i] : 0;
      p.el.setAttribute('cx', a[0] + (b[0] - a[0]) * u);
      p.el.setAttribute('cy', a[1] + (b[1] - a[1]) * u);
      p.el.setAttribute('opacity', !p.ok && k > 0.6 ? 1 - (k - 0.6) / 0.4 : 1);
      return true;
    });
  }

  const pip = (c) => `<i class="pip ${c}"></i>`;
  function cellInfo(id) {
    const B = UI.B;
    const info = { v: '', pips: '', tint: '', dark: 0, lit: false, occ: false, people: 0, anim: '', lvl: null };
    const night = B.sim.daylight() < 0.25;
    const m = /^L(\d)-(n|c|s)$/.exec(id);
    if (m) {
      const F = B.floor(+m[1]);
      const comms = B.net.commsOK(F.node);
      if (m[2] === 'c') {
        info.v = f1(F.kw) + ' kW';
        info.pips = pip(B.net.node(F.node).status === 'ok' ? 'g' : B.net.node(F.node).status === 'flaky' ? 'h' : 'r') + (F.leakWet ? pip('r') : '') + (F.lightMode !== 'AUTO' ? pip('l') : '');
        info.lit = F.zones.some((z) => z.light > 0);
        info.dark = info.lit ? 0 : night ? 0.5 : 0.1;
      } else {
        const zs = F.wing(m[2]);
        const t = zs.reduce((a, z) => a + z.T, 0) / zs.length;
        const comms = zs.every((z) => B.net.commsOK(z.id));
        info.v = f1(t) + '°';
        info.tint = OS.tempColor(t, B.fcuSp);
        info.lit = zs.some((z) => z.light > 0);
        info.people = zs.reduce((s, z) => s + z.people, 0);
        info.occ = info.people > 1;
        info.dark = info.lit ? 0 : night ? 0.55 : 0.12;
        info.pips = (zs.some((z) => z.Qh > 0.5) ? pip('h') : '') + (zs.some((z) => z.Qc > 0.5) ? pip('c') : '') + (info.lit ? pip('l') : '') + (!comms ? pip('x') : '');
      }
      return info;
    }
    switch (id) {
      case 'rf-ahu': { const A = B.ahu; info.anim = A.sf > 5 && !A.pSF.faults.belt ? 'run' : ''; info.v = A.frostTrip ? 'FROST' : A.mode === 'RUN' ? f1(A.satMeas) + '°' : A.fault ? 'FAULT' : A.mode === 'OFF' ? 'OFF' : 'START'; info.pips = (A.sf > 1 ? pip('g') : '') + (A.cmd.hv > 5 ? pip('h') : '') + (A.cmd.cv > 5 ? pip('c') : '') + (A.frostTrip || A.fault ? pip('r') : ''); break; }
      case 'rf-chw': { const C = B.chw; info.anim = (C.c1.run && C.c1.load > 0 ? 'u1' : '') + (C.c2.run && C.c2.load > 0 ? ' u2' : ''); info.v = C.enable ? f1(C.T) + '°' : 'OFF'; info.pips = [C.c1, C.c2].map((c) => (c.lockout ? pip('r') : c.run ? pip('c') : pip(''))).join(''); break; }
      case 'rf-lifts': { info.anim = B.lifts.cars.some((c) => Math.abs(c.pos - c.target) > 0.02) ? 'run' : ''; const n = B.lifts.cars.filter((c) => c.state === 'IN SERVICE').length; info.v = n + '/6'; info.pips = B.lifts.cars.map((c) => pip(c.state === 'IN SERVICE' ? 'g' : 'r')).join(''); break; }
      case 'g-fire': info.v = B.fire.active ? 'FIRE ' + B.fire.zone : 'Normal'; info.pips = B.fire.active ? pip('r') : pip('g'); break;
      case 'g-head': { const n = B.sim.alarms.count(); info.v = n ? n + ' alarm' + (n > 1 ? 's' : '') : 'OK'; info.pips = n ? pip('r') : pip('g'); info.lit = true; break; }
      case 'b2-lv': info.v = !B.lv.mains ? (B.lv.gen === 'RUNNING' ? 'ON GEN' : 'NO POWER') : f0(B.lv.kw) + ' kW'; info.pips = pip(B.lv.mains ? 'g' : 'r') + (B.lv.gen === 'RUNNING' ? pip('l') : ''); break;
      case 'b2-water': info.lvl = B.water.level / 100; info.v = f0(B.water.level) + '%'; info.pips = pip(B.water.boosterOK ? 'g' : 'r') + (B.floors.some((f) => f.leakWet) ? pip('r') : ''); break;
      case 'b2-bins': { const Bn = B.bins; info.pips = Bn.fan.proven ? pip('g') : Bn.failed ? pip('r') : pip(''); break; }
      case 'b1-cycle': { const D = B.dry; info.v = f0(D.T) + '°'; info.pips = D.kw > 0 ? pip('h') : pip(''); break; }
      case 'b1-change': { const C = B.chg; info.v = f0(C.rh) + '%'; info.pips = C.th.map((c) => (c.healthy ? pip('h') : C.thOn ? pip('r') : pip(''))).join('') + (C.frozen ? pip('r') : ''); break; }
      case 'b1-comms': { const C = B.comms; info.v = f1(C.T) + '°'; info.pips = [C.a, C.b].map((u, i) => (u.run ? pip('c') : C.fail[i] ? pip('r') : pip(''))).join('') + (C.T > 27 ? pip('r') : ''); break; }
      case 'b3-dhw': { const D = B.dhw; info.v = f0(D.Tt) + '°'; info.pips = (D.call ? pip('h') : pip('')) + (D.qsec > 0.01 ? pip('g') : pip('r')) + (D.past.active ? pip('h') : ''); break; }
      case 'b3-energy': { const L = B.lthw; info.anim = (L.b1.run && L.b1.fire > 0 ? 'f1' : '') + (L.b2.run && L.b2.fire > 0 ? ' f2' : ''); info.v = f0(L.T) + '°'; info.pips = [L.b1, L.b2].map((b) => (b.lockout ? pip('r') : b.run && b.fire > 0 ? pip('h') : pip(''))).join('') + (L.p2a.run || L.p2b.run ? pip('g') : pip('')); break; }
      case 'b3-sump': info.lvl = B.sump.level / 100; info.v = f0(B.sump.level) + '%'; info.pips = [B.sump.pa, B.sump.pb].map((p) => (p.trip ? pip('r') : p.run ? pip('g') : pip(''))).join(''); break;
    }
    return info;
  }

  UI.updateOverview = (force) => {
    const B = UI.B;
    if (!UI.cellEls) return;
    for (const id in UI.cellEls) {
      const c = UI.cellEls[id];
      const lay = c.el.classList.contains('locked');
      if (lay) continue;
      const info = cellInfo(id);
      if (force || c.last.v !== info.v) { c.v.textContent = info.v; c.last.v = info.v; }
      if (force || c.last.p !== info.pips) { c.pips.innerHTML = info.pips; c.last.p = info.pips; }
      c.el.style.setProperty('--tint', info.tint || 'transparent');
      c.el.style.setProperty('--dark', info.dark);
      c.el.classList.toggle('lit', info.lit);
      if (c.last.a !== info.anim) {
        ['run', 'u1', 'u2', 'f1', 'f2'].forEach((k) => c.el.classList.toggle('a-' + k, info.anim.split(' ').includes(k)));
        c.last.a = info.anim;
      }
      if (info.lvl != null) c.el.style.setProperty('--lvl', OS.clamp(info.lvl, 0.02, 1));
      c.el.classList.toggle('occ', info.occ);
      if (c.ppl.length) {
        const n = Math.round(info.people / 4);
        c.ppl.forEach((p, i) => p.classList.toggle('on', i < n));
      }
      const w = B.sim.alarms.worstAt([id]);
      c.el.classList.toggle('alarm', w === 1 || w === 2);
      c.el.classList.toggle('warn', w === 3);
      const tk = B.sim.tickets.atLoc([id]).length;
      c.badge.hidden = !tk;
      if (tk) c.badge.textContent = tk;
    }
    UI.updateSky();
  };

  UI.updateSky = () => {
    const B = UI.B, s = B.sim, S = s.S;
    const h = s.hour;
    const day = s.daylight();
    const sky = $('#sky');
    const dawn = Math.max(0, 1 - Math.abs(h - S.rise) / 1.2), dusk = Math.max(0, 1 - Math.abs(h - S.set) / 1.2);
    const glow = Math.max(dawn, dusk);
    const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
    let top = mix([3, 6, 12], [28, 68, 110], day), bot = mix([10, 18, 32], [86, 130, 170], day);
    bot = mix(bot, [190, 110, 70], glow * 0.7);
    top = mix(top, [60, 45, 80], glow * 0.5);
    sky.style.setProperty('--sky1', `rgb(${top})`);
    sky.style.setProperty('--sky2', `rgb(${bot})`);
    const sun = $('#sun');
    const W = sky.clientWidth, H = sky.clientHeight;
    if (h > S.rise - 0.3 && h < S.set + 0.3) {
      const k = (h - S.rise) / (S.set - S.rise);
      sun.className = '';
      sun.style.left = W * (0.06 + 0.6 * k) + 'px';
      sun.style.top = H * (0.85 - 0.62 * Math.sin(Math.PI * OS.clamp(k, 0, 1))) + 'px';
    } else {
      const k = ((h - S.set + 24) % 24) / (24 - (S.set - S.rise));
      sun.className = 'moon';
      sun.style.left = W * (0.06 + 0.6 * k) + 'px';
      sun.style.top = H * (0.7 - 0.45 * Math.sin(Math.PI * OS.clamp(k, 0, 1))) + 'px';
    }
    $('#weather').innerHTML = `<b>${f1(B.oat)} °C</b>${OS.DAYS_LONG[s.day]} · ${S.name}`;
  };

  /* ---------- HUD ---------- */
  UI.updateHud = () => {
    const B = UI.B, s = B.sim;
    $('#h-day').textContent = s.dayName;
    $('#h-time').textContent = s.clock;
    $('#h-oat').textContent = f1(B.oat) + '°C';
    $('#h-kw').textContent = f0(B.lv.mains ? B.lv.kw : B.lv.genKw) + ' kW';
    const c = B.comfort;
    $('#h-comfort').textContent = c == null ? '--' : f0(c) + '%';
    const na = s.alarms.unacked();
    $('#b-alarms').hidden = !na;
    $('#b-alarms').textContent = na;
    const nt = s.tickets.open.length;
    $('#b-tickets').hidden = !nt;
    $('#b-tickets').textContent = nt;
    const sc = B.scenario;
    if (sc && sc.goals.length) {
      const left = sc.goals.filter((g, i) => !g.final && !B.st.goals[i]).length;
      $('#b-goals').hidden = !left;
      $('#b-goals').textContent = left;
    } else $('#b-goals').hidden = true;
  };

  /* ---------- Frame loop hook ---------- */
  UI.frame = (dt) => {
    const B = UI.B;
    if (!B) return;
    UI.uiAcc += dt;
    UI.slowAcc += dt;
    // The bench runs in real time, and only while its room is open.
    if (B.bench && UI.cell && UI.view && UI.view.key === 'bench') { B.bench.step(Math.min(dt, 0.25)); if (B.wiring) B.wiring.step(Math.min(dt, 0.25) * 4); }
    // Lift cars move every frame for smoothness.
    if (UI.cars && UI.cars.length && UI.liftRows && !UI.cell) {
      for (let i = 0; i < 2; i++) {
        const c = B.lifts.cars[i];
        const p = c.pos, lo = Math.floor(p), hi = Math.min(11, lo + 1), fr = p - lo;
        const y = UI.liftRows[lo] + (UI.liftRows[hi] - UI.liftRows[lo]) * fr;
        UI.cars[i].style.top = y + 'px';
        UI.cars[i].className = 'car' + (c.state === 'FIRE RECALL' ? ' fire' : c.state !== 'IN SERVICE' ? ' off' : '');
      }
    }
    if (UI.netOn && !UI.cell) { const g = $('#ovpk'); if (g) spawnPackets(g, UI.netPos, true, 'lastPkt', (p) => p.bb || p.n % 9 === 0); }
    if (UI.cell && UI.view && UI.view.key === 'head' && UI.headTab === 'net') {
      const g = $('#pkts');
      if (g) spawnPackets(g, headPos(), false, 'lastHeadPkt', (p) => p.bb);
    }
    if (UI.cell && UI.view && UI.view.key === 'wing') {
      const g = $('#wpk'), tk = UI.view.trunk;
      if (g) spawnPackets(g, UI.view.netPos, false, 'lastWingPkt', (p) => !p.bb && tk.includes(p.to));
    }
    animPackets();
    if (UI.uiAcc < 0.1) return;
    UI.uiAcc = 0;
    UI.updateHud();
    if (OS.Scene && OS.Scene.open) OS.Scene.frame();
    else if (UI.cell) UI.updateRoom(); else UI.updateOverview();
    if (!$('#sheet').hidden) UI.updateSheet();
    if (OS.Laptop) OS.Laptop.frame(0.1);
    if (OS.Hands) OS.Hands.frame();
    if (UI.slowAcc > 1) {
      UI.slowAcc = 0;
      if (UI.netOn && !UI.cell) refreshNetNodes();
      if (!$('#modal').hidden && UI.modalLive) UI.modalLive();
    }
  };
  function refreshNetNodes() {
    const svg = $('#netlayer');
    if (!svg) return;
    const nodes = $$('circle.node', svg);
    UI.B.net.nodes.forEach((nd, i) => { if (nodes[i]) nodes[i].setAttribute('class', 'node ' + (nd.kind === 'fcu' ? 'fcu ' : '') + nd.status); });
  }
  function headPos() {
    const pos = { HEAD: [80, 430], 'SW-01': [200, 430], 'OS-01': [330, 560], 'OS-02': [330, 500], 'OS-03': [330, 60], 'OS-04': [330, 370], 'RTR-01': [430, 470] };
    for (let n = 1; n <= 8; n++) pos['FC-' + n] = [560, 440 - n * 46];
    return pos;
  }

  /* ---------- Rooms ---------- */
  UI.openCell = (id, animate) => {
    if (OS.Scene && OS.Scene.open) OS.Scene.close(true);
    const cell = OS.LAYOUT.flatMap((r) => r.cells.map((c) => ({ ...c, row: r }))).find((c) => c.id === id);
    if (!cell) return;
    if (cell.locked) { UI.lockedModal(cell); return; }
    const onsite = OS.Rooms && OS.Rooms.has(id) && OS.Scene && !UI.screenNext;
    UI.screenOf = UI.screenNext ? id : null;
    UI.screenNext = false;
    const go = onsite ? () => { UI.cell = null; UI.view = null; OS.Scene.openPlace(id); setHash(id); } : () => {
      UI.cell = cell;
      UI.renderView();
      $('#overview').hidden = true;
      const room = $('#room');
      room.hidden = false;
      room.classList.add('enter');
      requestAnimationFrame(() => requestAnimationFrame(() => room.classList.remove('enter')));
      if (!UI.view.html || UI.view.site) fit();
      UI.B.visited.add(UI.view.key);
      if (UI.view.sub) UI.B.visited.add(UI.view.sub);
      setHash(id);
    };
    const reduce = G.matchMedia && G.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ce = UI.cellEls && UI.cellEls[id];
    if (animate && ce && !reduce) {
      const inner = $('#ov-inner');
      const ir = inner.getBoundingClientRect(), r = ce.el.getBoundingClientRect();
      inner.style.transformOrigin = `${r.left - ir.left + r.width / 2}px ${r.top - ir.top + r.height / 2}px`;
      ce.el.classList.add('here');
      inner.style.transform = 'scale(2.6)';
      inner.classList.add('zoomed');
      setTimeout(() => { go(); inner.style.transform = ''; inner.classList.remove('zoomed'); ce.el.classList.remove('here'); }, 420);
    } else go();
  };

  // The head end's screen or the training bench, in front of you: stand up and you are back in the room.
  UI.openScreen = (id) => { UI.screenNext = true; UI.openCell(id, false); $('#room').classList.add('screen'); };
  UI.closeRoom = () => {
    if (!UI.cell) return;
    const id = UI.cell.id;
    if (UI.screenOf && OS.Scene) { const sid = UI.screenOf; UI.screenOf = null; UI.cell = null; UI.view = null; $('#room').hidden = true; $('#room').classList.remove('screen'); OS.Scene.openPlace(sid, { quiet: true }); return; }
    UI.cell = null;
    UI.view = null;
    UI.closeSheet();
    $('#room').hidden = true;
    const ov = $('#overview');
    ov.hidden = false;
    const inner = $('#ov-inner');
    const ce = UI.cellEls && UI.cellEls[id];
    const reduce = G.matchMedia && G.matchMedia('(prefers-reduced-motion: reduce)').matches;
    UI.updateOverview(true);
    if (ce && !reduce) {
      const ir = inner.getBoundingClientRect(), r = ce.el.getBoundingClientRect();
      inner.style.transition = 'none';
      inner.style.transformOrigin = `${r.left - ir.left + r.width / 2}px ${r.top - ir.top + r.height / 2}px`;
      inner.style.transform = 'scale(2.6)';
      inner.classList.add('zoomed');
      void inner.offsetWidth;
      inner.style.transition = '';
      inner.style.transform = '';
      inner.classList.remove('zoomed');
    }
    setHash('overview');
    UI.layoutOverlay();
  };

  UI.renderView = () => {
    UI.liveCache = {};
    const B = UI.B, c = UI.cell;
    const v = OS.VIEWS[c.view](B, UI, c);
    v.focus = c.focus;
    UI.view = v;
    $('#r-title').textContent = v.title;
    $('#r-level').textContent = v.level;
    const wrap = $('#schem-wrap'), sc = $('#schem');
    const onsite = OS.Site && OS.Site.has(c.view);
    wrap.classList.toggle('htmlmode', !!v.html && !onsite);
    $('#room').classList.toggle('htmlview', !!v.html && !onsite);
    if (v.html && !onsite) {
      sc.style.transform = '';
      sc.innerHTML = v.render();
      UI.binder = v.G ? makeBinder(sc, B, v.G) : () => {};
      UI.binder();
      UI.htmlLive = v.live;
    } else {
      // On site: the room as you see it standing in it. Its BMS graphic is on the laptop's head end.
      const portrait = (G.innerWidth || 1200) < 720;
      const site = OS.Site && OS.Site.has(c.view) ? OS.Site.render(B, c, portrait) : null;
      v.site = !!site;
      sc.innerHTML = site ? site.svg : v.svg;
      UI.Z.W = site ? site.w : v.w;
      UI.Z.H = site ? site.h : v.h;
      UI.binder = makeBinder(sc, B, site ? site.G : v.G);
      UI.binder();
      UI.htmlLive = null;
      UI.sitePortrait = portrait;
      // On a phone the room is a page you scroll, full width, with what you notice underneath.
      const page = !!site && portrait;
      wrap.classList.toggle('htmlmode', page);
      $('#room').classList.toggle('htmlview', page);
    }
    $('#room').classList.toggle('onsite', !!v.site);
    if (v.site) UI.sideTab = 'status';
    // Tools in the header: quick links.
    if (c.floor) {
      const n = c.floor, k = c.focus;
      const lab = { n: 'North', c: 'Core', s: 'South' };
      $('#r-tools').innerHTML = `<div class="fnav" role="group" aria-label="Floor">${n < 8 ? `<button data-act="go:L${n + 1}-${k}" aria-label="Level ${n + 1}">▲<span>L${n + 1}</span></button>` : ''}${['n', 'c', 's'].map((x) => `<button data-act="go:L${n}-${x}" class="${x === k ? 'on' : ''}">${lab[x]}</button>`).join('')}${n > 1 ? `<button data-act="go:L${n - 1}-${k}" aria-label="Level ${n - 1}">▼<span>L${n - 1}</span></button>` : ''}</div>`;
    } else {
      // The panels in this room, one tap away.
      const here = B.io ? B.net.nodes.filter((nd) => (nd.kind === 'os' || nd.kind === 'fc') && nd.loc === c.id && B.io.ctl[nd.id]) : [];
      $('#r-tools').innerHTML = here.map((nd) => `<button class="btn small pnlbtn" data-act="panel:${nd.id}">${PANEL_ICO}<span>${nd.id}</span></button>`).join('');
    }
    UI.renderSide();
  };

  UI.updateRoom = () => {
    if (!UI.view) return;
    UI.binder();
    if (UI.htmlLive) {
      const parts = UI.htmlLive(), cache = UI.liveCache || (UI.liveCache = {});
      for (const sel in parts) { const el = $(sel); if (el && (cache[sel] !== parts[sel] || !el.firstChild)) { el.innerHTML = parts[sel]; cache[sel] = parts[sel]; } }
    }
    if (UI.view.afterLive) UI.view.afterLive();
    if (UI.view.site) {
      const el = $('#side-notes');
      if (el && UI.slowAcc < 0.11) { const h = noticeHtml(); if (el.innerHTML !== h) el.innerHTML = h; }
      const ce = $('#side-ce');
      if (ce && UI.slowAcc < 0.11 && UI.view.live) { const h = UI.view.live()['#ce-live'] || ''; if (ce.innerHTML !== h) ce.innerHTML = h; }
    }
    else if (UI.sideTab === 'status') { const el = $('#side-status'); if (el) el.innerHTML = UI.view.side(); }
    else if (UI.sideTab === 'points') updatePoints($('#side-body'));
    else if (UI.sideTab === 'trend' && UI.slowAcc < 0.11) drawTrends();
  };

  UI.renderSide = () => {
    $$('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === UI.sideTab));
    const body = $('#side-body');
    const v = UI.view;
    if (!v) return;
    const sideKey = (UI.cell && UI.cell.id) + '|' + UI.sideTab, sideTop = UI.sideFor === sideKey ? body.scrollTop : 0;
    UI.sideFor = sideKey;
    requestAnimationFrame(() => { if (sideTop && UI.sideFor === sideKey) body.scrollTop = sideTop; });
    if (v.site) {
      const about = (v.side().match(/<p class="note">[\s\S]*?<\/p>/g) || []).join('');
      body.innerHTML = `<h3 class="sec">What you notice</h3><ul class="notice" id="side-notes">${noticeHtml()}</ul>${roomTickets()}${ctlHere()}` +
        `<h3 class="sec">On your laptop</h3><div class="lapcards"><button class="lapcard" data-act="headend:gfx">${LAP_ICO}<span><b>BMS graphic</b><small>this room as the head end draws it, live</small></span></button><button class="lapcard" data-act="headend:points">${LAP_ICO}<span><b>Points</b><small>every piece of kit here, with overrides</small></span></button><button class="lapcard" data-act="headend:trends">${LAP_ICO}<span><b>Trends</b><small>the last hours, logged by the BMS</small></span></button></div>` +
        (UI.cell.view === 'fire' && v.live ? `<h3 class="sec">Cause and effect — your test sheet</h3><div id="side-ce">${v.live()['#ce-live'] || ''}</div>` : '') +
        (about ? `<h3 class="sec">About this room</h3>${about}` : '');
    } else if (UI.sideTab === 'status') {
      body.innerHTML = `<div id="side-status">${v.side()}</div>${ctlHere()}${roomTickets()}`;
    } else if (UI.sideTab === 'points') {
      body.innerHTML = pointsHtml(v.equips(), true);
      updatePoints(body);
    } else {
      const groups = v.trends || [];
      body.innerHTML = groups.length
        ? `<div class="spans">${[[3600, '1 h'], [6 * 3600, '6 h'], [24 * 3600, '24 h']].map(([s, l]) => `<button class="btn small ${UI.span === s ? 'primary' : ''}" data-act="span:${s}">${l}</button>`).join('')}</div>` + groups.map((g, i) => `<canvas class="chart" id="ch${i}"></canvas>`).join('')
        : '<p class="note">No trends logged for this room.</p>';
      requestAnimationFrame(drawTrends);
    }
  };
  // What you would notice standing in the room: sights, sounds and how it feels, not what the BMS says.
  function noticeHtml() {
    const n = OS.Site ? OS.Site.notes(UI.B, UI.cell) : [];
    return n.length ? n.map((x) => `<li>${esc(x)}</li>`).join('') : '<li class="quiet">Nothing out of the ordinary.</li>';
  }
  const LAP_ICO = '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2 19h20"/></svg>';
  // Controllers whose panel is in this room: plug a laptop in.
  function ctlHere() {
    const B = UI.B, c = UI.cell;
    if (!B.io || !c) return '';
    const here = B.net.nodes.filter((n) => (n.kind === 'os' || n.kind === 'fc') && n.loc === c.id && B.io.ctl[n.id]);
    if (!here.length) return '';
    return `<h3 class="sec">Panels in this room</h3><div class="pnlcards">${here.map((n) => `<button class="pnlcard" data-act="panel:${n.id}">${PANEL_ICO}<span><b>${n.id}</b><small>${n.kind === 'fc' ? 'Floor control panel' : 'BMS outstation panel'}</small></span></button>`).join('')}</div>`;
  }
  function roomTickets() {
    const B = UI.B, c = UI.cell;
    const locs = c.view === 'floor' ? ['L' + c.floor + '-n', 'L' + c.floor + '-c', 'L' + c.floor + '-s'] : [c.id];
    const al = B.sim.alarms.at(locs), tk = B.sim.tickets.atLoc(locs);
    if (!al.length && !tk.length) return '';
    return `<h3 class="sec">Here now</h3>${al.map((a) => `<div class="chip ${a.pri < 3 ? 'bad' : 'warn'}">${esc(a.text)}</div>`).join(' ')}${tk.map((t) => `<p class="hint"><b>${esc(t.title)}</b><br>${esc(t.text)}</p>`).join('')}`;
  }
  function drawTrends() {
    const v = UI.view;
    if (!v || UI.sideTab !== 'trend') return;
    (v.trends || []).forEach((g, i) => { const c = $('#ch' + i); if (c) OS.drawChart(c, UI.B, g, UI.span); });
  }

  /* ---------- Points ---------- */
  const fmtPt = (p) => {
    let v;
    try { v = p.get(); } catch (e) { v = undefined; }
    if (typeof v === 'boolean') return v ? 'ON' : 'OFF';
    if (typeof v === 'number') return isFinite(v) ? (Math.abs(v) >= 100 ? f0(v) : f1(v)) + (p.units ? ' ' + p.units : '') : '--';
    return v == null ? '--' : String(v);
  };
  const ovrTarget = (eq, p) => ({ o: p.owner || eq, tag: p.otag || p.tag });
  const isOvr = (eq, p) => { const t = ovrTarget(eq, p); const x = t.o.ovr[t.tag]; return x !== undefined && x !== null; };
  function pointsHtml(ids, grouped) {
    const B = UI.B;
    let h = '<table class="pts"><thead><tr><th>Point</th><th style="text-align:right">Value</th></tr></thead><tbody>';
    ids.forEach((id) => {
      const eq = B.eq[id];
      if (!eq) return;
      const pts = eq.points();
      if (!pts.length) return;
      if (grouped) h += `<tr><td colspan="2"><div class="grp"><span>${esc(eq.name)}</span><button data-act="eq:${id}">Open</button></div></td></tr>`;
      pts.forEach((p, k) => {
        const key = id + '|' + p.tag;
        const open = UI.ovrOpen === key;
        h += `<tr data-pt="${key}" class="${isOvr(eq, p) ? 'ovr' : ''}"><td><span class="ty">${p.kind}</span><span class="tag">${esc(p.tag)}</span><br><span class="legend-note">${esc(p.desc)}</span></td>
          <td class="val"><span class="pv">--</span>${/^(AI|AO|DI|DO)$/.test(p.kind) ? `<button class="ovrbtn meterbtn" data-meter="${key}" aria-label="Put the meter on ${esc(p.tag)}">⎓</button>` : ''}${p.ovr ? `<button class="ovrbtn ${isOvr(eq, p) ? 'on' : ''}" data-ovr="${key}">OVR</button>` : ''}<span class="wire pw"></span></td></tr>`;
        if (open && p.ovr) h += `<tr class="ovrrow"><td colspan="2">${ovrCtl(eq, p, key)}</td></tr>`;
        void k;
      });
    });
    return h + '</tbody></table><p class="legend-note">The grey line is what you would measure on the terminals: tap ⎓ to put the multimeter on them. OVR forces a value from the BMS — remember to release it.</p>';
  }
  function ovrCtl(eq, p, key) {
    const t = ovrTarget(eq, p);
    const cur = t.o.ovr[t.tag];
    const val = cur != null ? cur : p.get();
    const stale = eq.node && !UI.B.net.commsOK(eq.node);
    if (stale) return '<div class="ctl legend-note">No comms with this controller — the BMS cannot write to it.</div>';
    if (p.ovr === 'bool') return `<div class="ctl"><button class="btn small" data-ovrset="${key}|1">ON</button><button class="btn small" data-ovrset="${key}|0">OFF</button><button class="btn small warn" data-ovrrel="${key}">Release</button></div>`;
    if (p.ovr === 'fan') return `<div class="ctl">${['Off', 'Low', 'Med', 'High'].map((l, i) => `<button class="btn small" data-ovrset="${key}|${i}">${l}</button>`).join('')}<button class="btn small warn" data-ovrrel="${key}">Release</button></div>`;
    const min = p.ovr === 'pct' ? 0 : p.min, max = p.ovr === 'pct' ? 100 : p.max;
    const v = typeof val === 'number' && isFinite(val) ? val : min;
    return `<div class="ctl"><input type="range" min="${min}" max="${max}" step="${p.ovr === 'pct' ? 1 : 0.5}" value="${v}" data-ovrrange="${key}" aria-label="Override value"><b data-ovrval="${key}">${f1(v)}</b><button class="btn small warn" data-ovrrel="${key}">Release</button></div>`;
  }
  function updatePoints(root) {
    if (!root) return;
    const B = UI.B;
    $$('tr[data-pt]', root).forEach((tr) => {
      const [id, tag] = tr.dataset.pt.split('|');
      const eq = B.eq[id];
      const p = eq && eq.points().find((x) => x.tag === tag);
      if (!p) return;
      const stale = eq.node && !B.net.commsOK(eq.node);
      $('.pv', tr).textContent = stale ? '??' : fmtPt(p);
      let w = '';
      const term = B.io && B.io.at(id + '|' + tag);
      try { w = term && term.io === 'UI' && term.sig === 'ntc' ? B.io.ohmsText(term) : p.wire(); } catch (e) { w = ''; }
      $('.pw', tr).textContent = stale ? 'no comms — value is stale' : w;
      tr.classList.toggle('stale', !!stale);
      tr.classList.toggle('ovr', isOvr(eq, p));
    });
  }
  function findPt(key) {
    const [id, tag] = key.split('|');
    const eq = UI.B.eq[id];
    const p = eq && eq.points().find((x) => x.tag === tag);
    return { eq, p };
  }
  function onOvrInput(e) {
    const k = e.target.dataset.ovrrange;
    if (!k) return;
    const { eq, p } = findPt(k);
    if (!p) return;
    const t = ovrTarget(eq, p);
    t.o.ovr[t.tag] = +e.target.value;
    const b = e.target.parentElement.querySelector('[data-ovrval]');
    if (b) b.textContent = f1(+e.target.value);
  }
  function handleOvr(t) {
    if (t.dataset.ovr) {
      UI.ovrOpen = UI.ovrOpen === t.dataset.ovr ? null : t.dataset.ovr;
      return true;
    }
    if (t.dataset.ovrset) {
      const parts = t.dataset.ovrset.split('|');
      const key = parts[0] + '|' + parts[1];
      const { eq, p } = findPt(key);
      const tt = ovrTarget(eq, p);
      tt.o.ovr[tt.tag] = p.ovr === 'bool' ? parts[2] === '1' : +parts[2];
      UI.toast(`${p.tag} overridden. It stays like this until you release it.`, 'amber');
      return true;
    }
    if (t.dataset.ovrrel) {
      const { eq, p } = findPt(t.dataset.ovrrel);
      const tt = ovrTarget(eq, p);
      delete tt.o.ovr[tt.tag];
      UI.ovrOpen = null;
      UI.toast(`${p.tag} released back to automatic.`, 'green');
      return true;
    }
    return false;
  }

  /* ---------- Clicks ---------- */
  function onStageClick(e) {
    if (UI.dragged) { UI.dragged = false; return; }
    const t = e.target.closest('[data-act],[data-eq],[data-ovr],[data-ovrset],[data-ovrrel],[data-meter]');
    if (!t) return;
    if (t.dataset.meter) return UI.openMeter(t.dataset.meter);
    if (handleOvr(t)) { UI.renderSide(); return; }
    if (t.dataset.eq) { UI.openEq(t.dataset.eq); return; }
    doAct(t.dataset.act, t);
  }
  function doAct(a, t) {
    const B = UI.B;
    if (!a) return;
    let msg = '';
    if (a.startsWith('panel:') && OS.Scene) { const [id, key] = a.slice(6).split('|'); UI.closeModal(); return OS.Scene.openPanel(id, { focus: key || null }); }
    if (a.startsWith('callpoint:')) {
      const zone = a.slice(10), now = Date.now();
      if (B.fire.active) { UI.toast(`The fire alarm is already in alarm (zone ${B.fire.zone}).`); return; }
      if (UI.cpArmed !== zone || now - (UI.cpT || 0) > 5000) { UI.cpArmed = zone; UI.cpT = now; UI.toast(`Call point, zone ${zone}: cover lifted. Tap it again to test it with the key.`, 'amber'); return; }
      UI.cpArmed = null;
      const m = B.fire.trigger(zone);
      if (B.trail) B.trail.act(`Operated the fire alarm call point in zone ${zone} with the test key`, { loc: UI.cell && UI.cell.id });
      UI.toast(m || `Fire alarm: zone ${zone}.`, 'red');
      UI.renderSide();
      return;
    }
    if (a.startsWith('headend:') && OS.Laptop) { OS.Laptop.head(a.slice(8), UI.cell && UI.cell.id); return; }
    if (a.startsWith('laptop:') && OS.Laptop) { UI.closeModal(); OS.Laptop.pick = a.slice(7); OS.Laptop.open('io'); return; }
    if (/^(ctl|ctlL|io[a-z]+):/.test(a) && UI.ioAct && UI.ioAct(a)) return;
    if (a.startsWith('eq:')) return UI.openEq(a.slice(3));
    if (a.startsWith('go:')) { UI.closeModal(); return UI.goLoc(a.slice(3)); }
    if (a.startsWith('span:')) { UI.span = +a.slice(5); return UI.renderSide(); }
    if (a.startsWith('htab:')) { UI.headTab = a.slice(5); if (UI.headTab === 'net') B.visited.add('net'); UI.renderView(); return; }
    if (a.startsWith('sch:')) {
      const [, k, which, d] = a.split(':');
      const s = B.sched[k];
      s[which] = OS.clamp(s[which] + +d, 0, 24);
      if (s.on >= s.off) s[which === 'on' ? 'on' : 'off'] = which === 'on' ? s.off - 0.5 : s.on + 0.5;
      return UI.renderView();
    }
    if (a.startsWith('bench:')) return benchAct(B.bench, a.split(':'));
    if (a.startsWith('rel:')) {
      const [id, tag] = a.slice(4).split('|');
      if (B.eq[id]) delete B.eq[id].ovr[tag];
      UI.toast(`${tag} on ${id} released to automatic.`, 'green');
      return UI.renderView();
    }
    if (a.startsWith('fsp:')) { B.fcuSp = OS.clamp(B.fcuSp + +a.slice(4), 16, 26); return UI.renderView(); }
    if (a.startsWith('eff:')) { const k = a.slice(4); B.eff[k] = !B.eff[k]; return UI.renderView(); }
    if (a.startsWith('setb:')) { B.eff.setback = OS.clamp(B.eff.setback + +a.slice(5), 8, 22); return UI.renderView(); }
    if (a.startsWith('setu:')) { B.eff.setup = OS.clamp(B.eff.setup + +a.slice(5), 22, 34); return UI.renderView(); }
    if (a.startsWith('btab:')) { UI.benchTab = a.slice(5); UI.wSel = null; UI.wProbe = null; if (UI.benchTab === 'wire') B.visited.add('wiring'); return UI.renderView(); }
    if (a.startsWith('wmode:')) { UI.wMeter = a.slice(6) === 'meter'; UI.wSel = null; UI.wProbe = null; return UI.renderView(); }
    if (a.startsWith('wt:') && UI.wMeter) {
      const id = a.slice(3);
      if (!UI.wProbe) UI.wProbe = id;
      else { UI.wLast = [UI.wProbe, id]; UI.wProbe = null; if (B.st) B.st['wmeter:' + UI.wLast.join('|')] = true; }
      return UI.renderView();
    }
    if (a.startsWith('wt:')) {
      const id = a.slice(3), W = B.wiring;
      if (!UI.wSel) UI.wSel = id;
      else if (UI.wSel === id) UI.wSel = null;
      else { if (W.connect(UI.wSel, id)) UI.toast(`Wired ${UI.wSel} to ${id}.`, 'green'); UI.wSel = null; }
      return UI.renderView();
    }
    if (a.startsWith('ww:')) { const W = B.wiring, w = W.wires[+a.slice(3)]; if (w) { W.remove(+a.slice(3)); UI.toast(`Took off the wire from ${w[0]} to ${w[1]}.`, 'amber'); } return UI.renderView(); }
    if (a.startsWith('wcfg:')) { const [, u, t] = a.split(':'); B.wiring.cfg[u] = Object.assign({}, B.wiring.cfg[u], { type: t }); return UI.renderView(); }
    if (a.startsWith('wsc:')) { const [, u, lo, hi] = a.split(':'); Object.assign(B.wiring.cfg[u], { lo: +lo, hi: +hi }); return UI.renderView(); }
    if (a.startsWith('wao:')) { B.wiring.ao = +a.slice(4); return UI.renderView(); }
    if (a.startsWith('wdo:')) { B.wiring.do1 = a.slice(4) === '1'; return UI.renderView(); }
    if (a === 'wreset') { B.wiring.reset(); UI.wSel = null; UI.toast('Bench cleared: all wires off.', 'amber'); return UI.renderView(); }
    if (a.startsWith('crsp:')) { B.comms.sp = OS.clamp(B.comms.sp + +a.slice(5), 18, 27); return UI.renderView(); }
    if (a.startsWith('kwl:')) { B.eff.kwLimit = OS.clamp(B.eff.kwLimit + +a.slice(4), 150, 400); return UI.renderView(); }
    if (a.startsWith('chlt:')) { B.eff.chLockT = OS.clamp(B.eff.chLockT + 2 * +a.slice(5), 6, 18); return UI.renderView(); }
    if (a.startsWith('day:')) { const [, k, i] = a.split(':'); const d = B.sched[k].days; d[+i] = d[+i] ? 0 : 1; return UI.renderView(); }
    if (a.startsWith('hol:')) { const d = +a.slice(4); if (B.holidays.has(d)) B.holidays.delete(d); else B.holidays.add(d); return UI.renderView(); }
    if (a.startsWith('fsch:')) {
      const [, n, which, d] = a.split(':');
      const F = B.floor(+n);
      if (which === 'reset') F.sched = null;
      else {
        const t = F.sched || (F.sched = { on: B.sched.fcu.on, off: B.sched.fcu.off });
        t[which] = OS.clamp(t[which] + +d, 0, 24);
        if (t.on >= t.off) t[which] = which === 'on' ? t.off - 0.5 : t.on + 0.5;
        if (t.on === B.sched.fcu.on && t.off === B.sched.fcu.off && !t.days) F.sched = null;
      }
      return UI.renderView();
    }
    if (a.startsWith('hand:')) { const [id, key] = a.slice(5).split('|'); B.putBack(id, key); UI.toast('Put back as it was.', 'green'); return UI.renderView(); }
    if (a === 'handall') { B.handList().forEach((h) => B.putBack(h.id, h.key)); UI.toast('Everything you changed by hand is back as it was.', 'green'); return UI.renderView(); }
    switch (a) {
      case 'opt': B.sched.opt = !B.sched.opt; return UI.renderView();
      case 'iso': B.autoIsolate = !B.autoIsolate; return UI.renderView();
      case 'ackall': B.sim.alarms.ackAll(); return UI.renderView();
      case 'ahu-frost': msg = B.ahu.resetFrost(); break;
      case 'ahu-fault': msg = B.ahu.resetFault(); break;
      case 'fire-silence': msg = B.fire.silence(); break;
      case 'fire-reset': msg = B.fire.reset(); break;
      case 'fire-test': { const z = $('#fire-zone'); msg = B.fire.trigger(z ? z.value : 'L2'); break; }
      case 'dhw-past': msg = B.dhw.startPast(); break;
      case 'kit-reset': msg = B.kit.pressReset(); break;
    }
    if (msg) UI.toast(msg);
    if (UI.view && UI.view.html && !UI.view.site) UI.renderView(); else UI.renderSide();
    void t;
  }
  function benchAct(b, parts) {
    const [, k, v] = parts;
    const clamp = OS.clamp;
    switch (k) {
      case 'mode':
        if (v === 'AUTO' && b.mode !== 'AUTO') { b.i = b.man; b.out = b.man; b.lastE = 0; }
        if (v === 'MAN' && b.mode === 'AUTO') b.man = Math.round(b.out);
        b.mode = v;
        return UI.renderView();
      case 'fan': b.fanCmd = !b.fanCmd; break;
      case 'sp': b.sp = clamp(b.sp + +v, 16, 40); break;
      case 'tune': Object.assign(b, { slow: { kp: 3, ti: 90, td: 0 }, good: { kp: 8, ti: 25, td: 0 }, fast: { kp: 30, ti: 8, td: 0 } }[v]); UI.toast({ slow: 'Sluggish: low gain, long integral time. It gets there… eventually.', good: 'Good: settles with a little overshoot.', fast: 'Too aggressive: watch it hunt.' }[v], 'green'); break;
      case 'kp': b.kp = clamp(b.kp + +v, 1, 60); break;
      case 'ti': b.ti = clamp(b.ti + +v, 5, 300); break;
      case 'td': b.td = clamp(b.td + +v, 0, 20); break;
      case 'speed': b.speed = +v; break;
      case 'mm': b.meterMode = v; break;
      case 'pt': b.meterPt = v; break;
      case 'gun': b.gun = +v > 0 ? 15 : -15; break;
      case 'f': b.faults[v] = !b.faults[v]; break;
      case 'mys': b.startMystery(); return UI.renderView();
      case 'endmys': case 'reset': b.reset(); return UI.renderView();
      case 'ans': {
        const ok = b.answer(v);
        UI.toast(ok ? '<b>Correct!</b> Well found.' : '<b>Not that one.</b> Test some more before you guess again.', ok ? 'green' : 'amber');
        if (ok) UI.renderView();
        return;
      }
    }
  }
  // Out of the building's rooms and back to looking at the whole building.
  UI.toOverview = () => {
    if (OS.Scene && OS.Scene.open) OS.Scene.close(true);
    if (UI.cell) return UI.closeRoom();
    $('#room').hidden = true;
    $('#overview').hidden = false;
    UI.updateOverview(true);
    setHash('overview');
    UI.layoutOverlay();
  };
  UI.doAct = (a, t) => doAct(a, t);
  UI.goLoc = (loc) => {
    if (OS.Rooms && OS.Rooms.has(loc) && OS.Scene) { if (UI.cell) { UI.cell = null; UI.view = null; $('#room').hidden = true; } return UI.openCell(loc, false); }
    if (OS.Scene && OS.Scene.open) { OS.Scene.close(true); UI.cell = null; $('#room').hidden = true; }
    if (UI.cell && UI.cell.id === loc) return;
    if (UI.cell) { UI.cell = null; $('#room').hidden = true; $('#overview').hidden = false; }
    UI.openCell(loc, false);
  };

  /* ---------- Equipment: physical kit opens close up, software objects on the laptop ---------- */
  UI.openEq = (id) => {
    const B = UI.B, eq = B.eq[id];
    if (!eq) return;
    const headNet = UI.view && UI.view.key === 'head' && UI.headTab === 'net';
    if (!headNet && OS.Kit && OS.Scene) {
      if (B.st) B.st['open:' + eq.type] = true;
      // A floor panel or an outstation is a controller panel: open the panel itself.
      const ctl = eq.type === 'fcp' ? 'FC-' + eq.id.split('-')[1] : eq.type === 'netnode' && B.io && B.io.ctl[eq.id.slice(4)] ? eq.id.slice(4) : null;
      if (ctl) return OS.Scene.openPanel(ctl);
      if (OS.Kit.physical(eq)) return OS.Scene.openKit(id);
      if (OS.Laptop) return OS.Laptop.showEq(id);
    }
    UI.openSheet(id);
  };
  // The old equipment sheet: everything about one item in words.
  UI.openSheet = (id) => {
    const B = UI.B, eq = B.eq[id];
    if (!eq) return;
    // Tapping a device on the head end's network diagram also picks it for the decoded poll.
    if (UI.view && UI.view.key === 'head' && UI.headTab === 'net' && B.net.node(id.replace(/^NET:/, ''))) {
      UI.pktDev = id.replace(/^NET:/, '');
      const sel = document.querySelector('[data-pkt]');
      if (sel) sel.value = UI.pktDev;
    }
    UI.sel = id;
    UI.result = null;
    UI.ovrOpen = null;
    if (B.st) B.st['open:' + eq.type] = true;
    $$('.sv [data-eq].sel').forEach((e) => e.classList.remove('sel'));
    $$(`.sv [data-eq="${CSS.escape(id)}"]`).forEach((e) => e.classList.add('sel'));
    UI.renderSheet();
    $('#sheet').hidden = false;
  };
  UI.closeSheet = () => {
    $('#sheet').hidden = true;
    UI.sel = null;
    $$('.sv [data-eq].sel').forEach((e) => e.classList.remove('sel'));
  };
  UI.renderSheet = () => {
    const B = UI.B, eq = B.eq[UI.sel];
    if (!eq) return;
    const oldBody = $('#sheet .body');
    const keepTop = oldBody && UI.sheetFor === eq.id ? oldBody.scrollTop : 0;
    UI.sheetFor = eq.id;
    const info = OS.INFO[eq.type] || { title: eq.type };
    const stale = eq.node && !B.net.commsOK(eq.node);
    const acts = eq.actions().filter((a) => a.show !== false);
    const seen = UI.seenInfo || (UI.seenInfo = new Set());
    const firstTime = !seen.has(eq.type);
    seen.add(eq.type);
    $('#sheet').innerHTML = `<header><div><small>${esc(info.title)}</small><h3>${esc(eq.name)}</h3><span class="id">${esc(eq.id)}${eq.node ? ' · on ' + eq.node : ''}${stale ? ' · <b style="color:var(--red)">NO COMMS</b>' : ''}</span></div><button class="btn icon" data-s="close" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></header>
      <div class="body">
        ${info.what ? `<details class="info" ${firstTime ? 'open' : ''}><summary>What is this?</summary><p>${esc(info.what)}</p><p><b>On the BMS:</b> ${esc(info.bms)}</p><p class="tip">${esc(info.tip)}</p></details>` : ''}
        <div id="sh-status"></div>
        ${eq.hoa !== undefined ? `<h3 class="sec">Panel switch</h3><div class="hoa" role="group" aria-label="Hand Off Auto">${['HAND', 'OFF', 'AUTO'].map((v) => `<button data-s="hoa:${v}" data-v="${v}" class="${eq.hoa === v ? 'on' : ''}">${v}</button>`).join('')}</div>` : ''}
        ${handsHtml(eq)}
        ${wiringHtml(eq)}
        <h3 class="sec">On site</h3>
        <div class="acts">${ctlOfEq(eq) ? `<button class="btn small primary" data-act="panel:${ctlOfEq(eq)}">Open ${eq.type === 'fcu' ? 'its controller box' : 'the panel'}</button><button class="btn small" data-act="laptop:${ctlOfEq(eq)}">Its I/O on the laptop</button>` : ''}${acts.map((a, i) => `<button class="btn small" data-s="act:${i}">${esc(a.label)}</button>`).join('')}
          <button class="btn small" data-s="inspect">Inspect</button><button class="btn small warn" data-s="repair">${eq.type === 'filter' ? 'Change filters' : eq.type === 'lifts' ? 'Call lift engineer' : 'Repair / replace'}</button></div>
        <div id="sh-result">${UI.result ? resultHtml(UI.result) : ''}</div>
        <h3 class="sec">BMS points</h3><div id="sh-points">${pointsHtml([eq.id], false)}</div>
      </div>`;
    UI.updateSheet();
    const nb = $('#sheet .body');
    if (nb && keepTop) nb.scrollTop = keepTop;
  };
  // The controller this sheet is: an outstation, a floor panel or an FCU controller.
  function ctlOfEq(eq) {
    const io = UI.B.io;
    if (!io) return null;
    if (eq.type === 'netnode') { const id = eq.id.slice(4); return io.ctl[id] ? id : null; }
    if (eq.type === 'fcp') return 'FC-' + eq.id.split('-')[1];
    if (eq.type === 'fcu') return eq.id;
    return null;
  }
  // Things an engineer can do with their hands: isolators, manual valve handles, wires.
  function handsHtml(eq) {
    const keys = Object.keys(eq.hands || {});
    if (!keys.length) return '';
    const seg = (k, opts, cur) => `<div class="seg hseg">${opts.map(([v, l]) => `<button data-s="hand:${k}:${v}" class="${String(cur ?? '') === String(v ?? '') ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>`;
    const rows = keys.map((k) => {
      const d = eq.hands[k], cur = eq.hand[k];
      let ctl = '';
      if (d.kind === 'iso') ctl = seg(k, [['', 'On'], ['1', 'Off']], cur ? '1' : '');
      else if (d.kind === 'shut') ctl = seg(k, [['', 'Open'], ['1', 'Closed']], cur ? '1' : '');
      else if (d.kind === 'toggle') ctl = seg(k, [['', 'No'], ['1', 'Yes']], cur ? '1' : '');
      else if (d.kind === 'pos') ctl = seg(k, [['', 'Auto'], ['0', 'Shut'], ['50', 'Half'], ['100', 'Open']], cur == null ? '' : String(cur));
      else if (d.kind === 'sens') ctl = seg(k, [['', 'Connected'], ['open', 'Disconnected'], ...((d.opts || ['open', 'short']).includes('short') ? [['short', 'Shorted']] : [])], cur || '');
      else if (d.kind === 'opt') ctl = seg(k, d.opts.map(([v, l]) => [v == null ? '' : v, l]), cur || '');
      return `<div class="hrow ${cur != null && cur !== false ? 'set' : ''}"><span>${esc(d.label)}</span>${ctl}</div>`;
    }).join('');
    return `<h3 class="sec">Hands-on</h3><p class="legend-note">Work on it by hand, then watch what the BMS and the building do. Put things back afterwards.</p><div class="hands">${rows}</div>`;
  }
  const resultHtml = (r) => `<div class="result ${r.bad ? 'bad' : ''}">${Array.isArray(r.lines) ? `<ul>${r.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : esc(r.lines)}</div>`;
  UI.updateSheet = () => {
    const B = UI.B, eq = B.eq[UI.sel];
    if (!eq) return;
    const st = $('#sh-status');
    if (st) st.innerHTML = OS.kv(eq.status().map((r) => [esc(r[0]), esc(String(r[1])), /TRIP|LOCK|FAIL|CLOSED|LOST|WET|FIRE|OFF —|NO /.test(String(r[1])) ? 'bad' : '']));
    updatePoints($('#sh-points'));
    $$('.hoa button', $('#sheet')).forEach((b) => b.classList.toggle('on', eq.hoa === b.dataset.v));
  };
  function onSheetClick(e) {
    const B = UI.B, eq = B.eq[UI.sel];
    const t = e.target.closest('[data-s],[data-ovr],[data-ovrset],[data-ovrrel],[data-act],[data-meter]');
    if (!t || !eq) return;
    if (t.dataset.meter) return UI.openMeter(t.dataset.meter);
    if (handleOvr(t)) { $('#sh-points').innerHTML = pointsHtml([eq.id], false); UI.updateSheet(); return; }
    if (t.dataset.act) return doAct(t.dataset.act, t);
    const s = t.dataset.s;
    if (s === 'close') return UI.closeSheet();
    if (s.startsWith('hoa:')) {
      eq.hoa = s.slice(4);
      UI.toast(`${eq.id} switched to ${eq.hoa}.`, eq.hoa === 'AUTO' ? 'green' : 'amber');
      UI.updateSheet();
      return;
    }
    if (s.startsWith('hand:')) {
      const [, k, raw] = s.split(':');
      const d = eq.hands[k];
      let v = raw === '' ? null : raw;
      if (d.kind === 'iso' || d.kind === 'shut' || d.kind === 'toggle') v = raw === '1';
      if (d.kind === 'pos' && v != null) v = +v;
      if (v === null || v === false) delete eq.hand[k]; else eq.hand[k] = v;
      const notes = eq.handNotes();
      UI.toast(v === null || v === false ? `${d.label}: back to normal.` : notes.find((x) => x.startsWith(d.label)) || d.label, v === null || v === false ? 'green' : 'amber');
      UI.renderSheet();
      return;
    }
    if (s.startsWith('act:')) {
      const a = eq.actions().filter((x) => x.show !== false)[+s.slice(4)];
      if (a) {
        const r = a.fn();
        if (a.label === 'Trace route' && B.st) B.st.traced = true;
        UI.result = { lines: typeof r === 'string' ? r : r && r.text ? r.text : 'Done.' };
      }
    } else if (s === 'inspect') {
      UI.result = { lines: eq.inspect() };
      if (B.st) B.st['insp:' + eq.id] = true;
    } else if (s === 'repair') {
      const r = eq.repair();
      UI.result = { lines: r.text, bad: !r.ok };
      UI.toast(r.ok ? 'Repaired: ' + eq.name : 'No fault found on ' + eq.name, r.ok ? 'green' : 'amber');
    }
    UI.renderSheet();
  }

  /* ---------- Pan & zoom on schematics ---------- */
  function applyZ() { const Z = UI.Z; $('#schem').style.transform = `translate(${Z.x}px,${Z.y}px) scale(${Z.s})`; }
  function fit() {
    const r = $('#schem-wrap').getBoundingClientRect();
    const Z = UI.Z;
    if (!r.width) return;
    Z.s = Math.min(r.width / Z.W, r.height / Z.H) * 0.98;
    Z.x = (r.width - Z.W * Z.s) / 2;
    Z.y = (r.height - Z.H * Z.s) / 2;
    applyZ();
  }
  UI.fit = fit;
  function zoomBy(k, cx, cy) {
    const r = $('#schem-wrap').getBoundingClientRect();
    const Z = UI.Z;
    if (cx == null) { cx = r.width / 2; cy = r.height / 2; }
    const ns = OS.clamp(Z.s * k, 0.2, 6);
    Z.x = cx - ((cx - Z.x) * ns) / Z.s;
    Z.y = cy - ((cy - Z.y) * ns) / Z.s;
    Z.s = ns;
    applyZ();
  }
  function setupPanZoom(wrap) {
    const pts = new Map();
    let start = null;
    wrap.addEventListener('pointerdown', (e) => {
      if (wrap.classList.contains('htmlmode')) return;
      if (e.target.closest('.zoomers')) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      start = { Z: { ...UI.Z }, pts: new Map([...pts].map(([k, v]) => [k, { ...v }])), moved: false };
    });
    wrap.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId) || !start) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const r = wrap.getBoundingClientRect();
      const arr = [...pts.values()], arr0 = [...start.pts.values()];
      if (arr.length === 1 && arr0.length >= 1) {
        const dx = arr[0].x - arr0[0].x, dy = arr[0].y - arr0[0].y;
        if (!start.moved && Math.hypot(dx, dy) < 6) return;
        if (!start.moved) { start.moved = true; try { wrap.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ } }
        UI.Z.x = start.Z.x + dx;
        UI.Z.y = start.Z.y + dy;
        applyZ();
      } else if (arr.length >= 2 && arr0.length >= 2) {
        start.moved = true;
        const d0 = Math.hypot(arr0[0].x - arr0[1].x, arr0[0].y - arr0[1].y), d1 = Math.hypot(arr[0].x - arr[1].x, arr[0].y - arr[1].y);
        const c0 = [(arr0[0].x + arr0[1].x) / 2 - r.left, (arr0[0].y + arr0[1].y) / 2 - r.top];
        const c1 = [(arr[0].x + arr[1].x) / 2 - r.left, (arr[0].y + arr[1].y) / 2 - r.top];
        const ns = OS.clamp((start.Z.s * d1) / Math.max(10, d0), 0.2, 6);
        UI.Z.s = ns;
        UI.Z.x = c1[0] - ((c0[0] - start.Z.x) * ns) / start.Z.s;
        UI.Z.y = c1[1] - ((c0[1] - start.Z.y) * ns) / start.Z.s;
        applyZ();
      }
    });
    const end = (e) => {
      if (start && start.moved) UI.dragged = true;
      pts.delete(e.pointerId);
      if (!pts.size) { start = null; setTimeout(() => (UI.dragged = false), 30); }
      else start = { Z: { ...UI.Z }, pts: new Map([...pts].map(([k, v]) => [k, { ...v }])), moved: true };
    };
    wrap.addEventListener('pointerup', end);
    wrap.addEventListener('pointercancel', end);
    wrap.addEventListener('wheel', (e) => {
      if (wrap.classList.contains('htmlmode')) return;
      e.preventDefault();
      const r = wrap.getBoundingClientRect();
      zoomBy(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
    wrap.addEventListener('dblclick', (e) => { if (!wrap.classList.contains('htmlmode') && !e.target.closest('[data-eq]')) fit(); });
  }

  /* ---------- Toasts and modals ---------- */
  UI.toast = (msg, cls = '', onClick) => {
    if (OS.Hands && document.body.classList.contains('diegetic')) return OS.Hands.notify(msg, cls, onClick);
    const t = document.createElement('div');
    t.className = 'toast ' + cls;
    t.innerHTML = msg;
    if (onClick) t.onclick = () => { onClick(); t.remove(); };
    else t.onclick = () => t.remove();
    const box = $('#toasts');
    box.appendChild(t);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => t.remove(), 4500);
  };
  UI.modal = (html, live) => {
    if (OS.Hands && document.body.classList.contains('diegetic')) {
      const body = () => html;
      OS.Hands.phoneShow(body(), live ? () => { const c = document.querySelector('#phone .ph-scroll'); if (c) { const t = c.scrollTop; live(); c.scrollTop = t; } } : null);
      return;
    }
    $('#modal-card').innerHTML = `<button class="btn icon x" data-m="close" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>` + html;
    $('#modal').hidden = false;
    UI.modalLive = live || null;
    $('#modal-card').onclick = (e) => {
      const t = e.target.closest('[data-m],[data-act]');
      if (!t) return;
      if (t.dataset.m === 'close') return UI.closeModal();
      if (t.dataset.act) return doAct(t.dataset.act, t);
      if (UI.modalHandler) UI.modalHandler(t.dataset.m, t);
    };
  };
  UI.openMeter = (key) => {
    const io = UI.B.io, t = io && io.at(key);
    if (!t || !OS.Scene) { UI.toast('That is a software or network value: there are no terminals to put a meter on. Read it on the laptop.'); return; }
    const pins = t.sig === 'mv' ? [t.key + '.l', t.key + '.c'] : t.io === 'DO' ? [t.key + '.no', t.key + '.c'] : [t.key + '.s', t.key + '.m'];
    OS.Scene.openPanel(t.ctl, { focus: t.key, tool: 'meter', probe: pins, mode: t.io === 'DO' ? 'vac' : 'vdc' });
  };
  // The wiring section of an equipment sheet: where its cores land, and the way to the panel.
  function wiringHtml(eq) {
    const io = UI.B.io;
    if (!io) return '';
    const terms = io.termsOf(eq.id);
    if (!terms.length) return '';
    if (UI.B.st) UI.B.st['wires:' + eq.id] = true;
    const ctls = [...new Set(terms.map((t) => t.ctl))];
    const off = terms.filter((t) => io.stateOf(t.key) || io.dead[t.key]);
    return `<h3 class="sec">Wired to ${ctls.join(' and ')}</h3><div class="pnlcards">${ctls.map((c) => { const ts = terms.filter((t) => t.ctl === c); return `<button class="pnlcard" data-act="panel:${c}|${ts[0].key}">${PANEL_ICO}<span><b>Open the ${c} ${UI.B.net.node(c).kind === 'fcu' ? 'controller box' : 'panel'}</b><small>${ts.map((t) => t.name).join(' · ')}</small></span></button>`; }).join('')}</div>${off.length ? `<p class="legend-note warn">Not as drawn: ${off.map((t) => `${t.ctl} ${t.name}`).join(', ')}.</p>` : ''}`;
  }
  // A controller: on site, its panel with the laptop plugged in; from the head end, its I/O over the network.
  UI.openCtl = (id, local) => {
    const B = UI.B;
    if (!B.io || !B.io.ctl[id]) return;
    if (B.st) B.st[(local ? 'ctlL:' : 'ctl:') + id] = true;
    if (local && OS.Scene) return OS.Scene.openPanel(id, { laptop: 'io' });
    if (OS.Laptop) { OS.Laptop.pick = id; OS.Laptop.open('io'); }
  };
  // Re-draw whatever is showing the wiring after a change.
  UI.ioRefresh = () => { if (!$('#sheet').hidden) UI.renderSheet(); };
  function ioAct(a) {
    if (!UI.B.io) return false;
    if (a.startsWith('ctl:')) { UI.openCtl(a.slice(4), false); return true; }
    if (a.startsWith('ctlL:')) { UI.openCtl(a.slice(5), true); return true; }
    return false;
  }
  UI.ioAct = ioAct;

  UI.closeModal = () => {
    if (OS.Hands && OS.Hands.phoneOpen) return OS.Hands.phoneClose();
    const f = UI.onModalClose;
    UI.onModalClose = null;
    $('#modal').hidden = true; UI.modalLive = null; UI.modalHandler = null;
    if (f) f();
  };

  UI.lockedModal = (cell) => {
    const notes = {
      'g-cafe': 'A kitchen extract fan interlocked with the gas supply, so the hob gas cuts off if the fan stops.',
      'b1-cycle': 'Drying room heaters on a time schedule, and lockers with their own extract.',
      'b1-change': 'A small AHU for the showers and changing rooms, plus pipe trace heating with its own alarms.',
      'b1-comms': 'Duty/standby close-control cooling for the comms racks, on the essential supply.',
      'b2-bins': 'A simple extract fan with a run-on timer and a fault alarm.',
      'b3-dhw': 'Domestic hot water: plate heat exchangers fed from the boilers, with pasteurisation cycles to keep legionella away.',
    };
    UI.modal(`<div class="kick">Not commissioned yet</div><h2>${esc(cell.title)}</h2><p>${esc(cell.row.name)} · ${esc(cell.sub || '')}</p><p>${esc(notes[cell.id] || 'This room is coming in a later version.')}</p><p class="note">Rooms with hazard tape are on the list for future versions of Outstation.</p>`);
  };

  UI.routeHash = () => {
    const h = location.hash.slice(1);
    if (!h || h === 'overview') { if (UI.cell) UI.closeRoom(); return; }
    if (UI.cell && UI.cell.id === h) return;
    if (OS.Scene && OS.Scene.open && OS.Scene.place === h) return;
    if (UI.cellEls && UI.cellEls[h]) UI.goLoc(h);
  };

  /* ---------- Dock menus ---------- */
  UI.goalsModal = () => {
    const B = UI.B, sc = B.scenario;
    if (!sc) return UI.scenarioPicker();
    const st = B.st;
    const render = () => {
      const goals = sc.goals.length
        ? `<ul class="goals">${sc.goals.map((g, i) => `<li class="${st.goals[i] ? 'ok' : ''}"><i></i><span>${esc(g.text)}</span></li>`).join('')}</ul>`
        : '<p class="note">Free play has no goals. Use Break it to add faults.</p>';
      const hints = sc.hints.slice(0, st.hintsShown).map((h) => `<div class="hint">${esc(h)}</div>`).join('');
      const elapsed = B.sim.t - st.t0;
      return `<div class="kick">${esc(sc.kicker)}</div><h2>${esc(sc.title)}</h2><p>${esc(sc.brief)}</p>${goals}
        ${B.deadline ? `<p class="note">Deadline: ${OS.hhmm(B.deadline)} · elapsed ${OS.dur(elapsed)}</p>` : `<p class="note">Elapsed ${OS.dur(elapsed)}</p>`}
        ${hints}<div class="acts">${st.hintsShown < sc.hints.length ? '<button class="btn" data-m="hint">Show a hint</button>' : ''}<button class="btn" data-m="restart">Restart</button><button class="btn primary" data-m="pick">All scenarios</button></div>`;
    };
    UI.modal(render(), () => { const ph = document.querySelector('#phone .ph-scroll'); if (ph && OS.Hands && OS.Hands.phoneOpen) { ph.innerHTML = render(); return; } const c = $('#modal-card'); const x = c.querySelector('.x').outerHTML; c.innerHTML = x + render(); });
    UI.modalHandler = (m) => {
      if (m === 'hint') { st.hintsShown++; UI.goalsModal(); }
      if (m === 'restart') { UI.closeModal(); UI.onStart(sc); }
      if (m === 'pick') UI.scenarioPicker();
    };
  };

  UI.scenarioPicker = (welcome) => {
    let done = [];
    try { done = JSON.parse(localStorage.getItem('outstation.done') || '[]'); } catch (e) { done = []; }
    const cards = OS.SCENARIOS.map((sc) => `<button class="sccard ${done.includes(sc.id) ? 'done' : ''}" data-m="sc:${sc.id}"><small>${esc(sc.kicker)}</small><b>${esc(sc.title)}</b><span>${esc(sc.blurb || sc.brief)}</span><span class="lvlpips">${[1, 2, 3].map((i) => `<i class="${sc.level >= i ? 'on' : ''}"></i>`).join('')}</span></button>`).join('');
    UI.modal(`${welcome ? `<div class="kick">Message · Dave, contracts manager</div><h2>Morning! You're at Halcyon House today</h2><p class="msg">Ten storeys of offices, every bit of it live: boilers, pumps, the AHU on the roof, 80 fan coils, metering, leak detection, the fire alarm and the BMS network, all on real control strategies.</p><p class="msg">Walk in, walk up to the kit and work it by hand. Your tools are in the bag at your feet, the time's on your watch, and the jobs, helpdesk calls and BMS alerts come to this phone. Plug the laptop in at a panel to see what the BMS sees. Pick a job below.</p>` : '<div class="kick">Jobs</div><h2>Pick a job</h2>'}
      <div class="sclist"><button class="sccard train" data-m="bench"><small>New to controls? Start here</small><b>Training room</b><span>One outstation wired to a valve, a sensor, a pressure transmitter and a fan. Move the signals, read them with a meter, tune a PID loop, find a hidden fault.</span></button>${cards}</div>`);
    UI.modalHandler = (m) => {
      if (m === 'bench') {
        UI.closeModal();
        UI.onStart(OS.SCENARIOS.find((s) => s.id === 'sandbox'));
        UI.openCell('g-train', true);
        return;
      }
      if (m.startsWith('sc:')) {
        const sc = OS.SCENARIOS.find((s) => s.id === m.slice(3));
        UI.closeModal();
        UI.onStart(sc);
        UI.briefing(sc);
      }
    };
  };

  UI.briefing = (sc) => {
    const B = UI.B;
    UI.modal(`<div class="kick">${esc(sc.kicker)} · ${OS.DAYS_LONG[B.sim.day]} ${B.sim.clock}</div><h2>${esc(sc.title)}</h2><p>${esc(sc.brief)}</p>
      ${sc.goals.length ? `<ul class="goals">${sc.goals.map((g) => `<li><i></i><span>${esc(g.text)}</span></li>`).join('')}</ul>` : ''}
      <div class="acts"><button class="btn primary" data-m="close">On my way</button></div><p class="note">This job stays on your phone under Jobs, with hints. Tap your watch to make time go faster.</p>`);
  };

  UI.debrief = () => {
    const B = UI.B, sc = B.scenario, st = B.st, s = B.sim.stats;
    try {
      const done = JSON.parse(localStorage.getItem('outstation.done') || '[]');
      if (!done.includes(sc.id)) { done.push(sc.id); localStorage.setItem('outstation.done', JSON.stringify(done)); }
    } catch (e) { /* storage may be blocked */ }
    const late = B.deadline && st.tDone > B.deadline;
    UI.modal(`<div class="kick">Scenario complete</div><h2>${esc(sc.title)}</h2>
      <p>${late ? 'Done — but after the deadline.' : 'Nicely done.'} ${esc(sc.debrief ? sc.debrief(B, st) : s.nff ? 'Some callouts found nothing wrong, so try diagnosing before replacing parts.' : 'No wasted callouts.')}</p>
      <div class="stats3">
        <div class="tile"><small>Time taken</small><b>${OS.dur(st.tDone - st.t0)}</b></div>
        <div class="tile"><small>Repairs</small><b>${s.repairs}</b></div>
        <div class="tile"><small>No fault found</small><b>${s.nff}</b></div>
        <div class="tile"><small>Hints used</small><b>${st.hintsShown}</b></div>
        <div class="tile"><small>Tickets raised</small><b>${s.ticketsRaised}</b></div>
        <div class="tile"><small>Comfort</small><b>${B.comfort == null ? '--' : f0(B.comfort) + '%'}</b></div>
      </div>
      <ul class="goals">${sc.goals.map((g, i) => `<li class="${st.goals[i] ? 'ok' : ''}"><i></i><span>${esc(g.text)}</span></li>`).join('')}</ul>
      <div class="acts"><button class="btn" data-m="close">Keep playing</button><button class="btn primary" data-m="pick">Next scenario</button></div>`);
    UI.modalHandler = (m) => { if (m === 'pick') UI.scenarioPicker(); };
  };

  UI.ticketsModal = () => {
    const render = () => {
      const T = UI.B.sim.tickets;
      const li = (t, res) => `<li class="${res ? 'res' : ''}"><b>${esc(t.title)}</b><div class="meta">${esc(t.from)} · ${OS.hhmm(t.t)}${res ? ' · resolved ' + OS.hhmm(t.tClosed) : ''}</div><q>${esc(t.text)}</q>${!res && t.loc ? `<button class="btn small" data-act="go:${t.loc}">Go there</button>` : ''}</li>`;
      return `<div class="kick">Helpdesk</div><h2>Tickets</h2>${T.open.length ? `<ul class="tlist">${T.open.map((t) => li(t)).join('')}</ul>` : '<p class="note">No open tickets. The tenants are happy.</p>'}
        ${T.closed.length ? `<h3 class="sec">Recently resolved</h3><ul class="tlist">${T.closed.slice(0, 6).map((t) => li(t, true)).join('')}</ul>` : ''}
        <p class="note">Tickets close by themselves once the problem has been gone for 10 minutes.</p>`;
    };
    UI.modal(render(), () => { const ph = document.querySelector('#phone .ph-scroll'); if (ph && OS.Hands && OS.Hands.phoneOpen) { ph.innerHTML = render(); return; } const c = $('#modal-card'); const x = c.querySelector('.x').outerHTML; c.innerHTML = x + render(); });
  };

  UI.alarmsModal = () => {
    const render = () => {
      const A = UI.B.sim.alarms;
      const act = A.active();
      return `<div class="kick">BMS</div><h2>Active alarms</h2>${act.length ? `<ul class="alist">${act.map((a) => `<li class="${a.ack ? '' : 'unack'}"><span class="tm">${OS.hhmm(a.t)}</span><i class="pr pr${a.pri}"></i><span class="tx">${esc(a.text)}</span>${a.loc ? `<button class="go" data-act="go:${a.loc}">Go</button>` : '<span></span>'}</li>`).join('')}</ul>` : '<p class="note">No active alarms.</p>'}
        <div class="acts"><button class="btn" data-act="ackall">Acknowledge all</button><button class="btn primary" data-act="go:g-head">Open head end</button></div>
        <p class="legend-note">Red: critical. Amber: urgent. Grey: non-urgent.</p>`;
    };
    UI.modal(render(), () => { const ph = document.querySelector('#phone .ph-scroll'); if (ph && OS.Hands && OS.Hands.phoneOpen) { ph.innerHTML = render(); return; } const c = $('#modal-card'); const x = c.querySelector('.x').outerHTML; c.innerHTML = x + render(); });
  };

  UI.breakModal = () => {
    const B = UI.B;
    const groups = {};
    OS.FAULTS.forEach((f) => (groups[f.group] = groups[f.group] || []).push(f));
    UI.breakLevel = UI.breakLevel || 4;
    const render = () => `<div class="kick">Sandbox</div><h2>Break it</h2>
      <p>Add a fault, then try to find it as if you didn't know. ${B.scenario && !B.scenario.sandbox ? '<b>Careful — this changes the current scenario.</b>' : ''}</p>
      <div class="row-ctl"><span>Floor faults go on</span><span class="stepper"><button data-m="lvl:-1" aria-label="Lower floor">−</button><b>Level ${UI.breakLevel}</b><button data-m="lvl:1" aria-label="Higher floor">+</button></span>
        <button class="btn warn" data-m="surprise">Surprise me</button><button class="btn" data-m="fixall">Fix everything</button></div>
      <div class="row-ctl"><span>Season</span>${Object.keys(OS.SEASONS).map((k) => `<button class="btn small ${B.sim.season === k ? 'primary' : ''}" data-m="season:${k}">${OS.SEASONS[k].name}</button>`).join('')}</div>
      <div class="flist">${Object.keys(groups).map((g) => `<div class="fgroup"><h4>${g}</h4>${groups[g].map((f) => `<button class="fbtn" data-m="f:${f.id}">${esc(f.name)}${f.lvl ? ' (L' + UI.breakLevel + ')' : ''}</button>`).join('')}</div>`).join('')}</div>`;
    UI.modal(render());
    UI.modalHandler = (m) => {
      if (m.startsWith('lvl:')) { UI.breakLevel = OS.clamp(UI.breakLevel + +m.slice(4), 1, 8); return UI.breakModal(); }
      if (m.startsWith('season:')) { B.sim.season = m.slice(7); UI.toast('Season set to ' + OS.SEASONS[B.sim.season].name + '. The weather will drift towards it.', 'green'); return UI.breakModal(); }
      if (m === 'fixall') { fixEverything(B); UI.toast('Everything repaired, reset and put back to AUTO.', 'green'); return UI.closeModal(); }
      if (m === 'surprise') {
        const f = OS.FAULTS[Math.floor(Math.random() * OS.FAULTS.length)];
        f.apply(B, 1 + Math.floor(Math.random() * 8));
        UI.toast('Something somewhere just went wrong…', 'amber');
        return UI.closeModal();
      }
      if (m.startsWith('f:')) {
        const f = OS.FAULTS.find((x) => x.id === m.slice(2));
        f.apply(B, UI.breakLevel);
        UI.toast('Fault added: ' + f.name + (f.lvl ? ' on Level ' + UI.breakLevel : ''), 'amber');
        UI.closeModal();
      }
    };
  };
  function fixEverything(B) {
    for (const id in B.eq) {
      const e = B.eq[id];
      for (const k in e.faults) e.faults[k] = false;
      e.ovr = {};
      if (e.hoa !== undefined) e.hoa = 'AUTO';
      if (e.trip) e.trip = false;
      if (e.lockout) { e.lockout = false; e.reason = ''; }
      if (e.dirt !== undefined) e.dirt = 0.2;
      if (e.manualClosed) e.manualClosed = false;
      e.hand = {};
    }
    B.lifts.cars.forEach((c) => (c.off = false));
    B.floors.forEach((f) => { f.leakTest = false; });
    B.lthw.ds1.resetFails(); B.lthw.ds2.resetFails(); B.chw.ds.resetFails();
    B.ahu.frostTrip = false; B.ahu.fault = '';
    B.floors.forEach((f) => { f.leakWet = false; f.valveCmdClosed = false; f.fireDamper = true; f.lightMode = 'AUTO'; f.zones.forEach((z) => { z.window = false; z.adj = 0; }); });
    if (B.fire.active) B.fire.reset();
    B.fire.gasOK = true;
    B.lifts.cars.forEach((c) => (c.fault = false));
    if (B.lv.gen === 'FAULT') B.lv.gen = 'STANDBY';
    // Every FCU back on the standard strategy, and the wiring as drawn.
    B.zones.forEach((z) => { if (z.strat && z.strat.changed) z.strat.standard(); });
    if (B.io) { for (const c of B.io.changes()) if (c.state !== 'dead') B.io.asDrawn(c.key); B.io.resetTypes(); }
  }

  UI.guideModal = () => {
    const T = (OS.Scene && OS.Scene.TOOLS) || [];
    const ico = (k) => { const t = T.find((x) => x[0] === k); return t ? `<svg viewBox="0 0 24 24">${t[2]}</svg>` : ''; };
    const row = (icon, title, text) => `<div class="gd"><span class="gd-i">${icon}</span><div><b>${title}</b> ${text}</div></div>`;
    const svg = (d) => `<svg viewBox="0 0 24 24">${d}</svg>`;
    const bag = (k) => (OS.Hands ? `<span class="gd-bag">${OS.Hands.art(k)}</span>` : '');
    UI.modal(`<div class="kick">How to play</div><h2>Field guide</h2>
      <div class="guide">
        ${row(svg('<path d="M4 21V8l8-5 8 5v13M9 21v-6h6v6M8 11h2M14 11h2"/>'), 'The building.', 'Tap a room to walk in. Blue is cold, orange is hot. A red pulse is an alarm. Your phone’s Site plan brings you back out here.')}
        ${row(svg('<circle cx="12" cy="12" r="7"/><path d="M12 5v7l4 3"/>'), 'Rooms.', 'Tap kit to walk up to it. Its switches, levers, buttons and plugs work by hand. Tap the kit itself to look it over, its plate to read what it is, its service sticker to ring the engineer. Doors go next door; the chevron at the bottom right steps back.')}
        ${row(svg('<rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M8 7h8M8 11h8M8 15h3"/>'), 'Panels.', 'Walk up to a panel and tap its door handle: inside, the terminals, breaker and fuse. A fan coil’s controller is up in the ceiling: lift the tile by its grille.')}
        <div class="gd-tools">
          <div>${bag('hand')}<b>Hand</b><span>switches, plugs, buttons</span></div>
          <div>${bag('driver')}<b>Screwdriver</b><span>lift a core, land it again</span></div>
          <div>${bag('lead')}<b>Jumper lead</b><span>bridge two terminals</span></div>
          <div>${bag('meter')}<b>Meter</b><span>pick a range, place the probes</span></div>
          <div>${bag('thermo')}<b>Thermometer</b><span>what it really is</span></div>
          <div>${bag('water')}<b>Water</b><span>test leak detection</span></div>
        </div>
        ${row(ico('laptop'), 'The laptop.', 'In your bag: tap it to hold it up in front of you, tap it again (or the dimmed room) to put it down. Plugged in at a panel: live I/O, points and overrides, the FCU program and its checks. Anywhere else: the head end’s alarms, graphics, points and trends. <i>Events</i> follows what happens after anything you do by hand; with the laptop down, the latest pops up over the room.')}
        ${row(svg('<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M10 18h4"/>'), 'Your phone.', 'Jobs and hints, helpdesk messages, BMS alert texts, <i>Calcs</i> (the sums for where you are standing: how much cooling the room needs, what the fan coils give, the water and air it takes), this guide, and the trainer’s app for breaking things. Little ? buttons explain readings and terminals when you want them.')}
        ${row(svg('<path d="M4.5 19.5l8.2-8.2"/><path d="M12.7 11.3a4.6 4.6 0 0 1 5.9-6.6l-2.9 2.9.4 2.3 2.3.4 2.9-2.9a4.6 4.6 0 0 1-6.6 5.9"/><path d="M3.5 18.5l2 2"/>'), 'Fixing.', 'Looking is free. A specialist’s callout costs, and one who finds nothing counts against you. Put things back as you found them.')}
        ${row(svg('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/>'), 'Time.', 'Tap your watch to speed up and watch a day go by, or slow down to watch a loop settle.')}
      </div>
      <h3 class="sec">Words you'll meet</h3>
      <dl class="kv"><dt>MS/TP</dt><dd>BACnet over an RS-485 twisted pair</dd><dt>UI / AO / DO</dt><dd>universal input / 0–10 V out / relay</dd><dt>Setback / setup</dt><dd>night heating / cooling limits</dd><dt>DCV</dt><dd>CO₂-controlled fresh air</dd><dt>AI / AO</dt><dd>analogue in / out</dd><dt>DI / DO</dt><dd>digital in / out</dd><dt>AV / BV / MV</dt><dd>software values</dd><dt>LTHW / CHW</dt><dd>heating / chilled water</dd><dt>DPS / DPT</dt><dd>pressure switch / transmitter</dd><dt>HOA</dt><dd>hand-off-auto switch</dd><dt>FCU / AHU</dt><dd>fan coil / air handler</dd><dt>VSD</dt><dd>variable speed drive</dd><dt>G / G0</dt><dd>24 V AC and its 0 V</dd></dl>
      <p class="note">Outstation is a training toy. The physics is simplified, but the control logic follows real BMS practice.</p>`);
  };
})(typeof window !== 'undefined' ? window : globalThis);
