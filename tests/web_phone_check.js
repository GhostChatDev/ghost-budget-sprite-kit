// CI phone check for the exported web build: no sideways scroll at 390x844,
// the game starts, and the strip loads with no console errors.
// Run from the repo root with the web build served on http://127.0.0.1:3000
// and playwright installed (npm i playwright && npx playwright install chromium).
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await b.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('http://127.0.0.1:3000/index.html');
  await page.waitForTimeout(25000);
  const r = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth, iw: window.innerWidth,
    started: document.getElementById('status').style.display === 'none',
  }));
  console.log(JSON.stringify(r), 'errors:', errors.slice(0, 3));
  const ok = r.sw <= r.iw && r.started && errors.length === 0;
  console.log(ok ? 'PHONE CHECK: PASS (no sideways scroll, strip loaded)' : 'PHONE CHECK: FAIL');
  await b.close();
  process.exit(ok ? 0 : 1);
})();
