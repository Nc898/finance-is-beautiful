/** Pure text helpers shared by the UI, the loop and tests. No DOM access. */
import type { FleetChange } from './store';
import {
  CPI_FILLED,
  DATA_MONTHS,
  FLEET_MAX,
  INDUSTRIES,
  STAKE,
  courseD,
  formatCurrency,
  formatFall,
  formatShare,
  monthIndex,
  monthLabel,
  monthRow,
  monthShortLabel,
  startMonth,
  statementMonth,
  storms,
  yearOf,
} from '../engine';
import type { BoatState, Ghost, MonthRow, Spread, StormLane } from '../engine';
import { BUOYS_D, STAKES_D } from '../scene/geom';
import { CPI } from '../engine/data';

export const boatName = (industry: number): string => INDUSTRIES[industry]?.name ?? '';

/** "1 boat", "10 boats" */
export const boatsPhrase = (n: number): string => `${n} boat${n === 1 ? '' : 's'}`;
/** "1 industry", "10 industries": the labels and captions speak of the portfolio, the picture of boats */
export const industriesPhrase = (n: number): string => `${n} industr${n === 1 ? 'y' : 'ies'}`;

/** the best and worst of a fleet's boats at a month, by how far each has grown */
export function bestAndWorst(boats: readonly BoatState[]): { best: BoatState; worst: BoatState } {
  let best = boats[0];
  let worst = boats[0];
  for (const b of boats) {
    if (b.multiple > best.multiple) best = b;
    if (b.multiple < worst.multiple) worst = b;
  }
  return { best, worst };
}

/** "from $10,545 to $4,778,869, median $260,303" (or, when every portfolio ends in the same place, that place) */
export function rangeSentence(sp: Spread): string {
  const lo = formatCurrency(sp.worst);
  const hi = formatCurrency(sp.best);
  if (lo === hi) return sp.n === FLEET_MAX ? `only one portfolio of ${sp.n}, at ${lo}` : `every one at ${lo}`;
  return `from ${lo} to ${hi}, median ${formatCurrency(sp.median)}`;
}

/** The range in two lines for the label: "from $10,545 to $4,778,869," and "median $260,303" (read together, the sentence above). */
export function rangeParts(sp: Spread): [string, string] {
  const lo = formatCurrency(sp.worst);
  const hi = formatCurrency(sp.best);
  // at 49 industries there is only one possible portfolio (all of them), so there is no spread left to show; and at
  // the moment the money goes to sea every portfolio is the stake itself
  if (lo === hi) return sp.n === FLEET_MAX ? [`Only one: all ${FLEET_MAX} industries.`, ''] : [`Every one starts at ${lo}.`, ''];
  return [`from ${lo} to ${hi}, `, `median ${formatCurrency(sp.median)}`];
}

/**
 * "36 of 49 industries are below the market", "69% of these portfolios are below the market" (the whole market: all 49
 * industries, equal shares). It says what is counted: single industries, or the portfolios of this size.
 */
export function behindSentence(sp: Spread): string {
  if (sp.n === FLEET_MAX) return 'It is the whole market';
  if (sp.worst === sp.best) return 'All start level with the market';
  const share = sp.behindWhole;
  if (sp.exact) {
    const k = Math.round(share * 49);
    return `${k} of 49 ${sp.n === 1 ? 'industries' : 'portfolios'} are below the market`;
  }
  if (share <= 0) return 'None of these portfolios are below the market';
  if (share >= 1) return 'All of these portfolios are below the market';
  return `${formatShare(share)} of these portfolios are below the market`;
}

/** the names under the two flagships, in the boats' own style */
export const CONVOY_NAMES: Record<StormLane, string> = { yours: 'Your portfolio', market: 'The market' };

/** An amount painted on a buoy or a stake: "$40,000", "$1.28 million", "$312". */
export function markerAmount(value: number): string {
  if (value >= 1_000_000) return `$${+(value / 1_000_000).toFixed(2)} million`;
  if (value < 1000) return `$${Math.floor(value)}`;
  return formatCurrency(value);
}

