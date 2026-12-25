// Interaction test: plays the cold snap scenario through the real UI.
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const out = process.argv[2] || '/tmp/play';
fs.mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  const f = path.join(root, p);
  if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'text/plain' }); fs.createReadStream(f).pipe(res);
}).listen(8124);
const log = (...a) => console.log('·', ...a);
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message + '\n' + e.stack));
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) errs.push('console: ' + m.text()); });
  await page.goto('http://localhost:8124/');
  await page.waitForTimeout(800);
  const speed = (v) => page.evaluate((x) => OS.Hands.setSpeed(x), v);
  const clickAct = async (act, eq) => { const p = await page.evaluate(([a, e]) => OS.Scene.screenOfAct(a, e), [act, eq]); if (p) await page.mouse.click(p.x, p.y); await page.waitForTimeout(300); return !!p; };
  const stepBack = async () => { await page.click('#sc-step'); await page.waitForTimeout(600); };
  const phoneApp = async (app) => { await page.evaluate(() => OS.Hands.phoneHome()); await page.click(`#phone [data-app="${app}"]`); await page.waitForTimeout(300); };
  // Pick the cold snap job on your phone, and start.
  await page.click('#phone .sccard[data-m="sc:coldsnap"]');
  await page.waitForTimeout(300);
  await page.click('#phone [data-m=close]');
  log('scenario', await page.evaluate(() => OS.B.scenario.title + ' ' + OS.B.sim.clock));
  // Run fast to 05:30 so the pump trips.
  await speed(300);
  await page.waitForFunction(() => OS.B.sim.hour > 5.3, null, { timeout: 30000 });
  await speed(10);
  log('alarms', await page.evaluate(() => OS.B.sim.alarms.active().map((a) => a.text).join(' | ')));
  await page.screenshot({ path: out + '/1-overview-alarms.png' });
  // Into the energy centre from the building.
  await page.click('.cell[data-cell="b3-energy"]');
  await page.waitForTimeout(1000);
  await page.screenshot({ path: out + '/2-energy.png' });
  // Walk up to P2B: turn its Hand/Off/Auto switch to AUTO.
  await clickAct('kit:P2B');
  await page.waitForTimeout(500);
  log('at P2B', await page.evaluate(() => OS.Scene.kind + ' ' + OS.Scene.eqId));
  await clickAct('hoa:AUTO', 'P2B');
  log('P2B switch', await page.evaluate(() => OS.B.eq.P2B.hoa));
  await page.screenshot({ path: out + '/3-p2b-auto.png' });
  await stepBack();
  // P2A: look it over, then press its reset.
  await clickAct('kit:P2A');
  await page.waitForTimeout(500);
  await clickAct('look:P2A');
  log('look at P2A:', await page.textContent('#say'));
  const acts = await page.evaluate(() => OS.Scene.kitActs().filter((a) => a.eq === 'P2A'));
  log('P2A buttons', acts.map((a) => a.label).join(', '));
  if (acts.length) await clickAct(acts[0].act, 'P2A');
  await stepBack();
  // Duty/standby is software: it is on the laptop's head end.
  await page.click('#bag [data-tool="laptop"]');
  await page.evaluate(() => OS.Laptop.head('points', 'b3-energy'));
  await page.waitForTimeout(400);
  await page.click('#lt-body [data-heq="DS-P2"]');
  await page.waitForTimeout(500);
  const dsActs = await page.$$eval('#lt-body [data-cmd]', (b) => b.map((x) => x.textContent));
  log('DS commands', dsActs.join(', '));
  await page.click('#lt-body [data-cmd]');
  await page.waitForTimeout(300);
  log('DS fails', await page.evaluate(() => JSON.stringify(OS.B.lthw.ds2.fail)));
  // Override the DP setpoint on the head end, and release it.
  await page.evaluate(() => OS.Laptop.showEq('LTHW'));
  await page.waitForTimeout(400);
  await page.click('#lt-body [data-pov="LTHW|DPSP|m"]');
  await page.waitForTimeout(300);
  log('DPSP override', await page.evaluate(() => JSON.stringify(OS.B.eq.LTHW.ovr)));
  await page.screenshot({ path: out + '/4-override.png' });
  await page.click('#lt-body [data-pov="LTHW|DPSP|a"]');
  await page.click('#bag [data-tool="laptop"]');
  // Run on to 07:30 and check the AHU on the roof.
  await speed(300);
  await page.waitForFunction(() => OS.B.sim.hour > 7.4, null, { timeout: 60000 });
  await speed(10);
  log('AHU', await page.evaluate(() => OS.B.ahu.mode + ' frost=' + OS.B.ahu.frostTrip + ' Thc=' + OS.B.ahu.Thc.toFixed(1)));
  await page.evaluate(() => OS.UI.goLoc('rf-ahu'));
  await page.waitForTimeout(900);
  await page.screenshot({ path: out + '/5-ahu.png' });
  if (await page.evaluate(() => OS.B.ahu.frostTrip)) {
    // Reset the frost stat at the AHU's own buttons.
    await clickAct('kit:AHU-01');
    await page.waitForTimeout(500);
    const fa = await page.evaluate(() => (OS.Scene.kitActs().find((a) => /frost/i.test(a.label)) || {}));
    if (fa.act) await clickAct(fa.act, fa.eq);
    log('frost reset', await page.evaluate(() => !OS.B.ahu.frostTrip));
    await stepBack();
  }
  // The job on your phone, with a hint.
  await phoneApp('jobs');
  await page.click('#phone [data-m="hint"]');
  await page.waitForTimeout(200);
  await page.screenshot({ path: out + '/6-goals.png' });
  await page.evaluate(() => OS.Hands.phoneClose());
  // Sit down at the head end: network tab, then the schedule.
  await page.evaluate(() => OS.UI.goLoc('g-head'));
  await page.waitForTimeout(600);
  await clickAct('screen:head');
  await page.waitForTimeout(600);
  await page.click('[data-act="htab:net"]');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: out + '/7-net.png' });
  await page.click('[data-act="htab:sched"]');
  await page.waitForTimeout(300);
  await page.click('[data-act="sch:ahu:on:-0.5"]');
  log('AHU schedule on', await page.evaluate(() => OS.B.sched.ahu.on));
  await page.screenshot({ path: out + '/8-sched.png' });
  await page.evaluate(() => OS.UI.closeRoom());
  // Fire test from reception: lift the call point's cover, then operate it with the key.
  await page.evaluate(() => OS.UI.goLoc('g-fire'));
  await page.waitForTimeout(700);
  await clickAct('callpoint:G');
  await clickAct('callpoint:G');
  await page.waitForTimeout(3000);
  log('fire test', await page.evaluate(() => OS.B.fire.active + ' zone ' + OS.B.fire.zone));
  await page.screenshot({ path: out + '/9-fire.png' });
  // Reset it at the fire panel.
  await clickAct('kit:FIRE');
  await page.waitForTimeout(500);
  const ra = await page.evaluate(() => (OS.Scene.kitActs().find((a) => /^Reset panel/.test(a.label)) || {}));
  if (ra.act) await clickAct(ra.act, ra.eq);
  log('fire reset', await page.evaluate(() => !OS.B.fire.active));
  await stepBack();
  // The trainer's app: add a fault.
  await phoneApp('trainer');
  await page.click('#phone [data-m="f:leak"]');
  await page.waitForTimeout(2000);
  log('leak alarms', await page.evaluate(() => OS.B.sim.alarms.active().map((a) => a.text).join(' | ')));
  // The helpdesk on your phone.
  await phoneApp('msgs');
  await page.screenshot({ path: out + '/10-tickets.png' });
  await page.evaluate(() => OS.Hands.phoneClose());
  // Run to see the goals complete.
  await speed(1200);
  await page.waitForTimeout(6000);
  log('goals', await page.evaluate(() => JSON.stringify(OS.B.st.goals) + ' done=' + OS.B.st.done + ' ' + OS.B.sim.clock));
  await page.screenshot({ path: out + '/11-end.png' });
  console.log(errs.length ? errs.join('\n') : 'No page errors.');
  await browser.close(); srv.close();
})().catch((e) => { console.error('FAILED', e); srv.close(); process.exit(1); });
