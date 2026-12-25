/* Outstation — what you carry on site. A tool bag at your feet with the screwdriver, meter, jumper leads, laptop,
   phone and test kit in it; a watch for the time; your phone for jobs, helpdesk messages and BMS alarm texts; and the
   thoughts in your head as you look at things. There are no menus on site: these are the only things on screen
   that are not the place you are standing in. */
(function (G) {
  const OS = G.OS;
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const H = (OS.Hands = { tool: 'hand', phoneOpen: false, app: null, sayT: 0 });

  /* ---------- The tool bag ---------- */
  // Each tool drawn as itself, in a 64 × 56 box.
  const ART = {
    phone: '<rect x="20" y="6" width="24" height="44" rx="4" fill="#1b1f22" stroke="#555" stroke-width="1.5"/><rect x="22.5" y="11" width="19" height="33" rx="1.5" fill="#2a74c9"/><rect x="24.5" y="14" width="7" height="6" rx="1.2" fill="#fff" opacity=".8"/><rect x="33" y="14" width="7" height="6" rx="1.2" fill="#fff" opacity=".55"/><rect x="24.5" y="23" width="7" height="6" rx="1.2" fill="#fff" opacity=".55"/><rect x="33" y="23" width="7" height="6" rx="1.2" fill="#fff" opacity=".8"/><circle cx="32" cy="47" r="1.4" fill="#888"/>',
    laptop: '<path d="M10 40h44l5 7H5z" fill="#3c4246" stroke="#222" stroke-width="1"/><rect x="13" y="10" width="38" height="29" rx="2" fill="#2b3135" stroke="#111" stroke-width="1"/><rect x="15.5" y="12.5" width="33" height="24" fill="#1f6b5a"/><path d="M18 30h6l3-8 3 12 3-6h10" stroke="#7dffcf" stroke-width="1.6" fill="none"/>',
    hand: '<path d="M22 50V30l-5-8c-2-3 2-5 4-3l4 5V12c0-3 5-3 5 0v12-15c0-3 5-3 5 0v15-13c0-3 5-3 5 0v14-10c0-3 5-3 5 0v20c0 10-4 15-11 15z" fill="#e8b35a" stroke="#7a5315" stroke-width="1.5" stroke-linejoin="round"/><path d="M27 44h12" stroke="#7a5315" stroke-width="1.2"/>',
    driver: '<rect x="27" y="4" width="10" height="22" rx="4" fill="#e0301e" stroke="#7a1a10" stroke-width="1.2"/><rect x="28.5" y="7" width="7" height="2" fill="#ffd23f"/><rect x="30.6" y="26" width="2.8" height="22" fill="#c9ced1" stroke="#777" stroke-width=".6"/><path d="M30.6 48h2.8l-.6 4h-1.6z" fill="#9aa0a3"/>',
    meter: '<rect x="18" y="5" width="28" height="46" rx="5" fill="#f0b323" stroke="#8a6410" stroke-width="1.2"/><rect x="21" y="8" width="22" height="40" rx="3" fill="#2b3033"/><rect x="23.5" y="11" width="17" height="9" rx="1.2" fill="#a9b89a"/><circle cx="32" cy="31" r="6" fill="#1a1d1f" stroke="#666"/><path d="M32 31l3-3" stroke="#f0b323" stroke-width="1.6"/><path d="M12 48c-6-8 0-14 6-12M52 48c6-8 0-14-6-12" stroke="#e0301e" stroke-width="2" fill="none"/><path d="M12 48c-3-6 2-10 6-9" stroke="#111" stroke-width="2" fill="none" transform="translate(40 0) scale(-1 1) translate(-64 0)"/>',
    lead: '<path d="M14 14c10 0 8 26 18 26s8-26 18-26" stroke="#d32f2f" stroke-width="3" fill="none"/><path d="M8 8l8 10M48 18l8-10" stroke="#555" stroke-width="2"/><rect x="5" y="4" width="9" height="7" rx="1.5" fill="#e53935" transform="rotate(-38 9.5 7.5)"/><rect x="50" y="4" width="9" height="7" rx="1.5" fill="#e53935" transform="rotate(38 54.5 7.5)"/>',
    thermo: '<rect x="22" y="6" width="20" height="30" rx="5" fill="#f0b323" stroke="#7a5a10" stroke-width="1.2"/><rect x="25" y="10" width="14" height="9" rx="1.5" fill="#0d1a13"/><path d="M27 16h10" stroke="#7dff9a" stroke-width="2"/><rect x="30" y="36" width="4" height="15" rx="1" fill="#c9ced1" stroke="#777" stroke-width=".6"/>',
    water: '<path d="M25 12h14v6l4 5v26a3 3 0 01-3 3H24a3 3 0 01-3-3V23l4-5z" fill="#bfe3f5" stroke="#4a8fc8" stroke-width="1.4"/><rect x="26" y="5" width="12" height="7" rx="1.5" fill="#2a74c9"/><path d="M22 34h20v15H22z" fill="#4aa3df" opacity=".55"/>',
    spray: '<rect x="23" y="16" width="18" height="34" rx="3" fill="#cfe4f2" stroke="#3a6f99" stroke-width="1.2"/><rect x="26" y="9" width="12" height="7" rx="1.5" fill="#3a6f99"/><path d="M38 11h9" stroke="#3a6f99" stroke-width="2.4"/><path d="M50 6l4-3M51 11h5M50 16l4 3" stroke="#9bd2f2" stroke-width="1.6"/><rect x="25" y="26" width="14" height="10" fill="#fff" opacity=".8"/><path d="M27 31h10" stroke="#3a6f99" stroke-width="1.4"/>',
  };
  const TOOLS = [['phone', 'Phone'], ['laptop', 'Laptop'], ['hand', 'Hand'], ['driver', 'Screwdriver'], ['meter', 'Meter'], ['lead', 'Jumper lead'], ['thermo', 'Thermometer'], ['water', 'Water'], ['spray', 'Freeze spray']];
  H.TOOLS = TOOLS;
  H.art = (k) => `<svg viewBox="0 0 64 56" aria-hidden="true">${ART[k] || ''}</svg>`;
  function drawBag() {
    const bag = $('#bag');
    if (!bag) return;
    const lap = OS.Laptop && OS.Laptop.isOpen;
    bag.innerHTML = `<div class="bag-in">${TOOLS.map(([k, l]) => `<button class="bt ${k === 'phone' ? (H.phoneOpen ? 'up' : '') : k === 'laptop' ? (lap ? 'up' : '') : H.tool === k ? 'up' : ''}" data-tool="${k}" aria-label="${l}">${H.art(k)}<i class="badge" ${k === 'phone' ? '' : 'hidden'}></i></button>`).join('')}</div>`;
    H.frame(true);
  }
  H.drawBag = drawBag;
  // Take a tool out of the bag, or put it back (and your hand is free again).
  H.take = (k) => {
    if (k === 'phone') return H.phoneOpen ? H.phoneClose() : H.phoneOpen0();
    if (k === 'laptop') { if (OS.Laptop) OS.Laptop.toggle(); drawBag(); return; }
    // The meter back in the bag: probes off it.
    if (k === 'meter' && H.tool === 'meter' && OS.Scene && OS.Scene.meterAway) { OS.Scene.meterAway(); H.tool = 'hand'; drawBag(); if (OS.Scene.toolChanged) OS.Scene.toolChanged('hand'); return H.say('You put the meter back in the bag.', { quick: true }); }
    H.tool = H.tool === k && k !== 'hand' ? 'hand' : k;
    drawBag();
    if (OS.Scene && OS.Scene.toolChanged) OS.Scene.toolChanged(H.tool);
    const tips = {
      driver: 'Screwdriver. Undo a terminal to lift its core; tap a loose core, then a terminal, to land it.',
      lead: 'Jumper lead. Clip it across two terminals.',
      meter: 'Meter. Turn the dial, then put the red and black probes on two points.',
      thermo: 'Your thermometer. Point it at a room, a pipe or a sensor to see what it really is.',
      water: 'A bottle of water, for testing leak detection.',
      spray: 'Freeze spray, for testing a frost thermostat.',
    };
    if (tips[H.tool]) H.say(tips[H.tool], { quick: true });
  };

  /* ---------- What goes through your head ---------- */
  H.say = (text, o = {}) => {
    const el = $('#say');
    if (!el) return;
    const lines = Array.isArray(text) ? text : [text];
    if (!lines.length || !lines[0]) { el.hidden = true; return; }
    el.innerHTML = (o.title ? `<b>${esc(o.title)}</b>` : '') + lines.map((l) => `<p>${esc(l)}</p>`).join('') + (o.more ? '<button class="say-more" aria-label="Tell me more">?</button>' : '');
    // A ? for the technical detail: shut until you ask, so it never gives the game away unasked.
    if (o.more) el.querySelector('.say-more').onclick = (e) => { e.stopPropagation(); const m = typeof o.more === 'function' ? o.more() : o.more; if (m) H.say(m.lines || m, { title: m.title, stay: true }); else H.say('Nothing more to say about that.', { quick: true }); };
    el.className = o.bad ? 'bad' : o.good ? 'good' : '';
    el.hidden = false;
    clearTimeout(H.sayT);
    const n = lines.join(' ').length + (o.title || '').length;
    H.sayT = setTimeout(() => { el.hidden = true; }, o.stay ? 30000 : Math.max(o.more ? 6500 : o.quick ? 2600 : 3600, n * 55));
  };
  H.hush = () => { const el = $('#say'); if (el) el.hidden = true; };

  /* ---------- The watch ---------- */
  const SPEEDS = [0, 1, 10, 30, 60, 300, 1200];
  function drawWatch() {
    const w = $('#watch');
    if (!w) return;
    w.innerHTML = `<button class="wface" aria-label="Your watch: tap to change how fast time goes"><svg viewBox="0 0 120 120"><rect x="44" y="0" width="32" height="22" rx="4" fill="#2a2f33"/><rect x="44" y="98" width="32" height="22" rx="4" fill="#2a2f33"/><circle cx="60" cy="60" r="44" fill="#16191b" stroke="#9aa3a8" stroke-width="5"/><circle cx="60" cy="60" r="36" fill="#0b2a1f"/><text x="60" y="47" class="wday" text-anchor="middle" id="w-day">MON</text><text x="60" y="70" class="wtime" text-anchor="middle" id="w-time">--:--</text><text x="60" y="86" class="wspd" text-anchor="middle" id="w-spd">×30</text><rect x="102" y="54" width="8" height="12" rx="2" fill="#9aa3a8"/></svg></button><div class="wspeeds" hidden>${SPEEDS.map((v) => `<button data-spd="${v}">${v === 0 ? '❚❚' : '×' + v}</button>`).join('')}</div>`;
    $('.wface', w).onclick = () => { const s = $('.wspeeds', w); s.hidden = !s.hidden; };
    for (const b of w.querySelectorAll('[data-spd]')) b.onclick = () => { setSpeed(+b.dataset.spd); $('.wspeeds', w).hidden = true; };
  }
  function setSpeed(v) {
    const sel = $('#speed'), pause = $('#b-pause');
    if (v === 0) { if (OS.Main && OS.Main.setPaused) OS.Main.setPaused(true); else if (pause && !H.paused()) pause.click(); }
    else {
      if (OS.Main && OS.Main.setPaused) OS.Main.setPaused(false); else if (pause && H.paused()) pause.click();
      if (sel) { sel.value = String(v); sel.dispatchEvent(new Event('change')); }
    }
    H.frame(true);
  }
  H.setSpeed = setSpeed;
  H.paused = () => !!(OS.Main && OS.Main.paused) || document.body.classList.contains('paused');

  /* ---------- The phone ---------- */
  const APPS = [
    ['jobs', 'Jobs', '#2f9e6b', '<path d="M7 5h10v15H7z" fill="none" stroke="#fff" stroke-width="2"/><path d="M9.5 9h5M9.5 12.5h5M9.5 16h3" stroke="#fff" stroke-width="1.6"/>'],
    ['msgs', 'Helpdesk', '#2a74c9', '<path d="M4 6h16v10H9l-5 4z" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>'],
    ['alarms', 'BMS alerts', '#c9372d', '<path d="M7 16V11a5 5 0 0110 0v5l2 2H5zM10 20h4" fill="none" stroke="#fff" stroke-width="2"/>'],
    ['site', 'Site plan', '#6b5fb5', '<path d="M5 20V8l7-4 7 4v12M9 20v-5h6v5" fill="none" stroke="#fff" stroke-width="2"/>'],
    ['calcs', 'Calcs', '#2f8f86', '<rect x="6" y="3.5" width="12" height="17" rx="2" fill="none" stroke="#fff" stroke-width="2"/><path d="M9 7.5h6" stroke="#fff" stroke-width="2"/><path d="M9 12h1.5M13.5 12H15M9 15.5h1.5M13.5 15.5H15" stroke="#fff" stroke-width="2" stroke-linecap="round"/>'],
    ['guide', 'Field guide', '#c58a1d', '<path d="M6 5h9a3 3 0 013 3v11H9a3 3 0 01-3-3z" fill="none" stroke="#fff" stroke-width="2"/><path d="M9 9h6M9 12h6" stroke="#fff" stroke-width="1.6"/>'],
    ['trainer', 'Trainer', '#4b5560', '<path d="M14 4l6 6-9 9-6 1 1-6zM12 6l6 6" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>'],
  ];
  function phoneEl() {
    let p = $('#phone');
    if (p) return p;
    p = document.createElement('div');
    p.id = 'phone';
    p.hidden = true;
    p.innerHTML = `<div class="ph-body" role="dialog" aria-label="Your phone"><div class="ph-notch"></div><div class="ph-status"><b id="ph-time">--:--</b><span>●●●● 4G ▮▮▮▯</span></div><div class="ph-app" id="ph-app"></div><button class="ph-home" aria-label="Home"></button></div>`;
    document.getElementById('app').appendChild(p);
    p.addEventListener('click', (e) => {
      if (e.target === p) return H.phoneClose();
      const t = e.target.closest('[data-m],[data-act],[data-app],.ph-home,.ph-back');
      if (!t) return;
      if (t.classList.contains('ph-home') || t.classList.contains('ph-back')) return H.phoneHome();
      if (t.dataset.app) return H.openApp(t.dataset.app);
      if (t.dataset.m === 'close') return H.phoneClose();
      if (t.dataset.act && OS.UI.doAct) { if (/^go:/.test(t.dataset.act)) H.phoneClose(); return OS.UI.doAct(t.dataset.act, t); }
      if (t.dataset.m && OS.UI.modalHandler) OS.UI.modalHandler(t.dataset.m, t);
    });
    return p;
  }
  H.phoneOpen0 = () => { if (!H.app || H.app === 'home') H.phoneHome(); else { phoneEl().hidden = false; H.phoneOpen = true; drawBag(); } };
  H.phoneHome = () => {
    const p = phoneEl(), B = OS.UI.B;
    H.app = 'home';
    OS.UI.modalLive = null;
    OS.UI.modalHandler = null;
    const n = counts();
    const w = B ? `<div class="ph-widget"><small>HALCYON HOUSE · BMS</small><div class="ph-wrow"><span><b id="phw-oat">${OS.f1(B.oat)}°C</b>outside</span><span><b id="phw-kw">${OS.f0(B.lv.mains ? B.lv.kw : B.lv.genKw)} kW</b>building</span><span><b id="phw-cf">${B.comfort == null ? '--' : OS.f0(B.comfort) + '%'}</b>comfort</span></div></div>` : '';
    $('#ph-app').innerHTML = `${w}<div class="ph-grid">${APPS.map(([k, l, c, ico]) => `<button class="ph-icon" data-app="${k}"><span style="background:${c}"><svg viewBox="0 0 24 24">${ico}</svg>${n[k] ? `<i>${n[k]}</i>` : ''}</span><small>${l}</small></button>`).join('')}</div>`;
    p.hidden = false;
    H.phoneOpen = true;
    drawBag();
  };
  H.phoneClose = () => {
    const p = $('#phone');
    if (p) p.hidden = true;
    H.phoneOpen = false;
    OS.UI.modalLive = null;
    const f = OS.UI.onModalClose;
    OS.UI.onModalClose = null;
    if (f) f();
    drawBag();
  };
  // An app's screen: what used to be a menu is now something on your phone.
  H.phoneShow = (html, live, title) => {
    const p = phoneEl();
    $('#ph-app').innerHTML = `<div class="ph-head"><button class="ph-back" aria-label="Back">‹</button><b>${esc(title || appTitle(H.app))}</b></div><div class="ph-scroll">${html}</div>`;
    p.hidden = false;
    H.phoneOpen = true;
    OS.UI.modalLive = live || null;
    drawBag();
  };
  const appTitle = (k) => (APPS.find((a) => a[0] === k) || [0, 'Phone'])[1];
  H.openApp = (k) => {
    const UI = OS.UI;
    H.app = k;
    if (k === 'jobs') return UI.goalsModal();
    if (k === 'msgs') return UI.ticketsModal();
    if (k === 'alarms') return UI.alarmsModal();
    if (k === 'guide') return UI.guideModal();
    if (k === 'calcs') return H.calcs();
    if (k === 'trainer') return UI.breakModal();
    if (k === 'site') { H.phoneClose(); if (OS.Scene && OS.Scene.open) OS.Scene.close(true); UI.toOverview(); }
  };
  // Calcs: the sums for where you are standing (how much cooling the room needs, what the fan coils give, the water and
  // air it takes), worked out from what is happening now and kept up to date while it is open.
  H.calcs = () => {
    const B = OS.UI.B, S = OS.Scene;
    const place = S && S.open ? (S.kind === 'panel' || S.kind === 'field' ? (B.eq[S.eqId] || {}).loc || (B.net.node(S.id) || {}).loc : S.place) : null;
    H.calcOpen = H.calcOpen || new Set();
    // Each line opens to say where it comes from; the open ones stay open as the numbers change.
    const render = () => {
      const c = OS.Calcs && OS.Calcs.forPlace(B, place || 'all');
      if (!c) return '<p class="note">Nothing to work out here.</p>';
      return `<div class="calc"><h2>${esc(c.title)}</h2><p class="note">Worked out from what is happening now. Tap a line to see where it comes from.</p>${c.sections.map((sc, i) => `<section><h3>${esc(sc.h)}</h3>${sc.rows.map((r) => { const key = i + '|' + r.k, open = H.calcOpen.has(key); return `<div class="cr ${r.cls}${r.x ? ' has-x' : ''}${open ? ' open' : ''}"${r.x ? ` data-cx="${esc(key)}"` : ''}><span class="cr-k">${esc(r.k)}${r.w ? `<small>${esc(r.w)}</small>` : ''}</span><b>${esc(r.v)}</b>${r.x && open ? `<p class="cr-x">${esc(r.x)}</p>` : ''}</div>`; }).join('')}${sc.note ? `<p class="note">${esc(sc.note)}</p>` : ''}</section>`).join('')}<section class="how"><h3>How these sums are worked out</h3>${(OS.Calcs.how || []).map((p) => `<p class="note">${esc(p)}</p>`).join('')}</section></div>`;
    };
    H.app = 'calcs';
    H.phoneShow(render(), null, 'Calcs');
    H.calcLive = () => { const c = document.querySelector('#phone .ph-scroll'); if (c && H.phoneOpen && H.app === 'calcs') { const tp = c.scrollTop; c.innerHTML = render(); c.scrollTop = tp; } };
    const sc = document.querySelector('#phone .ph-scroll');
    if (sc && !sc.dataset.cx) {
      sc.dataset.cx = '1';
      sc.addEventListener('click', (e) => { const r = e.target.closest('[data-cx]'); if (!r || H.app !== 'calcs') return; const k = r.dataset.cx; if (H.calcOpen.has(k)) H.calcOpen.delete(k); else H.calcOpen.add(k); H.calcLive(); });
    }
  };
  function counts() {
    const B = OS.UI.B;
    if (!B) return {};
    const sc = B.scenario, left = sc && sc.goals.length ? sc.goals.filter((g, i) => !g.final && !B.st.goals[i]).length : 0;
    return { jobs: left, msgs: B.sim.tickets.open.length, alarms: B.sim.alarms.unacked() };
  }

  /* ---------- Your phone buzzing ---------- */
  H.notify = (msg, cls = '', onClick) => {
    let box = $('#notes');
    if (!box) { box = document.createElement('div'); box.id = 'notes'; document.getElementById('app').appendChild(box); }
    const n = document.createElement('div');
    const app = /amber|red/.test(cls) ? 'alarms' : /green/.test(cls) ? 'jobs' : 'msgs';
    n.className = 'note ' + cls;
    n.innerHTML = `<span class="ni" style="background:${(APPS.find((a) => a[0] === app) || APPS[0])[2]}"></span><div><small>${app === 'alarms' ? 'BMS ALERT' : app === 'jobs' ? 'JOBS' : 'MESSAGE'} · now</small><p>${msg}</p></div>`;
    n.onclick = () => { n.remove(); if (onClick) onClick(); else H.openApp(app === 'alarms' ? 'alarms' : app === 'jobs' ? 'jobs' : 'msgs'); };
    box.appendChild(n);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => n.classList.add('go'), 4200);
    setTimeout(() => n.remove(), 4700);
  };

  /* ---------- Every tenth of a second ---------- */
  H.frame = (force) => {
    const B = OS.UI && OS.UI.B;
    if (!B) return;
    const s = B.sim, t = $('#w-time');
    if (t) {
      t.textContent = s.clock;
      $('#w-day').textContent = (s.dayName || '').toUpperCase();
      const sel = $('#speed');
      $('#w-spd').textContent = H.paused() ? 'PAUSED' : '×' + (sel ? sel.value : '30');
    }
    const pt = $('#ph-time');
    if (pt) pt.textContent = s.clock;
    const n = counts(), tot = (n.jobs || 0) + (n.msgs || 0) + (n.alarms || 0);
    const bd = $('#bag [data-tool="phone"] .badge');
    if (bd) { bd.hidden = !tot; bd.textContent = tot; bd.classList.toggle('red', !!n.alarms); }
    if (H.phoneOpen && H.app === 'home' && $('#phw-oat')) { $('#phw-oat').textContent = OS.f1(B.oat) + '°C'; $('#phw-kw').textContent = OS.f0(B.lv.mains ? B.lv.kw : B.lv.genKw) + ' kW'; $('#phw-cf').textContent = B.comfort == null ? '--' : OS.f0(B.comfort) + '%'; }
    // The Calcs app follows the building while it is open.
    if (H.phoneOpen && H.app === 'calcs' && H.calcLive) { const now = Date.now(); if (now - (H.calcT || 0) > 1000) { H.calcT = now; H.calcLive(); } }
    void force;
  };

  H.init = () => {
    const app = document.getElementById('app');
    if (!$('#bag')) {
      const bag = document.createElement('nav'); bag.id = 'bag'; bag.setAttribute('aria-label', 'Your tool bag'); app.appendChild(bag);
      bag.addEventListener('click', (e) => { const b = e.target.closest('[data-tool]'); if (b) H.take(b.dataset.tool); });
      const w = document.createElement('div'); w.id = 'watch'; app.appendChild(w);
      const sy = document.createElement('div'); sy.id = 'say'; sy.hidden = true; sy.setAttribute('aria-live', 'polite'); sy.onclick = () => H.hush(); app.appendChild(sy);
    }
    phoneEl();
    drawWatch();
    drawBag();
    document.body.classList.add('diegetic');
  };
})(typeof window !== 'undefined' ? window : globalThis);
