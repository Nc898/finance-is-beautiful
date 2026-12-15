// Lists the phrases a page shows that a language has no translation for (the page's markup, and what its code says as
// it loads and plays): node scripts/i18n-missing.mjs es time-to-grow [port]. The dev server must be running.
import { chromium } from 'playwright';
const [lang = 'es', page = 'index', port = '5180'] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
p.on('pageerror', (e) => console.error('[pageerror]', e.message));
await p.goto(`http://localhost:${port}/${page}.html?lang=${lang}`);
await p.waitForSelector('[data-ready="1"], .about', { state: 'attached', timeout: 180000 });
await p.waitForTimeout(800);
console.log(JSON.stringify(await p.evaluate(() => [...(window.__fibI18n.missing ?? [])]), null, 1));
await b.close();
