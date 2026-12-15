import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { reopenPanel, frames } from './helpers';
import { DATA_MONTHS, INDUSTRIES, convoy, courseD, fleet, monthIndex, monthRow, voyageEvents } from '../../src/storm/engine';
import { formatCurrency } from '../../src/storm/engine/format';
import { courseLine } from '../../src/storm/app/text';

/** Shape of `window.__storm.getState()` (see src/storm/main.ts). */
interface StormState {
  n: number;
  draw: number;
  month: number;
  playing: boolean;
  speed: number;
  reducedMotion: boolean;
}

const LAST = DATA_MONTHS - 1;
const state = async (page: Page) => (await page.evaluate(() => window.__storm.getState())) as StormState;

async function gotoStorm(page: Page, opts: { intro?: boolean; width?: number; height?: number } = {}): Promise<string[]> {
  const { intro = false } = opts;
  // the introduction shows the first time a demonstration is opened in a session: most tests start past it
  if (!intro) await page.addInitScript(() => sessionStorage.setItem('fib-intro-seen:weather-the-storm', '1'));
  if (opts.width) await page.setViewportSize({ width: opts.width, height: opts.height ?? 900 });
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.routeWebSocket(/.*/, () => {});
  await page.goto('/weather-the-storm.html');
  await page.waitForSelector('body[data-ready="1"]', { state: 'attached', timeout: 60_000 });
  await frames(page, 2);
  if (!intro) await openPanel(page);
  return errors;
}

/** Phones start with the controls folded away: open them, as a visitor would. */
async function openPanel(page: Page): Promise<void> {
  const toggle = page.locator('#panel-toggle');
  if ((await toggle.getAttribute('aria-expanded')) === 'false') {
    await toggle.click();
    await expect(page.locator('#dock')).toBeVisible();
    await frames(page, 2);
  }
}

/** On a phone the open panel covers the stage: fold it to reach the stage's own buttons, then open it again. */
async function onStage(page: Page, act: () => Promise<void>): Promise<void> {
  const toggle = page.locator('#panel-toggle');
  const covers = (page.viewportSize()?.width ?? 1440) < 700 && (await toggle.getAttribute('aria-expanded')) === 'true';
  if (covers) {
    await toggle.click();
    await expect(page.locator('#dock')).toBeHidden();
  }
  await act();
  if (covers) {
    await toggle.click();
    await expect(page.locator('#dock')).toBeVisible();
  }
}

const scrub = async (page: Page, month: number) => {
  await page.evaluate((m) => window.__storm.actions.scrubTo(m), month);
  await frames(page, 3);
};
const setBoats = async (page: Page, n: number) => {
  await page.evaluate((v) => window.__storm.actions.setBoats(v), n);
  await frames(page, 3);
};

/** month index of a calendar month (July 1969 = 0) */
const at = (year: number, month: number) => monthIndex(year, month - 1);

const clean = (s: string | null) => (s ?? '').replace(/\s+/g, ' ').trim();
const cap = (page: Page) => page.locator('#caption .cap.on:not(.cap-ghost)');
const labels = async (page: Page) => ({
  count: clean(await page.locator('#fleet-count').textContent()),
  fleet: clean(await page.locator('#fleet-value').textContent()),
  course: clean(await page.locator('#fleet-course').textContent()),
  note: clean(await page.locator('#fleet-note').textContent()),
  wholeCourse: clean(await page.locator('#whole-course').textContent()),
  head: clean(await page.locator('#spread-head').textContent()),
  range: clean(await page.locator('.range-text').textContent()),
  behind: clean(await page.locator('#spread-behind').textContent()),
  whole: clean(await page.locator('#whole-value').textContent()),
});

