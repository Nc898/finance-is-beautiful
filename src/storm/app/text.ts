/** Pure text helpers shared by the UI, the loop and tests. No DOM access. */
import {
  CPI_FILLED,
  DATA_MONTHS,
  FLEET_MAX,
  INDUSTRIES,
  STAKE,
  formatCurrency,
  formatFall,
  formatShare,
  monthIndex,
  monthLabel,
  monthRow,
  monthShortLabel,
  statementMonth,
  storms,
  yearOf,
} from '../engine';
import type { BoatState, MonthRow, Spread } from '../engine';
import { CPI } from '../engine/data';

export const boatName = (industry: number): string => INDUSTRIES[industry]?.name ?? '';

/** "1 boat", "10 boats" */
export const boatsPhrase = (n: number): string => `${n} boat${n === 1 ? '' : 's'}`;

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

/** "from $10,545 to $4,778,869, typically $260,303" (or, when every fleet ends in the same place, that place) */
export function rangeSentence(sp: Spread): string {
  const lo = formatCurrency(sp.worst);
  const hi = formatCurrency(sp.best);
  if (lo === hi) return `only one fleet of ${sp.n}, at ${lo}`;
  return `from ${lo} to ${hi}, typically ${formatCurrency(sp.median)}`;
}

/** The range in two lines for the label: "from $10,545 to $4,778,869," and "typically $260,303" (read together, the sentence above). */
export function rangeParts(sp: Spread): [string, string] {
  const lo = formatCurrency(sp.worst);
  const hi = formatCurrency(sp.best);
  // at 49 boats there is only one possible fleet (every boat), so there is no spread left to show
  if (lo === hi) return ['Only one: every boat.', ''];
  return [`from ${lo} to ${hi}, `, `typically ${formatCurrency(sp.median)}`];
}

/** "36 of 49 are behind the whole fleet", "69% are behind the whole fleet" */
export function behindSentence(sp: Spread): string {
  if (sp.n === FLEET_MAX) return 'No spread left';
  const share = sp.behindWhole;
  if (sp.exact) {
    const k = Math.round(share * 49);
    return `${k} of 49 are behind the whole fleet`;
  }
  if (share <= 0) return 'None are behind the whole fleet';
  if (share >= 1) return 'All are behind the whole fleet';
  return `${formatShare(share)} are behind the whole fleet`;
}

export interface LabelText {
  /** "Your fleet" and how many boats */
  fleetCount: string;
  fleetValue: string;
  /** "Best: Aircraft" and "Worst: Steel" (a single boat has just its name in the first line) */
  fleetBest: string;
  fleetWorst: string;
  /** "Fleets of 10 boats" */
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

/** The labels' words for a month's row. */
export function labelText(n: number, row: MonthRow): LabelText {
  const { best, worst } = bestAndWorst(row.boats);
  const single = n === 1;
  const sp = row.spread;
  return {
    fleetCount: boatsPhrase(n),
    fleetValue: formatCurrency(row.fleetValue),
    fleetBest: single ? boatName(best.industry) : `Best: ${boatName(best.industry)}`,
    fleetWorst: single ? '' : `Worst: ${boatName(worst.industry)}`,
    spreadHead: single ? 'Single boats' : `Fleets of ${n} boats`,
    spreadRange: rangeParts(sp),
    spreadBehind: behindSentence(sp),
    wholeValue: formatCurrency(row.wholeValue),
    wholeSub: `${FLEET_MAX} boats, one of each`,
    date: row.shortLabel,
    sentence: `${row.label}: your ${boatsPhrase(n)} ${n === 1 ? 'is' : 'are'} worth ${formatCurrency(row.fleetValue)}. ${
      single ? `The boat is ${boatName(best.industry)}.` : `The best boat is ${boatName(best.industry)}, the worst ${boatName(worst.industry)}.`
    } Fleets of ${boatsPhrase(n)} range ${rangeSentence(sp)}. ${behindSentence(sp)}. The whole fleet is worth ${formatCurrency(row.wholeValue)}.`,
  };
}

/** Text alternative for the whole scene at the current month. Updated on discrete changes only. */
export function sceneSummary(n: number, draw: number, month: number): string {
  const t = labelText(n, monthRow(n, draw, statementMonth(month)));
  return `A harbor on a windswept coast. ${boatsPhrase(n)} are out on the water, each one a real US industry; the sea turns rough when the whole fleet falls. ${t.sentence}`;
}

/** Spoken after a scrub: "March 1974. Your 10 boats are worth ..." */
export function scrubSentence(n: number, draw: number, month: number): string {
  return labelText(n, monthRow(n, draw, statementMonth(month))).sentence;
}

/** Spoken when the fleet changes. */
export function fleetSentence(n: number, draw: number, month: number, anotherFleet: boolean): string {
  const row = monthRow(n, draw, statementMonth(month));
  const lead = anotherFleet ? `Another fleet of ${boatsPhrase(n)}.` : `${boatsPhrase(n)}.`;
  return `${lead} ${row.label}: worth ${formatCurrency(row.fleetValue)}. ${rangeSentence(row.spread)[0].toUpperCase()}${rangeSentence(row.spread).slice(1)} across fleets this size.`;
}

/* ---------------------------------------------------------------- how this is calculated */

/** "$1 in June 1969 buys what $9.29 buys in Sep 2026" */
export function pricesLine(m: number): string {
  const k = statementMonth(m);
  const ratio = CPI[k + 1] / CPI[0];
  return `${formatCurrency(1)} in June 1969 buys what $${ratio.toFixed(2)} buys in ${monthShortLabel(k)}.`;
}

/** The stake in today's money, and what it was in June 1969's. */
export function stakeLine(): string {
  return `${formatCurrency(STAKE)} today is about ${formatCurrency(STAKE * (CPI[0] / CPI[CPI.length - 1]))} in June 1969.`;
}

/** "($48,203 + $12,010 + $77,311 + 7 more) ÷ 10 = $44,100" */
export function fleetFormula(row: MonthRow): string {
  const n = row.boats.length;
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
export function timelineTicks(): ScaleTick[] {
  const out: ScaleTick[] = [];
  for (let m = monthIndex(1970, 0); m < DATA_MONTHS; m += 12) {
    const year = yearOf(m);
    const labelled = year % 10 === 0;
    out.push({ month: m, major: year % 5 === 0, label: labelled ? String(year) : undefined });
  }
  return out;
}

/** The slider's marks, with where they sit along its length (0 … 1). */
export function boatMarks(marks: readonly number[], min: number, max: number): { n: number; at: number }[] {
  return marks.map((n) => ({ n, at: (n - min) / (max - min) }));
}
