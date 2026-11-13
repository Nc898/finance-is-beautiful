/** Display helpers for Weather the Storm (rounding happens here and nowhere else). */
import { formatCurrency } from '../../engine/format';

export { formatCurrency };

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const monthName = (monthOfYear: number): string => MONTH_NAMES[monthOfYear] ?? '';
export const monthShort = (monthOfYear: number): string => MONTH_SHORT[monthOfYear] ?? '';

/** A share (0 … 1) as a whole percent: 0.693 → "69%". */
export const formatShare = (share: number): string => `${Math.round(share * 100)}%`;

/** A drawdown (0.55) as "−55%". */
export function formatFall(drawdown: number): string {
  const pct = Math.round(drawdown * 100);
  return pct === 0 ? '0%' : `−${pct}%`;
}

/** A multiple to one decimal: 41.7 → "×41.7". */
export const formatMultiple = (x: number): string => `×${(Math.round(x * 10) / 10).toFixed(1)}`;

/** Dollars for the tightest places (the spread's ends): $1.1M, $417K, $93K. */
export function formatCompact(n: number): string {
  const a = Math.abs(n);
  if (a >= 1_000_000) return `$${(Math.round(a / 100_000) / 10).toFixed(1)}M`;
  if (a >= 1000) return `$${Math.round(a / 1000)}K`;
  return `$${Math.round(a)}`;
}
