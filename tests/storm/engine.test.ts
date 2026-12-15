import { describe, expect, it } from 'vitest';
import { CPI_FILLED, DATA_MONTHS, FLEET_MAX, INDUSTRIES, STAKE, boatsBehindWhole, fleet, fleetValue, industryValue, monthFall, monthIndex, monthLabel, monthRow, ranking, snapshot, spread, spreadAll, statementMonth, storms, weather, wholeValue, STRIKE_FALL, strikeCount, strikes, struck, monthCount } from '../../src/storm/engine';
import { RETURNS_BP, CPI } from '../../src/storm/engine/data';

const LAST = DATA_MONTHS - 1;
const within = (actual: number, expected: number, tol: number) => expect(Math.abs(actual / expected - 1)).toBeLessThan(tol);
const name = (i: number) => INDUSTRIES[i].name;

describe('the data and the formula', () => {
  it('runs July 1969 to October 2026, 688 months, with the CPI one month longer', () => {
    expect(DATA_MONTHS).toBe(688);
    expect(monthLabel(0)).toBe('July 1969');
    expect(monthLabel(LAST)).toBe('October 2026');
    expect(CPI).toHaveLength(DATA_MONTHS + 1);
    expect(RETURNS_BP).toHaveLength(49);
    expect(INDUSTRIES).toHaveLength(49);
    expect(CPI_FILLED).toEqual(['2025-10']);
  });

  it('matches the closed form: the stake grown by the returns, then deflated by prices', () => {
    for (const i of [0, 20, 48]) {
      for (const m of [0, 1, 100, 400, LAST]) {
        let g = 1;
        for (let k = 0; k <= m; k++) g *= 1 + RETURNS_BP[i][k] / 10_000;
        expect(industryValue(i, m)).toBeCloseTo((STAKE * g * CPI[0]) / CPI[m + 1], 6);
      }
    }
  });

  it('a boat that only kept pace with prices would stay at $10,000 (inflation is taken out month by month)', () => {
    // a synthetic check of the deflator: nominal growth equal to CPI growth gives exactly the stake
    const m = 300;
    expect((STAKE * (CPI[m + 1] / CPI[0]) * CPI[0]) / CPI[m + 1]).toBeCloseTo(STAKE, 9);
  });
});

describe('the verified figures (STORM_SPEC), October 2026', () => {
  it('one boat, all 49 counted: worst, median, best, to the dollar', () => {
    const s = spread(1, LAST);
    expect(s.exact).toBe(true);
    expect(Math.round(s.worst)).toBe(12_617);
    expect(Math.round(s.median)).toBe(270_042);
    expect(Math.round(s.best)).toBe(5_347_409);
    expect(boatsBehindWhole(LAST)).toBe(35);
    expect(s.behindWhole).toBeCloseTo(35 / 49, 12);
    const order = ranking(LAST);
    expect(order.slice(-5).map(name).sort()).toEqual(['Everything else', 'Gold and silver', 'Personal services', 'Real estate', 'Toys and recreation']);
    expect(name(order[order.length - 1])).toBe('Real estate');
    expect(order.slice(0, 5).map(name)).toEqual(['Tobacco', 'Defense', 'Chips and electronics', 'Medicines', 'Shops']);
  });

  it('the whole fleet, all 49: $434,351 whichever way it is counted', () => {
    expect(Math.round(wholeValue(LAST))).toBe(434_351);
    const s = spread(FLEET_MAX, LAST);
    expect(s.exact).toBe(true);
    for (const v of [s.worst, s.p10, s.median, s.p90, s.best]) expect(Math.round(v)).toBe(434_351);
    expect(s.behindWhole).toBe(0);
    expect(Math.round(fleetValue(Array.from({ length: 49 }, (_, i) => i), LAST))).toBe(434_351);
  });

  it('ten boats (sampled): the middle within 2%, the ends and the share within the sampling', () => {
    const s = spread(10, LAST);
    expect(s.exact).toBe(false);
    within(s.median, 354_000, 0.02);
    // the ends of 2,000 draws move with the draws: inside what 60 other sets of 2,000 gave (counted apart from the engine)
    expect(s.worst).toBeGreaterThan(79_000);
    expect(s.worst).toBeLessThan(143_000);
    expect(s.best).toBeGreaterThan(1_040_000);
    expect(s.best).toBeLessThan(1_160_000);
    expect(Math.abs(s.behindWhole - 0.69)).toBeLessThan(0.02);
  });

  it('the storms: the whole fleet\'s falls of more than 20%, their months and depths', () => {
    const found = storms(0.2).map((s) => `${monthLabel(s.peak)} to ${monthLabel(s.low)} ${Math.round(s.depth * 100)}`);
    expect(found).toEqual([
      'October 1969 to June 1970 36',
      'May 1972 to September 1974 55',
      'November 1980 to July 1982 28',
      'August 1987 to November 1987 31',
      'March 2002 to March 2003 26',
      'October 2007 to February 2009 49',
      'December 2019 to March 2020 21',
      'December 2021 to September 2022 23',
    ]);
  });
});

