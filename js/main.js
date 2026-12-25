/* Outstation — boot and the main loop. */
(function (G) {
  const OS = G.OS, UI = OS.UI;
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let B = null, speed = 30, paused = false, acc = 0, last = 0, goalT = 0, scId = 'monday';

  function start(sc, opts) {
    scId = sc.id;
    const tb = $('#toasts');
    if (tb) tb.textContent = ''; // the last scenario's news is not this one's
    B = OS.newScenario(sc, opts);
    B.sim.on('ticket', (tk) => UI.toast(`<b>New ticket</b> ${esc(tk.title)}`, 'amber', () => UI.goLoc(tk.loc)));
    B.sim.on('alarm', (a) => { if (a.pri === 1) UI.toast(`<b>Alarm</b> ${esc(a.text)}`, 'red', () => a.loc && UI.goLoc(a.loc)); });
    B.sim.on('resolved', (tk) => UI.toast(`<b>Resolved</b> ${esc(tk.title)}`, 'green'));
    B.sim.on('goal', (g) => UI.toast(`<b>Goal done</b> ${esc(g.text)}`, 'green'));
    goalT = B.sim.t;
    acc = 0;
    UI.setBuilding(B);
    G.OS.B = B; // handy from the console
  }

  function setPaused(p) {
    paused = p;
    document.body.classList.toggle('paused', p);
    $('#pause-ico').setAttribute('d', p ? 'M8 5l11 7-11 7z' : 'M7 5h3v14H7zM14 5h3v14h-3z');
    $('#b-pause').setAttribute('aria-label', p ? 'Play' : 'Pause');
  }

  function loop(now) {
    const dt = Math.min(0.25, (now - (last || now)) / 1000);
    last = now;
    if (B && !paused && !document.hidden) {
      acc += dt * speed;
      let n = Math.floor(acc);
      if (n > 600) { n = 600; acc = 0; } else acc -= n;
      for (let i = 0; i < n; i++) B.step(1);
      if (B.sim.t - goalT >= 5) {
        goalT = B.sim.t;
        if (OS.checkGoals(B)) setTimeout(() => UI.debrief(), 400);
        if (B.deadline && B.sim.t > B.deadline && !B.st.done && !B.st.lateWarned) {
          B.st.lateWarned = true;
          UI.toast('<b>Deadline passed</b> Keep going — it still counts, just late.', 'amber');
        }
      }
    }
    UI.frame(dt);
    requestAnimationFrame(loop);
  }

  OS.Main = { setPaused: (p) => setPaused(p), get paused() { return paused; } };
  function boot(data) {
    UI.init();
    UI.onStart = (sc) => start(sc);
    $('#b-pause').onclick = () => setPaused(!paused);
    $('#speed').onchange = (e) => { speed = +e.target.value; };
    const sc = OS.SCENARIOS.find((s) => s.id === (data && data.sc)) || OS.SCENARIOS[0];
    if (data && data.speed) { speed = data.speed; $('#speed').value = String(speed); }
    start(sc);
    const h = location.hash.slice(1);
    if (data && data.view) UI.goLoc(data.view);
    else if (h && h !== 'overview') UI.routeHash();
    else UI.scenarioPicker(true);
    requestAnimationFrame(loop);
  }

  // Keep the scenario and view across a reload of the page.
  const hot = G.claude && G.claude.hot;
  if (hot && hot.snapshot) hot.snapshot(() => ({ sc: scId, view: UI.cell ? UI.cell.id : null, speed }));
  const go = () => (hot && hot.ready ? hot.ready((d) => boot(d || {})) : boot((hot && hot.data) || {}));
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go);
  else go();
})(typeof window !== 'undefined' ? window : globalThis);
