/**
 * The milestone notes: short captions tied to the MONTH, not to a scripted story. Whether the timeline is played or
 * dragged, the note shown is the one for the month on the clock. Pure functions of (month, fleet size); every number
 * comes from the engine.
 *
 *   Jul 1969 to 1972   start     $10,000 goes to sea
 *   1973 to 1975       oil       the oil shock and a long bear market (the storm's depth, fixed)
 *   1976 to Jul 1987   climb     the fleet climbs (this month's value or drawdown, live)
 *   Aug 1987 to 1988   black     October 1987, Black Monday (the month's fall, fixed)
 *   1989 to 2000       nineties  the long calm and the boom (live)
 *   2001 to 2003       dotcom    the dot-com bust (the storm's depth, fixed)
 *   2004 to 2006       middle    the sea settles (live)
 *   2007 to 2009       crisis    the 2008 financial crisis (the storm's depth, fixed)
 *   2010 to Nov 2019   tens      the long climb (live)
 *   Dec 2019 to 2020   covid     the 2020 pandemic crash (the storm's depth, fixed)
 *   2021               rebound   a fast rebound (live)
 *   2022               inflation 2022, inflation and higher rates (the storm's depth, fixed)
 *   2023 to 12 months before the end   recent   (live)
 *   the last twelve months  latest   your fleet against the whole fleet
 *   the last month          end      by fleet size: the spread today, and the honest line about single boats
 *
 * The voyage adds three event notes (harbor100k, harbor1m, driven) that take over from the era's note for EVENT_MONTHS
 * months after the portfolio's own event (never in the last month); then the era's note resumes.
 */
import { t } from '../../i18n';
import {
  DATA_MONTHS,
  FLEET_MAX,
  HARBOR_VALUES,
  fleet,
  formatCurrency,
  formatFall,
  monthFall,
  monthIndex,
  monthLabel,
  monthRow,
  monthShortLabel,
  strikeCount,
  statementMonth,
  startMonth,
  storms,
  voyageEvents,
  weather,
  wholeValue,
  yearOf,
} from '../engine';
import type { Storm, VoyageEvent } from '../engine';
import { behindSentence, industriesPhrase, rangeSentence } from './text';

export type EraKind = 'start' | 'oil' | 'climb' | 'black' | 'nineties' | 'dotcom' | 'middle' | 'crisis' | 'tens' | 'covid' | 'rebound' | 'inflation' | 'recent' | 'latest' | 'end';
/** The voyage's own notes: the portfolio reaching a harbor, or driven back behind home. */
export type EventKind = VoyageEvent['kind'];
export type NoteKind = EraKind | EventKind;

/** an event's note shows for this many months after it, then the era's note resumes */
export const EVENT_MONTHS = 12;
export const EVENT_KINDS: readonly EventKind[] = ['harbor100k', 'harbor1m', 'driven'];

/** Every era's note, in timeline order. */
export const NOTE_KINDS: readonly EraKind[] = [
  'start',
  'oil',
  'climb',
  'black',
  'nineties',
  'dotcom',
  'middle',
  'crisis',
  'tens',
  'covid',
  'rebound',
  'inflation',
  'recent',
  'latest',
  'end',
];

export interface Note {
  kind: NoteKind;
  primary: string;
  secondary?: string;
  /** True when the secondary line follows the clock (it is rewritten in place, without a crossfade). */
  live?: boolean;
}

/** The first month of each era (month indexes). */
export const ERA_START = {
  oil: monthIndex(1973, 0),
  climb: monthIndex(1976, 0),
  black: monthIndex(1987, 7),
  nineties: monthIndex(1989, 0),
  dotcom: monthIndex(2001, 0),
  middle: monthIndex(2004, 0),
  crisis: monthIndex(2007, 0),
  tens: monthIndex(2010, 0),
  covid: monthIndex(2019, 11),
  rebound: monthIndex(2021, 0),
  inflation: monthIndex(2022, 0),
  recent: monthIndex(2023, 0),
  latest: DATA_MONTHS - 12,
  end: DATA_MONTHS - 1,
} as const;