/**
 * Where a position on the course is, by the last marker passed: "Past the $40,000 buoy" (a buoy at every doubling
 * ahead), "Leaving home port" (up to the first buoy), "Just behind home" (up to the first stake), "Behind the $5,000
 * stake" (a stake at every halving behind).
 */
export function courseLine(d: number): string {
  if (d >= 1) return `Past the ${markerAmount(STAKE * 2 ** Math.min(BUOYS_D.length, Math.floor(d + 1e-9)))} buoy`;
  if (d >= 0) return 'Leaving home port';
  if (d > -1) return 'Just behind home';
  return `Behind the ${markerAmount(STAKE / 2 ** Math.min(STAKES_D.length, Math.floor(-d + 1e-9)))} stake`;
}

/** The position formula worked for a value: "log2($40,000 ÷ $10,000) = 2.00". */
export function positionFormula(value: number): string {
  return `log2(${formatCurrency(value)} ÷ ${formatCurrency(STAKE)}) = ${courseD(value).toFixed(2)}`;
}

/** "4 more ahead", "1 more behind": the ghost sails past an edge of the picture (empty when none). */
export const edgeText = (count: number, side: 'ahead' | 'behind'): string => (count > 0 ? `${count} more ${side}` : '');

/** The caption by the ghost sails, in the boats' name style: "Other single industries" for one industry, "Other
 *  portfolios of 10" for 2 to 48 (the reader's size), nothing when there are no other portfolios (none, or all 49). */
export function ghostCaption(n: number): string {
  if (n === 1) return 'Other single industries';
  if (n >= 2 && n <= 48) return `Other portfolios of ${n}`;
  return '';
}

/** How many ghost sails lie past each edge of the stretch of course in view (ahead: beyond d1, behind: before d0). */
export function ghostEdges(ghosts: readonly Ghost[], view: { d0: number; d1: number }): { ahead: number; behind: number } {
  let ahead = 0;
  let behind = 0;
  for (const g of ghosts) {
    if (g.d > view.d1) ahead++;
    else if (g.d < view.d0) behind++;
  }
  return { ahead, behind };
}

export interface LabelText {
  /** "Your portfolio" and how many industries */
  fleetCount: string;
  fleetValue: string;
  /** where it is on the course ("Past the $40,000 buoy"), then "Best industry: Aircraft" and "Worst industry: Steel"
   *  (a single industry has just its name in the first of those lines) */
  fleetCourse: string;
  fleetNote: string;
  fleetWorst: string;
  /** the market's place on the course */
  wholeCourse: string;
  /** "Portfolios of 10 industries" */
  spreadHead: string;
  spreadRange: [string, string];
  spreadBehind: string;
  wholeValue: string;
  wholeSub: string;
  /** the date, for the labels that carry it */
  date: string;
  /** one sentence for screen readers */
  sentence: string;
}

/** The portfolio's row for a month: an empty portfolio (n = 0) has no boats and is worth $0 (the market as ever). */
export function portfolioRow(n: number, draw: number, month: number): MonthRow {
  const row = monthRow(Math.max(1, n), draw, month);
  return n > 0 ? row : { ...row, boats: [], fleetValue: 0 };
}

