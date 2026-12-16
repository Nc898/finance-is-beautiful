/** Pure text helpers shared by the UI, the loop and tests. No DOM access. */
import { fullDate, phrase, t } from '../../i18n';
import {
  DATA_MONTHS,
  ITEMS,
  ITEM_KEYS,
  WORK_HOURS,
  BOARD_MONTHS,
  basketIsEmpty,
  estimatedMonths,
  payPending,
  formatCents,
  formatMinutes,
  formatMinutesTenth,
  formatPay,
  minutesPhrase,
  monthOfYear,
  monthRow,
  monthRuns,
  monthShortLabel,
  rowEstimates,
  statementMonth,
  yearOf,
} from '../engine';
import type { BasketInputs, BoardContent, MonthRow, SeriesKey } from '../engine';

/**
 * What the price board should say for a month: the year, each item's price per unit ("$0.51"), the basket's total.
 * A price the BLS did not publish that month (filled by interpolation) shows a "~" ("~$3.47", about), and so does the
 * total while any price is: the board never shows an estimate as if it were published.
 */
export function boardFor(row: MonthRow): BoardContent {
  const price = (f: MonthRow['prices'][keyof MonthRow['prices']]) => (f.estimated ? '~' : '') + formatCents(f.value);
  const anyEstimated = Object.values(row.prices).some((f) => f.estimated);
  return {
    month: BOARD_MONTHS[monthOfYear(row.month)]!,
    year: String(row.year),
    prices: {
      bread: price(row.prices.bread),
      eggs: price(row.prices.eggs),
      coffee: price(row.prices.coffee),
      bananas: price(row.prices.bananas),
      chicken: price(row.prices.chicken),
      flour: price(row.prices.flour),
    },
    total: (anyEstimated ? '~' : '') + formatCents(row.basket),
  };
}

export interface LabelText {
  /** the receipt: "This week's basket", the total, and the month ("Jan 1980", or "Oct 2025, estimated") */
  receiptTotal: string;
  receiptDate: string;
  /** the envelope */
  payAmount: string;
  paySub: string;
  /** the headline: "51 minutes of work" (the number is its own span) and what follows it */
  minutes: string;
  minutesUnit: string;
  minutesSub: string;
  /** one sentence for screen readers */
  sentence: string;
}

/** The labels' words for a month's row (statement figures). Filled-in figures are said to be estimated, never shown as published. */
export function labelText(basket: BasketInputs, row: MonthRow): LabelText {
  const est = rowEstimates(basket, row);
  const minutes = basketIsEmpty(basket) ? '0' : formatMinutes(row.minutes);
  const minutesUnit = minutes === '1' ? t`minute of work` : t`minutes of work`;
  const estimated = est.basket || est.pay;
  return {
    receiptTotal: formatCents(row.basket),
    receiptDate: est.basket ? t`${row.shortLabel}, estimated` : row.shortLabel,
    payAmount: formatPay(row.weeklyPay.value),
    paySub: payPending(row.month) ? t`latest published, before tax` : est.pay ? t`estimated: not published` : t`median, full time, before tax`,
    minutes,
    minutesUnit,
    minutesSub: estimated ? t`to buy the basket (estimated)` : t`to buy the basket`,
    sentence: t`${row.label}: the basket costs ${formatCents(row.basket)}, a week's pay is ${formatPay(row.weeklyPay.value)}, so the basket takes ${minutes} ${minutesUnit}${!estimated ? '' : est.basket || !payPending(row.month) ? t` (estimated, not all prices were published)` : t` (estimated, with the latest published pay)`}.`,
  };
}

/** Text alternative for the whole scene at the current month. Updated on discrete changes only. */
export function sceneSummary(basket: BasketInputs, month: number): string {
  const row = monthRow(basket, statementMonth(month));
  const { sentence } = labelText(basket, row);
  return t`A corner grocery on a rainy morning. The price board shows this month's prices, and the grocer rings up the basket at the counter. ${sentence}`;
}

/** Spoken after a scrub: "March 1980. The basket costs ..." */
export function scrubSentence(basket: BasketInputs, month: number): string {
  return labelText(basket, monthRow(basket, statementMonth(month))).sentence;
}

