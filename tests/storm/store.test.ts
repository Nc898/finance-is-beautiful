import { describe, expect, it } from 'vitest';
import { DEFAULT_BOATS, LAST_MONTH, PLAY_RATE, PLAY_SECONDS, clampBoats, clampSpeed, createStore } from '../../src/storm/app/store';
import type { Reason } from '../../src/storm/app/store';
import { fleet, fleetValue, monthRow } from '../../src/storm/engine';

describe('the clock', () => {
  it('starts at the end of June 1969 (the moment the money goes to sea), paused, and waits until played', () => {
    const s = createStore();
    expect(s.state.month).toBe(-1);
    expect(s.state.playing).toBe(false);
    for (let i = 0; i < 30; i++) s.tick(0.1);
    expect(s.state.month).toBe(-1);
  });

  it('plays a year in six seconds at 1x, times speed; stops at the end and restarts from the start', () => {
    expect(LAST_MONTH).toBe(686);
    expect(12 / PLAY_RATE).toBeCloseTo(6, 9);
    expect(PLAY_SECONDS).toBeCloseTo((686 / 12) * 6, 9);
    const s = createStore();
    s.actions.play();
    s.tick(0.1);
    expect(s.state.month).toBeCloseTo(-1 + PLAY_RATE * 0.1, 9);
    expect(s.state.monthsPerSecond).toBeCloseTo(PLAY_RATE, 9);
    s.actions.setSpeed(4);
    s.tick(0.1);
    expect(s.state.month).toBeCloseTo(-1 + PLAY_RATE * 0.5, 9);
    s.actions.scrubTo(LAST_MONTH - 0.2);
    s.actions.play();
    s.tick(0.1);
    s.tick(0.1);
    expect(s.state.month).toBe(LAST_MONTH);
    expect(s.state.playing).toBe(false);
    const jumps = s.state.jumps;
    s.actions.play();
    expect(s.state.month).toBe(-1);
    expect(s.state.playing).toBe(true);
    expect(s.state.jumps).toBe(jumps + 1);
  });

  it('the whole timeline takes about six minutes at 1x', () => {
    const s = createStore();
    s.actions.play();
    let t = 0;
    while (s.state.playing && t < 400) {
      s.tick(0.05);
      t += 0.05;
    }
    expect(t).toBeGreaterThan(342);
    expect(t).toBeLessThan(345);
  });

  it('a long frame never jumps the clock more than a tenth of a second', () => {
    const s = createStore();
    s.actions.play();
    s.tick(5);
    expect(s.state.month).toBeCloseTo(-1 + PLAY_RATE * 0.1, 9);
  });

  it('scrubbing pauses, clamps and counts a jump; pausing stops the rate', () => {
    const s = createStore();
    s.actions.play();
    s.actions.scrubTo(5000);
    expect(s.state.playing).toBe(false);
    expect(s.state.month).toBe(LAST_MONTH);
    s.actions.scrubTo(-3);
    expect(s.state.month).toBe(-1);
    expect(s.state.jumps).toBe(2);
    s.actions.scrubTo(NaN);
    expect(s.state.month).toBe(-1);
  });

  it('speed goes from 0.1x to 5x in tenths', () => {
    expect(clampSpeed(0)).toBe(0.1);
    expect(clampSpeed(99)).toBe(5);
    expect(clampSpeed(2.37)).toBe(2.4);
    expect(clampSpeed(NaN)).toBe(1);
  });
});

describe('the fleet', () => {
  it('starts with ten boats and the first fleet', () => {
    const s = createStore();
    expect(s.state.n).toBe(DEFAULT_BOATS);
    expect(s.state.draw).toBe(0);
  });

  it('the boats slider is whole and clamped to 1 … 49', () => {
    expect(clampBoats(0)).toBe(1);
    expect(clampBoats(60)).toBe(49);
    expect(clampBoats(7.6)).toBe(8);
    expect(clampBoats(NaN)).toBe(DEFAULT_BOATS);
    const s = createStore();
    s.actions.setBoats(25);
    expect(s.state.n).toBe(25);
    s.actions.setBoats(-4);
    expect(s.state.n).toBe(1);
  });

  it('a change of boats or of fleet is announced once, and never counts as a jump of the clock', () => {
    const s = createStore();
    const seen: Reason[] = [];
    s.subscribe((r) => seen.push(r));
    s.actions.setBoats(10);
    expect(seen).toEqual([]);
    s.actions.setBoats(12);
    s.actions.anotherFleet();
    expect(seen).toEqual(['fleet', 'fleet']);
    expect(s.state.draw).toBe(1);
    expect(s.state.n).toBe(12);
    expect(s.state.jumps).toBe(0);
  });

  it('a new fleet does not stop the clock', () => {
    const s = createStore();
    s.actions.play();
    s.actions.anotherFleet();
    s.actions.setBoats(3);
    expect(s.state.playing).toBe(true);
  });
});


