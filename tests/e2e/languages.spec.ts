/**
 * The site's languages (docs/LANGUAGES.md): the first visit asks, the choice is kept, the landing page's menu changes
 * it, and every page is whole in each language: no phrase left in English, nothing wider than its place.
 */
import { expect, test, type Page } from '@playwright/test';
import { LANGUAGES, LANG_KEY, PSEUDO } from '../../src/i18n/languages';

const DEMOS = ['time-to-grow', 'against-the-current', 'nip-it-in-the-bud', 'on-a-roll', 'brick-by-brick', 'low-hanging-fruit', 'bread-and-butter', 'weather-the-storm'];
const OTHERS = LANGUAGES.filter((l) => l.code !== 'en').map((l) => l.code);

const card = (page: Page) => page.locator('#lang-card');
const ready = (page: Page) => page.waitForSelector('body[data-ready="1"], html[data-ready]', { state: 'attached', timeout: 60_000 });
const saved = (page: Page) => page.evaluate((k) => localStorage.getItem(k), LANG_KEY);

async function openDemo(page: Page, demo: string, lang: string): Promise<void> {
  await page.addInitScript((d) => sessionStorage.setItem(`fib-intro-seen:${d}`, '1'), demo);
  await page.routeWebSocket(/.*/, () => {});
  await page.goto(`/${demo}.html?lang=${lang}`);
  await ready(page);
}

async function scrub(page: Page, at: number): Promise<void> {
  await page.evaluate((f) => {
    const r = document.getElementById('timeline') as HTMLInputElement;
    r.value = String(Math.round(+r.min + f * (+r.max - +r.min)));
    r.dispatchEvent(new Event('input', { bubbles: true }));
  }, at);
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => done())))));
}

test.describe('a first visit', () => {
  test.use({ storageState: { cookies: [], origins: [] }, locale: 'es-MX' });

  test('asks for a language in the browser’s own, and keeps the choice', async ({ page }) => {
    await page.goto('/');
    await expect(card(page)).toBeVisible();
    await expect(page.locator('#lang-h')).toHaveText('Elige tu idioma');
    await expect(page.locator('#lang-h2')).toHaveText('Choose your language');
    await expect(card(page).locator('[data-lang]')).toHaveCount(LANGUAGES.length);
    await expect(card(page).locator('[data-lang="es"]')).toBeFocused();
    await card(page).locator('[data-lang="es"]').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await expect(card(page)).toBeHidden();
    expect(await saved(page)).toBe('es');
    await page.goto('/about.html');
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await expect(card(page)).toBeHidden();
  });

  test('asks on a demo opened first, before its introduction', async ({ page }) => {
    await page.goto('/time-to-grow.html');
    await expect(card(page)).toBeVisible();
    await ready(page);
    await expect(page.getByRole('button', { name: 'Start exploring' })).toBeHidden();
    await card(page).locator('[data-lang="en"]').click();
    await expect(card(page)).toBeHidden();
    await expect(page.getByRole('button', { name: 'Start exploring' })).toBeVisible();
    expect(await saved(page)).toBe('en');
  });

  test('Escape keeps English', async ({ page }) => {
    await page.goto('/');
    await expect(card(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(card(page)).toBeHidden();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    expect(await saved(page)).toBe('en');
  });

  test('a link can carry the language', async ({ page }) => {
    await page.goto('/about.html?lang=es');
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await expect(card(page)).toBeHidden();
    expect(await saved(page)).toBe('es');
  });
});

test('the menu on the landing page changes the language, and back', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await expect(card(page)).toBeHidden();
  for (const [to, now] of [['es', 'en'], ['en', 'es']] as const) {
    await page.locator('#menu-button').click();
    await page.locator('#menu-language').click();
    await expect(card(page)).toBeVisible();
    await expect(card(page).locator('[aria-current]')).toHaveAttribute('data-lang', now);
    await card(page).locator(`[data-lang="${to}"]`).click();
    await expect(page.locator('html')).toHaveAttribute('lang', to);
    await ready(page);
    expect(await saved(page)).toBe(to);
  }
});

for (const lang of OTHERS) {
  for (const name of ['index', 'about']) {
    test(`${name} is whole in ${lang}`, async ({ page }) => {
      await page.goto(`/${name}.html?lang=${lang}`);
      await page.waitForLoadState('networkidle');
      expect(await page.evaluate(() => [...(window.__fibI18n?.missing ?? [])])).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    });
  }

  for (const demo of DEMOS) {
    test(`${demo} is whole in ${lang}`, async ({ page }) => {
      test.setTimeout(240_000); // (Weather the Storm paints new coast at every jump, on the processor here)
      await openDemo(page, demo, lang);
      await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
      for (let i = 0; i <= 24; i++) await scrub(page, i / 24);
      expect(await page.evaluate(() => [...(window.__fibI18n?.missing ?? [])])).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      // nothing in the panel is wider than the panel (a table's long headings push everything else out with it)
      const wide = await page.evaluate(() => {
        const dock = document.getElementById('dock')!;
        const edge = dock.getBoundingClientRect().right + 1;
        return [...dock.querySelectorAll('table, .transport, .field, p')].filter((e) => e.getBoundingClientRect().right > edge).map((e) => `${e.tagName} ${e.className}`);
      });
      expect(wide).toEqual([]);
    });
  }
}

test('the loading screen says one thing after another, each on one line', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  // (the pages' own code is held back, so they stay on the loading screen)
  await page.route(/\/src\/(?!i18n|shared).*main\.ts|\/src\/landing.*\.ts/, (r) => r.abort());
  for (const lang of ['en', ...OTHERS]) {
    for (const name of ['index', ...DEMOS]) {
      await page.goto(`/${name}.html?lang=${lang}`, { waitUntil: 'domcontentloaded' });
      await page.evaluate(() => document.fonts.ready);
      const r = await page.evaluate(() => {
        const says = document.querySelector('.loader-says')!;
        const lines = [...says.querySelectorAll<HTMLElement>('.loader-note')];
        const each = parseFloat(getComputedStyle(says).getPropertyValue('--say')) * 1000;
        const moves = lines.flatMap((l) => l.getAnimations());
        moves.forEach((a) => a.pause());
        const shown = (ms: number) => {
          moves.forEach((a) => (a.currentTime = ms));
          return lines.flatMap((l, i) => (+getComputedStyle(l).opacity > 0.02 ? [i] : []));
        };
        const turns = lines.map((_, i) => shown((i + 0.5) * each));
        const crossing = lines.some((_, i) => [-40, -10, 10, 40].some((d) => shown(i * each + d).length > 1));
        return { n: lines.length, turns, after: shown(60_000), crossing, tall: says.getBoundingClientRect().height, wide: document.documentElement.scrollWidth - innerWidth };
      });
      expect(r.n, name).toBeGreaterThanOrEqual(5);
      expect(r.turns, name).toEqual(Array.from({ length: r.n }, (_, i) => [i]));
      expect(r.after, name).toEqual([r.n - 1]);
      expect(r.crossing, name).toBe(false);
      expect(r.tall, `${name} in ${lang}`).toBeLessThan(30);
      expect(r.wide, name).toBeLessThanOrEqual(0);
    }
  }
});

