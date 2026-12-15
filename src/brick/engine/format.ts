/** Display helpers for Brick by Brick (rounding happens here and nowhere else). */
import { plural as word, t } from '../../i18n';
import { formatCurrency } from '../../engine/format';
import type { BrickInputs, LoanId } from '../types';

export { formatCurrency };

const MINUS = '−';

/** Whole months shown on the clock: floor, with float noise forgiven. */
export function wholeMonths(months: number): number {
  return Math.max(0, Math.floor(months + 1e-9));
}

const plural = (n: number, unit: string): string => `${n} ${word(n, unit)}`;

/** "15 years", "2 years, 10 months", "1 year", "5 months", "0 months". */
export function formatDuration(months: number): string {
  const total = Math.max(0, Math.round(months));
  const y = Math.floor(total / 12);
  const m = total % 12;
  if (y === 0) return plural(m, 'month');
  if (m === 0) return plural(y, 'year');
  return t`${plural(y, 'year')}, ${plural(m, 'month')}`;
}

/** "Year 5, month 3" for a (possibly fractional) month count; the month counter is whole. */
export function yearMonthLabel(months: number): string {
  const total = wholeMonths(months);
  return t`Year ${Math.floor(total / 12)}, month ${total % 12}`;
}

/** "Year 5" alone, for captions. */
export function yearLabel(months: number): string {
  return t`Year ${Math.floor(wholeMonths(months) / 12)}`;
}

/** Dollars and cents: "$1,896.20". */
export function formatCents(n: number): string {
  const body = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${n < 0 && Math.abs(n) >= 0.005 ? MINUS : ''}$${body}`;
}

/** An interest rate with as many decimals as it has (up to three): 0.065 → "6.5%", 0.0575 → "5.75%", 0 → "0%". */
export function formatRate(decimal: number): string {
  const pct = Math.round(decimal * 1e5) / 1e3;
  if (pct === 0) return '0%';
  return `${pct.toLocaleString('en-US', { maximumFractionDigits: 3 })}%`;
}

/** A whole percentage: 0.274 → "27%". */
export function formatShare(fraction: number): string {
  return `${Math.round(fraction * 100)}%`;
}

/** The letter of a loan: "A" or "B". */
export const loanLetter = (id: LoanId): string => id.toUpperCase();

/** Loans are told apart by their terms, or by their rates when the terms are equal. */
function namedByTerm({ loans: { a, b } }: BrickInputs): boolean {
  return a.years !== b.years || Math.abs(a.apr - b.apr) < 1e-12;
}

/**
 * What a loan is called: by its term ("30-year"), or by its rate ("6.5%") when both terms are equal. Identical loans
 * share one name (the letters tell them apart).
 */
export function loanName(id: LoanId, inputs: BrickInputs): string {
  const loan = inputs.loans[id];
  if (namedByTerm(inputs)) return t`${loan.years}-year`;
  return formatRate(loan.apr);
}

/** "30-year loan" or "6.5% loan". */
export function loanTitle(id: LoanId, inputs: BrickInputs): string {
  const { years, apr } = inputs.loans[id];
  return namedByTerm(inputs) ? t`${years}-year loan` : t`${formatRate(apr)} loan`;
}

/** "the 30-year loan" or "the 6.5% loan" (whole phrases: other languages put the article and the name together their own way) */
export function theLoan(id: LoanId, inputs: BrickInputs): string {
  const { years, apr } = inputs.loans[id];
  return namedByTerm(inputs) ? t`the ${years}-year loan` : t`the ${formatRate(apr)} loan`;
}

/** "the 15-year house" or "the 6.5% house" */
export function theHouse(id: LoanId, inputs: BrickInputs): string {
  const { years, apr } = inputs.loans[id];
  return namedByTerm(inputs) ? t`the ${years}-year house` : t`the ${formatRate(apr)} house`;
}

/** "30 years at 6.5%". */
export function termsPhrase(id: LoanId, inputs: BrickInputs): string {
  const { years, apr } = inputs.loans[id];
  return t`${plural(years, 'year')} at ${formatRate(apr)}`;
}