test.describe('Weather the Storm', () => {
  test('loads with the title, a described canvas, the three labels and no console errors', async ({ page }) => {
    const errors = await gotoStorm(page);
    await expect(page).toHaveTitle('Weather the Storm');
    await expect(page.locator('#scene')).toHaveAttribute('aria-label', /long coast/);
    // the timeline opens at the moment the money goes to sea: everything is exactly $10,000
    const row = monthRow(10, 0, -1);
    expect(row.fleetValue).toBe(10_000);
    expect(row.wholeValue).toBe(10_000);
    const l = await labels(page);
    expect(l.count).toBe('(10 industries)');
    expect(l.fleet).toBe(formatCurrency(row.fleetValue));
    expect(l.whole).toBe(formatCurrency(row.wholeValue));
    expect(l.head).toBe('Portfolios of 10 industries');
    expect(l.fleet).toBe('$10,000');
    // everything starts at home port: the course lines say so
    expect(l.course).toBe('Leaving home port');
    expect(l.wholeCourse).toBe('Leaving home port');
    expect(l.range).toBe('Every one starts at $10,000.');
    expect(l.behind).toBe('All start level with the market');
    await expect(page.locator('#age-readout')).toHaveText('Jun 1969');
    await page.waitForTimeout(800);
    expect(errors).toEqual([]);
  });

  test('opens with the introduction; it closes to June 1969, paused, and stays closed', async ({ page }) => {
    const errors = await gotoStorm(page, { intro: true });
    const intro = page.locator('#intro');
    await expect(intro).toBeVisible();
    await expect(intro.getByRole('heading', { name: 'Weather the Storm' })).toBeVisible();
    await expect(intro).toContainText('Real industries, real storms, since 1969.');
    await expect(intro).toContainText('An industry is already many companies');
    await expect(intro).toContainText('Kenneth R. French Data Library');
    await expect(intro).toContainText('history, not a forecast');
    await expect(page.locator('[data-intro-close]')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(intro).toBeHidden();
    let s = await state(page);
    expect(s.month).toBe(-1);
    expect(s.playing).toBe(false);
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('fib-intro-seen:weather-the-storm'))).toBe('1');
    await page.reload();
    await page.waitForSelector('body[data-ready="1"]', { state: 'attached', timeout: 60_000 });
    await frames(page, 3);
    await expect(intro).toBeHidden();
    await onStage(page, () => page.locator('#btn-about').click());
    await expect(intro).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(intro).toBeHidden();
    s = await state(page);
    expect(s.month).toBe(-1);
    expect(errors).toEqual([]);
  });

  test('the labels show the real figures: one boat and the whole fleet at the end', async ({ page }) => {
    await gotoStorm(page);
    await setBoats(page, 1);
    await scrub(page, LAST);
    const l = await labels(page);
    expect(l.count).toBe('(1 industry)');
    expect(l.head).toBe('Single industries');
    expect(l.range).toBe('from $10,545 to $4,778,869, median $260,303');
    expect(l.behind).toBe('36 of 49 industries are below the market');
    expect(l.whole).toBe('$417,119');
    // a single industry names itself under where it is on the course; the market is past the $320,000 buoy
    expect(l.note).toBe(INDUSTRIES[monthRow(1, 0, LAST).boats[0].industry].name);
    expect(l.course).toBe(courseLine(courseD(monthRow(1, 0, LAST).fleetValue)));
    expect(l.wholeCourse).toBe('Past the $320,000 buoy');
    await expect(page.locator('#age-readout')).toHaveText('Sep 2026');
    await setBoats(page, 49);
    const w = await labels(page);
    expect(w.fleet).toBe('$417,119');
    expect(w.course).toBe(w.wholeCourse);
    expect(w.note).toMatch(/^Best industry: \S/);
    expect(w.range).toBe('Only one: all 49 industries.');
    expect(w.behind).toBe('It is the whole market');
  });

  test('the scene frame carries the fleet, the weather and a one-frame scrub flag', async ({ page }) => {
    await gotoStorm(page);
    await scrub(page, at(1974, 9));
    const f = await page.evaluate(() => window.__storm.frame());
    const reduced = await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
    expect(f).toMatchObject({ statementMonth: at(1974, 9), n: 10, draw: 0, scrubbed: false, reducedMotion: reduced });
    expect(f!.boats).toHaveLength(10);
    expect(f!.weather.drawdown).toBeGreaterThan(0.5);
    // the voyage: the convoys' places are the portfolios' values on the one course
    expect(f!.yours!.d).toBe(courseD(f!.yours!.value));
    expect(f!.yours!.value).toBeCloseTo(monthRow(10, 0, at(1974, 9)).fleetValue, 6);
    expect(f!.yours!.boats).toHaveLength(10);
    expect(f!.boats).toBe(f!.yours!.boats);
    expect(f!.market.boats).toHaveLength(49);
    expect(f!.market.value).toBeCloseTo(monthRow(10, 0, at(1974, 9)).wholeValue, 6);
    expect(f!.yours!.drawdown).toBeCloseTo(convoy(fleet(10, 0), at(1974, 9)).drawdown, 12);
    expect(f!.market.drawdown).toBeGreaterThan(0.3);
    // a jump is flagged on exactly one frame
    const flags = await page.evaluate(
      () =>
        new Promise<boolean[]>((resolve) => {
          const seen = new Map<number, boolean>();
          window.__storm.actions.scrubTo(100);
          let n = 0;
          const step = () => {
            const fr = window.__storm.frame();
            if (fr) seen.set(fr.timeMs, fr.scrubbed);
            if (++n < 12) requestAnimationFrame(step);
            else resolve([...seen.values()]);
          };
          requestAnimationFrame(step);
        }),
    );
    expect(flags.filter(Boolean)).toHaveLength(1);
    // a storm and a calm month: the weather follows the whole fleet
    await scrub(page, -1);
    expect((await page.evaluate(() => window.__storm.frame()))!.weather.drawdown).toBe(0);
    await scrub(page, at(1987, 10));
    expect((await page.evaluate(() => window.__storm.frame()))!.weather.squall).toBe(1);
  });

  test('the boats slider changes the fleet: boats keep their places, and a label follows', async ({ page }) => {
    await gotoStorm(page);
    const before = (await page.evaluate(() => window.__storm.frame()))!.boats.map((b) => b.industry);
    await page.locator('#boats').fill('20');
    await frames(page, 3);
    expect((await state(page)).n).toBe(20);
    await expect(page.locator('#boats-readout')).toHaveText('20');
    await expect(page.locator('#boats')).toHaveAttribute('aria-valuetext', '20 industries');
    expect((await labels(page)).head).toBe('Portfolios of 20 industries');
    const after = (await page.evaluate(() => window.__storm.frame()))!;
    expect(after.n).toBe(20);
    expect(after.boats).toHaveLength(20);
    // the first ten are the same boats in the same order: sailing in, not reshuffling
    expect(after.boats.slice(0, 10).map((b) => b.industry)).toEqual(before);
    await page.locator('#boats').focus();
    await page.keyboard.press('ArrowLeft');
    await frames(page, 2);
    expect((await state(page)).n).toBe(19);
    await page.keyboard.press('End');
    await frames(page, 2);
    expect((await state(page)).n).toBe(49);
    await expect(page.locator('#boat-ticks .tick-label')).toHaveText(['1', '5', '10', '20', '49']);
  });

  test('a later start year puts the $10,000 to sea then: the timeline runs from it and every figure counts from it', async ({ page }) => {
    await gotoStorm(page);
    await page.getByLabel('Start year').selectOption('1995');
    // the money goes to sea at the end of January 1995, worth exactly $10,000, and grows from February
    const S = at(1995, 1);
    await expect.poll(async () => (await state(page)).month).toBe(S);
    await expect(page.locator('#timeline')).toHaveAttribute('min', String(S));
    await expect(page.locator('#age-readout')).toHaveText('Jan 1995');
    await expect(cap(page).locator('.cap-1')).toHaveText('January 1995: $10,000 goes to sea.');
    await expect(page.locator('#fleet-value')).toHaveText('$10,000');
    await expect(page.locator('#whole-value')).toHaveText('$10,000');
    // a month in, still close to the stake
    await scrub(page, S + 1);
    const fleet = Number((await page.locator('#fleet-value').textContent())!.replace(/[$,]/g, ''));
    expect(Math.abs(fleet - 10_000)).toBeLessThan(1_500);
    // the clock never goes back before the start, and Play at the end begins again from it
    await scrub(page, 0);
    expect((await state(page)).month).toBe(S);
    await scrub(page, LAST);
    await page.locator('#btn-play').click();
    await reopenPanel(page);
    await expect.poll(async () => (await state(page)).month, { timeout: 5000 }).toBeLessThan(S + 12);
    await page.locator('#btn-play').click();
    await reopenPanel(page);
    // and back to 1969 gives the original figures
    await page.getByLabel('Start year').selectOption('1969');
    await scrub(page, LAST);
    await expect(page.locator('#fleet-value')).toHaveText(formatCurrency(monthRow(10, 0, LAST).fleetValue));
  });

  test('"Random portfolio" draws a different portfolio of the same size', async ({ page }) => {
    await gotoStorm(page);
    const first = (await page.evaluate(() => window.__storm.frame()))!;
    await page.getByRole('button', { name: 'Random portfolio' }).click();
    await frames(page, 3);
    const s = await state(page);
    expect(s.draw).toBe(1);
    expect(s.n).toBe(10);
    const second = (await page.evaluate(() => window.__storm.frame()))!;
    expect(second.draw).toBe(1);
    expect(second.boats.map((b) => b.industry)).not.toEqual(first.boats.map((b) => b.industry));
    // the spread is about all fleets of that size, so it is the same for both
    expect((await labels(page)).head).toBe('Portfolios of 10 industries');
    // the clock did not move
    expect(s.month).toBe(-1);
  });

  test('"Clear selection" empties the portfolio: every boat sails out and it is $0 until industries are ticked', async ({ page }) => {
    await gotoStorm(page);
    await scrub(page, LAST);
    await page.getByText('Choose industries').click();
    const list = page.locator('#pick-list');
    const clear = page.getByRole('button', { name: 'Clear selection' });
    await clear.click();
    await frames(page, 3);
    expect((await state(page)).n).toBe(0);
    expect((await page.evaluate(() => window.__storm.frame()))!.boats).toEqual([]);
    await expect(list.locator('input:checked')).toHaveCount(0);
    await expect(list.locator('input:disabled')).toHaveCount(0);
    await expect(page.locator('#pick-note')).toHaveText('Tick industries to set sail.');
    await expect(clear).toHaveAttribute('aria-disabled', 'true');
    await expect(clear).toBeFocused();
    const l = await labels(page);
    expect(l.count).toBe('(no industries)');
    expect(l.fleet).toBe('$0');
    expect(l.whole).toBe(formatCurrency(monthRow(10, 0, LAST).wholeValue));
    await expect(page.locator('#boats-readout')).toHaveText('0');
    await expect(page.locator('#announcer')).toContainText('Selection cleared.');
    // the boats sail out, and their names go with them
    await expect(page.locator('.boat-name:not(.convoy-name)')).toHaveCount(0);
    // each tick sails one in
    const a = list.locator('input').nth(0);
    const b = list.locator('input').nth(5);
    await a.check();
    await frames(page, 3);
    expect((await state(page)).n).toBe(1);
    expect((await page.evaluate(() => window.__storm.frame()))!.boats.map((x) => x.industry)).toEqual([Number(await a.inputValue())]);
    await expect(page.locator('#pick-note')).toHaveText('');
    await expect(clear).toHaveAttribute('aria-disabled', 'false');
    await b.check();
    await frames(page, 3);
    expect((await state(page)).n).toBe(2);
    await expect(list.locator('input:checked')).toHaveCount(2);
    expect((await labels(page)).fleet).not.toBe('$0');
  });

  test('"Choose industries" ticks the portfolio, and a tick or an untick sails that one boat in or out', async ({ page }) => {
    await gotoStorm(page);
    await page.getByText('Choose industries').click();
    const list = page.locator('#pick-list');
    await expect(list.locator('input')).toHaveCount(49);
    // A to Z, two to a row (read across), and exactly the fleet's industries ticked
    const names = await list.locator('label').allTextContents();
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    const tops = await list.locator('li').evaluateAll((els) => els.slice(0, 4).map((e) => Math.round(e.getBoundingClientRect().top)));
    expect(tops[0]).toBe(tops[1]);
    expect(tops[2]).toBeGreaterThan(tops[1]!);
    // the search keeps the industries whose name holds what is typed, and says when none does
    const search = page.getByRole('searchbox', { name: 'Search industries' });
    await search.fill('gas');
    await expect(list.locator('li:visible')).toHaveCount(1);
    await expect(list.locator('li:visible')).toHaveText('Oil and gas');
    await search.fill('zz');
    await expect(list.locator('li:visible')).toHaveCount(0);
    await expect(page.locator('#pick-empty')).toHaveText('No industry matches “zz”.');
    await search.press('Escape');
    await expect(search).toHaveValue('');
    await expect(list.locator('li:visible')).toHaveCount(49);
    await expect(page.locator('#pick-empty')).toBeHidden();
    const fleetNow = async () => (await page.evaluate(() => window.__storm.frame()))!.boats.map((b) => b.industry);
    const ticked = async () => (await list.locator('input:checked').evaluateAll((els) => els.map((e) => Number((e as HTMLInputElement).value)))).sort((a, b) => a - b);
    expect(await ticked()).toEqual([...(await fleetNow())].sort((a, b) => a - b));

    // tick one that is not in the fleet: it joins, the others stay
    const before = await fleetNow();
    const add = Number(await list.locator('input:not(:checked)').first().getAttribute('value'));
    await list.locator(`input[value="${add}"]`).check();
    await frames(page, 3);
    expect((await state(page)).n).toBe(11);
    expect(await fleetNow()).toEqual([...before, add]);
    await expect(page.locator('#boats-readout')).toHaveText('11');
    expect((await labels(page)).head).toBe('Portfolios of 11 industries');
    await expect(page.locator('#announcer')).toContainText(' added: 11 industries.');

    // untick it again: it sails out
    await list.locator(`input[value="${add}"]`).uncheck();
    await frames(page, 3);
    expect(await fleetNow()).toEqual(before);
    await expect(page.locator('#announcer')).toContainText(' taken out: 10 industries.');

    // down to one industry: its tick cannot be taken away
    await page.locator('#boats').focus();
    await page.keyboard.press('Home');
    await frames(page, 2);
    await expect(list.locator('input:checked')).toHaveCount(1);
    await expect(list.locator('input:checked')).toBeDisabled();
    expect(await page.evaluate(() => document.querySelectorAll('#pick-list input:disabled').length)).toBe(1);
  });

  test("a boat's name is only on screen with its boat, and goes with it as the fleet sails in", async ({ page }) => {
    await gotoStorm(page);
    await page.getByRole('button', { name: 'Random portfolio' }).click();
    // over the new fleet's arrival (boats waiting their turn, sailing in past the edge): every name shown is under a
    // boat drawn that frame, and every boat drawn has its name
    for (let i = 0; i < 24; i++) {
      await frames(page, 2);
      const r = await page.evaluate(() => {
        type P = { x: number; y: number; top: number; s: number; still: boolean } | null;
        const fleet = (window as unknown as { __stormFleet: { position(i: number): P } }).__stormFleet;
        let orphan = 0;
        let missing = 0;
        for (const e of document.querySelectorAll<HTMLElement>('.boat-name:not(.convoy-name)')) {
          const drawn = fleet.position(Number(e.dataset.industry)) !== null;
          if (!e.hidden && !drawn) orphan++;
          if (e.hidden && drawn) missing++;
        }
        return { orphan, missing };
      });
      expect(r).toEqual({ orphan: 0, missing: 0 });
    }
  });

  test('a new fleet comes into view at once, and each name stays under its own boat', async ({ page }, info) => {
    test.skip(info.project.name === 'reduced-motion', 'with reduced motion the boats are placed, not sailed');
    test.setTimeout(240_000);
    await gotoStorm(page);
    const before = (await page.evaluate(() => window.__storm.frame()))!.boats.map((b) => b.industry);
    await page.getByRole('button', { name: 'Random portfolio' }).click();
    const t0 = Date.now();
    // the first new boat is in the picture within a second and a half (it starts just past the edge, under way)
    await expect
      .poll(
        () =>
          page.evaluate((before) => {
            type P = { x: number; y: number; top: number; s: number; still: boolean } | null;
            const w = window as unknown as { __stormFleet: { position(i: number): P }; __stormCam: { ox: number; s: number } };
            return Array.from({ length: 49 }, (_, i) => i).some((i) => {
              const p = w.__stormFleet.position(i);
              return !before.includes(i) && !!p && w.__stormCam.ox + p.x * w.__stormCam.s > 20;
            });
          }, before),
        { timeout: 1500, intervals: [50] },
      )
      .toBe(true);
    expect(Date.now() - t0).toBeLessThan(1500);
    // over the arrival: every name shown sits under its own boat (its centre within a share of the hull of the boat's),
    // just below it
    for (let i = 0; i < 30; i++) {
      await frames(page, 3);
      const r = await page.evaluate(() => {
        type P = { x: number; y: number; top: number; s: number; still: boolean } | null;
        const w = window as unknown as { __stormFleet: { position(i: number): P }; __stormCam: { ox: number; oy: number; s: number } };
        const cam = w.__stormCam;
        const layer = document.getElementById('boat-names')!.getBoundingClientRect();
        const off: string[] = [];
        for (const e of document.querySelectorAll<HTMLElement>('.boat-name:not(.convoy-name)')) {
          if (e.hidden || e.dataset.hid === '1') continue;
          const a = w.__stormFleet.position(Number(e.dataset.industry));
          if (!a) continue;
          const q = e.getBoundingClientRect();
          const bx = layer.left + cam.ox + a.x * cam.s;
          const by = layer.top + cam.oy + a.y * cam.s;
          const hull = 100 * a.s * cam.s;
          // centred under its boat (near the picture's edge it may be held inside: by at most a fifth of its width while
          // its boat sails, further once its boat lies at its place, but always over its hull)
          const lim = a.still ? Math.max(q.width * 0.22, q.width / 2 - Math.min(q.width / 2, hull * 0.3)) : q.width * 0.22;
          if (Math.abs(q.left + q.width / 2 - bx) > lim + 1) off.push(`${e.textContent} x`);
          if (q.top < by || q.top > by + hull * 0.6) off.push(`${e.textContent} y`);
        }
        return { off };
      });
      expect(r.off).toEqual([]);
    }
  });

  test('the notes follow the month, played or dragged', async ({ page }) => {
    await gotoStorm(page);
    await expect(cap(page).locator('.cap-1')).toHaveText('June 1969: $10,000 goes to sea.');
    await scrub(page, at(1974, 6));
    await expect(cap(page).locator('.cap-1')).toHaveText('1973 to 1974: the oil shock and a long bear market.');
    await expect(cap(page).locator('.cap-2')).toHaveText('The whole market fell 55%, May 1972 to Sep 1974.');
    await scrub(page, at(1987, 10));
    await expect(cap(page).locator('.cap-1')).toHaveText('October 1987: Black Monday.');
    await scrub(page, at(2008, 10));
    await expect(cap(page).locator('.cap-1')).toHaveText('2008: the financial crisis.');
    await scrub(page, at(2020, 3));
    await expect(cap(page).locator('.cap-1')).toHaveText('March 2020: the pandemic crash.');
    await setBoats(page, 1);
    await scrub(page, LAST);
    await expect(cap(page).locator('.cap-1')).toHaveText('One industry: from $10,545 to $4,778,869, median $260,303.');
    await expect(cap(page).locator('.cap-2')).toHaveText('36 of 49 industries are below the market.');
  });

  test('the voyage\'s notes: reaching a harbor and being driven behind home show for twelve months, then the era resumes', async ({ page }) => {
    await gotoStorm(page);
    const events = voyageEvents(fleet(10, 0));
    const harbor = events.find((e) => e.kind === 'harbor100k')!;
    const driven = events.find((e) => e.kind === 'driven')!;
    await scrub(page, driven.month + 3);
    await expect(cap(page).locator('.cap-1')).toHaveText(`Driven back behind home: worth ${formatCurrency(driven.value)}.`);
    await expect(cap(page).locator('.cap-2')).toContainText('The whole market: $');
    await scrub(page, harbor.month + 4);
    await expect(cap(page).locator('.cap-1')).toHaveText('Your portfolio reaches the $100,000 harbor.');
    // scrubbing back to a month before it brings the era's note back, and forward again rebuilds the same one
    await scrub(page, harbor.month - 1);
    await expect(cap(page).locator('.cap-1')).not.toHaveText('Your portfolio reaches the $100,000 harbor.');
    await scrub(page, harbor.month + 12);
    await expect(cap(page).locator('.cap-1')).not.toHaveText('Your portfolio reaches the $100,000 harbor.');
    await scrub(page, harbor.month + 11);
    await expect(cap(page).locator('.cap-1')).toHaveText('Your portfolio reaches the $100,000 harbor.');
    // an empty portfolio has none
    await page.evaluate(() => window.__storm.actions.clearIndustries());
    await frames(page, 3);
    await expect(cap(page).locator('.cap-1')).not.toHaveText('Your portfolio reaches the $100,000 harbor.');
  });

  test("no ghost sails: only your convoy and the market's ship are on the water, and nothing names or counts others", async ({ page }) => {
    // (2026-11-28, the owner: "i think we have to get rid of the ghost ships"; the range box alone shows the spread)
    await gotoStorm(page);
    for (const n of [1, 10]) {
      await setBoats(page, n);
      await scrub(page, LAST);
      const f = await page.evaluate(() => window.__storm.frame());
      expect(Object.keys(f!)).not.toContain('ghosts');
      expect(await page.locator('.ghost-name, .edge-count').count()).toBe(0);
      const said = await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label') ?? '').join(' '));
      expect(said).not.toMatch(/pale sails|other portfolios your size/i);
    }
  });

  test('play, pause and speed work; Play at the end starts again from June 1969', async ({ page }) => {
    const errors = await gotoStorm(page);
    await page.locator('#btn-play').click();
    await reopenPanel(page);
    // (pressing Play at the very start once threw on every frame for half a second, so no boat was drawn: the market
    // ship's wave was seeded from month -1)
    await frames(page, 20);
    expect(errors).toEqual([]);
    expect(await page.evaluate(() => window.__storm.frame()!.boats.length)).toBeGreaterThan(0);
    // (from -1, the moment the money goes to sea: five months played)
    await expect.poll(async () => (await state(page)).month, { timeout: 5000 }).toBeGreaterThan(4);
    await page.locator('#btn-play').click();
    await reopenPanel(page);
    const m = (await state(page)).month;
    await page.waitForTimeout(300);
    expect((await state(page)).month).toBe(m);
    await page.evaluate(() => window.__storm.actions.setSpeed(5));
    await expect(page.locator('#speed-readout')).toHaveText('5×');
    await page.evaluate(() => window.__storm.actions.setSpeed(1));
    await scrub(page, LAST);
    await page.locator('#btn-play').click();
    await reopenPanel(page);
    await frames(page, 2);
    expect((await state(page)).month).toBeLessThan(20);
    expect(errors).toEqual([]);
  });

  test('the timeline works from the keyboard, in months', async ({ page }) => {
    await gotoStorm(page);
    const tl = page.locator('#timeline');
    await tl.focus();
    await page.keyboard.press('PageUp');
    await frames(page, 2);
    expect((await state(page)).month).toBe(11);
    await expect(page.locator('#age-readout')).toHaveText('Jun 1970');
    await page.keyboard.press('End');
    await frames(page, 2);
    expect((await state(page)).month).toBe(LAST);
    await expect(tl).toHaveAttribute('aria-valuetext', 'September 2026');
  });

  test('"How this is calculated" shows the formula with this month\'s numbers, the boats, the storms and the sources', async ({ page }) => {
    await gotoStorm(page);
    await scrub(page, LAST);
    await page.locator('#how summary').click();
    const row = monthRow(10, 0, LAST);
    await expect(page.locator('#how-month')).toHaveText('Sep 2026');
    await expect(page.locator('[data-cell="fleetFormula"]')).toContainText(`= ${formatCurrency(row.fleetValue)}`);
    await expect(page.locator('[data-cell="fleetFormula"]')).toContainText('7 more');
    await expect(page.locator('[data-cell="pricesLine"]')).toContainText('in June 1969 buys what $');
    await expect(page.locator('[data-cell="courseYours"]')).toHaveText(`log2(${formatCurrency(row.fleetValue)} ÷ $10,000) = ${courseD(row.fleetValue).toFixed(2)}`);
    await expect(page.locator('[data-cell="courseMarket"]')).toHaveText(`log2($417,119 ÷ $10,000) = 5.38`);
    await expect(page.locator('.how-body')).toContainText('each buoy is one doubling');
    await expect(page.locator('.how-body')).toContainText('2,000 drawn at random');
    await expect(page.locator('#boats-table tbody tr')).toHaveCount(10);
    await expect(page.locator('#storms-table tbody tr')).toHaveCount(8);
    await expect(page.locator('#storms-table')).toContainText('May 1972 to Sep 1974');
    await expect(page.locator('#storms-table')).toContainText('−55%');
    await expect(page.locator('#sources')).toContainText('Kenneth R. French Data Library');
    await expect(page.locator('#sources')).toContainText('CPIAUCNS');
    await expect(page.locator('#sources')).toContainText('November 13, 2026');
    await expect(page.locator('#filled-note')).toContainText('October 2025');
    await expect(page.locator('.how-body')).toContainText('can sink outright');
    await setBoats(page, 3);
    await expect(page.locator('#boats-table tbody tr')).toHaveCount(3);
    await scrub(page, at(1974, 9));
    await expect(page.locator('#how-month')).toHaveText('Sep 1974');
  });

  test('reduced motion: nothing plays by itself, and the numbers are the same', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await gotoStorm(page);
    const s = await state(page);
    expect(s.reducedMotion).toBe(true);
    expect(s.playing).toBe(false);
    await scrub(page, LAST);
    await setBoats(page, 1);
    expect((await labels(page)).range).toBe('from $10,545 to $4,778,869, median $260,303');
  });
});

