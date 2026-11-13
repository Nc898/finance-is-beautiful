import { describe, expect, it } from 'vitest';
import { DEFAULT_BOATS, LAST_MONTH, PLAY_RATE, PLAY_SECONDS, clampBoats, clampSpeed, createStore } from '../../src/storm/app/store';
import type { Reason } from '../../src/storm/app/store';

describe('the clock', () => {
  it('starts at July 1969, paused, and waits until played', () => {
    const s = createStore();
    expect(s.state.month).toBe(0);
    expect(s.state.playing).toBe(false);
    for (let i = 0; i < 30; i++) s.tick(0.1);
    expect(s.state.month).toBe(0);
  });

  it('plays a year in two seconds at 1x, times speed; stops at the end and restarts from 0', () => {
    expect(LAST_MONTH).toBe(686);
    expect(12 / PLAY_RATE).toBeCloseTo(2, 9);
    expect(PLAY_SECONDS).toBeCloseTo((686 / 12) * 2, 9);
    const s = createStore();
    s.actions.play();
    s.tick(0.1);
    expect(s.state.month).toBeCloseTo(PLAY_RATE * 0.1, 9);
    expect(s.state.monthsPerSecond).toBeCloseTo(PLAY_RATE, 9);
    s.actions.setSpeed(4);
    s.tick(0.1);
    expect(s.state.month).toBeCloseTo(PLAY_RATE * 0.5, 9);
    s.actions.scrubTo(LAST_MONTH - 0.2);
    s.actions.play();
    s.tick(0.1);
    s.tick(0.1);
    expect(s.state.month).toBe(LAST_MONTH);
    expect(s.state.playing).toBe(false);
    const jumps = s.state.jumps;
    s.actions.play();
    expect(s.state.month).toBe(0);
    expect(s.state.playing).toBe(true);
    expect(s.state.jumps).toBe(jumps + 1);
  });

  it('the whole timeline takes about two minutes at 1x', () => {
    const s = createStore();
    s.actions.play();
    let t = 0;
    while (s.state.playing && t < 400) {
      s.tick(0.05);
      t += 0.05;
    }
    expect(t).toBeGreaterThan(113);
    expect(t).toBeLessThan(116);
  });

  it('a long frame never jumps the clock more than a tenth of a second', () => {
    const s = createStore();
    s.actions.play();
    s.tick(5);
    expect(s.state.month).toBeCloseTo(PLAY_RATE * 0.1, 9);
  });

  it('scrubbing pauses, clamps and counts a jump; pausing stops the rate', () => {
    const s = createStore();
    s.actions.play();
    s.actions.scrubTo(5000);
    expect(s.state.playing).toBe(false);
    expect(s.state.month).toBe(LAST_MONTH);
    s.actions.scrubTo(-3);
    expect(s.state.month).toBe(0);
    expect(s.state.jumps).toBe(2);
    s.actions.scrubTo(NaN);
    expect(s.state.month).toBe(0);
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