/** the first month of each note's stretch (what a note shows when asked for without a month) */
const KIND_START: Record<EraKind, number> = { start: 0, ...ERA_START };

/** Every note there is, for measuring the tallest caption. */
export const ALL_NOTE_KINDS: readonly NoteKind[] = [...NOTE_KINDS, ...EVENT_KINDS];

/**
 * The voyage's event the month calls for, if any: the latest of the portfolio's events within the last EVENT_MONTHS
 * months (none in the last month, which keeps its summary, and none for an empty portfolio).
 */
export function eventAt(month: number, n: number, draw: number): VoyageEvent | null {
  const m = statementMonth(month);
  if (n <= 0 || m >= ERA_START.end) return null;
  let found: VoyageEvent | null = null;
  for (const e of voyageEvents(fleet(n, draw))) {
    if (e.month > m) break;
    if (m - e.month < EVENT_MONTHS) found = e;
  }
  return found;
}

/** Which note the month calls for with this portfolio: its event's, or else the era's. */
export function noteKindOf(month: number, n: number, draw: number): NoteKind {
  return eventAt(month, n, draw)?.kind ?? noteKindAt(month);
}

/** Which era's note the month calls for (the month on the clock, whole). */
export function noteKindAt(month: number): EraKind {
  const m = statementMonth(month);
  // a later start: its own note for the first year at sea (whatever the era), then the era's
  const S = startMonth();
  if (S > 0 && m >= S - 1 && m < S + 11 && m < ERA_START.end) return 'start';
  for (let i = NOTE_KINDS.length - 1; i > 0; i--) {
    if (m >= KIND_START[NOTE_KINDS[i]]) return NOTE_KINDS[i];
  }
  return 'start';
}

/** the storm (a fall of more than 20%) that has its low inside a stretch of months */
function stormIn(from: number, to: number): Storm | undefined {
  return storms(0.2).find((s) => s.low >= from && s.low <= to);
}

/** "The whole market fell 55%, May 1972 to Sep 1974." */
function stormLine(s: Storm | undefined, fallback: string): string {
  if (!s) return fallback;
  return t`The whole market fell ${formatFall(s.depth).slice(1)}, ${monthShortLabel(s.peak)} to ${monthShortLabel(s.low)}.`;
}

/** The line that follows the clock: how far the whole market is below its peak, or what it is worth when it is at its peak. */
function liveLine(m: number): string {
  const w = weather(m);
  if (w.drawdown >= 0.02) return t`The whole market is ${formatFall(w.drawdown).slice(1)} below its peak.`;
  return t`The whole market: ${formatCurrency(wholeValue(m))}.`;
}

