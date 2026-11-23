import { afterEach, describe, expect, it } from 'vitest';
import { CPI, DATA_MONTHS, RETURNS_BP } from '../../src/storm/engine/data';
import { START_LAST, industryDrawdown, industryValue, monthIndex, monthRow, setStart, spread, startMonth, storms, weather, wholeValue } from '../../src/storm/engine';

const S = monthIndex(1995, 0);

describe('a later start', () => {
  afterEach(() => setStart(0));

  it('puts $10,000 of today\'s money to sea at the start, and grows it by each industry\'s real return since', () => {
    setStart(S);
    expect(startMonth()).toBe(S);
    for (const i of [0, 17, 48]) {
      let g = 1;
      for (let m = S; m <= S + 60; m++) g *= 1 + RETURNS_BP[i]![m]! / 10_000;
      // $10,000 times the growth since the start, prices taken out from the start
      expect(industryValue(i, S + 60)).toBeCloseTo((10_000 * g * CPI[S]!) / CPI[S + 61]!, 6);
      // the moment it goes to sea everything is the stake itself, and calm
      expect(industryValue(i, S - 1)).toBe(10_000);
      expect(industryDrawdown(i, S - 1)).toBe(0);
    }
  });

  it('the whole market and the spread are counted from the start too, and each fleet sits inside the spread', () => {
    setStart(S);
    const row = monthRow(10, 0, S + 120);
    expect(row.wholeValue).toBeCloseTo(wholeValue(S + 120), 9);
    const sp = spread(10, S + 120);
    expect(sp.worst).toBeLessThanOrEqual(sp.median);
    expect(sp.median).toBeLessThanOrEqual(sp.best);
    // at the moment the money goes to sea every portfolio is the stake; a month on, still near it
    expect(wholeValue(S - 1)).toBe(10_000);
    expect(spread(10, S - 1).worst).toBe(10_000);
    expect(spread(10, S - 1).best).toBe(10_000);
    expect(Math.abs(wholeValue(S) - 10_000)).toBeLessThan(2_000);
  });

  it('the weather and the storms are the market\'s own history, whatever the start', () => {
    const before = [weather(monthIndex(2008, 10)), storms(0.2).length];
    setStart(S);
    expect([weather(monthIndex(2008, 10)), storms(0.2).length]).toEqual(before);
  });

  it('starting again from July 1969 gives back the original figures, and the start is kept a year short of the end', () => {
    const v = industryValue(3, 300);
    setStart(S);
    setStart(0);
    expect(industryValue(3, 300)).toBe(v);
    setStart(DATA_MONTHS + 50);
    expect(startMonth()).toBe(START_LAST);
    expect(START_LAST).toBe(DATA_MONTHS - 13);
  });
});
