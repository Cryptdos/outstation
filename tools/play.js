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
  // Pick the cold snap scenario from the welcome picker.
  await page.click('.sccard[data-m="sc:coldsnap"]');
  await page.waitForTimeout(300);
  await page.click('#modal [data-m=close]');
  log('scenario', await page.evaluate(() => OS.B.scenario.title + ' ' + OS.B.sim.clock));
  // Run fast to 05:30 so the pump trips.
  await page.selectOption('#speed', '300');
  await page.waitForFunction(() => OS.B.sim.hour > 5.3, null, { timeout: 30000 });
  await page.selectOption('#speed', '10');
  log('alarms', await page.evaluate(() => OS.B.sim.alarms.active().map((a) => a.text).join(' | ')));
  await page.screenshot({ path: out + '/1-overview-alarms.png' });
  // Fly into the energy centre by clicking the cell.
  await page.click('.cell[data-cell="b3-energy"]');
  await page.waitForTimeout(900);
  await page.screenshot({ path: out + '/2-energy.png' });
  // Tap P2B: you are standing in front of it. Turn its hand/off/auto switch to AUTO.
  const clickAct = async (act) => { const p = await page.evaluate((a) => OS.Scene.screenOfAct(a), act); if (p) await page.mouse.click(p.x, p.y); await page.waitForTimeout(250); return !!p; };
  await page.click('svg.site [data-eq="P2B"]', { force: true });
  await page.waitForTimeout(500);
  log('at P2B', await page.evaluate(() => OS.Scene.open && OS.Scene.eqId));
  await clickAct('hoa:AUTO');
  log('P2B switch', await page.evaluate(() => OS.B.eq.P2B.hoa));
  await page.screenshot({ path: out + '/3-p2b-auto.png' });
  await page.click('#sc-back');
  await page.waitForTimeout(500);
  // P2A: look it over, then press its reset if it has one.
  await page.click('svg.site [data-eq="P2A"]', { force: true });
  await page.waitForTimeout(500);
  await page.click('#sc-head-tools [data-kit="inspect"]');
  log('inspect P2A:', await page.textContent('#sc-card'));
  const acts = await page.evaluate(() => OS.Scene.kitActs());
  log('P2A buttons', acts.map((a) => a.label).join(', '));
  if (acts.length) await clickAct(acts[0].act);
  await page.click('#sc-back');
  await page.waitForTimeout(500);
  // Duty/standby is software: it is on the laptop. From the room's side panel, the head end's points, then DS-P2.
  await page.click('#side-body [data-act="headend:points"]');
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
  await page.evaluate(() => OS.Laptop.close());
  // Run on to 07:30 and check the AHU.
  await page.selectOption('#speed', '300');
  await page.waitForFunction(() => OS.B.sim.hour > 7.4, null, { timeout: 60000 });
  await page.selectOption('#speed', '10');
  log('AHU', await page.evaluate(() => OS.B.ahu.mode + ' frost=' + OS.B.ahu.frostTrip + ' Thc=' + OS.B.ahu.Thc.toFixed(1)));
  await page.click('#back');
  await page.waitForTimeout(700);
  await page.click('.cell[data-cell="rf-ahu"]');
  await page.waitForTimeout(900);
  await page.screenshot({ path: out + '/5-ahu.png' });
  const frost = await page.evaluate(() => OS.B.ahu.frostTrip);
  if (frost) {
    // Reset the frost stat at the AHU's own panel.
    await page.click('svg.site [data-eq="AHU-01"]', { force: true });
    await page.waitForTimeout(500);
    const fa = await page.evaluate(() => (OS.Scene.kitActs().find((a) => /frost/i.test(a.label)) || {}).act);
    if (fa) await clickAct(fa);
    await page.click('#sc-back');
    await page.waitForTimeout(400);
  }
  // Goals modal.
  await page.click('#d-goals');
  await page.waitForTimeout(300);
  await page.click('#modal [data-m="hint"]');
  await page.waitForTimeout(200);
  await page.screenshot({ path: out + '/6-goals.png' });
  await page.click('#modal [data-m="close"]');
  // Head end network tab and a trace.
  await page.evaluate(() => OS.UI.goLoc('g-head'));
  await page.waitForTimeout(500);
  await page.click('[data-act="htab:net"]');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: out + '/7-net.png' });
  await page.click('[data-act="htab:sched"]');
  await page.waitForTimeout(300);
  await page.click('[data-act="sch:ahu:on:-0.5"]');
  log('AHU schedule on', await page.evaluate(() => OS.B.sched.ahu.on));
  await page.screenshot({ path: out + '/8-sched.png' });
  // Fire test from reception.
  await page.evaluate(() => OS.UI.goLoc('g-fire'));
  await page.waitForTimeout(400);
  // The call point on the wall: the first tap lifts the cover, the second operates it with the test key.
  await page.click('svg.site [data-act="callpoint:G"]', { force: true });
  await page.waitForTimeout(200);
  await page.click('svg.site [data-act="callpoint:G"]', { force: true });
  await page.waitForTimeout(3000);
  log('fire test', await page.evaluate(() => OS.B.fire.active + ' zone ' + OS.B.fire.zone));
  await page.screenshot({ path: out + '/9-fire.png' });
  // Reset it at the fire panel.
  await page.click('svg.site [data-eq="FIRE"]', { force: true });
  await page.waitForTimeout(500);
  const ra = await page.evaluate(() => (OS.Scene.kitActs().find((a) => /^Reset panel/.test(a.label)) || {}).act);
  if (ra) await clickAct(ra);
  log('fire reset', await page.evaluate(() => !OS.B.fire.active));
  await page.click('#sc-back');
  await page.waitForTimeout(300);
  // Break it modal: add a fault.
  await page.click('#d-break');
  await page.waitForTimeout(200);
  await page.click('#modal [data-m="f:leak"]');
  await page.waitForTimeout(2000);
  log('leak alarms', await page.evaluate(() => OS.B.sim.alarms.active().map((a) => a.text).join(' | ')));
  // Tickets modal.
  await page.click('#d-tickets');
  await page.waitForTimeout(200);
  await page.screenshot({ path: out + '/10-tickets.png' });
  await page.click('#modal [data-m="close"]');
  // Run to see goals complete.
  await page.selectOption('#speed', '1200');
  await page.waitForTimeout(6000);
  log('goals', await page.evaluate(() => JSON.stringify(OS.B.st.goals) + ' done=' + OS.B.st.done + ' ' + OS.B.sim.clock));
  await page.screenshot({ path: out + '/11-end.png' });
  console.log(errs.length ? errs.join('\n') : 'No page errors.');
  await browser.close(); srv.close();
})().catch((e) => { console.error('FAILED', e); srv.close(); process.exit(1); });