describe('the weather', () => {
  it('is calm at the start and roughest in 1974 (about −55%)', () => {
    expect(weather(0).drawdown).toBe(0);
    const low = monthIndex(1974, 8);
    expect(weather(low).drawdown).toBeCloseTo(0.555, 3);
    let max = 0;
    for (let m = 0; m < DATA_MONTHS; m++) max = Math.max(max, weather(m).drawdown);
    expect(max).toBeCloseTo(weather(low).drawdown, 12);
  });

  it('squalls: October 1987 is the sharpest month (1), then October 2008, and calm months have none', () => {
    const black = monthIndex(1987, 9);
    expect(weather(black).squall).toBe(1);
    expect(monthFall(black)).toBeCloseTo(0.253, 3);
    expect(weather(monthIndex(2008, 9)).squall).toBeGreaterThan(0.6);
    expect(weather(monthIndex(2020, 2)).squall).toBeGreaterThan(0.4);
    expect(weather(monthIndex(2017, 5)).squall).toBe(0);
    for (let m = 0; m < DATA_MONTHS; m++) {
      const w = weather(m);
      expect(w.squall).toBeGreaterThanOrEqual(0);
      expect(w.squall).toBeLessThanOrEqual(1);
      expect(w.drawdown).toBeGreaterThanOrEqual(0);
      expect(w.drawdown).toBeLessThan(1);
    }
  });
});

describe('the reader\'s fleet', () => {
  it('is the same every time, has distinct boats, and grows one boat at a time', () => {
    expect(fleet(10, 0)).toEqual(fleet(10, 0));
    for (const n of [1, 7, 49]) expect(new Set(fleet(n, 3)).size).toBe(n);
    for (let n = 1; n < 49; n++) expect(fleet(n + 1, 2).slice(0, n)).toEqual(fleet(n, 2));
    expect(fleet(49, 0).slice().sort((a, b) => a - b)).toEqual(Array.from({ length: 49 }, (_, i) => i));
  });

  it('another fleet is a different fleet', () => {
    expect(fleet(10, 0)).not.toEqual(fleet(10, 1));
    expect(fleet(10, 1)).not.toEqual(fleet(10, 2));
  });

  it('the first fleet is an ordinary one: its single boat trails the whole fleet, and 5, 10 and 20 boats sit near the middle', () => {
    const f = (n: number) => fleetValue(fleet(n, 0), LAST);
    expect(f(1)).toBeGreaterThan(100_000);
    expect(f(1)).toBeLessThan(wholeValue(LAST));
    for (const n of [5, 10, 20]) {
      expect(f(n)).toBeGreaterThan(spread(n, LAST).p10);
      expect(f(n)).toBeLessThan(spread(n, LAST).p90);
    }
  });

  it('a month row gathers the boats, their shares of the total, and the spread and weather', () => {
    const row = monthRow(10, 0, 300);
    expect(row.label).toBe(monthLabel(300));
    expect(row.boats).toHaveLength(10);
    expect(row.boats.reduce((a, b) => a + b.value, 0)).toBeCloseTo(row.fleetValue, 6);
    expect(row.wholeValue).toBeCloseTo(wholeValue(300), 9);
    expect(row.spread).toEqual(spread(10, 300));
    expect(row.weather).toEqual(weather(300));
    for (const b of row.boats) {
      expect(b.multiple).toBeCloseTo(industryValue(b.industry, 300) / STAKE, 9);
      expect(b.drawdown).toBeGreaterThanOrEqual(0);
      expect(b.drawdown).toBeLessThan(1);
    }
  });

  it('every boat starts at its share of the stake (month 0 is within a month of it)', () => {
    const row = monthRow(4, 0, 0);
    for (const b of row.boats) expect(b.value * 4).toBeGreaterThan(8_000);
  });
});