/** The short results sentence announced when the basket changes. */
export function resultsSentence(basket: BasketInputs, month: number): string {
  const row = monthRow(basket, statementMonth(month));
  if (basketIsEmpty(basket)) return t`${row.label}: an empty basket costs nothing.`;
  return t`${row.label}: the basket costs ${formatCents(row.basket)}, ${minutesPhrase(row.minutes)} of work.`;
}

/* ---------------------------------------------------------------- how this is calculated */

/** "$9.16 ÷ ($254 ÷ 40) × 60 = 86.5 minutes" */
export function minutesFormula(row: MonthRow): string {
  return t`${formatCents(row.basket)} ÷ (${formatPay(row.weeklyPay.value)} ÷ ${WORK_HOURS}) × 60 = ${formatMinutesTenth(row.minutes)} minutes`;
}

/** "2 × $0.51 + 1 × $1.47 + ... = $9.16" (only the items in the basket; "$0.00" for an empty one) */
export function basketFormula(basket: BasketInputs, row: MonthRow): string {
  const parts = ITEM_KEYS.filter((k) => basket.qty[k] > 0).map((k) => `${basket.qty[k]} × ${formatCents(row.prices[k].value)}`);
  return parts.length ? `${parts.join(' + ')} = ${formatCents(row.basket)}` : t`Nothing in the basket = ${formatCents(0)}`;
}

/** What the filled-in series are called in the list of months not published. */
export const SERIES_NAMES: Record<SeriesKey, string> = {
  bread: t`${phrase(ITEMS.bread.label)}, price`,
  eggs: t`${phrase(ITEMS.eggs.label)}, price`,
  coffee: t`${phrase(ITEMS.coffee.label)}, price`,
  bananas: t`${phrase(ITEMS.bananas.label)}, price`,
  chicken: t`${phrase(ITEMS.chicken.label)}, price`,
  flour: t`${phrase(ITEMS.flour.label)}, price`,
  pay: t`A week's pay`,
  overall: t`Prices overall, index`,
  groceries: t`All groceries, index`,
  core: t`Core, index`,
};

/** "Sep 2007 to Mar 2010, Jun 2014" */
export function runsText(months: readonly number[]): string {
  return monthRuns(months)
    .map(([a, b]) => (a === b ? monthShortLabel(a) : t`${monthShortLabel(a)} to ${monthShortLabel(b)}`))
    .join(', ');
}

/** The filled-in months for the panel: one line per series (pay that is not out yet has its own line, below). */
export function estimatedLines(): { name: string; months: string }[] {
  return estimatedMonths()
    .map((e) => ({ series: e.series, months: e.series === 'pay' ? e.months.filter((m) => !payPending(m)) : e.months }))
    .filter((e) => e.months.length > 0)
    .map((e) => ({ name: SERIES_NAMES[e.series], months: runsText(e.months) }));
}

/** "A week's pay for Oct 2026 to Nov 2026 is not out yet. ..." (null once it is) */
export function pendingPayLine(): string | null {
  const months = (estimatedMonths().find((e) => e.series === 'pay')?.months ?? []).filter(payPending);
  return months.length ? t`A week's pay for ${runsText(months)} is not out yet. The last published figure stands in until it is.` : null;
}

/** "November 11, 2026" from the data's fetch date ("2026-11-11") */
export function fetchedText(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return fullDate(y, m - 1, d);
}

/* ---------------------------------------------------------------- timeline scale */

export interface ScaleTick {
  month: number;
  major: boolean;
  /** Present on the labelled ticks. */
  label?: string;
}

/** Ticks for the timeline bar: one a year (each January), labelled with the year every five years. */
export function timelineTicks(): ScaleTick[] {
  const out: ScaleTick[] = [];
  for (let m = 0; m < DATA_MONTHS; m += 12) {
    const year = yearOf(m);
    const labelled = year % 5 === 0;
    out.push({ month: m, major: labelled, label: labelled ? String(year) : undefined });
  }
  return out;
}
