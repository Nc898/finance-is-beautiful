import { expect, test, type Page } from '@playwright/test';

/**
 * The site on a phone (2026-12-01, the owner, before sharing the link: the title did not fit, the panel stayed over
 * the scene after Play, and the demonstrations did not fill the screen). Runs in the mobile project; the last test
 * checks a wide screen keeps its panel.
 */

const DEMOS = ['time-to-grow', 'against-the-current', 'nip-it-in-the-bud', 'on-a-roll', 'brick-by-brick', 'low-hanging-fruit', 'bread-and-butter', 'weather-the-storm'];

async function openDemo(page: Page, slug: string, intro = false): Promise<void> {
  if (!intro) await page.addInitScript((s) => sessionStorage.setItem(`fib-intro-seen:${s}`, '1'), slug);
  // (Vite's reload socket swallowed: a full reload mid-test would wipe the page's state)
  await page.routeWebSocket(/.*/, () => {});
  await page.goto(`/${slug}.html`);
  await page.waitForSelector('body[data-ready="1"]', { state: 'attached', timeout: 60_000 });
}

test.describe('on a phone', () => {
  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== 'mobile', 'phones only');
  });

  test('the landing title fits the screen, on two lines', async ({ page }) => {
    await page.goto('/');
    await page.waitForSelector('html[data-ready]', { state: 'attached', timeout: 60_000 });
    const t = await page.evaluate(() => {
      const h = document.querySelector('.hero-title')!;
      const range = document.createRange();
      range.selectNodeContents(h);
      const rects = [...range.getClientRects()];
      return {
        left: Math.min(...rects.map((r) => r.left)),
        right: Math.max(...rects.map((r) => r.right)),
        lines: new Set(rects.map((r) => Math.round(r.top))).size,
        vw: innerWidth,
        scrollW: document.documentElement.scrollWidth,
      };
    });
    expect(t.left).toBeGreaterThanOrEqual(0);
    expect(t.right).toBeLessThanOrEqual(t.vw);
    expect(t.lines).toBe(2);
    expect(t.scrollW).toBe(t.vw);
  });

  test('the introduction opens at its top, its button focused', async ({ page }) => {
    await openDemo(page, 'time-to-grow', true);
    const dialog = page.locator('dialog.intro[open]');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('[data-intro-close]')).toBeFocused();
    expect(await dialog.locator('.intro-card').evaluate((c) => c.scrollTop)).toBe(0);
    await expect(dialog.locator('.intro-title')).toBeInViewport();
  });

  test('with reduced motion the labels follow the scene once it is rebuilt (two cottages, two places)', async ({ page }) => {
    // (the loop draws only on a change with reduced motion: a rebuild that landed later left Nip It in the Bud's two
    // labels on top of each other, on the live site too)
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openDemo(page, 'nip-it-in-the-bud');
    await page.waitForTimeout(2500);
    const [a, b] = await page.evaluate(() => ['minimum', 'fixed'].map((id) => document.getElementById(`lab-${id}`)!.getBoundingClientRect()));
    expect(a!.right).toBeLessThan(b!.left);
  });

  for (const lang of ['en', 'es']) {
    test(`Against the Current: no label lies on a boat, a note or another label, at any year (${lang})`, async ({ page }) => {
      // (2026-12-15: the amounts were printed over the rowers and hulls. A phone has no room for them beside a boat, so
      // they are a list in the sky, and each boat carries its name)
      test.setTimeout(120_000);
      await page.addInitScript((l) => localStorage.setItem('fib-lang', l), lang);
      await openDemo(page, 'against-the-current');
      for (const [width, height] of [[393, 852], [412, 915], [375, 667], [320, 568], [852, 393]] as const) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(1500);
        for (const years of [0, 0.5, 2, 4, 8, 12, 16, 20, 25, 30]) {
          await page.evaluate((y) => window.__river.actions.scrubTo(y), years);
          await page.waitForTimeout(450);
          const hits = await page.evaluate(() => {
            type Box = { name: string; l: number; t: number; r: number; b: number };
            const at = window.__river.anchors();
            // CSS px per world unit (the lanes are 78 apart); a boat from its rower's hat to its keel, cash with its oars
            // stowed out past the stern
            const s = (at.cash!.y - at.invest!.y) / 156;
            const boats: Box[] = Object.entries(at).map(([id, p]) => ({
              name: `the ${id} boat`,
              l: p.x - 90 * s,
              r: p.x + (id === 'cash' ? 125 : 90) * s,
              t: p.y + 2,
              b: p.y + 100 * s,
            }));
            const texts: Box[] = [...document.querySelectorAll<HTMLElement>('.bl-id, .bl-amount, .bl-buys, .boat-name, .cap.on')]
              .filter((e) => e.offsetWidth > 0)
              .map((e) => {
                const range = document.createRange();
                range.selectNodeContents(e);
                const q = range.getBoundingClientRect();
                const v = e.getBoundingClientRect(); // (its lines, not the taller box of the font)
                return { name: `"${e.textContent}"`, l: q.left, t: v.top, r: q.right, b: v.bottom };
              });
            const out: string[] = [];
            const cross = (a: Box, b: Box): boolean => a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1;
            texts.forEach((a, i) => {
              for (const b of [...boats, ...texts.slice(i + 1)]) if (cross(a, b)) out.push(`${a.name} on ${b.name}`);
              if (a.l < 0 || a.r > innerWidth) out.push(`${a.name} past the side`);
            });
            return { out, texts: texts.length };
          });
          expect(hits.out, `${width}x${height}, year ${years}`).toEqual([]);
          expect(hits.texts).toBe(13); // three names, amounts and lines, the boats' names, the note
        }
      }
    });
  }

  test('Against the Current: each milepost is lettered inside its board', async ({ page }) => {
    await openDemo(page, 'against-the-current');
    await page.waitForTimeout(1500);
    const boards = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('.post-label.on')].map((e) => {
        const b = e.getBoundingClientRect();
        const words = [...e.children].map((c) => c.getBoundingClientRect());
        return { w: b.width, over: Math.max(...words.map((q) => Math.max(b.left - q.left, q.right - b.right, b.top - q.top, q.bottom - b.bottom))) };
      }),
    );
    expect(boards.length).toBeGreaterThan(1);
    for (const b of boards) {
      expect(b.w, 'the board as painted: 84 of the 560 world units across the screen').toBeCloseTo((412 / 560) * 84, -1);
      expect(b.over).toBeLessThanOrEqual(0.5);
    }
  });

  for (const slug of DEMOS) {
    test(`${slug}: the panel's tab stays solid after a tap closes the panel, and while it is pointed out`, async ({ page }) => {
      // (2026-12-14, the owner: "once the sidebar is collapsed, the arrow tab remains clear even if cursor/finger is not
      // on it": a touch screen keeps :hover on the last thing tapped, and the hover tint took the paper's place)
      await openDemo(page, slug);
      const tab = page.locator('#panel-toggle');
      await tab.tap();
      await expect(page.locator('#app')).toHaveClass(/panel-open/);
      await page.waitForTimeout(400);
      await tab.tap();
      await expect(page.locator('#app')).not.toHaveClass(/panel-open/);
      await page.waitForTimeout(400);
      // the least opaque its background is, over a whole highlight too
      const least = (ms: number) =>
        tab.evaluate(
          (el, ms) =>
            new Promise<number>((resolve) => {
              const alpha = (): number => {
                const c = document.createElement('canvas').getContext('2d')!;
                c.fillStyle = getComputedStyle(el).backgroundColor;
                c.fillRect(0, 0, 1, 1);
                return c.getImageData(0, 0, 1, 1).data[3]! / 255;
              };
              let min = 1;
              const t0 = performance.now();
              const f = (): void => {
                min = Math.min(min, alpha());
                if (performance.now() - t0 < ms) requestAnimationFrame(f);
                else resolve(min);
              };
              f();
            }),
          ms,
        );
      expect(await least(0), 'after the tap').toBe(1);
      await tab.evaluate((el) => el.classList.add('hl'));
      expect(await least(1600), 'while it is pointed out').toBe(1);
    });
  }

  for (const slug of DEMOS) {
    test(`${slug}: the scene runs on below the stage, and Play folds the panel away`, async ({ page }) => {
      await openDemo(page, slug);
      // the canvas from the stage's top to below its foot (under a phone browser's toolbar), the page's background the
      // scene's top edge (the strip under the clock), and nothing to scroll
      const g = await page.evaluate(() => {
        const s = document.getElementById('stage')!.getBoundingClientRect();
        const c = document.getElementById('scene')!.getBoundingClientRect();
        const cs = getComputedStyle(document.documentElement);
        return {
          top: c.top - s.top,
          extra: c.height - s.height,
          bg: cs.backgroundColor,
          edge: cs.getPropertyValue('--edge-top').trim(),
          overflow: getComputedStyle(document.body).overflow,
          wide: document.documentElement.scrollWidth - innerWidth,
        };
      });
      // (nothing reaches past the screen's sides: a phone zooms the whole page out to fit what does)
      expect(g.wide).toBe(0);
      expect(g.top).toBe(0);
      expect(g.extra).toBeGreaterThanOrEqual(100);
      expect(g.edge).toMatch(/^#[0-9a-f]{6}$/);
      expect(g.bg).not.toBe('rgba(0, 0, 0, 0)');
      expect(g.overflow).toBe('hidden');
      // Play from the panel: the panel folds away and the focus moves to its toggle
      const toggle = page.locator('#panel-toggle');
      await toggle.click();
      await expect(page.locator('#dock')).toBeVisible();
      await page.locator('#btn-play').click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await expect(page.locator('#dock')).toBeHidden();
      await expect(toggle).toBeFocused();
      // pausing from the panel leaves it open
      await toggle.click();
      await page.locator('#btn-play').click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    });
  }
});

test('on a wide screen Play leaves the panel open beside the scene, and the canvas fills the stage exactly', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'desktop only');
  await openDemo(page, 'time-to-grow');
  const toggle = page.locator('#panel-toggle');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await page.locator('#btn-play').click();
  await expect(page.locator('#btn-play')).toContainText('Pause');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const extra = await page.evaluate(() => document.getElementById('scene')!.getBoundingClientRect().height - document.getElementById('stage')!.getBoundingClientRect().height);
  expect(extra).toBe(0);
});
