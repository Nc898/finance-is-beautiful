import { describe, expect, it } from 'vitest';
import { DATA_MONTHS, INDUSTRIES, monthIndex, monthRow } from '../../src/storm/engine';
import { ERA_START, NOTE_KINDS, noteAt, noteFor, noteKindAt } from '../../src/storm/app/notes';
import { behindSentence, bestAndWorst, boatMarks, fleetFormula, labelText, rangeParts, rangeSentence, stormRows, timelineTicks } from '../../src/storm/app/text';
import { FLEET_MARKS } from '../../src/storm/types';
import { spread } from '../../src/storm/engine';

const LAST = DATA_MONTHS - 1;
const at = (year: number, month: number) => monthIndex(year, month - 1);

describe('the notes follow the month', () => {
  it('every month has a note, in timeline order, and the eras are ordered', () => {
    let lastIndex = 0;
    for (let m = 0; m < DATA_MONTHS; m++) {
      const i = NOTE_KINDS.indexOf(noteKindAt(m));
      expect(i).toBeGreaterThanOrEqual(lastIndex);
      lastIndex = i;
    }
    const starts = Object.values(ERA_START);
    expect([...starts].sort((a, b) => a - b)).toEqual(starts);
  });

  it('the storms are named in their own years', () => {
    expect(noteKindAt(0)).toBe('start');
    expect(noteKindAt(at(1974, 6))).toBe('oil');
    expect(noteKindAt(at(1987, 10))).toBe('black');
    expect(noteKindAt(at(2002, 3))).toBe('dotcom');
    expect(noteKindAt(at(2008, 10))).toBe('crisis');
    expect(noteKindAt(at(2020, 3))).toBe('covid');
    expect(noteKindAt(at(2022, 6))).toBe('inflation');
    expect(noteKindAt(LAST)).toBe('end');
  });

  it('the storm notes carry the real depths and months', () => {
    expect(noteAt(at(1974, 6), 10, 0).secondary).toBe('The whole market fell 55%, May 1972 to Sep 1974.');
    expect(noteAt(at(1987, 10), 10, 0).secondary).toBe('Lightning struck 40 of the 49 industries. The whole market lost 25%.');
    expect(noteAt(at(2008, 10), 10, 0).secondary).toBe('The whole market fell 49%, Oct 2007 to Feb 2009.');
    expect(noteAt(at(2020, 3), 10, 0).secondary).toBe('The whole market fell 21%, Dec 2019 to Mar 2020.');
    expect(noteAt(at(2022, 6), 10, 0).secondary).toBe('The whole market fell 23%, Dec 2021 to Sep 2022.');
  });

  it('the start and the end say the stake and the spread by fleet size', () => {
    expect(noteAt(-1, 10, 0).primary).toBe('June 1969: $10,000 goes to sea.');
    const one = noteAt(LAST, 1, 0);
    expect(one.primary).toBe('One industry: from $10,545 to $4,778,869, median $260,303.');
    expect(one.secondary).toBe('36 of 49 industries are below the market.');
    expect(noteAt(LAST, 49, 0).primary).toBe('All 49 industries: $417,119.');
    expect(noteAt(LAST, 10, 0).secondary).toMatch(/^\d+% of these portfolios are below the market\.$/);
  });

  it('no note uses an em-dash, and the live ones follow the month', () => {
    for (const kind of NOTE_KINDS) {
      for (const n of [1, 10, 49]) {
        const c = noteFor(kind, n, 0);
        expect(`${c.primary} ${c.secondary ?? ''}`).not.toContain('—');
        expect(c.primary.length).toBeLessThan(90);
        expect((c.secondary ?? '').length).toBeLessThan(90);
      }
    }
    const a = noteFor('tens', 10, 0, at(2012, 1)).secondary;
    const b = noteFor('tens', 10, 0, at(2016, 1)).secondary;
    expect(a).not.toBe(b);
  });
});

describe('the labels\' words', () => {
  it('say real figures for the first month and the last', () => {
    const row = monthRow(1, 0, LAST);
    const t = labelText(1, row);
    expect(t.fleetCount).toBe('1 industry');
    // one industry: its name under where it is on the course; the market is past the $320,000 buoy (d = 5.4)
    expect(t.fleetNote).toBe(INDUSTRIES[monthRow(1, 0, LAST).boats[0].industry].name);
    expect(t.fleetCourse).toMatch(/^Past the \$[\d,.]+( million)? buoy$/);
    expect(t.wholeCourse).toBe('Past the $320,000 buoy');
    expect(t.spreadHead).toBe('Single industries');
    expect(t.spreadRange.join('')).toBe('from $10,545 to $4,778,869, median $260,303');
    expect(t.spreadBehind).toBe('36 of 49 industries are below the market');
    expect(t.wholeValue).toBe('$417,119');
    const t10 = labelText(10, monthRow(10, 0, LAST));
    expect(t10.spreadHead).toBe('Portfolios of 10 industries');
    expect(t10.fleetNote).toMatch(/^Best industry: \S/);
    // at the moment the money goes to sea every industry is level: no best or worst is named
    const t0 = labelText(10, monthRow(10, 0, -1));
    expect(t0.fleetNote).toBe('Every industry level at the start');
    expect(t0.fleetWorst).toBe('');
    expect(t10.fleetWorst).toMatch(/^Worst industry: \S/);
    expect(t10.fleetCourse).toMatch(/^(Past the \$[\d,.]+( million)? buoy|Leaving home port|Just behind home|Behind the \$[\d,]+ stake)$/);
  });

  it('the best and worst are by growth, and a portfolio of all 49 is the whole market', () => {
    const row = monthRow(10, 0, LAST);
    const { best, worst } = bestAndWorst(row.boats);
    for (const b of row.boats) {
      expect(b.multiple).toBeLessThanOrEqual(best.multiple);
      expect(b.multiple).toBeGreaterThanOrEqual(worst.multiple);
    }
    const sp = spread(49, LAST);
    expect(rangeParts(sp)).toEqual(['Only one: all 49 industries.', '']);
    expect(rangeSentence(sp)).toBe('only one portfolio of 49, at $417,119');
    expect(behindSentence(sp)).toBe('It is the whole market');
  });

  it('the formula shows the fleet\'s own numbers', () => {
    const row = monthRow(10, 0, LAST);
    expect(fleetFormula(row)).toMatch(/^\(\$[\d,]+ \+ \$[\d,]+ \+ \$[\d,]+ \+ 7 more\) ÷ 10 = \$[\d,]+$/);
    const one = monthRow(1, 0, LAST);
    expect(fleetFormula(one)).toMatch(/^\$[\d,]+ = \$[\d,]+$/);
  });

  it('the panel lists the eight storms, and the timeline ticks run 1970 to 2025', () => {
    expect(stormRows()).toHaveLength(8);
    expect(stormRows()[1]).toEqual({ span: 'May 1972 to Sep 1974', fall: '−55%' });
    const ticks = timelineTicks();
    expect(ticks[0].month).toBe(at(1970, 1));
    expect(ticks.filter((t) => t.label).map((t) => t.label)).toEqual(['1970', '1980', '1990', '2000', '2010', '2020']);
  });

  it('marks the slider at 1, 5, 10, 20 and 49', () => {
    const marks = boatMarks(FLEET_MARKS, 1, 49);
    expect(marks.map((m) => m.n)).toEqual([1, 5, 10, 20, 49]);
    expect(marks[0].at).toBe(0);
    expect(marks[4].at).toBe(1);
  });
});
