import { afterEach, describe, expect, it } from 'vitest';
import {
  DATA_MONTHS,
  GHOST_MAX,
  HARBOR_VALUES,
  MARKET_INDUSTRIES,
  SQUALL_FALL,
  STAKE,
  TOW_AT,
  convoy,
  courseD,
  courseValue,
  fleet,
  fleetValue,
  ghostFleets,
  ghosts,
  industryDrawdown,
  industryValue,
  marketConvoy,
  monthIndex,
  setStart,
  snapshot,
  spread,
  towing,
  voyageEvents,
  wholeValue,
} from '../../src/storm/engine';
import { ALL_NOTE_KINDS, EVENT_MONTHS, eventAt, noteAt, noteFor, noteKindOf } from '../../src/storm/app/notes';
import { CONVOY_NAMES, courseLine, edgeText, ghostCaption, ghostEdges, markerAmount, positionFormula } from '../../src/storm/app/text';

const LAST = DATA_MONTHS - 1;
const at = (year: number, month: number) => monthIndex(year, month - 1);

describe('a convoy is a portfolio sailing as one', () => {
  it('its value is the portfolio\'s, and its place on the course is exactly log2(value / $10,000)', () => {
    for (const members of [fleet(1, 0), fleet(10, 0), fleet(25, 3)]) {
      for (const m of [-1, 0, 100, at(1974, 9), at(2008, 11), LAST]) {
        const c = convoy(members, m);
        expect(c.value).toBe(fleetValue(members, m));
        expect(c.d).toBe(Math.log2(c.value / STAKE));
        expect(courseValue(c.d)).toBeCloseTo(c.value, 6);
      }
    }
  });

  it('the market is all 49 in a fixed order, and its value is the whole market\'s', () => {
    const c = marketConvoy(LAST);
    expect(c.boats.map((b) => b.industry)).toEqual([...MARKET_INDUSTRIES]);
    expect(c.value).toBeCloseTo(wholeValue(LAST), 6);
    expect(Math.round(c.value)).toBe(417_119);
    expect(c.boats).toHaveLength(49);
  });

  it('between whole months the value is straight between them (as the boats are), so the boats still add up to it', () => {
    const members = fleet(10, 0);
    const c = convoy(members, 100.4);
    const a = fleetValue(members, 100);
    const b = fleetValue(members, 101);
    expect(c.value).toBeCloseTo(a + (b - a) * 0.4, 6);
    expect(c.boats.reduce((s, x) => s + x.value, 0)).toBeCloseTo(c.value, 6);
    // the same boats and drawdowns the snapshot gives
    const snap = snapshot(10, 0, 100.4);
    c.boats.forEach((x, i) => {
      expect(x.industry).toBe(snap.boats[i].industry);
      expect(x.drawdown).toBeCloseTo(snap.boats[i].drawdown, 12);
    });
  });

  it('its drawdown is the portfolio\'s own fall from its best since the start (not its boats\', not the market\'s)', () => {
    const members = fleet(10, 0);
    let peak = STAKE;
    for (let m = 0; m < DATA_MONTHS; m += 7) {
      for (let k = Math.max(0, m - 6); k <= m; k++) peak = Math.max(peak, fleetValue(members, k));
    }
    // recount the running best month by month
    let best = STAKE;
    for (let m = 0; m < DATA_MONTHS; m++) {
      const v = fleetValue(members, m);
      best = Math.max(best, v);
      if (m % 40 === 0) expect(convoy(members, m).drawdown).toBeCloseTo(1 - v / best, 12);
    }
    // the market in 1974 is 55% down on the weather's own scale, and its convoy is the same fall
    expect(marketConvoy(at(1974, 9)).drawdown).toBeCloseTo(0.55, 1);
    // a single boat's convoy is that boat's own drawdown
    const one = fleet(1, 0)[0];
    expect(convoy([one], at(1974, 9)).drawdown).toBeCloseTo(industryDrawdown(one, at(1974, 9)), 12);
  });

  it('a squall is the convoy\'s fall this month over SQUALL_FALL, from 0 to 1, and none at the start', () => {
    const m = at(1987, 10);
    const all = marketConvoy(m);
    const prev = marketConvoy(m - 1).value;
    const fall = 1 - all.value / prev;
    expect(fall).toBeGreaterThan(0.2);
    expect(all.squall).toBeCloseTo(Math.min(1, fall / SQUALL_FALL), 12);
    expect(all.squall).toBeGreaterThan(0.95);
    expect(marketConvoy(-1).squall).toBe(0);
    // a rising month has none
    const up = at(1975, 2);
    expect(marketConvoy(up).value).toBeGreaterThan(marketConvoy(up - 1).value);
    expect(marketConvoy(up).squall).toBe(0);
  });

  it('dRate has the sign of the move: forward while it gains, below zero while it is driven back', () => {
    const members = fleet(10, 0);
    for (const m of [10.5, 200.5, at(1973, 10) + 0.5, at(2008, 10) + 0.5, at(1987, 10) + 0.5]) {
      const c = convoy(members, m);
      const ahead = convoy(members, m + 0.25).d;
      const behind = convoy(members, m - 0.25).d;
      expect(Math.sign(c.dRate)).toBe(Math.sign(ahead - behind) || 0);
    }
    expect(marketConvoy(at(1987, 10) + 0.5).dRate).toBeLessThan(0);
    expect(marketConvoy(at(1975, 2) + 0.5).dRate).toBeGreaterThan(0);
    expect(Number.isFinite(marketConvoy(-1).dRate)).toBe(true);
    expect(Number.isFinite(marketConvoy(LAST).dRate)).toBe(true);
  });

  it('is a pure function of the month: the same moment always gives the same convoy', () => {
    const a = convoy(fleet(12, 1), 333.37);
    convoy(fleet(3, 0), 5);
    expect(convoy(fleet(12, 1), 333.37)).toEqual(a);
  });
});

