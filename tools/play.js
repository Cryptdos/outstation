// Interaction test: plays the cold snap scenario through the real UI.
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const out = process.argv[2] || '/tmp/play';
fs.mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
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
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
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
  // Open P2B by clicking its symbol, switch to AUTO.
  await page.click('.sv [data-eq="P2B"] .body', { force: true });
  await page.waitForTimeout(300);
  await page.click('#sheet [data-s="hoa:AUTO"]');
  await page.waitForTimeout(200);
  await page.screenshot({ path: out + '/3-p2b-auto.png' });
  // Open P2A: inspect, reset overload.
  await page.click('.sv [data-eq="P2A"] .body', { force: true });
  await page.waitForTimeout(200);
  await page.click('#sheet [data-s="inspect"]');
  log('inspect P2A:', await page.textContent('#sh-result'));
  const acts = await page.$$eval('#sheet [data-s^="act:"]', (b) => b.map((x) => x.textContent));
  log('P2A actions', acts.join(', '));
  if (acts.length) await page.click('#sheet [data-s="act:0"]');
  // Reset the DS fail latches via its chip.
  await page.click('.sv [data-eq="DS-P2"] .chipbox', { force: true });
  await page.waitForTimeout(200);
  const dsActs = await page.$$eval('#sheet [data-s^="act:"]', (b) => b.map((x) => x.textContent));
  log('DS actions', dsActs.join(', '));
  await page.click('#sheet [data-s="act:0"]');
  await page.waitForTimeout(200);
  log('result', await page.textContent('#sh-result'));
  // Try an override on the DP setpoint through the LTHW strategy chip.
  await page.click('.sv [data-eq="LTHW"] .chipbox', { force: true });
  await page.waitForTimeout(200);
  await page.click('#sheet [data-ovr="LTHW|DPSP"]');
  await page.waitForTimeout(200);
  await page.screenshot({ path: out + '/4-override.png' });
  await page.click('#sheet [data-ovrrel="LTHW|DPSP"]');
  await page.click('#sheet [data-s="close"]');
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
    await page.click('#side-body [data-act="ahu-frost"]');
    await page.waitForTimeout(200);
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
  await page.click('[data-act="fire-test"]');
  await page.waitForTimeout(3000);
  await page.screenshot({ path: out + '/9-fire.png' });
  await page.click('[data-act="fire-reset"]');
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
