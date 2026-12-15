/**
 * Who works on the two sites today (src/shared/cast/deal.ts): a builder and a bricklayer for each house, and the
 * lender's carters, four to each line, who come round again with their next cart. It takes the whole cast, so everyone
 * on the sites and in the lane is someone different.
 */
import { castFor } from '../../shared/cast/deal';
import type { Person } from '../../shared/cast/people';
import type { LoanId } from '../types';

/** how many carters serve each house: one at the gate and the rest waiting behind */
export const CARTERS = 4;

const CREW = castFor([
  'builder-a', 'builder-b', 'bricklayer-a', 'bricklayer-b',
  'carter-a-0', 'carter-b-0', 'carter-a-1', 'carter-b-1', 'carter-a-2', 'carter-b-2', 'carter-a-3', 'carter-b-3',
] as const);

export const builderOf = (id: LoanId): Person => CREW[`builder-${id}`];
export const bricklayerOf = (id: LoanId): Person => CREW[`bricklayer-${id}`];
/** who brings a house's nth cart (counted from the first, so a scrub finds the same person at it) */
export const carterOf = (id: LoanId, cart: number): Person => CREW[`carter-${id}-${(cart % CARTERS) as 0 | 1 | 2 | 3}`];
