// Browser smoke test: loads the game, visits every room, screenshots, reports console errors.
// Usage: node tools/shoot.js [outdir]
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const out = process.argv[2] || '/tmp/shots';
fs.mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png' };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0].split('#')[0]);
  if (p === '/') p = '/index.html';
  const f = path.join(root, p);
  if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(8123);
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const errors = [];
  async function run(name, vp, mobile) {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: mobile ? 2 : 1, isMobile: !!mobile, hasTouch: !!mobile });
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${name}] ${m.type()}: ${m.text()}`); });
    page.on('pageerror', (e) => errors.push(`[${name}] pageerror: ${e.message}\n${e.stack}`));
      await page.goto('http://localhost:8123/', { waitUntil: 'load' });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${out}/${name}-0-welcome.png` });
    await page.evaluate(() => OS.Hands.phoneClose());
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${out}/${name}-1-overview.png` });
    if (!mobile) await page.screenshot({ path: `${out}/${name}-1b-overview-full.png`, fullPage: true });
    const rooms = ['b3-energy', 'rf-ahu', 'L4-n', 'L4-c', 'L4-s', 'g-head', 'g-fire', 'g-train', 'b2-water', 'b3-sump', 'b2-lv', 'rf-chw', 'rf-lifts', 'b3-dhw', 'b1-comms', 'b1-change', 'b1-cycle', 'b2-bins'];
    for (const id of rooms) {
      await page.evaluate((i) => OS.UI.goLoc(i), id);
      await page.waitForTimeout(700);
      await page.screenshot({ path: `${out}/${name}-room-${id}.png` });
    }
    // Places inside places: a riser cupboard, a ceiling void, the lift; close up to kit.
    for (const id of ['riser:4', 'void:FCU-4-N2', 'lift']) {
      await page.evaluate((i) => OS.Scene.openPlace(i), id);
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${out}/${name}-place-${id.replace(/:/g, '_')}.png` });
    }
    // Sit down at the head end: its list of controllers, and one controller's I/O on a laptop.
    await page.evaluate(() => { OS.UI.goLoc('g-head'); OS.UI.openScreen('g-head'); });
    await page.waitForTimeout(400);
    await page.click('[data-act="htab:io"]');
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}/${name}-head-controllers.png` });
    await page.evaluate(() => OS.UI.ioAct('ctlL:FC-4'));
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}/${name}-ctl-FC-4.png` });
    await page.evaluate(() => { OS.UI.closeModal(); OS.UI.headTab = 'alarms'; if (OS.Laptop) OS.Laptop.close(); OS.UI.closeRoom(); });
    // Stand at the training room's wiring bench.
    await page.evaluate(() => { OS.UI.goLoc('g-train'); OS.UI.openScreen('g-train'); });
    await page.waitForTimeout(500);
    await page.click('[data-act="btab:wire"]');
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}/${name}-room-g-train-wire.png` });
    await page.click('[data-act="btab:signal"]');
    // Equipment sheet.
    await page.evaluate(() => OS.UI.goLoc('b3-energy'));
    await page.waitForTimeout(500);
    await page.evaluate(() => OS.UI.openEq('P2A'));
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}/${name}-kit-P2A.png` });
    await page.evaluate(() => OS.UI.openEq('FCU-4-N2'));
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}/${name}-kit-FCU.png` });
    // The BMS points and trends for a room, on the laptop's head end.
    await page.evaluate(() => { OS.UI.goLoc('b3-energy'); OS.Laptop.head('points', 'b3-energy'); });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${out}/${name}-points.png` });
    await page.evaluate(() => OS.Laptop.head('trends', 'b3-energy'));
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${out}/${name}-trends.png` });
    await page.evaluate(() => { OS.Laptop.close(); OS.Scene.close(true); OS.UI.toOverview(); OS.UI.toggleNet(); });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${out}/${name}-net.png` });
    await page.evaluate(() => OS.UI.breakModal());
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${out}/${name}-break.png` });
    await ctx.close();
  }
  await run('desk', { width: 1366, height: 860 });
  await run('phone', { width: 390, height: 844 }, true);
  await browser.close();
  srv.close();
  console.log(errors.length ? errors.join('\n') : 'No console errors.');
})().catch((e) => { console.error(e); srv.close(); process.exit(1); });
