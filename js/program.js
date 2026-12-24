/* Outstation — the FCU controller's program, live on the laptop: its function blocks as an engineering tool shows
   them, values flowing along the links as the controller runs. Tap a block to see what feeds it, follow its inputs
   upstream, and change its settings; download the standard strategy to put everything back. */
(function (G) {
  const OS = G.OS;
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const { f0, f1 } = OS;

  const BW = 214, PH = 15, TOP = 26;
  const PR = (OS.Program = { sel: null, Z: null, id: null, wide: false });
  const FAM = { ui: 'in', nv: 'in', sys: 'in', add: 'math', sub: 'math', max: 'math', and: 'logic', or: 'logic', gt: 'logic', lt: 'logic', sel: 'sw', msel: 'sw', tmr: 'math', pid: 'loop', hys: 'loop', stg: 'loop', avo: 'out', ao: 'out', mvo: 'out', dout: 'out' };
  const PIN = { sel: { s: 'when', a: 'then', b: 'else' }, tmr: { a: 'while' }, msel: { off: 'off', occ: 'occupied', day: 'day', night: 'night' } };
  const pinLab = (type, p) => (PIN[type] && PIN[type][p]) || p;
  const SPEEDS = ['Off', 'Low', 'Med', 'High'];

  function geom(def) {
    if (def._g) return def._g;
    const g = {};
    for (const d of def.blocks) {
      const L = OS.FB[d.type], n = L.pins.length;
      g[d.id] = { x: d.x, y: d.y, w: BW, h: n ? TOP + n * PH + 8 : 40, n, pins: L.pins };
    }
    def._g = g;
    return g;
  }
  const pinY = (g, q) => g.y + TOP + 4 + q * PH;
  const outY = (g) => g.y + 20;

  // A block's output, in words.
  function fmtOut(S, b) {
    const v = S.v[b.j];
    if (S.isB[b.j]) return v !== 0 ? 'ON' : 'OFF';
    if (b.id === 'STG' || b.id === 'FAN' || b.id === 'UFN' || b.id === 'PRE' || b.id === 'MNF') return SPEEDS[v | 0] || f0(v);
    if (b.def.type === 'tmr') return v > 3600 ? '> 1 h' : f0(v) + ' s';
    return (Math.abs(v) >= 100 ? f0(v) : f1(v)) + (b.def.u && b.def.u !== 's' ? ' ' + b.def.u : '');
  }

  /* ---------- The diagram ---------- */
  function svgOf(S) {
    const def = S.def, g = geom(def);
    let links = '', blocks = '';
    for (const r of def.regions || []) blocks += `<text class="fb-reg" x="${r[0]}" y="16">${esc(r[1])}</text>`;
    for (const b of S.blocks) {
      const G2 = g[b.id], d = b.def, type = d.type, x = G2.x, y = G2.y;
      let pins = '';
      b.L.pins.forEach((p, q) => {
        const py = pinY(G2, q), P = S.pinOf(b.id, p), std = S.stdPin(b.id, p);
        const edited = (b.id + '.' + p) in S.edits;
        pins += `<circle class="fb-pin" cx="${x}" cy="${py}" r="2.6"/>`;
        if (P.neg) pins += `<circle class="fb-neg" cx="${x - 5}" cy="${py}" r="3.6"/>`;
        pins += `<text class="fb-pl" x="${x + 7}" y="${py + 3.5}">${esc(pinLab(type, p))}</text>`;
        if (!P.src && P.linked) pins += `<text class="fb-k ${edited ? 'ed' : ''}" x="${x + 62}" y="${py + 3.5}">= ${esc(String(P.k))}</text>`;
        else if (!P.src) pins += `<text class="fb-k dim" x="${x + 62}" y="${py + 3.5}">(${esc(String(b.L.ins[p] === true ? 'ON' : b.L.ins[p] === false ? 'OFF' : b.L.ins[p]))})</text>`;
        if (P.src) {
          const s = g[P.src], x1 = s.x + s.w, y1 = outY(s), x2 = x - (P.neg ? 9 : 2), y2 = py;
          const dx = Math.max(40, Math.abs(x2 - x1) * 0.45);
          links += `<path class="fl ${edited ? 'ed' : ''}" data-src="${S.by[P.src].j}" d="M${x1} ${y1}C${x1 + dx} ${y1} ${x2 - dx} ${y2} ${x2} ${y2}"/>`;
        }
        void std;
      });
      const ed = Object.keys(S.edits).some((k) => k.startsWith(b.id + '.') || k.startsWith(b.id + ':'));
      blocks += `<g class="fb f-${FAM[type]} ${PR.sel === b.id ? 'sel' : ''} ${ed ? 'ed' : ''}" data-fb="${b.id}">
        <rect class="fb-b" x="${x}" y="${y}" width="${BW}" height="${G2.h}" rx="6"/>
        <path class="fb-h" d="M${x} ${y + 6}a6 6 0 016 -6h${BW - 12}a6 6 0 016 6v12h-${BW}z"/>
        <text class="fb-t" x="${x + 8}" y="${y + 13}">${esc(d.t.length > 30 ? d.t.slice(0, 29) + '…' : d.t)}</text>
        ${pins}
        <rect class="fb-vb" x="${x + BW - 74}" y="${y + G2.h - 22}" width="68" height="16" rx="4"/>
        <text class="fb-v" data-j="${b.j}" x="${x + BW - 10}" y="${y + G2.h - 10}" text-anchor="end">--</text>
        <circle class="fb-o" data-oj="${b.j}" cx="${x + BW}" cy="${y + 20}" r="4.2"/>
      </g>`;
    }
    return `<svg class="fbsvg" viewBox="0 0 ${def.w} ${def.h}" width="${def.w}" height="${def.h}" xmlns="http://www.w3.org/2000/svg"><g class="fl-g">${links}</g>${blocks}</svg>`;
  }

  /* ---------- The details card for the selected block ---------- */
  function cardHtml(B, S, id) {
    const b = S.by[id];
    if (!b) return `<div class="pg-hint">Tap a block to see what feeds it. Values on the links are live: watch them change as the room warms and cools.</div>`;
    const d = b.def, L = b.L;
    let h = `<div class="pg-card"><div class="pg-ct"><b>${esc(d.t)}</b><small>${esc(L.name)}${d.tag ? ' · BMS point ' + esc(d.tag) : ''}</small><span class="pg-cv" data-cv="${b.j}">${esc(fmtOut(S, b))}</span></div>`;
    if (d.help) h += `<p class="pg-help">${esc(d.help)}</p>`;
    if (L.pins.length) {
      h += '<div class="pg-ins">';
      L.pins.forEach((p) => {
        const P = S.pinOf(id, p), lab = pinLab(d.type, p);
        if (P.src) {
          const sb = S.by[P.src];
          h += `<button class="pg-in" data-fbgo="${P.src}"><span>${esc(lab)}</span><b>${P.neg ? 'NOT ' : ''}${esc(sb.def.t)}</b><i data-cv="${sb.j}" data-neg="${P.neg ? 1 : 0}">${esc(fmtOut(S, sb))}</i></button>`;
        } else {
          const k = P.linked ? P.k : L.ins[p];
          const num = typeof L.ins[p] === 'number';
          h += `<div class="pg-in k"><span>${esc(lab)}</span><b>fixed value</b>${num ? `<input type="number" step="any" value="${esc(String(k))}" data-pk="${id}.${p}" aria-label="${esc(lab)}">` : `<i>${k ? 'ON' : 'OFF'}</i>`}</div>`;
        }
      });
      h += '</div>';
    }
    // Settings people can change.
    for (const k in L.p || {}) {
      const P = L.p[k], name = P[0], opts = Array.isArray(P[1]) ? P[1] : null, lo = P[2], hi = P[3], cur = b.p[k];
      if (opts) h += `<div class="pg-set"><span>${esc(name)}</span><span class="seg">${opts.map((o) => `<button data-pset="${id}:${k}:${o}" class="${cur === o ? 'on' : ''}">${o === 'rev' ? 'Reverse' : o === 'dir' ? 'Direct' : o === 'below' ? 'Below' : o === 'above' ? 'Above' : o}</button>`).join('')}</span></div>`;
      else h += `<div class="pg-set"><span>${esc(name)}</span><input type="range" min="${lo}" max="${hi}" step="${hi > 200 ? 10 : hi > 20 ? 1 : 0.1}" value="${cur}" data-pr="${id}:${k}"><b data-prv="${id}:${k}">${cur}</b></div>`;
    }
    const ed = Object.keys(S.edits).some((k) => k.startsWith(id + '.') || k.startsWith(id + ':'));
    if (ed) h += `<div class="pg-acts"><button class="btn small" data-revert="${id}">Put this block back to standard</button></div>`;
    return h + '</div>';
  }

  /* ---------- The laptop app ---------- */
  PR.html = (B, id) => {
    const z = B.eq[id], S = z && z.strat;
    if (!S) return '<div class="lt-empty"><p>No program to show.</p></div>';
    if (PR.id !== id) { PR.id = id; PR.sel = null; PR.Z = null; }
    if (B.st) B.st['prog:' + id] = true;
    const n = S.changed;
    return `<div class="pg">
      <div class="pg-bar"><b>${esc(S.def.name)}</b><span class="pg-st ${n ? 'ed' : ''}">${n ? `${n} change${n > 1 ? 's' : ''} from standard` : 'Standard strategy'}</span>
        <span class="pg-z"><button data-pz="fit" aria-label="Fit">⤢</button><button data-pz="out" aria-label="Zoom out">−</button><button data-pz="in" aria-label="Zoom in">+</button></span></div>
      <div class="pg-view" id="pg-view"><div class="pg-stage" id="pg-stage">${svgOf(S)}</div></div>
      <div class="pg-foot" id="pg-foot">${cardHtml(B, S, PR.sel)}${n ? `<div class="pg-acts"><button class="btn small warn" data-std="1">Download the standard strategy</button></div>` : ''}</div>
    </div>`;
  };
  function applyZ() { const st = $('#pg-stage'); if (st && PR.Z) st.style.transform = `translate(${PR.Z.x}px,${PR.Z.y}px) scale(${PR.Z.s})`; }
  function fitTo(def, focus) {
    const v = $('#pg-view');
    if (!v) return;
    const r = v.getBoundingClientRect();
    if (focus) {
      const s = Math.max(0.45, Math.min(1.1, r.width / 520));
      PR.Z = { s, x: r.width / 2 - (focus.x + BW / 2) * s, y: r.height / 2 - (focus.y + 30) * s };
    } else {
      const s = Math.min(r.width / def.w, r.height / def.h);
      PR.Z = { s, x: (r.width - def.w * s) / 2, y: 4 };
    }
    applyZ();
  }
  PR.bind = (B, id, body) => {
    const z = B.eq[id], S = z && z.strat;
    if (!S) return;
    body.classList.add('prog');
    const view = $('#pg-view');
    if (!PR.Z) {
      // Start on the outputs and the day loops: the usual question is "why is the valve doing that?".
      const g = geom(S.def);
      const r = view.getBoundingClientRect(), s = Math.max(0.5, Math.min(0.9, r.width / 760));
      PR.Z = { s, x: r.width - (S.def.w - 10) * s, y: 6 - (g.HPI ? 0 : 0) };
    }
    applyZ();
    // Pan with a finger or the mouse; pinch or wheel to zoom.
    const pts = new Map();
    let st = null;
    view.onpointerdown = (e) => { pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); st = { Z: { ...PR.Z }, p0: new Map([...pts].map(([k, v]) => [k, { ...v }])), moved: false, t: e.target }; };
    view.onpointermove = (e) => {
      if (!pts.has(e.pointerId) || !st) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const a = [...pts.values()], a0 = [...st.p0.values()], r = view.getBoundingClientRect();
      if (a.length === 1 && a0.length) {
        const dx = a[0].x - a0[0].x, dy = a[0].y - a0[0].y;
        if (!st.moved && Math.hypot(dx, dy) < 6) return;
        if (!st.moved) { st.moved = true; try { view.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ } }
        PR.Z.x = st.Z.x + dx;
        PR.Z.y = st.Z.y + dy;
      } else if (a.length >= 2 && a0.length >= 2) {
        st.moved = true;
        const d0 = Math.hypot(a0[0].x - a0[1].x, a0[0].y - a0[1].y), d1 = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y);
        const c0 = [(a0[0].x + a0[1].x) / 2 - r.left, (a0[0].y + a0[1].y) / 2 - r.top], c1 = [(a[0].x + a[1].x) / 2 - r.left, (a[0].y + a[1].y) / 2 - r.top];
        const ns = OS.clamp((st.Z.s * d1) / Math.max(10, d0), 0.15, 2.5);
        PR.Z = { s: ns, x: c1[0] - ((c0[0] - st.Z.x) * ns) / st.Z.s, y: c1[1] - ((c0[1] - st.Z.y) * ns) / st.Z.s };
      }
      applyZ();
    };
    const end = (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.delete(e.pointerId);
      if (pts.size) { st = { Z: { ...PR.Z }, p0: new Map([...pts].map(([k, v]) => [k, { ...v }])), moved: true }; return; }
      if (st && !st.moved) {
        const fb = st.t.closest && st.t.closest('[data-fb]');
        select(B, id, fb ? fb.dataset.fb : null, false);
      }
      st = null;
    };
    view.onpointerup = end;
    view.onpointercancel = end;
    view.onwheel = (e) => {
      e.preventDefault();
      const r = view.getBoundingClientRect(), cx = e.clientX - r.left, cy = e.clientY - r.top, k = Math.exp(-e.deltaY * 0.0015);
      const ns = OS.clamp(PR.Z.s * k, 0.15, 2.5);
      PR.Z = { s: ns, x: cx - ((cx - PR.Z.x) * ns) / PR.Z.s, y: cy - ((cy - PR.Z.y) * ns) / PR.Z.s };
      applyZ();
    };
    body.querySelector('.pg-bar').onclick = (e) => {
      const b = e.target.closest('[data-pz]');
      if (!b) return;
      const r = view.getBoundingClientRect(), k = b.dataset.pz;
      if (k === 'fit') return fitTo(S.def);
      const ns = OS.clamp(PR.Z.s * (k === 'in' ? 1.25 : 0.8), 0.15, 2.5), cx = r.width / 2, cy = r.height / 2;
      PR.Z = { s: ns, x: cx - ((cx - PR.Z.x) * ns) / PR.Z.s, y: cy - ((cy - PR.Z.y) * ns) / PR.Z.s };
      applyZ();
    };
    const foot = $('#pg-foot');
    foot.onclick = (e) => {
      const t = e.target.closest('[data-fbgo],[data-pset],[data-revert],[data-std]');
      if (!t) return;
      const d = t.dataset;
      if (d.fbgo) return select(B, id, d.fbgo, true);
      if (d.pset) { const [bid, k, v] = d.pset.split(':'); edit(B, id, () => S.setParam(bid, k, v), `${S.by[bid].def.t}: ${k} set to ${v}`); return; }
      if (d.revert) { for (const k of Object.keys(S.edits)) if (k.startsWith(d.revert + '.') || k.startsWith(d.revert + ':')) delete S.edits[k]; edit(B, id, () => S.build(), `${S.by[d.revert].def.t} put back to standard`); return; }
      if (d.std) { edit(B, id, () => S.standard(), 'Downloaded the standard strategy: the controller restarted'); if (B.st) B.st['std:' + id] = true; }
    };
    foot.oninput = (e) => {
      const t = e.target;
      if (t.dataset.pr) { const v = $(`[data-prv="${t.dataset.pr}"]`); if (v) v.textContent = t.value; }
    };
    foot.onchange = (e) => {
      const t = e.target;
      if (t.dataset.pr) { const [bid, k] = t.dataset.pr.split(':'); edit(B, id, () => S.setParam(bid, k, +t.value), `${S.by[bid].def.t}: ${k} set to ${t.value}`); }
      if (t.dataset.pk) { const [bid, p] = t.dataset.pk.split('.'); if (t.value !== '' && isFinite(+t.value)) edit(B, id, () => S.link(bid, p, +t.value), `${S.by[bid].def.t}: ${p} set to ${t.value}`); }
    };
    PR.cache = null;
    PR.update(B, id);
  };
  PR.select = (B, id, bid, centre) => select(B, id, bid, centre);
  function select(B, id, bid, centre) {
    const S = B.eq[id].strat;
    PR.sel = bid;
    const svg = $('#pg-stage svg');
    if (svg) for (const g of svg.querySelectorAll('[data-fb]')) g.classList.toggle('sel', g.dataset.fb === bid);
    const foot = $('#pg-foot');
    if (foot) foot.innerHTML = cardHtml(B, S, bid) + (S.changed ? `<div class="pg-acts"><button class="btn small warn" data-std="1">Download the standard strategy</button></div>` : '');
    if (centre && bid) fitTo(S.def, geom(S.def)[bid]);
    PR.cache = null;
    PR.update(B, id);
  }
  // A change to the program, made from the laptop: it takes effect at once, and the event log follows it.
  function edit(B, id, fn, text) {
    if (B.trail) B.trail.act(`${id} program: ${text}`, { eq: id });
    fn();
    if (B.st) B.st['strat:' + id] = true;
    if (OS.Laptop) { OS.Laptop.key = ''; }
    const body = $('#lt-body');
    if (body) { body.innerHTML = PR.html(B, id); PR.bind(B, id, body); }
  }
  // Live values: block outputs, link colours, the card.
  PR.update = (B, id) => {
    const z = B.eq[id], S = z && z.strat;
    const stage = $('#pg-stage');
    if (!S || !stage) return;
    if (!PR.cache) {
      PR.cache = {
        v: [...stage.querySelectorAll('.fb-v')].map((el) => [el, +el.dataset.j]),
        o: [...stage.querySelectorAll('.fb-o')].map((el) => [el, +el.dataset.oj]),
        l: [...stage.querySelectorAll('.fl')].map((el) => [el, +el.dataset.src]),
        c: [...document.querySelectorAll('#pg-foot [data-cv]')].map((el) => [el, +el.dataset.cv]),
        last: {},
      };
    }
    const C = PR.cache, v = S.v, isB = S.isB;
    for (const [el, j] of C.v) {
      const t = fmtOut(S, S.blocks[j]);
      if (C.last[j] !== t) { el.textContent = t; C.last[j] = t; }
    }
    for (const [el, j] of C.o) el.setAttribute('class', 'fb-o' + (isB[j] ? (v[j] !== 0 ? ' on' : ' off') : ' an'));
    for (const [el, j] of C.l) el.setAttribute('class', 'fl' + (el.classList.contains('ed') ? ' ed' : '') + (isB[j] ? (v[j] !== 0 ? ' on' : ' off') : ' an'));
    for (const [el, j] of C.c) el.textContent = fmtOut(S, S.blocks[j]);
  };
})(typeof window !== 'undefined' ? window : globalThis);
