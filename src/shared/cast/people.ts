/**
 * The cast: the people every demo's figures are drawn from (docs/CAST_SPEC.md). Data only; head.ts paints them.
 */
export interface Pig {
  base: string;
  light: string;
  shade: string;
}

export interface Skin extends Pig {
  /** the cheeks' flush, the lips, and the fine lines (the nose's edge, the chin) */
  blush: string;
  lip: string;
  line: string;
}

export type HairStyle = 'short' | 'cropped' | 'curls' | 'bob' | 'waves' | 'braids' | 'plait' | 'bun' | 'scarf' | 'turban';
export type Beard = 'short' | 'full' | 'moustache' | null;
export type Background = 'black' | 'eastAsian' | 'southAsian' | 'latino' | 'middleEastern' | 'white';

export interface Person {
  id: string;
  from: Background;
  woman: boolean;
  skin: Skin;
  hair: Pig;
  style: HairStyle;
  beard: Beard;
  /** the nose: how far it stands out and its half-width at the nostrils (rig units) */
  nose: { out: number; w: number };
  /** the lips' weight */
  mouth: number;
}

const skin = (base: string, light: string, shade: string, blush: string, lip: string, line: string): Skin => ({ base, light, shade, blush, lip, line });

const BLACK_HAIR: Pig = { base: '#2B2528', light: '#6E6874', shade: '#0E0A0E' };
const DARK_HAIR: Pig = { base: '#3A2A22', light: '#7E6250', shade: '#150D0A' };

export const CAST: readonly Person[] = [
  { id: 'amara', from: 'black', woman: true, skin: skin('#80503A', '#B98260', '#3C2019', '#A8443A', '#6E2A2A', '#3A1C16'), hair: { base: '#2E221F', light: '#70584E', shade: '#100A09' }, style: 'braids', beard: null, nose: { out: 1.9, w: 1.7 }, mouth: 0.6 },
  { id: 'marcus', from: 'black', woman: false, skin: skin('#68412F', '#A06E52', '#2E1812', '#93402F', '#54231F', '#2A140F'), hair: { base: '#251C1B', light: '#5C4A46', shade: '#0C0707' }, style: 'cropped', beard: 'short', nose: { out: 2.1, w: 1.8 }, mouth: 0.56 },
  { id: 'mei', from: 'eastAsian', woman: true, skin: skin('#EBC59E', '#FFEBD0', '#A0704C', '#E08070', '#A8483E', '#9A6244'), hair: BLACK_HAIR, style: 'bob', beard: null, nose: { out: 1.7, w: 1.3 }, mouth: 0.46 },
  { id: 'kenji', from: 'eastAsian', woman: false, skin: skin('#DCB088', '#FADFBC', '#8C5E3E', '#D27A62', '#8A4434', '#8A5638'), hair: BLACK_HAIR, style: 'short', beard: null, nose: { out: 1.9, w: 1.4 }, mouth: 0.36 },
  { id: 'priya', from: 'southAsian', woman: true, skin: skin('#B57C54', '#E0B084', '#603824', '#C05A46', '#8A3430', '#5E3222'), hair: { base: '#2C2223', light: '#6A5A5C', shade: '#0E0809' }, style: 'plait', beard: null, nose: { out: 2.1, w: 1.35 }, mouth: 0.5 },
  { id: 'harjit', from: 'southAsian', woman: false, skin: skin('#A56E48', '#D4A076', '#54311F', '#B2563E', '#6E3026', '#502C1C'), hair: { base: '#2E2624', light: '#6C5E58', shade: '#0F0A09' }, style: 'turban', beard: 'full', nose: { out: 2.5, w: 1.45 }, mouth: 0.36 },
  { id: 'lucia', from: 'latino', woman: true, skin: skin('#D09A6E', '#F4CEA4', '#7C4A2E', '#D26A54', '#9A3E36', '#78442C'), hair: DARK_HAIR, style: 'waves', beard: null, nose: { out: 1.9, w: 1.35 }, mouth: 0.5 },
  { id: 'mateo', from: 'latino', woman: false, skin: skin('#BE875C', '#E8BA8E', '#6A3F28', '#C4624A', '#7C3A2C', '#643822'), hair: { base: '#2F2420', light: '#6E5A50', shade: '#100A08' }, style: 'curls', beard: 'moustache', nose: { out: 2.3, w: 1.45 }, mouth: 0.36 },
  { id: 'leila', from: 'middleEastern', woman: true, skin: skin('#DDAF88', '#FADDBC', '#885A40', '#D67864', '#9C443C', '#845038'), hair: DARK_HAIR, style: 'scarf', beard: null, nose: { out: 2.2, w: 1.3 }, mouth: 0.46 },
  { id: 'omar', from: 'middleEastern', woman: false, skin: skin('#C8966A', '#F0CA9E', '#72482E', '#CC6C52', '#84402F', '#6C4028'), hair: { base: '#2E2420', light: '#6C5A50', shade: '#100A08' }, style: 'short', beard: 'short', nose: { out: 2.6, w: 1.4 }, mouth: 0.36 },
  { id: 'anna', from: 'white', woman: true, skin: skin('#EDC2A4', '#FFE9D6', '#A26A50', '#E27A6E', '#B04C44', '#9C5E48'), hair: { base: '#8E4E2E', light: '#CF8C5C', shade: '#431F10' }, style: 'bun', beard: null, nose: { out: 2.0, w: 1.3 }, mouth: 0.46 },
  { id: 'tom', from: 'white', woman: false, skin: skin('#E8B892', '#FFE4C8', '#965A3C', '#D66E5C', '#7A3A2C', '#9A5C3E'), hair: { base: '#6A4C34', light: '#A8825E', shade: '#2A1A10' }, style: 'short', beard: null, nose: { out: 2.4, w: 1.4 }, mouth: 0.34 },
];

export const person = (id: string): Person => CAST.find((p) => p.id === id)!;