test.describe('Weather the Storm: the labels never overlap', () => {
  const overlap = (p: DOMRect, q: DOMRect) => p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom;
  const boxes = (page: Page) =>
    page.evaluate(() => {
      const box = (id: string) => {
        const r = document.getElementById(id)!.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
      };
      return { a: box('label-fleet'), b: box('label-spread'), c: box('label-whole'), stage: box('stage'), w: window.innerWidth };
    });

  for (const width of [390, 900, 1132, 1440, 1920]) {
    test(`at ${width} px wide, panel open and closed, whatever the fleet and the month`, async ({ page }, info) => {
      test.skip(info.project.name !== 'desktop', 'the widths are set here; one project is enough');
      test.setTimeout(150_000); // (the widest screen takes over a minute on the processor)
      const height = width < 700 ? 844 : 900;
      await gotoStorm(page, { width, height });
      for (const open of [true, false]) {
        const toggle = page.locator('#panel-toggle');
        if ((await toggle.getAttribute('aria-expanded')) !== String(open)) {
          await toggle.click();
          await page.waitForTimeout(450);
        }
        for (const [n, m] of [
          [1, LAST],
          [10, 0],
          [10, at(1974, 9)],
          [49, LAST],
          [20, at(2000, 3)],
        ] as const) {
          await setBoats(page, n);
          await scrub(page, m);
          const r = await boxes(page);
          const where = `${width}px, panel ${open ? 'open' : 'closed'}, ${n} boats, month ${m}`;
          const make = (b: { left: number; right: number; top: number; bottom: number }) => b as unknown as DOMRect;
          expect(overlap(make(r.a), make(r.b)), `fleet and spread, ${where}`).toBe(false);
          expect(overlap(make(r.a), make(r.c)), `fleet and whole, ${where}`).toBe(false);
          expect(overlap(make(r.b), make(r.c)), `spread and whole, ${where}`).toBe(false);
          // inside the stage (the panel hides the right-hand part of it on wide screens when open)
          for (const p of [r.a, r.b, r.c]) {
            expect(p.left, where).toBeGreaterThanOrEqual(-1);
            expect(p.right, where).toBeLessThanOrEqual(r.w + 1);
            expect(p.bottom, where).toBeLessThanOrEqual(r.stage.bottom + 1);
          }
          if (open && width >= 900) {
            const dock = await page.evaluate(() => document.getElementById('dock')!.getBoundingClientRect().left);
            for (const p of [r.a, r.b, r.c]) expect(p.right, `clear of the open panel, ${where}`).toBeLessThanOrEqual(dock + 1);
          }
          // no boat's name is hidden under a box (the bay's boats sit high enough), and every name is below its boat
          await page.waitForTimeout(300);
          const { under, above } = await page.evaluate(() => {
            type P = { x: number; y: number; top: number; s: number; still: boolean } | null;
            const w = window as unknown as { __stormFleet: { position(i: number): P }; __stormCam: { oy: number; s: number } };
            const layer = document.getElementById('boat-names')!.getBoundingClientRect();
            const cards = [...document.querySelectorAll('.label')].map((e) => e.getBoundingClientRect());
            const under: string[] = [];
            const above: string[] = [];
            for (const e of document.querySelectorAll<HTMLElement>('.boat-name:not(.convoy-name)')) {
              // (a name faded out behind a nearer boat's name or a box is not shown)
              if (e.hidden || e.dataset.hid === '1') continue;
              const q = e.getBoundingClientRect();
              if (cards.some((c) => q.left < c.right && c.left < q.right && q.top < c.bottom && c.top < q.bottom)) under.push(e.textContent ?? '');
              const a = w.__stormFleet.position(Number(e.dataset.industry));
              if (a && q.top < layer.top + w.__stormCam.oy + a.y * w.__stormCam.s) above.push(e.textContent ?? '');
            }
            return { under, above };
          });
          expect(under, `names under a box, ${where}`).toEqual([]);
          expect(above, `names above their boats, ${where}`).toEqual([]);
        }
      }
    });
  }
});