describe('towing', () => {
  const boat = (industry: number, drawdown: number) => ({ industry, drawdown });
  it('a boat whose fall has reached TOW_AT is taken by the nearest sound boat that is not already towing', () => {
    // 0 sound, 1 wrecked, 2 sound, 3 wrecked, 4 wrecked, 5 sound
    const b = [boat(10, 0), boat(11, TOW_AT), boat(12, 0.1), boat(13, 0.9), boat(14, TOW_AT + 0.01), boat(15, 0.3)];
    expect(towing(b)).toEqual([null, 10, null, 12, 15, null]);
  });

  it('a sound boat tows at most one: with no free boat the wreck stays under its own sail', () => {
    const b = [boat(1, 0.9), boat(2, 0.0), boat(3, 0.8)];
    expect(towing(b)).toEqual([2, null, null]);
    // the boat is sound below TOW_AT, wrecked at it
    expect(towing([boat(1, TOW_AT - 1e-9), boat(2, TOW_AT)])).toEqual([null, 1]);
  });

  it('a lone boat is never towed, and a convoy of all wrecks tows no one', () => {
    expect(towing([boat(1, 0.99)])).toEqual([null]);
    expect(towing([boat(1, 0.9), boat(2, 0.9), boat(3, 0.9)])).toEqual([null, null, null]);
    expect(towing([])).toEqual([]);
  });

  it('is deterministic (ties go to the earlier boat) and shows in the convoy\'s boats', () => {
    expect(towing([boat(1, 0), boat(2, 0.9), boat(3, 0)])).toEqual([null, 1, null]);
    // 1974: in a portfolio of the 49, the battered industries are towed, never by one that is itself battered
    const c = marketConvoy(at(1974, 9));
    const towed = c.boats.filter((b) => b.towedBy !== null);
    expect(towed.length).toBeGreaterThan(0);
    for (const b of towed) {
      expect(b.drawdown).toBeGreaterThanOrEqual(TOW_AT);
      const tower = c.boats.find((x) => x.industry === b.towedBy)!;
      expect(tower.drawdown).toBeLessThan(TOW_AT);
    }
    expect(new Set(towed.map((b) => b.towedBy)).size).toBe(towed.length);
    // a lone boat in the worst of it is not towed
    const worst = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => i).sort((a, b) => industryDrawdown(b, at(1974, 9)) - industryDrawdown(a, at(1974, 9)))[0];
    expect(convoy([worst], at(1974, 9)).boats[0].towedBy).toBeNull();
  });
});