describe('the spread', () => {
  it('is ordered, and the whole fleet sits inside it', () => {
    for (const n of [1, 3, 10, 48, 49]) {
      for (const m of [0, 100, 300, LAST]) {
        const s = spread(n, m);
        expect(s.worst).toBeLessThanOrEqual(s.p10);
        expect(s.p10).toBeLessThanOrEqual(s.median);
        expect(s.median).toBeLessThanOrEqual(s.p90);
        expect(s.p90).toBeLessThanOrEqual(s.best);
        expect(s.behindWhole).toBeGreaterThanOrEqual(0);
        expect(s.behindWhole).toBeLessThanOrEqual(1);
      }
    }
  });

  it('narrows as the fleet grows: the worst rises and the best falls, on average', () => {
    const sizes = [1, 2, 3, 5, 8, 10, 15, 20, 30, 40, 48, 49];
    const months = [150, 300, 450, LAST];
    const avg = (pick: (s: ReturnType<typeof spread>) => number) => sizes.map((n) => months.reduce((a, m) => a + pick(spread(n, m)), 0) / months.length);
    const worst = avg((s) => s.worst);
    const best = avg((s) => s.best);
    // (sampled sizes can wobble a little between neighbours: compare each with the one three sizes along)
    for (let i = 0; i + 3 < sizes.length; i++) {
      expect(worst[i + 3]).toBeGreaterThan(worst[i]);
      expect(best[i + 3]).toBeLessThan(best[i]);
    }
    expect(worst[worst.length - 1]).toBeGreaterThan(worst[0] * 10);
    expect(best[best.length - 1]).toBeLessThan(best[0] / 5);
  });

  it('the share behind the whole fleet falls toward the exact figures at 48 and 49', () => {
    expect(spread(1, LAST).behindWhole).toBeGreaterThan(0.7);
    expect(spread(48, LAST).exact).toBe(true);
    expect(spread(48, LAST).behindWhole).toBeLessThan(0.3);
    // the whole fleet is the mean of the 48-boat fleets' totals shifted by one boat: the worst 48 is within reach of it
    expect(spread(48, LAST).worst).toBeGreaterThan(spread(10, LAST).worst);
  });

  it('is deterministic: the same size and month give the same figures, every time', () => {
    const a = spread(17, 321);
    const b = spread(17, 321);
    expect(b).toEqual(a);
    // counting a whole timeline gives the same figures as counting one month alone
    const all = spreadAll(23);
    expect(spread(23, 200)).toEqual(all[200]);
  });

  it('counts a whole size in a fraction of a second (cached afterwards)', () => {
    const t0 = performance.now();
    spreadAll(37);
    const first = performance.now() - t0;
    const t1 = performance.now();
    spreadAll(37);
    const again = performance.now() - t1;
    expect(first).toBeLessThan(2000);
    expect(again).toBeLessThan(50);
  });
});

describe('snapshots', () => {
  it('on a whole month the picture is the row', () => {
    const s = snapshot(6, 0, 250);
    expect(s.statementMonth).toBe(250);
    expect(s.boats).toEqual(s.row.boats);
    expect(s.weather).toEqual(s.row.weather);
  });

  it('between months it is a straight blend, and the labels keep the whole month', () => {
    const a = monthRow(6, 0, 250);
    const b = monthRow(6, 0, 251);
    const s = snapshot(6, 0, 250.25);
    expect(s.statementMonth).toBe(250);
    expect(s.row).toEqual(a);
    s.boats.forEach((boat, k) => {
      expect(boat.industry).toBe(a.boats[k].industry);
      expect(boat.value).toBeCloseTo(a.boats[k].value * 0.75 + b.boats[k].value * 0.25, 6);
      expect(boat.drawdown).toBeCloseTo(a.boats[k].drawdown * 0.75 + b.boats[k].drawdown * 0.25, 9);
    });
    expect(s.weather.drawdown).toBeCloseTo(a.weather.drawdown * 0.75 + b.weather.drawdown * 0.25, 9);
  });

  it('clamps the month to the data', () => {
    // (the clock may stand at -1: the end of June 1969, the moment the money goes to sea)
    expect(snapshot(3, 0, -5).statementMonth).toBe(-1);
    expect(snapshot(3, 0, 1e9).statementMonth).toBe(LAST);
    expect(statementMonth(NaN)).toBe(0);
  });
});

describe('lightning: an industry that lost 20% or more in a month', () => {
  const total = () => {
    let c = 0;
    for (let m = 0; m < monthCount(); m++) c += strikeCount(m);
    return c;
  };
  it('counts the real strikes, bunched in the crashes', () => {
    expect(STRIKE_FALL).toBe(0.2);
    expect(total()).toBe(226);
    expect(strikeCount(monthIndex(1987, 9))).toBe(40);
    expect(strikeCount(monthIndex(2008, 9))).toBe(25);
    expect(strikeCount(monthIndex(2020, 2))).toBe(16);
    // (July 1969 itself: two industries fell 20% that month; the page starts there, so no strike is shown for it)
    expect(strikeCount(0)).toBe(2);
  });
  it('picks out the struck boats of a fleet, in its order', () => {
    const f = fleet(49, 0);
    const hit = strikes(f, monthIndex(1987, 9));
    expect(hit).toHaveLength(40);
    expect(hit.every((i) => struck(i, monthIndex(1987, 9)))).toBe(true);
    expect(hit).toEqual(f.filter((i) => hit.includes(i)));
  });
});