test.describe('Weather the Storm: accessibility', () => {
  test('axe: no violations with the introduction open, at June 1969, in a storm, with the panel explained, and at the end', async ({ page }) => {
    await gotoStorm(page, { intro: true });
    const run = async (label: string) => {
      const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      expect(res.violations.map((v) => `${label}: ${v.id} ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
    };
    await expect(page.locator('#intro')).toBeVisible();
    await run('intro');
    await page.keyboard.press('Escape');
    await openPanel(page);
    await run('month 0');
    await scrub(page, at(1974, 9));
    await run('a storm');
    await page.locator('#how summary').click();
    await setBoats(page, 1);
    await scrub(page, at(2025, 10));
    await run('one boat, panel explained');
    await setBoats(page, 49);
    await scrub(page, LAST);
    await run('end, 49 boats');
  });

  test('controls have accessible names and the title link goes back to the collection', async ({ page }) => {
    await gotoStorm(page);
    for (const id of ['btn-play', 'btn-another', 'timeline', 'boats', 'reduce-motion', 'speed']) {
      await expect(page.locator(`#${id}`), id).toHaveAccessibleName(/\S/);
    }
    await expect(page.locator('.title-link')).toHaveAttribute('href', './index.html');
  });

  test('a change of fleet is said, politely', async ({ page }) => {
    await gotoStorm(page);
    await setBoats(page, 5);
    await expect(page.locator('#announcer')).toContainText('5 industries.');
    await page.getByRole('button', { name: 'Random portfolio' }).click();
    await expect(page.locator('#announcer')).toContainText('A random portfolio of 5 industries.');
  });

  test('a wave rolls on after it breaks on its boat, out of the picture, never stopping or popping', async ({ page }, info) => {
    test.skip(info.project.name === 'reduced-motion', 'with reduced motion the sea is still');
    test.setTimeout(120_000);
    // (2026-11-28, the owner: waves "shouldn't just stop when they hit a boat")
    await gotoStorm(page);
    await setBoats(page, 10);
    await scrub(page, at(1987, 7));
    await frames(page, 20);
    type Crest = { xc: number; a: number };
    type Hit = { crests(bowX: number, hull: number, edgeX: number, month: number): Crest[]; slots: { hit: boolean; seed: number }[] };
    const tracks = await page.evaluate(
      () =>
        new Promise<[string, { x: number; hit: boolean; a: number; x0: number; t: number }[]][]>((resolve) => {
          const w = window as unknown as {
            __stormFleet: { month: number; lanes: { yours: { scale: number; agents: Map<number, { industry: number; x: number; hit: Hit }> } } };
            __stormCam: { ox: number; s: number; cssW: number };
          };
          const F = w.__stormFleet;
          const L = F.lanes.yours;
          const out = new Map<string, { x: number; hit: boolean; a: number; x0: number; t: number }[]>();
          window.__storm.actions.play();
          const t0 = performance.now();
          const f = (): void => {
            const c = w.__stormCam;
            const x0 = -c.ox / c.s;
            const x1 = (c.cssW - c.ox) / c.s;
            for (const a of L.agents.values()) {
              const cs = a.hit.crests(a.x + 50 * L.scale, 101 * L.scale, x1, F.month);
              a.hit.slots.forEach((s, k) => {
                const key = `${a.industry}|${s.seed}`;
                if (!out.has(key)) out.set(key, []);
                out.get(key)!.push({ x: cs[k]!.xc, hit: s.hit, a: cs[k]!.a, x0, t: performance.now() - t0 });
              });
            }
            if (performance.now() - t0 < 9000) requestAnimationFrame(f);
            else resolve([...out.entries()]);
          };
          requestAnimationFrame(f);
        }),
    );
    const bad: string[] = [];
    let rolledOff = 0;
    for (const [key, tr] of tracks) {
      const post = tr.filter((p) => p.hit);
      if (!post.length) continue;
      for (let k = 1; k < post.length; k++) {
        const dx = post[k]!.x - post[k - 1]!.x;
        if (dx > 0.5) bad.push(`${key} moved back ${dx.toFixed(1)}`);
        if (dx < -80) bad.push(`${key} jumped ${dx.toFixed(1)}`);
      }
      const last = post[post.length - 1]!;
      if (last.x < last.x0 - 20) rolledOff++;
      else if (tr[tr.length - 1]!.t < 8800 && last.a > 0.15) bad.push(`${key} taken off the water in view at x ${Math.round(last.x)}`);
    }
    expect(bad).toEqual([]);
    expect(rolledOff, 'broken waves roll on out of the picture').toBeGreaterThan(3);
  });

  test('lightning leaves a storm cloud inside the picture, gathered over the boat before the bolt', async ({ page }, info) => {
    test.skip(info.project.name === 'reduced-motion', 'with reduced motion there is no lightning');
    // (2026-11-28, the owner: "the lightning doesnt strike from the clouds it strikes from the middle of the sky")
    await gotoStorm(page);
    const m = await page.evaluate(async () => {
      const s = window.__storm;
      s.actions.setBoats(1);
      for (let m = 200; m < 240; m++) {
        s.actions.scrubTo(m);
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        if (s.frame()!.strikes.length) return m;
      }
      return -1;
    });
    expect(m, 'a struck month').toBeGreaterThan(0);
    await page.evaluate((m) => window.__storm.actions.scrubTo(m - 0.6), m);
    await frames(page, 20);
    type Cell = { x: number; y: number; mastY: number; alpha: number; age: number };
    const seen = await page.evaluate(
      () =>
        new Promise<{ cells: Cell[]; top: number }[]>((resolve) => {
          const w = window as unknown as { __stormFleet: { cells(t: number): Cell[] }; __stormCam: { oy: number; s: number } };
          const out: { cells: Cell[]; top: number }[] = [];
          window.__storm.actions.play();
          const t0 = performance.now();
          const f = (): void => {
            const c = w.__stormCam;
            out.push({ cells: w.__stormFleet.cells(performance.now() / 1000), top: -c.oy / c.s });
            if (performance.now() - t0 < 2500) requestAnimationFrame(f);
            else resolve(out);
          };
          requestAnimationFrame(f);
        }),
    );
    const all = seen.flatMap((s) => s.cells.map((c) => ({ ...c, top: s.top })));
    expect(all.length, 'the strike was played').toBeGreaterThan(0);
    // the cloud shows before the bolt (it gathers), and the bolt leaves it inside the picture, above the masthead
    expect(all.some((c) => c.age < 0 && c.alpha > 0.2), 'the cloud gathers before the bolt').toBe(true);
    for (const c of all.filter((c) => c.age >= 0 && c.age < 0.42)) {
      expect(c.alpha, 'the cloud is there while the bolt flickers').toBeGreaterThan(0.95);
      expect(c.y, 'the bolt leaves the cloud inside the picture').toBeGreaterThan(c.top);
      expect(c.y, 'the cloud is above the masthead').toBeLessThan(c.mastY - 40);
    }
  });

  test('a boat sent home stays on the water until it is in behind the harbor wall, and never leaves the picture', async ({ page }, info) => {
    test.skip(info.project.name === 'reduced-motion', 'with reduced motion the boats are placed, not sailed');
    test.setTimeout(180_000);
    await gotoStorm(page);
    // (the owner: "boats are dissapearing when returning to port": they were removed out in the lane, by x alone)
    for (const [from, to, month] of [[10, 5, 0], [12, 2, 2]] as const) {
      await page.evaluate(([f, m]) => { window.__storm.actions.setBoats(f); window.__storm.actions.scrubTo(m); }, [from, month]);
      await frames(page, 30);
      const r = await page.evaluate(async (to) => {
        type A = { x: number; y: number; wp: number; home: boolean; vis: boolean };
        const s = window.__storm;
        const L = (window as unknown as { __stormFleet: { lanes: { yours: { agents: Map<number, A> } } } }).__stormFleet.lanes.yours;
        const before = s.frame()!.boats.map((b) => b.industry);
        s.actions.setBoats(to);
        await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
        const now = s.frame()!.boats.map((b) => b.industry);
        const leaving = before.filter((i) => !now.includes(i));
        const last = new Map<number, A>();
        const bad: string[] = [];
        const t0 = performance.now();
        await new Promise<void>((res) => {
          const f = (): void => {
            const cam = (window as unknown as { __stormCam: { ox: number; s: number; cssW: number } }).__stormCam;
            const vx0 = -cam.ox / cam.s;
            const vx1 = (cam.cssW - cam.ox) / cam.s;
            for (const i of leaving) {
              const a = L.agents.get(i);
              if (a) {
                last.set(i, { ...a });
                if (a.home && (a.x < vx0 - 20 || a.x > vx1 + 20)) bad.push(`${i} out of the picture at x ${Math.round(a.x)}`);
              } else if (last.has(i) && last.get(i)!.home && last.get(i)!.wp < 2) {
                bad.push(`${i} removed out on the water at x ${Math.round(last.get(i)!.x)}, y ${Math.round(last.get(i)!.y)}`);
                last.delete(i);
              }
            }
            // (wall time, generous: the trip takes about 12 s, and a slow machine's frames are capped, so it sails slower)
            if (performance.now() - t0 < 40_000 && leaving.some((i) => L.agents.has(i))) requestAnimationFrame(f);
            else res();
          };
          requestAnimationFrame(f);
        });
        return { n: leaving.length, bad, left: leaving.filter((i) => L.agents.has(i)).length };
      }, to);
      expect(r.n, `${from} → ${to}`).toBe(from - to);
      expect(r.bad, `${from} → ${to}`).toEqual([]);
      expect(r.left, `${from} → ${to}: every boat sent home is in (40 s allowed)`).toBe(0);
    }
  });

  test("no boat's hull ever overlaps the market ship's: sailing home, joining, level with it, and in play", async ({ page }, info) => {
    test.skip(info.project.name === 'reduced-motion', 'with reduced motion the boats are placed, not sailed');
    test.setTimeout(240_000);
    await gotoStorm(page);
    type Hulls = { ship: { x0: number; x1: number; y0: number; y1: number }; boats: { industry: number; x0: number; x1: number; y0: number; y1: number }[] };
    // every animation frame for `ms`: the boats whose hull rectangle overlaps the ship's (should be none)
    const watch = (ms: number): Promise<string[]> =>
      page.evaluate(
        (ms) =>
          new Promise<string[]>((resolve) => {
            const fleet = (window as unknown as { __stormFleet: { hulls(): Hulls } }).__stormFleet;
            const t0 = performance.now();
            const hits = new Set<string>();
            const f = (): void => {
              const h = fleet.hulls();
              for (const b of h.boats) if (b.x1 > h.ship.x0 && b.x0 < h.ship.x1 && b.y1 > h.ship.y0 && b.y0 < h.ship.y1) hits.add(`boat ${b.industry} at y ${Math.round(b.y1)}`);
              if (performance.now() - t0 > ms) resolve([...hits]);
              else requestAnimationFrame(f);
            };
            requestAnimationFrame(f);
          }),
        ms,
      );
    // at the start, home in view: ten boats, then five (the five leaving go home), then ten again (joining)
    await scrub(page, 0);
    await setBoats(page, 10);
    await frames(page, 90);
    await page.evaluate(() => window.__storm.actions.setBoats(5));
    expect(await watch(7000)).toEqual([]);
    await page.evaluate(() => window.__storm.actions.setBoats(10));
    expect(await watch(7000)).toEqual([]);
    // level with the market's ship: forty-nine boats at the end, and ten where the course is near the market's
    await scrub(page, LAST);
    await setBoats(page, 49);
    expect(await watch(2500)).toEqual([]);
    await setBoats(page, 10);
    await scrub(page, 300);
    await page.evaluate(() => window.__storm.actions.setBoats(5));
    expect(await watch(6000)).toEqual([]);
    // steady play
    await scrub(page, 0);
    await page.evaluate(() => window.__storm.actions.play());
    expect(await watch(4000)).toEqual([]);
  });
});