describe('the ghost sails', () => {
  it('count 48 for one industry, 40 for 2 to 48, and none for none and for all 49', () => {
    expect(ghosts(0, 0, 200)).toHaveLength(0);
    expect(ghosts(1, 0, 200)).toHaveLength(48);
    for (const n of [2, 5, 10, 24, 47, 48]) expect(ghosts(n, 0, 200)).toHaveLength(GHOST_MAX);
    expect(ghosts(49, 0, 200)).toHaveLength(0);
  });

  it('one industry: the 48 others, each at its own place, by industry index; never the reader\'s', () => {
    const mine = fleet(1, 0)[0];
    const g = ghosts(1, 0, LAST);
    expect(g.map((x) => x.id)).not.toContain(mine);
    expect(new Set(g.map((x) => x.id)).size).toBe(48);
    for (const x of g) {
      expect(x.d).toBeCloseTo(courseD(industryValue(x.id, LAST)), 12);
      expect(x.drawdown).toBeCloseTo(industryDrawdown(x.id, LAST), 12);
    }
    // and another reader's industry leaves a different one out
    const other = fleet(1, 5)[0];
    expect(ghosts(1, 5, LAST).map((x) => x.id)).not.toContain(other);
    expect(other).not.toBe(mine);
  });

  it('2 to 48: the first 40 fixed fleets the spread counts, ids the draw index and stable, at their own values', () => {
    const fl = ghostFleets(10);
    expect(fl).toHaveLength(40);
    const g = ghosts(10, 0, LAST);
    expect(g.map((x) => x.id)).toEqual(Array.from({ length: 40 }, (_, i) => i));
    g.forEach((x, i) => expect(x.d).toBeCloseTo(courseD(fleetValue(fl[i], LAST)), 12));
    // the same ghosts whichever draw the reader has, and over time
    expect(ghosts(10, 7, LAST).map((x) => x.d)).toEqual(g.map((x) => x.d));
    expect(ghosts(10, 0, 100).map((x) => x.id)).toEqual(g.map((x) => x.id));
    // and they sit inside the spread's own range (the same fleets)
    const sp = spread(10, LAST);
    for (const x of g) {
      expect(courseValue(x.d)).toBeGreaterThanOrEqual(sp.worst * 0.999999);
      expect(courseValue(x.d)).toBeLessThanOrEqual(sp.best * 1.000001);
    }
  });

  it('bunch around the market as the portfolio grows: the spread of their places narrows', () => {
    const width = (n: number) => {
      const d = ghosts(n, 0, LAST).map((x) => x.d);
      return Math.max(...d) - Math.min(...d);
    };
    expect(width(1)).toBeGreaterThan(width(10));
    expect(width(10)).toBeGreaterThan(width(30));
    expect(width(30)).toBeGreaterThan(width(48));
  });

  it('every ghost starts at home with no fall, and moves continuously between months', () => {
    for (const x of [...ghosts(1, 0, -1), ...ghosts(10, 0, -1)]) {
      expect(x.d).toBe(0);
      expect(x.drawdown).toBe(0);
    }
    const a = ghosts(10, 0, 300);
    const b = ghosts(10, 0, 300.5);
    const c = ghosts(10, 0, 301);
    a.forEach((x, i) => {
      expect(Math.min(x.d, c[i].d)).toBeLessThanOrEqual(b[i].d + 1e-9);
      expect(Math.max(x.d, c[i].d)).toBeGreaterThanOrEqual(b[i].d - 1e-9);
    });
  });

  it('are counted at the picture\'s edges: ahead past the far edge, behind before the near one', () => {
    const g = [
      { id: 0, d: -2, drawdown: 0 },
      { id: 1, d: -0.5, drawdown: 0 },
      { id: 2, d: 3, drawdown: 0 },
      { id: 3, d: 4.5, drawdown: 0 },
      { id: 4, d: 6, drawdown: 0 },
    ];
    expect(ghostEdges(g, { d0: -1, d1: 4 })).toEqual({ ahead: 2, behind: 1 });
    expect(ghostEdges(g, { d0: -3, d1: 7 })).toEqual({ ahead: 0, behind: 0 });
    expect(edgeText(4, 'ahead')).toBe('4 more ahead');
    expect(edgeText(1, 'ahead')).toBe('1 more ahead');
    expect(edgeText(2, 'behind')).toBe('2 more behind');
    expect(edgeText(0, 'behind')).toBe('');
  });

  it('are named by a caption: single industries for one, portfolios of n for 2 to 48, nothing for none or all', () => {
    expect(ghostCaption(1)).toBe('Other single industries');
    expect(ghostCaption(10)).toBe('Other portfolios of 10');
    expect(ghostCaption(48)).toBe('Other portfolios of 48');
    expect(ghostCaption(0)).toBe('');
    expect(ghostCaption(49)).toBe('');
    expect(ghostCaption(20)).not.toMatch(/—/);
  });
});