/** The labels' words for a month's row. */
export function labelText(n: number, row: MonthRow): LabelText {
  if (n === 0) {
    return {
      fleetCount: 'no industries',
      fleetValue: formatCurrency(0),
      fleetCourse: 'Choose industries to set sail.',
      fleetNote: '',
      fleetWorst: '',
      wholeCourse: courseLine(courseD(row.wholeValue)),
      spreadHead: 'No portfolio yet',
      spreadRange: ['Choose industries to see how', 'portfolios like yours spread.'],
      spreadBehind: '',
      wholeValue: formatCurrency(row.wholeValue),
      wholeSub: `All ${FLEET_MAX} industries, equal shares`,
      date: row.shortLabel,
      sentence: `${row.label}: your portfolio has no industries and is worth ${formatCurrency(0)}. The whole market is worth ${formatCurrency(row.wholeValue)}.`,
    };
  }
  const { best, worst } = bestAndWorst(row.boats);
  const single = n === 1;
  const level = best.multiple === worst.multiple;
  const sp = row.spread;
  return {
    fleetCount: industriesPhrase(n),
    fleetValue: formatCurrency(row.fleetValue),
    fleetCourse: courseLine(courseD(row.fleetValue)),
    // (at the moment the money goes to sea every industry is level: there is no best or worst yet)
    fleetNote: single ? boatName(best.industry) : level ? 'Every industry level at the start' : `Best industry: ${boatName(best.industry)}`,
    fleetWorst: single || level ? '' : `Worst industry: ${boatName(worst.industry)}`,
    wholeCourse: courseLine(courseD(row.wholeValue)),
    spreadHead: single ? 'Single industries' : `Portfolios of ${n} industries`,
    spreadRange: rangeParts(sp),
    spreadBehind: behindSentence(sp),
    wholeValue: formatCurrency(row.wholeValue),
    wholeSub: `All ${FLEET_MAX} industries, equal shares`,
    date: row.shortLabel,
    sentence: `${row.label}: your portfolio of ${industriesPhrase(n)} is worth ${formatCurrency(row.fleetValue)}. ${courseLine(courseD(row.fleetValue))}. ${
      single ? `Its industry is ${boatName(best.industry)}.` : level ? 'Every industry is level at the start.' : `Its best industry is ${boatName(best.industry)}, its worst ${boatName(worst.industry)}.`
    } Portfolios of ${industriesPhrase(n)} range ${rangeSentence(sp)}. ${behindSentence(sp)}. The whole market is worth ${formatCurrency(row.wholeValue)}. ${courseLine(courseD(row.wholeValue))}.`,
  };
}

/** Text alternative for the whole scene at the current month. Updated on discrete changes only. */
export function sceneSummary(n: number, draw: number, month: number): string {
  const t = labelText(n, portfolioRow(n, draw, statementMonth(month)));
  const course = 'A long coast seen from the sea. How far a boat has sailed is what it is worth, and each buoy is a doubling.';
  if (n === 0) return `${course} Your lane is empty; the whole market sails as one ship in the other. ${t.sentence}`;
  return `${course} ${boatsPhrase(n)} sail in your lane, each one a real US industry, among pale sails for other portfolios your size; the whole market sails as one ship in the other lane. ${t.sentence}`;
}

/** Spoken after a scrub: "March 1974. Your 10 boats are worth ..." */
export function scrubSentence(n: number, draw: number, month: number): string {
  return labelText(n, portfolioRow(n, draw, statementMonth(month))).sentence;
}

/** Spoken when the portfolio changes: "Coal added: 11 industries. ...", "A random portfolio of 10 industries. ..." */
export function fleetSentence(n: number, draw: number, month: number, change: FleetChange): string {
  if (change.kind === 'clear') return `Selection cleared. Every boat sails out and your portfolio is worth ${formatCurrency(0)} until you choose industries.`;
  const row = portfolioRow(n, draw, statementMonth(month));
  const lead =
    change.kind === 'another'
      ? `A random portfolio of ${industriesPhrase(n)}.`
      : change.kind === 'pick'
        ? `${boatName(change.industry)} ${change.added ? 'added' : 'taken out'}: ${industriesPhrase(n)}.`
        : `${industriesPhrase(n)}.`;
  return `${lead} ${row.label}: worth ${formatCurrency(row.fleetValue)}. ${rangeSentence(row.spread)[0].toUpperCase()}${rangeSentence(row.spread).slice(1)} across portfolios this size.`;
}

/* ---------------------------------------------------------------- how this is calculated */