/** Caption text for a note, using live values from the engine (never hard-coded figures). */
export function noteFor(kind: NoteKind, n: number, draw: number, month?: number): Note {
  const m = statementMonth(month ?? (kind in KIND_START ? KIND_START[kind as EraKind] : 0));
  switch (kind) {
    case 'harbor100k':
    case 'harbor1m': {
            return { kind, primary: kind === 'harbor1m' ? t`Your portfolio reaches the $1 million harbor.` : t`Your portfolio reaches the ${formatCurrency(HARBOR_VALUES[kind])} harbor.`, secondary: t`The whole market: ${formatCurrency(wholeValue(m))}.`, live: true };
    }
    case 'driven': {
      // (the figure is the value the month it happened, so the note keeps its words while it shows)
      const ev = n > 0 ? voyageEvents(fleet(n, draw)).filter((e) => e.kind === 'driven' && e.month <= m).pop() : undefined;
      const worth = ev ? formatCurrency(ev.value) : formatCurrency(0);
      return { kind, primary: t`Driven back behind home: worth ${worth}.`, secondary: t`The whole market: ${formatCurrency(wholeValue(m))}.`, live: true };
    }
    case 'start':
      return { kind, primary: t`${monthLabel(startMonth() - 1)}: $10,000 goes to sea.`, secondary: t`Each boat is a real US industry.` };
    case 'oil':
      return { kind, primary: t`1973 to 1974: the oil shock and a long bear market.`, secondary: stormLine(stormIn(ERA_START.oil, ERA_START.climb - 1), liveLine(m)) };
    case 'climb':
      return { kind, primary: t`The market climbs back, with a rough patch from 1980 to 1982.`, secondary: liveLine(m), live: true };
    case 'black': {
      const oct = monthIndex(1987, 9);
      const fall = monthFall(oct);
      return {
        kind,
        primary: t`October 1987: Black Monday.`,
        secondary: t`Lightning struck ${strikeCount(oct)} of the ${FLEET_MAX} industries. The whole market lost ${formatFall(fall).slice(1)}.`,
      };
    }
    case 'nineties':
      return { kind, primary: t`The 1990s: a long calm, then a boom.`, secondary: liveLine(m), live: true };
    case 'dotcom':
      return { kind, primary: t`2000 to 2002: the dot-com bust.`, secondary: stormLine(stormIn(ERA_START.dotcom, ERA_START.middle - 1), liveLine(m)) };
    case 'middle':
      return { kind, primary: t`The sea settles for a few years.`, secondary: liveLine(m), live: true };
    case 'crisis':
      return { kind, primary: t`2008: the financial crisis.`, secondary: stormLine(stormIn(ERA_START.crisis, ERA_START.tens - 1), liveLine(m)) };
    case 'tens':
      return { kind, primary: t`The 2010s: a long climb.`, secondary: liveLine(m), live: true };
    case 'covid':
      return { kind, primary: t`March 2020: the pandemic crash.`, secondary: stormLine(stormIn(ERA_START.covid, ERA_START.rebound - 1), liveLine(m)) };
    case 'rebound':
      return { kind, primary: t`2021: a fast rebound.`, secondary: liveLine(m), live: true };
    case 'inflation':
      return { kind, primary: t`2022: inflation, and the sea turns rough again.`, secondary: stormLine(stormIn(ERA_START.inflation, ERA_START.recent - 1), liveLine(m)) };
    case 'recent':
      return { kind, primary: t`${yearOf(m)}: the climb goes on.`, secondary: liveLine(m), live: true };
    case 'latest': {
      const row = monthRow(Math.max(1, n), draw, m);
      if (n === 0) return { kind, primary: t`${monthShortLabel(m)}: your portfolio is empty.`, secondary: t`The whole market: ${formatCurrency(row.wholeValue)}.`, live: true };
      return {
        kind,
        primary: t`${monthShortLabel(m)}: your portfolio of ${industriesPhrase(n)} is worth ${formatCurrency(row.fleetValue)}.`,
        secondary: t`The whole market: ${formatCurrency(row.wholeValue)}.`,
        live: true,
      };
    }
    case 'end': {
      const row = monthRow(Math.max(1, n), draw, m);
      const sp = row.spread;
      if (n === 0) return { kind, primary: t`The whole market: ${formatCurrency(row.wholeValue)}.`, secondary: t`Choose industries to see where yours would be.` };
      if (n === FLEET_MAX) {
        return { kind, primary: t`All ${FLEET_MAX} industries: ${formatCurrency(row.wholeValue)}.`, secondary: t`Every portfolio this size ends in the same place.` };
      }
      const lead = n === 1 ? t`One industry` : t`${n} industries`;
      return { kind, primary: `${lead}: ${rangeSentence(sp)}.`, secondary: `${behindSentence(sp)}.` };
    }
  }
}

/** The note for the month on the clock (its live line, if any, filled in for that month). */
export function noteAt(month: number, n: number, draw: number): Note {
  return noteFor(noteKindOf(month, n, draw), n, draw, month);
}
