// Usage: node scripts/bake-storm-preview.mjs [port] [month]   (dev server running, default :5180)
// Paints the landing page's Weather the Storm still with the real scene: the market's ship leading twenty boats out
// of the home port in the 1973-74 storm, rain over the harbor, the town's windows and the lighthouse lit; the page
// chrome is hidden, and the painting is written to public/assets/preview-storm.webp. Re-run after changing the
// scene's art. (Chosen by the owner, 2026-12-01, from four moments: setting out, the storm, 1987 and 2004.)
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
const PW = process.env.PLAYWRIGHT_PATH ?? 'playwright';
const { chromium } = createRequire(import.meta.url)(PW);

const port = process.argv[2] ?? '5180';
const at = Number(process.argv[3] ?? '62');
const out = 'public/assets';
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 980, height: 700 }, deviceScaleFactor: 3 });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
// past the introduction (it shows the first time per session)
await page.addInitScript(() => sessionStorage.setItem('fib-intro-seen:weather-the-storm', '1'));
await page.goto(`http://localhost:${port}/weather-the-storm.html?lang=en&cast=4`);
await page.waitForSelector('body[data-ready="1"]', { state: 'attached', timeout: 120000 });
// the whole stage for the painting: the controls folded away, twenty boats, the timeline set in the storm; then a
// few seconds for the weather and the fishermen to settle into it
await page.locator('#panel-toggle').click();
await page.evaluate(() => window.__storm.actions.setBoats(20));
await page.evaluate((m) => window.__storm.actions.scrubTo(m), at);
await page.waitForTimeout(4500);
// (hidden but still laid out: display:none took the header and the label band away, the scene's insets went to
// nothing, and the camera framed the town on its hill instead of the fleet)
await page.addStyleTag({ content: '.overlay, .caption, .masthead, .year-readout, .panel-toggle, .loader, .labels, .label, .age-readout { visibility: hidden !important; }' });
await page.waitForTimeout(60);
const shot = await page.locator('#scene').screenshot({ type: 'png' });
// re-encode as webp in the page (Playwright writes png or jpeg only)
const dataUrl = await page.evaluate(async (b64) => {
  const img = new Image();
  img.src = 'data:image/png;base64,' + b64;
  await img.decode();
  // crop to the ship and the fleet in front of the town and the lighthouse, at 7:5 like the landing card (the stage's
  // lower band, left for the plates, is open sea)
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  const cw = W * 0.4286;
  const ch = (cw * 5) / 7;
  const cx = W * 0.2925;
  const cy = H * 0.1429;
  const cv = document.createElement('canvas');
  cv.width = 1300;
  cv.height = Math.round((1300 * 5) / 7);
  const c = cv.getContext('2d');
  c.imageSmoothingQuality = 'high';
  c.drawImage(img, cx, cy, cw, ch, 0, 0, cv.width, cv.height);
  return cv.toDataURL('image/webp', 0.88);
}, shot.toString('base64'));
const buf = Buffer.from(dataUrl.split(',')[1], 'base64');
writeFileSync(`${out}/preview-storm.webp`, buf);
console.log(`baked ${out}/preview-storm.webp (${Math.round(buf.length / 1024)} KB) at month ${at}`);
await browser.close();
