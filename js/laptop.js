/* Outstation — your laptop. Pull it out at any level. Plugged into a controller's service port it shows that
   controller's I/O live, lets you override its outputs and move a point onto a spare terminal; over the network it
   is the head end: alarms, graphics pages and the event log that follows the knock-on effects of whatever you just
   did, wherever in the building they happen. */
(function (G) {
  const OS = G.OS;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const { f0, f1 } = OS;

  const LT = (OS.Laptop = { isOpen: false, app: 'io', conn: null, via: null, pick: null, focusKey: null, open1: null, htab: 'alarms', hpage: null, key: '', acc: 0 });
  const Bd = () => OS.UI && OS.UI.B;
  const devInst = (nd) => (nd.kind === 'fcu' ? 10000 + nd.floor * 100 + (nd.trunk.wing === 'S' ? 10 : 0) + nd.idx + 1 : nd.kind === 'fc' ? 2000 + nd.floor : nd.kind === 'os' ? 1000 + +nd.id.slice(3) : 1);
  const ctlName = (B, id) => { const nd = B.net.node(id); return nd.kind === 'fcu' ? `${id} · FCU controller` : nd.kind === 'fc' ? `${id} · floor controller, level ${nd.floor}` : nd.name; };

  function els() {
    if ($('#laptop')) return;
    const a = document.createElement('aside');
    a.id = 'laptop';
    a.className = 'laptop';
    a.hidden = true;
    a.setAttribute('aria-label', 'Laptop');
    a.innerHTML = `<div class="lt-screen">
        <div class="lt-bar"><i class="lt-led"></i><b>BMS tool</b><span id="lt-conn" class="lt-conn"></span><button class="lt-x" id="lt-wide" aria-label="Make the laptop bigger"><svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></button><button class="lt-x" id="lt-close" aria-label="Close the laptop"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
        <div class="lt-tabs" id="lt-tabs" role="tablist"></div>
        <div class="lt-body" id="lt-body"></div>
      </div><div class="lt-base"><i></i></div>`;
    $('#app').appendChild(a);
    // Behind it, the scene dimmed: tap there to flip the laptop down again.
    const bk = document.createElement('button');
    bk.id = 'lt-back';
    bk.hidden = true;
    bk.setAttribute('aria-label', 'Put the laptop down');
    bk.onclick = () => LT.close();
    $('#app').insertBefore(bk, a);
    $('#lt-close').onclick = () => LT.close();
    $('#lt-wide').onclick = () => { document.body.classList.toggle('lt-wide'); relayout(); if (LT.app === 'prog') { LT.key = ''; render(); } };
    a.addEventListener('click', onClick);
    a.addEventListener('input', onInput);
    a.addEventListener('change', onInput);
    // While a drop-down is open, nothing redraws under it (a redraw would shut it before you could choose).
    a.addEventListener('focusin', (e) => { if (e.target.tagName === 'SELECT') LT.selBusy = true; });
    a.addEventListener('focusout', (e) => { if (e.target.tagName === 'SELECT') LT.selBusy = false; });
    a.addEventListener('change', (e) => { if (e.target.tagName === 'SELECT') LT.selBusy = false; }, true);
    const dock = document.body.classList.contains('diegetic') ? null : $('#dock');
    if (dock && !$('#d-laptop')) {
      const b = document.createElement('button');
      b.className = 'dk';
      b.id = 'd-laptop';
      b.innerHTML = '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2 19h20"/></svg><span>Laptop</span>';
      b.onclick = () => LT.toggle();
      dock.insertBefore(b, dock.firstChild);
    }
  }
  LT.init = () => els();
  LT.toggle = () => (LT.isOpen ? LT.close() : LT.open());
  LT.open = (app) => {
    els();
    if (app) LT.app = app;
    LT.isOpen = true;
    clearTimeout(LT.downT);
    $('#laptop').classList.remove('down');
    $('#laptop').hidden = false;
    if (document.body.classList.contains('diegetic')) $('#lt-back').hidden = false;
    document.body.classList.add('lt-open');
    const d = $('#d-laptop');
    if (d) d.classList.add('on');
    LT.key = '';
    render();
    relayout();
  };
  LT.close = () => {
    LT.isOpen = false;
    const el = $('#laptop');
    if (el && !el.hidden) {
      // Flip it down, then put it away.
      if (document.body.classList.contains('diegetic')) { el.classList.add('down'); clearTimeout(LT.downT); LT.downT = setTimeout(() => { if (!LT.isOpen) { el.hidden = true; el.classList.remove('down'); } }, 170); }
      else el.hidden = true;
    }
    if ($('#lt-back')) $('#lt-back').hidden = true;
    document.body.classList.remove('lt-open');
    const d = $('#d-laptop');
    if (d) d.classList.remove('on');
    relayout();
  };
  // The rooms and the scene re-fit to the space left beside the laptop.
  function relayout() {
    requestAnimationFrame(() => { G.dispatchEvent(new Event('resize')); });
    if (OS.Hands) OS.Hands.drawBag();
    const tr = $('#sc-tray');
    if (tr) for (const b of tr.children) if (b.dataset.tool === 'laptop') b.classList.toggle('on', LT.isOpen);
  }
  LT.connect = (id, via) => {
    LT.conn = id || null;
    LT.sub = null;
    LT.via = id ? via || 'service' : null;
    if (id) LT.pick = id;
    LT.key = '';
    if (LT.isOpen) render();
  };
  // Show a terminal: select its row and scroll to it.
  LT.focus = (key) => {
    LT.focusKey = key;
    if (!LT.isOpen) return;
    if (LT.app !== 'io') { LT.app = 'io'; LT.key = ''; render(); }
    for (const r of $$('.lio', $('#lt-body'))) r.classList.toggle('sel', r.dataset.k === key);
    const el = key && $(`.lio[data-k="${CSS.escape(key)}"]`, $('#lt-body'));
    if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };

  /* ---------- Which controller, and can we talk to it ---------- */
  function target() {
    const B = Bd();
    if (!B || !B.io) return null;
    if (LT.conn && B.io.ctl[LT.conn]) {
      // Plugged into a floor controller: the FCUs on its own trunks are reached through it, head end or not.
      const p = LT.sub && B.net.node(LT.sub);
      if (p && p.kind === 'fcu' && p.trunk.fc === LT.conn) return { id: LT.sub, via: 'trunk', from: LT.conn };
      return { id: LT.conn, via: 'service' };
    }
    return { id: LT.pick && B.io.ctl[LT.pick] ? LT.pick : defaultPick(B), via: 'net' };
  }
  function defaultPick(B) {
    const c = OS.UI.cell;
    if (c) {
      const here = B.net.nodes.find((n) => (n.kind === 'os' || n.kind === 'fc') && n.loc === c.id && B.io.ctl[n.id]);
      if (here) return here.id;
      const z = B.zones && B.zones.find((zz) => zz.loc === c.id);
      if (z) return z.id;
    }
    return 'OS-01';
  }
  function reach(B, tg) {
    if (!B.io.powered(tg.id)) return { ok: false, why: tg.via === 'service' ? 'The controller is dead: no lights, no reply on the service port. Check its supply.' : 'No response from the controller.' };
    if (tg.via === 'service') return { ok: true };
    if (tg.via === 'trunk') return B.net.localOK(tg.id) && B.io.powered(tg.from) ? { ok: true } : { ok: false, why: `${tg.from} gets no reply from it over its trunk. Go to the FCU and plug in there.` };
    return B.net.commsOK(tg.id) ? { ok: true } : { ok: false, why: 'No response over the network. The head end cannot see it — go to its panel and plug in.' };
  }

  /* ---------- Rendering ---------- */
  const APPS = [['io', 'I/O'], ['net', 'Network'], ['events', 'Events'], ['head', 'Head end']];
  function render() {
    const B = Bd();
    if (!LT.isOpen || !B) return;
    const tg = target();
    const prog = tg && B.net.node(tg.id).kind === 'fcu' && OS.Program;
    let apps = prog ? [APPS[0], ['prog', 'Program'], ['checks', 'Checks'], ...APPS.slice(1)] : APPS;
    const local = tg ? eqOn(B, tg.id) : [];
    if (LT.app === 'eq' && local.length && !(LT.eqId && B.eq[LT.eqId] && (local.includes(B.eq[LT.eqId]) || !LT.eqLocal))) { LT.eqId = local[0].id; LT.eqLocal = true; }
    if ((LT.eqId && B.eq[LT.eqId]) || local.length) apps = [['eq', 'Points'], ...apps];
    if (LT.app === 'eq' && !(LT.eqId && B.eq[LT.eqId]) && local.length) { LT.eqId = local[0].id; LT.eqLocal = true; }
    if ((LT.app === 'prog' || LT.app === 'checks') && !prog) LT.app = 'io';
    if (LT.app === 'eq' && !(LT.eqId && B.eq[LT.eqId])) LT.app = 'io';
    $('#lt-tabs').innerHTML = apps.map(([k, l]) => `<button role="tab" data-app="${k}" class="${LT.app === k ? 'on' : ''}">${l}</button>`).join('');
    $('#lt-conn').innerHTML = tg ? `${tg.via === 'trunk' ? '<svg viewBox="0 0 24 24"><path d="M4 12h6M14 12h6M10 9v6h4V9z"/></svg> via ' + esc(tg.from) : tg.via === 'service' ? '<svg viewBox="0 0 24 24"><path d="M4 12h6M14 12h6M10 9v6h4V9z"/></svg> service port' : '<svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="2"/><circle cx="5" cy="19" r="2"/><circle cx="19" cy="19" r="2"/><path d="M12 7v5M12 12L5 17M12 12l7 5"/></svg> network'} · ${esc(tg.id)}` : '';
    const body = $('#lt-body');
    body.classList.toggle('prog', LT.app === 'prog');
    const top = body.scrollTop;
    if (LT.app === 'io') body.innerHTML = ioHtml(B, tg);
    else if (LT.app === 'prog') body.innerHTML = OS.Program.html(B, tg.id);
    else if (LT.app === 'events') body.innerHTML = eventsHtml(B);
    else if (LT.app === 'checks') body.innerHTML = checksHtml(B, tg);
    else if (LT.app === 'net') body.innerHTML = netHtml(B, tg);
    else if (LT.app === 'eq') body.innerHTML = (local.length > 1 ? `<div class="lt-sub eqpick">${local.map((e) => `<button data-eqpick="${esc(e.id)}" class="${e.id === LT.eqId ? 'on' : ''}">${esc(e.id)}</button>`).join('')}</div>` : '') + eqHtml(B, B.eq[LT.eqId]);
    else body.innerHTML = headHtml(B);
    LT.key = keyOf(B, tg);
    body.scrollTop = top;
    if (LT.app === 'head') bindPage(B);
    if (LT.app === 'prog') OS.Program.bind(B, tg.id, body);
    update(true);
    if (LT.focusKey) for (const r of $$('.lio', body)) r.classList.toggle('sel', r.dataset.k === LT.focusKey);
  }
  const keyOf = (B, tg) => [LT.app, LT.eqId, tg && tg.id, tg && tg.via, B.io.ver, LT.open1, LT.htab, LT.hpage, tg && reach(B, tg).ok, LT.app === 'net' ? netKey(B, tg) : ''].join('|');

  // I/O: one row per channel, with a live picture of its value.
  function ioHtml(B, tg) {
    if (!tg) return '';
    const io = B.io, c = io.ctl[tg.id], nd = B.net.node(tg.id), r = reach(B, tg);
    let h = `<div class="lt-hd"><div class="lt-who"><b>${esc(ctlName(B, tg.id))}</b><small>BACnet device ${devInst(nd)}${tg.via === 'service' ? ' · plugged in locally' : tg.via === 'trunk' ? ' · through ' + esc(tg.from) + '’s trunk' : ''}</small></div>${tg.via === 'net' ? pickerHtml(B, tg.id) : tg.via === 'trunk' ? `<button class="btn small" data-sub="">← ${esc(tg.from)}</button>` : ''}</div>`;
    if (!r.ok) return h + `<div class="lt-dead"><svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 1018 0 9 9 0 00-18 0M6 6l12 12"/></svg><p>${esc(r.why)}</p></div>`;
    for (const [k, lab] of [['UI', 'Inputs'], ['AO', 'Analogue outputs · 0–10 V'], ['DO', 'Relay outputs · 24 V AC']]) {
      const ts = c.terms.filter((t) => t.io === k);
      if (!ts.length) continue;
      h += `<div class="lt-sec">${lab}</div>`;
      for (const t of ts) h += rowHtml(B, tg, t);
    }
    return h + `<p class="lt-note">${tg.via === 'service' ? 'Plugged into the service port: this is the controller itself, whatever the network is doing.' : 'Over the network: what the head end can see. Plug in at the panel to work on it.'}</p>`;
  }
  function pickerHtml(B, id) {
    const io = B.io;
    const opt = (c) => `<option value="${c.id}" ${c.id === id ? 'selected' : ''}>${esc(c.id)}</option>`;
    const os = io.list.filter((c) => B.net.node(c.id).kind !== 'fcu'), fcu = io.list.filter((c) => B.net.node(c.id).kind === 'fcu');
    return `<select class="lt-pick" data-pick="1" aria-label="Controller"><optgroup label="Plant and floor controllers">${os.map(opt).join('')}</optgroup><optgroup label="FCU controllers">${fcu.map(opt).join('')}</optgroup></select>`;
  }
  const short = (t) => (t.eq || '').replace('.', ' ');
  function rowHtml(B, tg, t) {
    const io = B.io, p = !t.spare && io.pointOf(t);
    const isOut = t.io !== 'UI';
    const g = t.sig === 'mv' ? '<span class="lio-leds"><i></i><i></i><i></i></span>' : ['contact', 'relay'].includes(t.sig) || t.sig === 'pulse' ? '<i class="lio-led"></i>' : t.spare ? '<i class="lio-led off"></i>' : '<span class="lio-bar"><i></i></span>';
    const name = t.spare ? '<b>Spare</b><i>Not set up</i>' : `<b>${esc(short(t))}</b><i>${esc(t.desc)}</i>`;
    let o = '';
    if (isOut && p && p.ovr) {
      const opts = t.sig === 'mv' ? [['a', 'A'], ['0', '0'], ['1', '1'], ['2', '2'], ['3', '3']] : t.io === 'DO' ? [['a', 'AUTO'], ['0', 'OFF'], ['1', 'ON']] : [['a', 'AUTO'], ['m', 'HAND']];
      o = `<span class="lio-o seg">${opts.map(([v, l]) => `<button data-ov="${t.key}|${v}">${l}</button>`).join('')}</span>`;
    }
    const exp = LT.open1 === t.key;
    let more = '';
    if (exp) more = detailHtml(B, tg, t, p);
    const sp = t.spare ? '' : '<svg class="lio-sp" viewBox="0 0 64 16" preserveAspectRatio="none" aria-hidden="true"><polyline points=""/></svg>';
    return `<div class="lio io-${t.io} ${t.spare ? 'spare' : ''} ${exp ? 'exp' : ''}" data-k="${t.key}"><button class="lio-ch" data-row="${t.key}">${t.name}</button><span class="lio-nm" data-row="${t.key}">${name}</span><span class="lio-g">${g}${sp}</span><span class="lio-v">--</span>${o}${t.io === 'AO' && p && p.ovr ? `<input class="lio-sl" type="range" min="0" max="100" step="1" data-ovr="${t.key}" aria-label="Hand output">` : ''}${more}</div>`;
  }
  // A channel opened up: what it is, and what you can do from the laptop.
  function detailHtml(B, tg, t, p) {
    const io = B.io;
    const sig = t.spare ? 'Not set up' : t.sig === 'ntc' ? OS.CURVES[io.cfgOf(t)].name + ' sensor' : OS.SIG[t.sig].name;
    let h = `<div class="lio-more"><div class="kv2"><span>Terminal</span><b>${esc(tg.id)} ${t.name}</b><span>Set up as</span><b>${esc(sig)}</b>`;
    if (!t.spare) h += `<span>Device</span><b>${esc(t.dev)}</b>`;
    if ((t.sig === 'ntc' || t.sig === 'ma') && !t.spare) h += `<span>On the terminals</span><b class="lio-raw">--</b>`;
    const rem = !t.spare && io.remapped[io.cidOf(t)];
    if (rem) h += `<span>Moved</span><b>from ${esc(rem.from.split(':')[1])} (drawings marked up)</b>`;
    h += '</div>';
    // A temperature input's type: which curve the controller turns ohms into degrees with.
    if (t.sig === 'ntc' && !t.spare) {
      const cur = io.cfgOf(t);
      h += `<div class="lio-acts"><small>Input type${tg.via === 'service' ? '' : ' (plug in at the panel to change it)'}:</small><span class="seg lio-type">${Object.keys(OS.CURVES).map((k) => `<button ${tg.via === 'service' ? `data-utype="${t.key}|${k}"` : 'disabled'} class="${k === cur ? 'on' : ''}">${OS.CURVES[k].name}</button>`).join('')}</span><small class="lio-hint">At 21 °C: ${Object.keys(OS.CURVES).map((k) => `${OS.CURVES[k].name} ${OS.CURVES[k].at21}`).join(' · ')}</small></div>`;
    }
    // A 4–20 mA input's scaling: what 4 mA and 20 mA mean, in the point's units.
    if (t.sig === 'ma' && !t.spare) {
      const svc = tg.via === 'service', dis = svc ? '' : 'disabled';
      h += `<div class="lio-acts"><small>Scaling: 4 mA is the low end, 20 mA the high end${svc ? '' : ' (plug in at the panel to change it)'}:</small><span class="lio-rng"><input type="number" step="any" inputmode="decimal" data-rlo="${t.key}" value="${t.rng[0]}" ${dis} aria-label="Low end"><i>to</i><input type="number" step="any" inputmode="decimal" data-rhi="${t.key}" value="${t.rng[1]}" ${dis} aria-label="High end"><i>${esc(t.units || '')}</i>${svc ? `<button class="btn small" data-rset="${t.key}">Set</button>` : ''}</span></div>`;
    }
    if (tg.via === 'service' && !t.spare && t.sig !== 'mv') {
      const spares = io.ctl[tg.id].terms.filter((x) => x.spare && x.io === t.io);
      if (spares.length) h += `<div class="lio-acts"><small>Move this point onto a spare terminal (land its core there too):</small>${spares.map((s) => `<button class="btn small" data-remap="${t.key}|${s.key}">→ ${s.name}</button>`).join('')}</div>`;
    }
    return h + '</div>';
  }
  // What the controller makes of a channel, for its row.
  function disp(B, t) {
    const io = B.io;
    if (t.spare) {
      if (t.io !== 'UI' || !LT.meter) return { text: '—' };
      const V = LT.meter.volts(t.key + '.s');
      return { text: (V.dc || 0).toFixed(2) + ' V', raw: true };
    }
    const v = io.value(t);
    if (v === undefined) return { text: '--' };
    switch (t.sig) {
      case 'ntc': { const rtd = OS.CURVES[io.cfgOf(t)].rtd; return v <= -39.9 ? { text: rtd ? 'SHORT' : 'OPEN CCT', pct: 0, bad: true } : v >= 149.9 ? { text: rtd ? 'OPEN CCT' : 'SHORT', pct: 100, bad: true } : { text: f1(v) + ' °C', pct: ((v + 10) / 110) * 100 }; }
      case 'pot': return { text: (v >= 0 ? '+' : '') + f1(v) + ' K', pct: ((v + 3) / 6) * 100 };
      case 'ma': {
        const lo = t.rng[0], hi = t.rng[1], sp = hi - lo;
        if (v < lo - 0.03 * sp) return { text: 'UNDER RANGE', pct: 0, bad: true };
        if (v > hi + 0.03 * sp) return { text: 'OVER RANGE', pct: 100, bad: true };
        return { text: num(v, t.units), pct: ((v - lo) / sp) * 100 };
      }
      case 'vin': return { text: num(v, t.units), pct: (v / (t.vs * 10)) * 100 };
      case 'ao': return { text: f0(v) + ' %', pct: v };
      case 'mv': { const s = typeof v === 'string' ? ['Off', 'Low', 'Med', 'High'].indexOf(v) : v | 0; return { sp: s, text: ['OFF', 'LOW', 'MED', 'HIGH'][s] || String(v) }; }
    }
    if (typeof v === 'number') return { text: io.fmt(t, v), on: false, count: v };
    return { on: !!v, text: v ? 'ON' : 'OFF' };
  }
  const num = (v, u) => (Math.abs(v) >= 100 ? f0(v) : f1(v)) + (u ? ' ' + u : '');
  const ovrOf = (B, t) => {
    const p = B.io.pointOf(t), eq = B.eq[t.eq];
    if (!p || !eq) return undefined;
    const o = p.owner || eq, tag = p.otag || p.tag, x = o.ovr[tag];
    return x === undefined || x === null ? undefined : x;
  };

  // The last two minutes of every channel on the controller you are looking at, a sample each game second, so a
  // step change after you touch something shows as a step on its row.
  function sample(B, tg) {
    if (!tg) return;
    if (LT.histFor !== tg.id || LT.histB !== B) { LT.hist = {}; LT.histFor = tg.id; LT.histB = B; LT.histT = -1; LT.histN = 0; }
    const t0 = Math.floor(B.sim.t);
    if (t0 === LT.histT) { LT.drawn = LT.histN; return; }
    LT.histT = t0;
    LT.drawn = -1;
    LT.histN++;
    for (const t of B.io.ctl[tg.id].terms) {
      if (t.spare) continue;
      let v = B.io.value(t);
      if (typeof v === 'boolean') v = v ? 1 : 0;
      else if (typeof v === 'string') v = Math.max(0, ['Off', 'Low', 'Med', 'High'].indexOf(v));
      if (typeof v !== 'number' || !isFinite(v)) continue;
      const h = (LT.hist[t.key] = LT.hist[t.key] || []);
      h.push(v);
      if (h.length > 120) h.shift();
    }
  }
  function spark(t, h) {
    if (!h || h.length < 2) return '';
    const digital = ['contact', 'pulse', 'relay', 'mv'].includes(t.sig);
    let lo = Math.min(...h), hi = Math.max(...h);
    if (digital) { lo = 0; hi = t.sig === 'mv' ? 3 : 1; }
    // Do not blow small wobbles up into big swings.
    const min = t.sig === 'ntc' ? 1 : t.sig === 'ma' ? (t.rng[1] - t.rng[0]) * 0.04 : t.sig === 'ao' ? 4 : 0.2;
    if (hi - lo < min) { const m = (hi + lo) / 2; lo = m - min / 2; hi = m + min / 2; }
    const n = 120, x0 = 64 - ((h.length - 1) / (n - 1)) * 64, y = (v) => (15 - ((v - lo) / (hi - lo)) * 14).toFixed(1);
    let pts = '';
    h.forEach((v, i) => { const x = (x0 + (i / (n - 1)) * 64).toFixed(1); pts += digital && i ? `${x},${y(h[i - 1])} ${x},${y(v)} ` : `${x},${y(v)} `; });
    return pts.trim();
  }

  /* ---------- Live updates ---------- */
  function update(force) {
    const B = Bd();
    if (!LT.isOpen || !B) return;
    const tg = target();
    if (keyOf(B, tg) !== LT.key) { render(); return; }
    if (!LT.meter || LT.meter.B !== B) LT.meter = new OS.Meter(B);
    if (LT.app === 'io') {
      const io = B.io;
      sample(B, tg);
      for (const row of $$('.lio', $('#lt-body'))) {
        const t = io.byKey[row.dataset.k];
        if (!t) continue;
        const d = disp(B, t);
        const v = row.querySelector('.lio-v');
        if (v.textContent !== d.text) {
          if (!force && (d.on !== undefined || d.sp !== undefined || d.bad || row.classList.contains('bad'))) { row.classList.remove('chg'); void row.offsetWidth; row.classList.add('chg'); }
          v.textContent = d.text;
        }
        row.classList.toggle('bad', !!d.bad);
        const bar = row.querySelector('.lio-bar i');
        if (bar) bar.style.width = OS.clamp(d.pct || 0, 0, 100) + '%';
        const raw = row.querySelector('.lio-raw');
        if (raw) raw.textContent = io.rawText(t, io.value(t));
        const pl = row.querySelector('.lio-sp polyline');
        if (pl && (force || LT.drawn !== LT.histN)) pl.setAttribute('points', spark(t, LT.hist[t.key]));
        const led = row.querySelector('.lio-led');
        if (led && !t.spare) led.classList.toggle('on', !!d.on);
        if (d.sp !== undefined) row.querySelectorAll('.lio-leds i').forEach((el, i) => el.classList.toggle('on', d.sp === i + 1));
        // Overrides: which button is lit, and whether the row is in hand.
        const ov = ovrOf(B, t);
        row.classList.toggle('ovr', ov !== undefined);
        for (const b of row.querySelectorAll('[data-ov]')) {
          const k = b.dataset.ov.split('|')[1];
          const on = k === 'a' ? ov === undefined : k === 'm' ? ov !== undefined : t.sig === 'mv' ? ov === +k : ov === (k === '1');
          b.classList.toggle('on', on);
        }
        const sl = row.querySelector('.lio-sl');
        if (sl) { sl.hidden = ov === undefined; if (ov !== undefined && document.activeElement !== sl) sl.value = ov; }
      }
    }
  }
  // The building reacting while you look elsewhere: a count on the laptop's buttons, and a ripple line for each new
  // effect, until you look at the Events app.
  function ripples(B) {
    const tr = B.trail;
    if (!tr) return;
    if (LT.rB !== B) { LT.rB = B; LT.seen = tr.count; LT.shown = tr.count; hideRipple(); }
    if (LT.isOpen && LT.app === 'events') LT.seen = tr.count;
    const n = Math.max(0, tr.count - LT.seen);
    for (const el of [$('#d-laptop'), $('#sc-tray [data-tool="laptop"]')]) {
      if (!el) continue;
      let b = el.querySelector('.badge');
      if (!n) { if (b) b.remove(); continue; }
      if (!b) { b = document.createElement('i'); b.className = 'badge'; el.appendChild(b); }
      const s = n > 99 ? '99+' : String(n);
      if (b.textContent !== s) b.textContent = s;
    }
    if (tr.count > LT.shown) {
      LT.shown = tr.count;
      if (!(LT.isOpen && LT.app === 'events') && tr.last) showRipple(B, tr.last);
    }
  }
  function showRipple(B, { e, ch }) {
    let r = $('#ripple');
    if (!r) {
      r = document.createElement('button');
      r.id = 'ripple';
      r.className = 'ripple';
      r.setAttribute('aria-live', 'polite');
      r.onclick = () => { hideRipple(); LT.open('events'); };
      $('#app').appendChild(r);
    }
    const dt = e.t - ch.t0, ago = dt < 60 ? `+${f0(dt)} s` : `+${Math.floor(dt / 60)} min`;
    const where = e.loc && OS.LAYOUT ? (OS.LAYOUT.flatMap((x) => x.cells).find((c) => c.id === e.loc) || {}).name : '';
    r.className = 'ripple k-' + (e.kind || 'pt');
    r.innerHTML = `<i class="rp-dot"></i><span class="rp-t">${ago}</span><span class="rp-x">${esc(e.text)}</span>${where ? `<span class="rp-w">${esc(where)}</span>` : ''}`;
    r.hidden = false;
    clearTimeout(LT.rpT);
    LT.rpT = setTimeout(hideRipple, 6000);
  }
  function hideRipple() { const r = $('#ripple'); if (r) r.hidden = true; }
  LT.frame = (dt) => {
    const B0 = Bd();
    if (B0) ripples(B0);
    if (!LT.isOpen) return;
    LT.acc += dt || 0.1;
    const B = Bd();
    if (!B) return;
    const tg = target();
    const busy = LT.selBusy && document.activeElement && document.activeElement.tagName === 'SELECT' && $('#laptop').contains(document.activeElement);
    if (!busy) LT.selBusy = false;
    if (keyOf(B, tg) !== LT.key && !busy) { render(); return; }
    // Events and the head end's lists redraw once a second; the I/O and the program every frame; a graphics page keeps
    // itself live through its bindings, so it is not redrawn (its drop-down stays open while you choose).
    if (LT.app === 'io') update(false);
    else if (LT.app === 'eq') updEq(B);
    else if (LT.app === 'prog' && OS.Program) OS.Program.update(B, tg.id);
    else if (LT.app === 'head' && LT.htab === 'trends') { if (LT.acc > 2 && !busy) { LT.acc = 0; drawTrends(B); } }
    else if (LT.app === 'head' && LT.htab === 'gfx') { /* live through LT.binder */ }
    else if (LT.acc > 1 && !busy) { LT.acc = 0; LT.key = ''; render(); }
    if (LT.app === 'head' && LT.binder) LT.binder();
  };

  /* ---------- Points: one piece of kit as the head end sees it ---------- */
  // Show a piece of kit's points. Quiet: just get them ready for when the laptop is opened.
  LT.showEq = (id, quiet) => {
    LT.eqId = id;
    LT.key = '';
    if (!quiet) { LT.app = 'eq'; LT.open(); }
    else if (LT.isOpen) { LT.app = 'eq'; render(); }
    else LT.app = 'eq';
  };
  const ptOvr = (eq, p) => { const o = p.owner || eq, x = o.ovr[p.otag || p.tag]; return x === undefined || x === null ? undefined : x; };
  // The equipment a controller runs (not the parts of a bigger unit, not network kit), for its Points tab.
  function eqOn(B, ctl) {
    const n = B.net.node(ctl);
    if (!n || n.kind === 'fcu') return [];
    return Object.values(B.eq).filter((e) => e.node === ctl && !e.id.includes('.') && e.type !== 'netnode' && e.points && e.points().length).sort((a, b) => b.points().length - a.points().length);
  }
  function eqHtml(B, eq) {
    if (!eq) return '';
    const stale = eq.node && !B.net.commsOK(eq.node);
    let h = `<div class="lt-hd"><div class="lt-who"><b>${esc(eq.name)}</b><small>${esc(eq.id)}${eq.node ? ' · on ' + esc(eq.node) : ''}${stale ? ' · <span class="bad">no comms</span>' : ''}</small></div></div>`;
    const st = eq.status ? eq.status() : [];
    if (st.length) h += `<div class="eq-st">${st.map((r) => `<div class="nrow"><span>${esc(r[0])}</span><b class="${/TRIP|LOCK|FAIL|CLOSED|LOST|WET|FIRE|OFF —|NO |DEAD/.test(String(r[1])) ? 'bad' : ''}" data-st="${esc(r[0])}">${esc(String(r[1]))}</b></div>`).join('')}</div>`;
    const pts = eq.points();
    if (pts.length) {
      h += '<div class="lt-sec">BMS points</div>';
      for (const p of pts) {
        const key = eq.id + '|' + p.tag;
        let o = '';
        if (p.ovr && !stale) {
          const opts = p.ovr === 'bool' ? [['a', 'AUTO'], ['0', 'OFF'], ['1', 'ON']] : p.ovr === 'fan' ? [['a', 'A'], ['0', '0'], ['1', '1'], ['2', '2'], ['3', '3']] : [['a', 'AUTO'], ['m', 'HAND']];
          o = `<span class="lio-o seg">${opts.map(([v, l]) => `<button data-pov="${key}|${v}">${l}</button>`).join('')}</span>${p.ovr !== 'bool' && p.ovr !== 'fan' ? `<input class="lio-sl" type="range" min="${p.ovr === 'pct' ? 0 : p.min}" max="${p.ovr === 'pct' ? 100 : p.max}" step="${p.ovr === 'pct' ? 1 : 0.5}" data-povr="${key}" aria-label="Hand value">` : ''}`;
        }
        h += `<div class="lio io-pt" data-pt="${key}"><span class="lio-ch pt">${esc(p.kind)}</span><span class="lio-nm"><b>${esc(p.tag)}</b><i>${esc(p.desc)}</i></span><span class="lio-g"></span><span class="lio-v">--</span>${o}</div>`;
      }
    }
    const acts = (eq.actions ? eq.actions() : []).map((a, i) => [a, i]).filter(([a]) => a.show !== false);
    if (acts.length) h += `<div class="lt-sec">Commands</div><div class="lio-acts">${acts.map(([a, i]) => `<button class="btn small" data-cmd="${i}">${esc(a.label)}</button>`).join('')}</div>`;
    return h;
  }
  function updEq(B) {
    const eq = B.eq[LT.eqId], body = $('#lt-body');
    if (!eq || !body) return;
    const stale = eq.node && !B.net.commsOK(eq.node);
    const pts = eq.points();
    for (const row of $$('[data-pt]', body)) {
      const tag = row.dataset.pt.split('|')[1], p = pts.find((x) => x.tag === tag);
      if (!p) continue;
      let v;
      try { v = p.get(); } catch (e) { v = undefined; }
      const txt = stale ? '??' : typeof v === 'boolean' ? (v ? 'ON' : 'OFF') : typeof v === 'number' ? (isFinite(v) ? (Math.abs(v) >= 100 ? f0(v) : f1(v)) + (p.units ? ' ' + p.units : '') : '--') : v == null ? '--' : String(v);
      const el = row.querySelector('.lio-v');
      if (el.textContent !== txt) el.textContent = txt;
      const ov = ptOvr(eq, p);
      row.classList.toggle('ovr', ov !== undefined);
      row.classList.toggle('stale', !!stale);
      for (const b of row.querySelectorAll('[data-pov]')) {
        const k = b.dataset.pov.split('|')[2];
        b.classList.toggle('on', k === 'a' ? ov === undefined : k === 'm' ? ov !== undefined : p.ovr === 'fan' ? ov === +k : ov === (k === '1'));
      }
      const sl = row.querySelector('.lio-sl');
      if (sl) { sl.hidden = ov === undefined; if (ov !== undefined && document.activeElement !== sl) sl.value = ov; }
    }
    const st = eq.status ? eq.status() : [];
    for (const el of $$('[data-st]', body)) { const r = st.find((x) => x[0] === el.dataset.st); if (r && el.textContent !== String(r[1])) el.textContent = String(r[1]); }
  }
  function eqOverride(B, d) {
    const [id, tag, v] = d.split('|'), eq = B.eq[id], p = eq && eq.points().find((x) => x.tag === tag);
    if (!p) return;
    const o = p.owner || eq, k = p.otag || p.tag;
    if (B.trail) B.trail.act(`${id} ${tag} ${v === 'a' ? 'released to auto' : v === 'm' ? 'put in hand' : 'overridden ' + (p.ovr === 'bool' ? (v === '1' ? 'ON' : 'OFF') : v)} from the head end`, { eq: id });
    if (v === 'a') delete o.ovr[k];
    else if (v === 'm') { let cur; try { cur = p.get(); } catch (e) { cur = 0; } o.ovr[k] = typeof cur === 'number' && isFinite(cur) ? cur : 50; }
    else o.ovr[k] = p.ovr === 'bool' ? v === '1' : +v;
    if (B.st) B.st['ovr:' + id + '|' + tag] = true;
  }

  /* ---------- Network: what the controller sees on its comms ---------- */
  const dotOf = (st) => (st === 'ok' ? 'ok' : st === 'flaky' || st === 'stale' ? 'warn' : 'bad');
  function netKey(B, tg) {
    if (!tg) return '';
    const nd = B.net.node(tg.id);
    const z = nd.kind === 'fcu' ? nd.eq : null;
    const tr = nd.kind === 'fc' ? B.net.trunks.filter((t) => t.fc === tg.id) : nd.kind === 'fcu' ? [nd.trunk] : [];
    return [nd.status, nd.lstatus, z && JSON.stringify([z.hand.net || '', z.faults.baud, z.faults.macDup]), tr.map((t) => t.ids.map((i) => B.net.node(i).lstatus).join(',') + JSON.stringify(B.net.trunkState(t))).join('/')].join(';');
  }
  function netHtml(B, tg) {
    if (!tg) return '';
    const net = B.net, nd = net.node(tg.id), r = reach(B, tg);
    let h = `<div class="lt-hd"><div class="lt-who"><b>${esc(ctlName(B, tg.id))}</b><small>${nd.kind === 'os' ? 'BACnet/IP' : 'BACnet MS/TP'} · device ${devInst(nd)}</small></div></div>`;
    if (!r.ok) return h + `<div class="lt-dead"><svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 1018 0 9 9 0 00-18 0M6 6l12 12"/></svg><p>${esc(r.why)}</p></div>`;
    const row = (k, v, st) => `<div class="nrow"><span>${esc(k)}</span><b class="${st || ''}">${esc(v)}</b></div>`;
    if (nd.kind === 'os') {
      h += row('Head end sees it', nd.status.toUpperCase(), dotOf(nd.status));
      h += row('Failed polls', nd.polls ? f0((100 * nd.errors) / nd.polls) + ' %' : '—');
      return h + '<p class="lt-note">An outstation talks BACnet over Ethernet to the switch in the comms room, and on to the head end.</p>';
    }
    if (nd.kind === 'fc') {
      h += row('Riser trunk', `MS/TP to the router · MAC ${nd.mac}`);
      h += row('Head end sees it', nd.status.toUpperCase(), dotOf(nd.status));
      h += row('Talks to the plant outstations', net.peerOK(tg.id) ? 'Yes' : 'No — holding the last outside air temperature', net.peerOK(tg.id) ? 'ok' : 'bad');
      for (const tr of net.trunks.filter((t) => t.fc === tg.id)) h += trunkSvg(B, tr, tg.via === 'service');
      return h + (tg.via === 'service' ? '<p class="lt-note">Tap an FCU to talk to it through this controller. Its own trunk works even when the head end cannot see the floor.</p>' : '');
    }
    // An FCU controller: its comms settings, which you can correct from here when you are plugged in.
    const z = nd.eq, hn = z.hand.net, s = net.trunkState(nd.trunk);
    const baud = z.faults.baud || hn === 'baud', swap = z.faults.polarity || hn === 'swap';
    h += row('Its floor controller sees it', nd.lstatus.toUpperCase(), dotOf(nd.lstatus));
    h += row('Head end sees it', nd.status.toUpperCase(), dotOf(nd.status));
    const local = tg.via !== 'net';
    h += `<div class="nrow"><span>Baud rate</span><b class="${baud ? 'bad' : ''}">${baud ? '38,400 bit/s' : '76,800 bit/s'}</b>${baud && local ? `<button class="btn small" data-fix="baud|${z.id}">Set 76,800</button>` : ''}</div>`;
    const mac = z.faults.macDup ? (z.mac === 1 ? 2 : z.mac - 1) : z.mac;
    h += `<div class="nrow"><span>MS/TP address</span><b class="${z.faults.macDup ? 'bad' : ''}">${mac}${z.faults.macDup ? ' — the same as the next FCU' : ''}</b>${z.faults.macDup && local ? `<button class="btn small" data-fix="mac|${z.id}">Set ${z.mac}</button>` : ''}</div>`;
    if (nd.idx === nd.trunk.ids.length - 1) h += row('End-of-line terminator', s.noTerm ? 'Not fitted' : '120 Ω fitted', s.noTerm ? 'bad' : 'ok');
    if (swap) h += row('Trunk polarity', 'Reversed — the controller hears nothing it understands', 'bad');
    h += trunkSvg(B, nd.trunk, false, tg.id);
    return h + (local ? '' : '<p class="lt-note">Over the network you can look, but settings are changed plugged in at the controller.</p>');
  }
  // A trunk as a picture: the floor controller, five FCUs on the daisy chain, the terminator at the far end.
  function trunkSvg(B, tr, pick, me) {
    const net = B.net, s = net.trunkState(tr), n = tr.ids.length, W = 400, x0 = 46, dx = (W - x0 - 46) / (n - 1);
    let g = `<rect x="4" y="22" width="34" height="30" rx="4" class="nfc"/><text x="21" y="41" class="nt c">${esc(tr.fc)}</text><path d="M38 37H${x0 + dx * (n - 1)}" class="nline"/>`;
    tr.ids.forEach((id, i) => {
      const nd = net.node(id), x = x0 + dx * i, cls = dotOf(nd.lstatus);
      g += `<g class="nfcu ${cls} ${id === me ? 'me' : ''}" ${pick ? `data-sub="${id}"` : `data-netpick="${id}"`}><circle cx="${x}" cy="37" r="13"/><text x="${x}" y="41" class="nt c">${nd.eq.mac}</text><text x="${x}" y="66" class="nt c s">${id.replace(/^FCU-\d+-/, '')}</text></g>`;
    });
    const tx = x0 + dx * (n - 1) + 20;
    g += s.noTerm ? `<path d="M${tx - 6} 30l12 14M${tx + 6} 30l-12 14" class="nbad"/>` : `<rect x="${tx - 6}" y="31" width="14" height="12" rx="3" class="nterm"/>`;
    return `<div class="lt-sec">Trunk ${tr.id} · ${tr.wing === 'N' ? 'north' : 'south'} wing · 76,800 bit/s</div><svg class="ntrunk" viewBox="0 0 ${W} 74">${g}</svg>`;
  }
  function fixSetting(B, d) {
    const [what, id] = d.split('|'), z = B.eq[id];
    if (!z) return;
    if (B.trail) B.trail.act(what === 'baud' ? `Set ${id} to 76,800 baud from the laptop` : `Gave ${id} its own MS/TP address from the laptop`, { eq: id });
    if (what === 'baud') { if (z.hand.net === 'baud') delete z.hand.net; z.faults.baud = false; }
    if (what === 'mac') z.faults.macDup = false;
    B.net.trunks.forEach((t) => B.net.trunkState(t));
    if (B.st) B.st['fix:' + what + ':' + id] = true;
    OS.UI.toast(what === 'baud' ? `${id} now talks at 76,800 bit/s.` : `${id} has its own address again.`, 'green');
  }

  /* ---------- Events ---------- */
  // Point to point: the commissioning sheet for an FCU controller, ticking as each point is proved.
  function checksHtml(B, tg) {
    const C = B.checks, rows = C && tg ? C.rows(tg.id) : [];
    if (!rows.length) return '<div class="lt-empty"><p>Point-to-point checks are kept for FCU controllers.</p></div>';
    const n = rows.filter((r) => r.ok).length;
    let h = `<div class="lt-hd"><div class="lt-who"><b>${esc(tg.id)} · point to point</b><small>${n} of ${rows.length} proved${n === rows.length ? ' — ready to sign off' : ''}</small></div></div><div class="ck-bar"><i style="width:${((100 * n) / rows.length).toFixed(0)}%"></i></div>`;
    for (const [lab, out] of [['Inputs', false], ['Outputs · hand them on the I/O tab', true]]) {
      h += `<div class="lt-sec">${lab}</div>`;
      for (const r of rows.filter((x) => x.out === out)) h += `<div class="ck ${r.ok ? 'ok' : ''}"><span class="ck-box"><svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-11"/></svg></span><span class="ck-ch">${esc(r.io)}</span><span class="ck-x"><b>${esc(r.desc)}</b><i>${esc(r.how)}</i></span></div>`;
    }
    return h + '<p class="lt-note">A point is ticked only when it really works: what you do in the room shows on its input, or the right device follows its output. Release everything to AUTO when you are done.</p>';
  }
  function eventsHtml(B) {
    const tr = B.trail;
    if (!tr || !tr.chains.length) return '<div class="lt-empty"><svg viewBox="0 0 24 24"><path d="M4 12h4l3-8 4 16 3-8h2"/></svg><p>Change something — pull a core, flip a breaker, override an output — and everything the building does about it shows up here, wherever it happens.</p></div>';
    const clock = (t) => OS.hhmm(t);
    const off = (dt) => (dt < 60 ? `+${f0(dt)} s` : `+${Math.floor(dt / 60)} m ${f0(dt % 60)} s`);
    return tr.chains.map((ch, i) => {
      const live = i === 0 && tr.watching;
      const rows = ch.events.length ? ch.events.map((e) => `<div class="ev-r k-${e.kind}"><span class="ev-t">${off(e.t - ch.t0)}</span><span class="ev-x">${esc(e.text)}</span>${e.loc ? `<button class="ev-go" data-go="${e.loc}|${e.eq || ''}" aria-label="Go there"><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></button>` : ''}</div>`).join('') : `<div class="ev-r none"><span class="ev-x">${live ? 'Watching… nothing has reacted yet.' : 'Nothing reacted.'}</span></div>`;
      return `<div class="ev ${i === 0 ? 'cur' : 'old'}"><div class="ev-h"><b>${esc(ch.text)}</b><small>${clock(ch.t0)}${live ? ` · watching ${OS.dur(tr.left())}` : ''}</small></div>${rows}${ch.quiet ? `<div class="ev-r none"><span class="ev-x">…and ${ch.quiet} more</span></div>` : ''}</div>`;
    }).join('');
  }

  /* ---------- The head end: alarms and graphics ---------- */
  // Every room with a graphic (not the HTML pages), worked out once per building.
  function pages() {
    const B = Bd();
    if (LT.pagesFor === B) return LT.pageList;
    LT.pagesFor = B;
    LT.pageList = (OS.LAYOUT || []).flatMap((r) => r.cells).filter((c) => {
      if (!c.view || !OS.VIEWS[c.view] || c.locked) return false;
      try { const v = OS.VIEWS[c.view](B, OS.UI, c); return !v.html && !!v.svg; } catch (e) { return false; }
    });
    return LT.pageList;
  }
  function headHtml(B) {
    let h = `<div class="lt-sub"><button data-htab="alarms" class="${LT.htab === 'alarms' ? 'on' : ''}">Alarms <i>${B.sim.alarms.count() || ''}</i></button>${[['gfx', 'Graphics'], ['points', 'Points'], ['trends', 'Trends']].map(([k, l]) => `<button data-htab="${k}" class="${LT.htab === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    if (LT.htab === 'alarms') {
      const al = B.sim.alarms.list.filter((a) => a.active).slice(0, 40);
      h += al.length ? al.map((a) => `<div class="al p${a.pri}"><i></i><span><b>${esc(a.text)}</b><small>${OS.hhmm(a.t)}${a.ack ? ' · acknowledged' : ''}</small></span>${a.loc ? `<button class="ev-go" data-go="${a.loc}|" aria-label="Go there"><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></button>` : ''}</div>`).join('') : '<div class="lt-empty"><p>No alarms. The building is happy — for now.</p></div>';
      return h;
    }
    const ps = pages();
    const cur = ps.find((c) => c.id === LT.hpage) || ps.find((c) => OS.UI.cell && c.id === OS.UI.cell.id) || ps[0];
    LT.hpage = cur.id;
    h += `<select class="lt-pick wide" data-page="1" aria-label="Graphics page">${ps.map((c) => `<option value="${c.id}" ${c.id === cur.id ? 'selected' : ''}>${esc(c.title || c.id)}</option>`).join('')}</select>`;
    let v = null;
    try { v = OS.VIEWS[cur.view](B, OS.UI, cur); } catch (e) { v = null; }
    LT.pageG = null;
    LT.pageTrends = null;
    // The page's points: each piece of kit, opening its points (with overrides) on the Points tab.
    if (LT.htab === 'points') {
      const ids = (v && v.equips ? v.equips() : []).filter((id) => B.eq[id]);
      if (!ids.length) return h + '<div class="lt-empty"><p>No points on this page.</p></div>';
      return h + `<div class="hp-list">${ids.map((id) => { const e = B.eq[id]; let st = ''; try { const r = e.status(); st = Array.isArray(r) && r[0] ? r[0][1] : ''; } catch (er) { st = ''; } return `<button class="hp-row" data-heq="${id}"><b>${esc(id.replace(/^NET:/, ''))}</b><span>${esc(e.name)}</span><small>${esc(String(st))}</small><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></button>`; }).join('')}</div>`;
    }
    // The page's trend logs.
    if (LT.htab === 'trends') {
      const groups = (v && v.trends) || [];
      LT.pageTrends = groups;
      if (!groups.length) return h + '<div class="lt-empty"><p>No trends logged for this page.</p></div>';
      const span = OS.UI.span || 6 * 3600;
      return h + `<div class="spans">${[[3600, '1 h'], [6 * 3600, '6 h'], [24 * 3600, '24 h']].map(([sp, l]) => `<button class="btn small ${span === sp ? 'primary' : ''}" data-hspan="${sp}">${l}</button>`).join('')}</div>${groups.map((g, i) => `<canvas class="chart lt-chart" id="ltch${i}"></canvas>`).join('')}`;
    }
    if (!v || v.html || !v.svg) return h + '<div class="lt-empty"><p>No graphic for this page.</p></div>';
    LT.pageG = v.G;
    // A read-only copy of the page: ids renamed so they do not clash with the room on screen.
    return h + `<div class="lt-gfx" data-goroom="${cur.id}">${v.svg.replace(/\sid="/g, ' data-xid="')}</div><p class="lt-note">Live from the head end. Tap the page to go there.</p>`;
  }
  function bindPage(B) {
    const root = $('.lt-gfx', $('#lt-body'));
    LT.binder = root && LT.pageG ? OS.UI.makeBinder(root, B, LT.pageG) : null;
    if (LT.binder) LT.binder();
    drawTrends(B);
  }
  function drawTrends(B) {
    if (!LT.pageTrends || !OS.drawChart) return;
    LT.pageTrends.forEach((g, i) => { const c = $('#ltch' + i); if (c) OS.drawChart(c, B, g, OS.UI.span || 6 * 3600); });
  }
  // From a room: its graphic, points or trends on the head end.
  LT.head = (tab, page) => { LT.app = 'head'; LT.htab = tab || 'gfx'; if (page) LT.hpage = page; LT.key = ''; LT.open(); };

  /* ---------- Clicks ---------- */
  function onClick(e) {
    const B = Bd();
    const t = e.target.closest('[data-app],[data-ov],[data-row],[data-remap],[data-utype],[data-rset],[data-go],[data-htab],[data-hspan],[data-heq],[data-goroom],[data-sub],[data-fix],[data-netpick],[data-pov],[data-cmd],[data-eqpick]');
    if (!t || !B) return;
    const d = t.dataset;
    if (d.app) { LT.app = d.app; LT.key = ''; render(); return; }
    if (d.htab) { LT.htab = d.htab; LT.key = ''; render(); return; }
    if (d.hspan) { OS.UI.span = +d.hspan; LT.key = ''; render(); return; }
    if (d.heq) { LT.showEq(d.heq); return; }
    if (d.go) {
      const [loc, eq] = d.go.split('|');
      // Going there: put the laptop down so you can see where you are.
      LT.close();
      if (OS.Scene && OS.Scene.open) OS.Scene.close();
      OS.UI.goLoc(loc);
      if (eq && B.eq[eq]) setTimeout(() => OS.UI.openEq(eq), 120);
      return;
    }
    if (d.goroom) { LT.close(); if (OS.Scene && OS.Scene.open) OS.Scene.close(); OS.UI.goLoc(d.goroom); return; }
    if (d.sub !== undefined) { LT.sub = d.sub || null; LT.app = d.sub ? 'io' : LT.app; LT.key = ''; render(); return; }
    if (d.netpick) { LT.pick = d.netpick; LT.app = 'io'; LT.key = ''; render(); return; }
    if (d.fix) { fixSetting(B, d.fix); LT.key = ''; render(); return; }
    if (d.pov) { eqOverride(B, d.pov); updEq(B); return; }
    if (d.eqpick) { LT.eqId = d.eqpick; LT.eqLocal = true; LT.key = ''; render(); return; }
    if (d.cmd !== undefined) { const eq = B.eq[LT.eqId], a = eq && eq.actions()[+d.cmd]; if (a) { if (B.trail) B.trail.act(`${eq.id}: ${a.label} from the BMS`, { eq: eq.id }); const r = a.fn(); if (typeof r === 'string' && r) OS.UI.toast(esc(r)); LT.key = ''; render(); } return; }
    const tg = target();
    if (d.row) {
      LT.open1 = LT.open1 === d.row ? null : d.row;
      LT.focusKey = d.row;
      LT.key = '';
      render();
      if (OS.Scene && OS.Scene.open && tg.via === 'service') OS.Scene.focus(d.row);
      return;
    }
    if (d.ov) {
      const [key, v] = d.ov.split('|'), io = B.io, term = io.byKey[key], p = io.pointOf(term), eq = B.eq[term.eq];
      if (!reach(B, tg).ok) return;
      const o = p.owner || eq, tag = p.otag || p.tag;
      const word = v === 'a' ? 'released to auto' : v === 'm' ? 'put in hand' : term.sig === 'mv' ? `forced to speed ${v}` : v === '1' ? 'forced ON' : 'forced OFF';
      if (B.trail) B.trail.act(`${short(term)} ${p.desc.toLowerCase()} ${word} from the laptop`, { eq: term.eq });
      if (v === 'a') delete o.ovr[tag];
      else if (v === 'm') o.ovr[tag] = typeof p.get() === 'number' ? p.get() : 50;
      else o.ovr[tag] = term.sig === 'mv' ? +v : v === '1';
      if (B.st) B.st['ovr:' + term.eq + '|' + p.tag] = true;
      update(true);
      return;
    }
    if (d.utype) {
      const [key, k] = d.utype.split('|'), io = B.io, term = io.byKey[key];
      if (!term || io.cfgOf(term) === k) return;
      if (io.setType(key, k)) {
        if (B.trail) B.trail.act(`${short(term)} ${term.tag} (${term.name}) set up for a ${OS.CURVES[k].name} sensor`, { eq: term.eq });
        if (B.st) B.st['utype:' + io.cidOf(term)] = k;
        OS.UI.toast(`${term.name} now reads with the ${OS.CURVES[k].name} curve.`, 'green');
      }
      LT.key = '';
      render();
      return;
    }
    if (d.rset) {
      const key = d.rset, io = B.io, term = io.byKey[key], row = t.closest('.lio');
      const lo = parseFloat(row.querySelector('[data-rlo]').value), hi = parseFloat(row.querySelector('[data-rhi]').value);
      if (!term || !isFinite(lo) || !isFinite(hi) || hi <= lo) { OS.UI.toast('The high end has to be above the low end.', 'amber'); return; }
      if (io.setRange(key, lo, hi)) {
        if (B.trail) B.trail.act(`${short(term)} ${term.tag} (${term.name}) scaled ${io.rangeText([lo, hi], term.units)} = 4–20 mA`, { eq: term.eq });
        if (B.st) B.st['urange:' + io.cidOf(term)] = [lo, hi];
        OS.UI.toast(`${term.name} now reads 4–20 mA as ${io.rangeText([lo, hi], term.units)}.`, 'green');
      }
      LT.key = '';
      render();
      return;
    }
    if (d.remap) {
      const [a, b] = d.remap.split('|'), io = B.io, ta = io.byKey[a];
      const name = short(ta) + ' ' + ta.tag;
      if (B.trail) B.trail.act(`Moved ${name} from ${ta.name} to ${io.byKey[b].name} in the controller`, { eq: ta.eq });
      if (io.remap(a, b)) {
        LT.open1 = null;
        LT.focusKey = b;
        if (B.st) B.st['remap:' + io.cidOf(io.byKey[b])] = true;
        OS.UI.toast(`${name} now reads ${io.byKey[b].name}. Make sure its core is landed there too.`, 'green');
      }
      LT.key = '';
      render();
      if (OS.Scene && OS.Scene.open) OS.Scene.focus(b);
    }
  }
  function onInput(e) {
    const B = Bd(), t = e.target;
    if (!B) return;
    if (t.dataset.pick) { LT.pick = t.value; LT.key = ''; render(); return; }
    if (t.dataset.page) { LT.hpage = t.value; LT.key = ''; render(); return; }
    if (t.dataset.povr) {
      const [id, tag] = t.dataset.povr.split('|'), eq = B.eq[id], p = eq && eq.points().find((x) => x.tag === tag);
      if (p) { const o = p.owner || eq; o.ovr[p.otag || p.tag] = +t.value; updEq(B); }
      return;
    }
    if (t.dataset.ovr) {
      const term = B.io.byKey[t.dataset.ovr], p = B.io.pointOf(term), eq = B.eq[term.eq];
      const o = p.owner || eq, tag = p.otag || p.tag;
      o.ovr[tag] = +t.value;
      const v = t.closest('.lio').querySelector('.lio-v');
      if (v) v.textContent = f0(+t.value) + ' %';
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
