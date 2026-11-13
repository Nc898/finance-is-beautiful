/**
 * Weather the Storm: fetch the real industry returns and the price index, and write src/storm/engine/data.ts. Run it
 * again to bring the demo up to date: `node scripts/fetch-storm-data.mjs`.
 *
 * Returns: Kenneth R. French Data Library (Tuck School of Business, Dartmouth), "49 Industry Portfolios", average
 * value-weighted returns, monthly, in percent with two decimals (built from CRSP). Each industry is a portfolio of
 * every US-listed company in it, weighted by size, re-formed each June. All 49 have data from July 1969, which is
 * where the demo starts. Stored as whole basis points (the library's own precision: 2.36% = 236).
 *
 * Prices: Consumer Price Index for All Urban Consumers, all items, not seasonally adjusted (CPIAUCNS, from FRED), to
 * state every amount in today's dollars. A month the BLS did not publish is filled by a straight line between its
 * neighbours and listed in CPI_FILLED.
 */
import { writeFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';

const ZIP_URL = 'https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/ftp/49_Industry_Portfolios_CSV.zip';
const CPI_URL = 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=CPIAUCNS';
const START = '196907';

/** The library's short codes and its own descriptions (Siccodes49), with the plain name the page uses. */
const INDUSTRIES = [
  ['Agric', 'Agriculture', 'Farming'],
  ['Food', 'Food Products', 'Food'],
  ['Soda', 'Candy & Soda', 'Candy and soda'],
  ['Beer', 'Beer & Liquor', 'Beer and liquor'],
  ['Smoke', 'Tobacco Products', 'Tobacco'],
  ['Toys', 'Recreation', 'Toys and recreation'],
  ['Fun', 'Entertainment', 'Entertainment'],
  ['Books', 'Printing and Publishing', 'Publishing'],
  ['Hshld', 'Consumer Goods', 'Household goods'],
  ['Clths', 'Apparel', 'Clothing'],
  ['Hlth', 'Healthcare', 'Health care'],
  ['MedEq', 'Medical Equipment', 'Medical equipment'],
  ['Drugs', 'Pharmaceutical Products', 'Medicines'],
  ['Chems', 'Chemicals', 'Chemicals'],
  ['Rubbr', 'Rubber and Plastic Products', 'Rubber and plastics'],
  ['Txtls', 'Textiles', 'Textiles'],
  ['BldMt', 'Construction Materials', 'Building materials'],
  ['Cnstr', 'Construction', 'Construction'],
  ['Steel', 'Steel Works Etc', 'Steel'],
  ['FabPr', 'Fabricated Products', 'Metal products'],
  ['Mach', 'Machinery', 'Machinery'],
  ['ElcEq', 'Electrical Equipment', 'Electrical equipment'],
  ['Autos', 'Automobiles and Trucks', 'Cars and trucks'],
  ['Aero', 'Aircraft', 'Aircraft'],
  ['Ships', 'Shipbuilding, Railroad Equipment', 'Ships and railcars'],
  ['Guns', 'Defense', 'Defense'],
  ['Gold', 'Precious Metals', 'Gold and silver'],
  ['Mines', 'Non-Metallic and Industrial Metal Mining', 'Mining'],
  ['Coal', 'Coal', 'Coal'],
  ['Oil', 'Petroleum and Natural Gas', 'Oil and gas'],
  ['Util', 'Utilities', 'Utilities'],
  ['Telcm', 'Communication', 'Telephone and media'],
  ['PerSv', 'Personal Services', 'Personal services'],
  ['BusSv', 'Business Services', 'Business services'],
  ['Hardw', 'Computers', 'Computers'],
  ['Softw', 'Computer Software', 'Software'],
  ['Chips', 'Electronic Equipment', 'Chips and electronics'],
  ['LabEq', 'Measuring and Control Equipment', 'Instruments'],
  ['Paper', 'Business Supplies', 'Paper and supplies'],
  ['Boxes', 'Shipping Containers', 'Packaging'],
  ['Trans', 'Transportation', 'Transport'],
  ['Whlsl', 'Wholesale', 'Wholesale'],
  ['Rtail', 'Retail', 'Shops'],
  ['Meals', 'Restaurants, Hotels, Motels', 'Restaurants and hotels'],
  ['Banks', 'Banking', 'Banks'],
  ['Insur', 'Insurance', 'Insurance'],
  ['RlEst', 'Real Estate', 'Real estate'],
  ['Fin', 'Trading', 'Finance and trading'],
  ['Other', 'Almost Nothing', 'Everything else'],
];

/** The one CSV inside the library's zip (read through the zip's central directory; deflate only). */
function unzipFirst(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('zip: no end of central directory');
  const cd = buf.readUInt32LE(eocd + 16);
  if (buf.readUInt32LE(cd) !== 0x02014b50) throw new Error('zip: bad central directory');
  const method = buf.readUInt16LE(cd + 10);
  const size = buf.readUInt32LE(cd + 20);
  const local = buf.readUInt32LE(cd + 42);
  const data = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
  const raw = buf.subarray(data, data + size);
  if (method === 0) return raw;
  if (method === 8) return inflateRawSync(raw);
  throw new Error(`zip: compression method ${method}`);
}

const zipRes = await fetch(ZIP_URL);
if (!zipRes.ok) throw new Error(`industries: HTTP ${zipRes.status}`);
const csv = unzipFirst(Buffer.from(await zipRes.arrayBuffer())).toString('latin1').split(/\r?\n/);
const built = csv.find((l) => /created using the \d{6} CRSP database/.test(l))?.match(/(\d{6})/)?.[1] ?? '';
const top = csv.findIndex((l) => l.includes('Average Value Weighted Returns -- Monthly'));
if (top < 0) throw new Error('industries: no value-weighted monthly table');
const header = csv[top + 1].split(',').slice(1).map((s) => s.trim());
const codes = INDUSTRIES.map(([c]) => c);
if (header.join() !== codes.join()) throw new Error(`industries: columns changed: ${header.join()}`);

const months = [];
const bps = codes.map(() => []);
for (const line of csv.slice(top + 2)) {
  const t = line.trim();
  if (!/^\d{6}/.test(t)) break;
  const [ym, ...vals] = t.split(',');
  if (ym < START) continue;
  months.push(ym);
  vals.forEach((v, j) => {
    const x = Number(v);
    if (!(x > -99)) throw new Error(`industries: ${codes[j]} missing in ${ym}`);
    bps[j].push(Math.round(x * 100));
  });
}
const last = months[months.length - 1];

// the price index from the month before the start (a month's return runs over that month) to the last month
const cpiRes = await fetch(CPI_URL);
if (!cpiRes.ok) throw new Error(`CPI: HTTP ${cpiRes.status}`);
const cpiRows = (await cpiRes.text())
  .trim()
  .split(/\r?\n/)
  .slice(1)
  .map((r) => {
    const [d, v] = r.split(',');
    return { ym: d.slice(0, 4) + d.slice(5, 7), v: v === '' || v === '.' ? null : Number(v) };
  });
const from = cpiRows.findIndex((r) => r.ym === '196906');
const to = cpiRows.findIndex((r) => r.ym === last);
if (from < 0 || to < 0) throw new Error(`CPI: does not cover 196906 to ${last}`);
const cpi = cpiRows.slice(from, to + 1);
const filled = [];
cpi.forEach((r, i) => {
  if (r.v !== null) return;
  const a = cpi.slice(0, i).reverse().find((x) => x.v !== null);
  const b = cpi.slice(i + 1).find((x) => x.v !== null);
  if (!a || !b) throw new Error(`CPI: cannot fill ${r.ym}`);
  const ia = cpi.indexOf(a);
  const ib = cpi.indexOf(b);
  r.v = Math.round((a.v + ((b.v - a.v) * (i - ia)) / (ib - ia)) * 1000) / 1000;
  filled.push(r.ym);
});

const today = new Date().toISOString().slice(0, 10);
const out = `/**
 * GENERATED by scripts/fetch-storm-data.mjs on ${today}. Do not edit by hand: run the script again.
 *
 * Industry returns: Kenneth R. French Data Library, "49 Industry Portfolios", average value-weighted returns, monthly
 * (built from the ${built.slice(0, 4)}-${built.slice(4)} CRSP database). ${ZIP_URL}
 * Prices: CPIAUCNS (Consumer Price Index for All Urban Consumers, all items, not seasonally adjusted), BLS via FRED.
 */

/** The first month (July 1969: every industry has data from here) and how many months follow. */
export const DATA_START = { year: 1969, month: 7 } as const;
export const DATA_MONTHS = ${months.length};
/** the last month, "YYYY-MM" */
export const DATA_LAST = '${last.slice(0, 4)}-${last.slice(4)}';
export const DATA_FETCHED = '${today}';
export const SOURCES = {
  industries: '${ZIP_URL}',
  crsp: '${built}',
  cpi: 'CPIAUCNS',
} as const;

export interface IndustryInfo {
  /** the library's short code ("Smoke") */
  code: string;
  /** the library's own description ("Tobacco Products") */
  description: string;
  /** the plain name the page uses ("Tobacco") */
  name: string;
}

/** The 49 industries, in the library's order. */
export const INDUSTRIES: readonly IndustryInfo[] = ${JSON.stringify(INDUSTRIES.map(([code, description, name]) => ({ code, description, name })), null, 2)};

/** Each industry's return for each month (index 0 = July 1969), in whole basis points (2.36% = 236). */
export const RETURNS_BP: readonly (readonly number[])[] = [
${bps.map((r) => `  [${r.join(',')}],`).join('\n')}
];

/** The price index for the month before the start (June 1969, index 0) through the last month (index DATA_MONTHS). */
export const CPI: readonly number[] = [${cpi.map((r) => r.v).join(',')}];
/** Months of CPI the BLS did not publish, filled by a straight line between neighbours ("YYYY-MM"). */
export const CPI_FILLED: readonly string[] = ${JSON.stringify(filled.map((m) => `${m.slice(0, 4)}-${m.slice(4)}`))};
`;
writeFileSync('src/storm/engine/data.ts', out);
console.log(`wrote src/storm/engine/data.ts: ${months.length} months (${months[0]} to ${last}), ${codes.length} industries, CPI filled: ${filled.join(', ') || 'none'}`);