// every word on a page goes through the phrase lists: the pseudo-language puts each phrase in ⟦ ⟧
for (const demo of DEMOS) {
  test(`${demo} has no words outside the phrase lists`, async ({ page }) => {
    test.skip(test.info().project.name !== 'desktop', 'the same words on every screen');
    await openDemo(page, demo, PSEUDO);
    const bare = new Set<string>();
    for (const at of [0, 0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 1]) {
      await scrub(page, at);
      const found = await page.evaluate(() => {
        const out: string[] = [];
        // (the outermost marked element, or the page: a phrase may hold inline parts)
        const text = (document.body.textContent ?? '') && [...document.querySelectorAll('body *')];
        for (const e of text || []) {
          if (e.closest('script, style, svg, canvas, [data-no-translate]')) continue;
          for (const n of e.childNodes) {
            const s = n.nodeType === 3 ? (n.nodeValue ?? '').trim() : '';
            if (!/\p{L}{2,}/u.test(s)) continue;
            let holder: Element | null = e;
            while (holder && !/⟦/.test(holder.textContent ?? '')) holder = holder.parentElement;
            // inside marks if some ancestor's text opens a mark before this text and closes it after
            const whole = holder?.textContent ?? '';
            const i = whole.indexOf(s);
            const before = whole.slice(0, i + s.length);
            const depth = (before.match(/⟦/g) ?? []).length - (whole.slice(0, i).match(/⟧/g) ?? []).length;
            if (depth <= 0) out.push(s);
          }
        }
        return out;
      });
      found.forEach((f) => bare.add(f));
    }
    // (dates come from the browser in the page's language; the rest are the data series' own codes, and the formulas)
    const DATE = '(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\\w* \\d{4}';
    const ok = new RegExp(`^(?:${DATE}(?:, ${DATE})*|(?:APU|LES|CUUR)\\w+|CPI[A-Z]+|log2\\(.*)$`);
    expect([...bare].filter((s) => !ok.test(s))).toEqual([]);
  });
}