describe('everything follows the start', () => {
  afterEach(() => setStart(0));
  const S = monthIndex(1995, 0);

  it('at the start moment every convoy, the market and every ghost sit at home with no fall and no squall', () => {
    setStart(S);
    for (const c of [convoy(fleet(1, 0), S - 1), convoy(fleet(10, 0), S - 1), marketConvoy(S - 1)]) {
      expect(c.value).toBe(STAKE);
      expect(c.d).toBe(0);
      expect(c.drawdown).toBe(0);
      expect(c.squall).toBe(0);
      c.boats.forEach((b) => expect(b.drawdown).toBe(0));
    }
    for (const n of [1, 2, 10, 48]) {
      for (const x of ghosts(n, 0, S - 1)) {
        expect(x.d).toBe(0);
        expect(x.drawdown).toBe(0);
      }
    }
  });

  it('the portfolio\'s fall is counted from the start, and a new start forgets the old tracks and ghosts', () => {
    const before = convoy(fleet(10, 0), at(2009, 3));
    const ghostsBefore = ghosts(10, 0, at(2009, 3));
    setStart(S);
    const after = convoy(fleet(10, 0), at(2009, 3));
    expect(after.value).toBe(fleetValue(fleet(10, 0), at(2009, 3)));
    expect(after.value).not.toBe(before.value);
    expect(after.d).toBe(courseD(after.value));
    expect(ghosts(10, 0, at(2009, 3))[0].d).not.toBe(ghostsBefore[0].d);
    setStart(0);
    expect(convoy(fleet(10, 0), at(2009, 3))).toEqual(before);
    expect(ghosts(10, 0, at(2009, 3))).toEqual(ghostsBefore);
  });
});

describe('where on the course, in words', () => {
  it('names the last marker passed', () => {
    expect(courseLine(0)).toBe('Leaving home port');
    expect(courseLine(0.99)).toBe('Leaving home port');
    expect(courseLine(-0.01)).toBe('Just behind home');
    expect(courseLine(-0.99)).toBe('Just behind home');
    expect(courseLine(1)).toBe('Past the $20,000 buoy');
    expect(courseLine(2.5)).toBe('Past the $40,000 buoy');
    expect(courseLine(courseD(417_119))).toBe('Past the $320,000 buoy');
    expect(courseLine(7.4)).toBe('Past the $1.28 million buoy');
    expect(courseLine(8.9)).toBe('Past the $2.56 million buoy');
    expect(courseLine(9.4)).toBe('Past the $5.12 million buoy');
    expect(courseLine(-1)).toBe('Behind the $5,000 stake');
    expect(courseLine(-1.5)).toBe('Behind the $5,000 stake');
    expect(courseLine(-3.2)).toBe('Behind the $1,250 stake');
    expect(courseLine(-6.5)).toBe('Behind the $156 stake');
    expect(courseLine(-6.99)).toBe('Behind the $156 stake');
    expect(courseLine(-7.2)).toBe('Behind the $78 stake');
    expect(markerAmount(312.5)).toBe('$312');
  });

  it('the position formula works the number', () => {
    expect(positionFormula(40_000)).toBe('log2($40,000 ÷ $10,000) = 2.00');
    expect(positionFormula(5_000)).toBe('log2($5,000 ÷ $10,000) = -1.00');
    expect(CONVOY_NAMES).toEqual({ yours: 'Your portfolio', market: 'The market' });
  });
});

