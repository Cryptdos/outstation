// Draw places in perspective and take screenshots, without the rest of the game in the way.
// Usage: node tools/room-shot.js outdir place[@focus] ...
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = process.argv[2] || '/tmp/rooms';
fs.mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const srv = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html'; const f = path.join(root, p); if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); }).listen(8142);
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message + ' ' + (e.stack || '').split('\n').slice(1, 3).join(' ')));
  await page.goto('http://localhost:8142/', { waitUntil: 'load' });
  await page.waitForTimeout(700);
  await page.evaluate(() => { try { OS.UI.closeModal(); OS.UI.onStart(OS.SCENARIOS.find((s) => s.id === 'sandbox')); OS.UI.closeModal(); } catch (e) { /* new shell */ } });
  await page.waitForTimeout(1500);
  for (const arg of process.argv.slice(3)) {
    const [id, focus] = arg.split('@');
    const info = await page.evaluate(([id, focus]) => {
      const D = OS.Rooms.render(OS.UI.B, id, { W: 1600, H: 1000, focus: focus || null });
      if (!D) return 'no place ' + id;
      let el = document.getElementById('rshot');
      if (!el) { el = document.createElement('div'); el.id = 'rshot'; el.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#000'; document.body.appendChild(el); }
      el.innerHTML = D.svg;
      OS.UI.makeBinder(el, OS.UI.B, D.G)();
      return D.hits.length + ' hits, ' + D.svg.length + ' bytes';
    }, [id, focus]);
    await page.waitForTimeout(300);
    const name = (id + (focus ? '-' + focus : '')).replace(/[^\w.-]/g, '_');
    await page.screenshot({ path: `${out}/${name}.png` });
    console.log(name, info);
  }
  console.log(errs.length ? errs.join('\n') : 'no errors');
  await browser.close(); srv.close();
})();