/** "$1 in June 1969 buys what $9.29 buys in Sep 2026" (from the month before the start: when the money went to sea) */
export function pricesLine(m: number): string {
  const k = statementMonth(m);
  const S = startMonth();
  const ratio = CPI[k + 1] / CPI[S];
  return `${formatCurrency(1)} in ${monthLabel(S - 1)} buys what $${ratio.toFixed(2)} buys in ${monthShortLabel(k)}.`;
}

/** The stake in today's money, and what it was in the money of the month it went to sea. */
export function stakeLine(): string {
  const S = startMonth();
  return `${formatCurrency(STAKE)} today is about ${formatCurrency(STAKE * (CPI[S] / CPI[CPI.length - 1]))} in ${monthLabel(S - 1)}.`;
}

/** "($48,203 + $12,010 + $77,311 + 7 more) ÷ 10 = $44,100" */
export function fleetFormula(row: MonthRow): string {
  const n = row.boats.length;
  if (n === 0) return `No industries: ${formatCurrency(0)}`;
  const shown = row.boats.slice(0, 3).map((b) => formatCurrency(b.multiple * STAKE));
  const rest = n - shown.length;
  const sum = rest > 0 ? `${shown.join(' + ')} + ${rest} more` : shown.join(' + ');
  return n === 1 ? `${shown[0]} = ${formatCurrency(row.fleetValue)}` : `(${sum}) ÷ ${n} = ${formatCurrency(row.fleetValue)}`;
}

/** What the page says about the months it filled in. */
export function filledText(): string {
  return CPI_FILLED.map((iso) => {
    const [y, mo] = iso.split('-').map(Number);
    return monthLabel(monthIndex(y, mo - 1));
  }).join(', ');
}

/** "November 13, 2026" from the data's fetch date ("2026-11-13") */
export function fetchedText(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${monthLabel(monthIndex(y, m - 1)).split(' ')[0]} ${d}, ${y}`;
}

/** The fleet's boats at a month, best first, for the panel's table. */
export function boatRows(row: MonthRow): { name: string; value: number; multiple: number; drawdown: number }[] {
  return row.boats
    .map((b) => ({ name: boatName(b.industry), value: b.value, multiple: b.multiple, drawdown: b.drawdown }))
    .sort((a, b) => b.multiple - a.multiple);
}

/** The whole fleet's storms for the panel: "May 1972 to Sep 1974", "−55%". */
export function stormRows(): { span: string; fall: string }[] {
  return storms(0.2).map((s) => ({ span: `${monthShortLabel(s.peak)} to ${monthShortLabel(s.low)}`, fall: formatFall(s.depth) }));
}

/* ---------------------------------------------------------------- timeline scale */

export interface ScaleTick {
  month: number;
  major: boolean;
  /** Present on the labelled ticks. */
  label?: string;
}

/** Ticks for the timeline bar: one a year (each January), labelled with the year every ten years (a longer tick every five). */
export function timelineTicks(start = 0): ScaleTick[] {
  const out: ScaleTick[] = [];
  // years labelled often enough to read whatever the span: every ten over decades, closer for a shorter run
  const span = (DATA_MONTHS - 1 - start) / 12;
  const every = span > 30 ? 10 : span > 14 ? 5 : span > 6 ? 2 : 1;
  for (let m = Math.max(monthIndex(1970, 0), monthIndex(yearOf(start) + (start > monthIndex(yearOf(start), 0) ? 1 : 0), 0)); m < DATA_MONTHS; m += 12) {
    const year = yearOf(m);
    const labelled = year % every === 0;
    out.push({ month: m, major: labelled || year % 5 === 0, label: labelled ? String(year) : undefined });
  }
  return out;
}

/** The slider's marks, with where they sit along its length (0 … 1). */
export function boatMarks(marks: readonly number[], min: number, max: number): { n: number; at: number }[] {
  return marks.map((n) => ({ n, at: (n - min) / (max - min) }));
}