describe('choosing industries by hand', () => {
  const outside = (s: ReturnType<typeof createStore>) => Array.from({ length: 49 }, (_, i) => i).find((i) => !fleet(s.state.n, s.state.draw).includes(i))!;

  it('a tick adds that industry as the last boat, and the rest of the fleet stays as it was', () => {
    const s = createStore();
    const before = fleet(s.state.n, s.state.draw);
    const add = outside(s);
    const seen: Reason[] = [];
    s.subscribe((r) => seen.push(r));
    s.actions.toggleIndustry(add);
    expect(seen).toEqual(['fleet']);
    expect(s.state.n).toBe(11);
    expect(s.state.draw).toBeLessThan(0);
    expect(fleet(s.state.n, s.state.draw)).toEqual([...before, add]);
    expect(s.state.change).toEqual({ kind: 'pick', industry: add, added: true });
    // the numbers are the picked fleet's
    expect(monthRow(s.state.n, s.state.draw, 100).fleetValue).toBeCloseTo(fleetValue([...before, add], 100), 9);
  });

  it('an untick takes that industry out, keeping the others in order', () => {
    const s = createStore();
    const before = fleet(s.state.n, s.state.draw);
    s.actions.toggleIndustry(before[3]!);
    expect(s.state.n).toBe(9);
    expect(fleet(s.state.n, s.state.draw)).toEqual(before.filter((i) => i !== before[3]));
    expect(s.state.change).toEqual({ kind: 'pick', industry: before[3], added: false });
  });

  it('the last industry cannot be taken out, and nonsense is ignored', () => {
    const s = createStore();
    s.actions.setBoats(1);
    const only = fleet(1, s.state.draw)[0]!;
    const draw = s.state.draw;
    s.actions.toggleIndustry(only);
    expect(s.state.n).toBe(1);
    expect(s.state.draw).toBe(draw);
    s.actions.toggleIndustry(49);
    s.actions.toggleIndustry(-1);
    s.actions.toggleIndustry(2.5);
    expect(s.state.n).toBe(1);
  });

  it('"Clear selection" empties the portfolio; the ticks after it fill it one by one', () => {
    const s = createStore();
    const seen: Reason[] = [];
    s.subscribe((r) => seen.push(r));
    s.actions.clearIndustries();
    expect(seen).toEqual(['fleet']);
    expect(s.state.n).toBe(0);
    expect(s.state.change).toEqual({ kind: 'clear' });
    s.actions.clearIndustries();
    expect(seen).toEqual(['fleet']);
    // an untick of nothing, or nonsense, changes nothing
    s.actions.toggleIndustry(49);
    s.actions.toggleIndustry(-1);
    expect(s.state.n).toBe(0);
    s.actions.toggleIndustry(7);
    expect(s.state.n).toBe(1);
    expect(fleet(s.state.n, s.state.draw)).toEqual([7]);
    expect(s.state.change).toEqual({ kind: 'pick', industry: 7, added: true });
    s.actions.toggleIndustry(3);
    expect(fleet(s.state.n, s.state.draw)).toEqual([7, 3]);
  });

  it('from empty, the slider and "Random portfolio" fill the portfolio again', () => {
    const s = createStore();
    s.actions.setBoats(6);
    s.actions.clearIndustries();
    s.actions.anotherFleet();
    expect(s.state.n).toBe(6);
    s.actions.clearIndustries();
    s.actions.setBoats(3);
    expect(s.state.n).toBe(3);
  });

  it('after a pick, the slider adds and drops boats from the end, keeping the picks', () => {
    const s = createStore();
    const add = outside(s);
    s.actions.toggleIndustry(add);
    const picked = fleet(s.state.n, s.state.draw);
    s.actions.setBoats(14);
    expect(fleet(14, s.state.draw).slice(0, 11)).toEqual(picked);
    expect(new Set(fleet(14, s.state.draw)).size).toBe(14);
    s.actions.setBoats(11);
    expect(fleet(11, s.state.draw)).toEqual(picked);
  });

  it('"Random portfolio" after a pick goes back to the random draws, counting on from the last one', () => {
    const s = createStore();
    s.actions.anotherFleet();
    s.actions.toggleIndustry(outside(s));
    s.actions.anotherFleet();
    expect(s.state.draw).toBe(2);
    expect(s.state.n).toBe(11);
    expect(s.state.change).toEqual({ kind: 'another' });
  });

  it('every pick is a draw of its own (the caches never mix two picked fleets)', () => {
    const s = createStore();
    const a = outside(s);
    s.actions.toggleIndustry(a);
    const d1 = s.state.draw;
    s.actions.toggleIndustry(a);
    expect(s.state.draw).not.toBe(d1);
    expect(s.state.n).toBe(10);
  });
});