describe('the voyage\'s notes', () => {
  afterEach(() => setStart(0));

  it('find the first month a portfolio passes each harbor, and when it is driven behind home', () => {
    const members = fleet(1, 0);
    const events = voyageEvents(members);
    const harbor = events.find((e) => e.kind === 'harbor100k');
    expect(harbor).toBeDefined();
    expect(fleetValue(members, harbor!.month)).toBeGreaterThanOrEqual(HARBOR_VALUES.harbor100k);
    expect(fleetValue(members, harbor!.month - 1)).toBeLessThan(HARBOR_VALUES.harbor100k);
    for (const e of events.filter((x) => x.kind === 'driven')) {
      expect(fleetValue(members, e.month)).toBeLessThan(STAKE * 0.9);
      expect(e.value).toBe(fleetValue(members, e.month));
    }
    // the whole market was driven back behind home in the 1973-74 bear market
    const market = voyageEvents(MARKET_INDUSTRIES);
    const all = market.filter((e) => e.kind === 'driven');
    expect(all.length).toBeGreaterThan(0);
    // a clear fall below home (a tenth), and it can come again only after the portfolio has been back to home
    for (const e of all) expect(e.value).toBeLessThan(STAKE * 0.9);
    for (let i = 1; i < all.length; i++) {
      let top = 0;
      for (let m = all[i - 1].month; m < all[i].month; m++) top = Math.max(top, fleetValue(MARKET_INDUSTRIES, m));
      expect(top).toBeGreaterThanOrEqual(STAKE);
    }
    expect(market.filter((e) => e.kind === 'harbor100k')).toHaveLength(1);
  });

  it('an event note shows for twelve months, then the era\'s note resumes; it is the same note whatever the way there', () => {
    const market = voyageEvents(MARKET_INDUSTRIES);
    // (the market is the portfolio of all 49: the tests use a size-49 portfolio)
    const e = market.find((x) => x.kind === 'harbor100k')!;
    expect(eventAt(e.month - 1, 49, 0)).toBeNull();
    expect(eventAt(e.month, 49, 0)?.kind).toBe('harbor100k');
    expect(eventAt(e.month + EVENT_MONTHS - 1, 49, 0)?.kind).toBe('harbor100k');
    expect(eventAt(e.month + EVENT_MONTHS, 49, 0)).toBeNull();
    expect(noteAt(e.month + 3, 49, 0).primary).toBe('Your portfolio reaches the $100,000 harbor.');
    expect(noteKindOf(e.month + EVENT_MONTHS, 49, 0)).not.toBe('harbor100k');
    // scrubbing: asking out of order gives the same notes
    const a = noteAt(e.month + 5, 49, 0);
    noteAt(0, 49, 0);
    expect(noteAt(e.month + 5, 49, 0)).toEqual(a);
  });

  it('reaching the million is named in full, and driven back says what it is worth then', () => {
    expect(noteFor('harbor1m', 10, 0, at(2000, 1)).primary).toBe('Your portfolio reaches the $1 million harbor.');
    const d = voyageEvents(MARKET_INDUSTRIES).find((x) => x.kind === 'driven')!;
    expect(noteFor('driven', 49, 0, d.month + 2).primary).toBe(`Driven back behind home: worth ${'$' + Math.round(d.value).toLocaleString('en-US')}.`);
    // the same words for all of the twelve months
    expect(noteFor('driven', 49, 0, d.month + 9).primary).toBe(noteFor('driven', 49, 0, d.month).primary);
  });

  it('the end keeps its summary, an empty portfolio has no events, and no note is long or has an em-dash', () => {
    expect(eventAt(LAST, 10, 0)).toBeNull();
    expect(noteKindOf(LAST, 10, 0)).toBe('end');
    expect(eventAt(at(1980, 1), 0, 0)).toBeNull();
    for (const kind of ALL_NOTE_KINDS) {
      for (const n of [1, 10, 49]) {
        const c = noteFor(kind, n, 0, at(2001, 1));
        expect(`${c.primary} ${c.secondary ?? ''}`).not.toContain('—');
        expect(c.primary.length).toBeLessThan(90);
        expect((c.secondary ?? '').length).toBeLessThan(90);
      }
    }
  });

  it('follow a later start: nothing happens before the money goes to sea', () => {
    const S = monthIndex(1995, 0);
    setStart(S);
    for (const e of voyageEvents(fleet(5, 0))) expect(e.month).toBeGreaterThanOrEqual(S);
    expect(eventAt(S - 1, 5, 0)).toBeNull();
  });
});

describe('the waves: each boat\'s own fall in the month being sailed', () => {
  it('is its industry\'s real fall that month, 0 in a rising month and at the start', () => {
    setStart(0);
    const oct87 = monthIndex(1987, 9);
    const all = Array.from({ length: 49 }, (_, i) => i);
    const c = convoy(all, oct87);
    for (const b of c.boats) {
      const real = Math.max(0, 1 - industryValue(b.industry, oct87) / industryValue(b.industry, oct87 - 1));
      expect(b.fall).toBeCloseTo(real, 12);
      expect(b.fall).toBeGreaterThanOrEqual(0);
    }
    // Black Monday: most industries fell hard
    expect(c.boats.filter((b) => b.fall > 0.15).length).toBeGreaterThan(30);
    for (const b of convoy(all, -1).boats) expect(b.fall).toBe(0);
  });
});

describe('the waves look ahead: the falls of the months after the one being sailed', () => {
  it('tells each boat and the convoy what is coming, in time for a wave to set out from the edge', () => {
    setStart(0);
    const oct87 = monthIndex(1987, 9);
    const all = Array.from({ length: 49 }, (_, i) => i);
    const c = convoy(all, oct87 - 2);
    for (const b of c.boats) {
      expect(b.fallsAhead).toHaveLength(3);
      const real = Math.max(0, 1 - industryValue(b.industry, oct87) / industryValue(b.industry, oct87 - 1));
      expect(b.fallsAhead[1]).toBeCloseTo(real, 12);
    }
    expect(c.fallsAhead[1]).toBeCloseTo(Math.max(0, 1 - wholeValue(oct87) / wholeValue(oct87 - 1)), 12);
    expect(c.fallsAhead[1]).toBeGreaterThan(0.2);
    // none past the data's end
    expect(convoy(all, DATA_MONTHS - 1).fallsAhead).toHaveLength(0);
  });
});
