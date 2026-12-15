/**
 * The collection as data: each demonstration's topic, the personal finance concept it teaches, a one-sentence
 * explanation of that concept, and the words someone might search for to find it. Pure data (no painting), so
 * the landing page, a future search field and the tests can all read it. The previews are attached in demos.ts.
 *
 * Adding a demonstration: one entry here (and its painter in demos.ts). A new topic: one entry in TOPICS.
 */

import { t } from '../i18n';

export type TopicId = 'investing' | 'debt' | 'inflation';

export interface Topic {
  id: TopicId;
  /** the heading the topic's demonstrations are grouped under on the landing page */
  heading: string;
}

/** in the order they appear on the landing page */
export const TOPICS: Topic[] = [
  { id: 'investing', heading: t`Investing` },
  { id: 'debt', heading: t`Loans and debt` },
  { id: 'inflation', heading: t`Prices and inflation` },
];

export interface CatalogEntry {
  slug: string;
  title: string;
  href: string;
  topic: TopicId;
  /** the personal finance concept the demonstration teaches, in a few words */
  concept: string;
  /** one sentence explaining that concept, as the demonstration shows it */
  summary: string;
  /** words someone might search for (lower case; the title, concept, summary and topic are searched too) */
  tags: string[];
  /** The entry's accent and ornament on the landing page: the grove's emerald, the river's teal and waves, the
   *  vine's autumn rust, tendrils and falling leaves, the snow's winter blue, snowflakes and birds on the rule,
   *  the bricks' deep red, a course of bricks for the rule and a blossom wash, or the orchard's harvest ochre, a
   *  twig hung with golden and red apples for the rule and a late-summer wash, or the grocery's chalkboard slate,
   *  a length of twine hung with brown-paper price tags for the rule and a lamplit, rainy wash, or the harbor's
   *  deep sea blue, a rope hung with cork floats for the rule and a sea-grey wash. */
  theme: 'grove' | 'river' | 'vine' | 'snow' | 'brick' | 'orchard' | 'grocer' | 'harbor';
}

/** in the order they appear within their topic */
export const CATALOG: CatalogEntry[] = [
  {
    slug: 'time-to-grow',
    title: t`Time to Grow`,
    href: './time-to-grow.html',
    topic: 'investing',
    concept: t`Compound growth`,
    summary: t`Money invested earlier has more years to earn on its own earnings.`,
    tags: ['compound interest', 'saving', 'retirement', 'starting early', 'returns'],
    theme: 'grove',
  },
  {
    slug: 'low-hanging-fruit',
    title: t`Low-Hanging Fruit`,
    href: './low-hanging-fruit.html',
    topic: 'investing',
    concept: t`Employer match`,
    summary: t`Saving enough to get the full match is free money, and a year you miss can’t be made up.`,
    tags: ['401(k)', '401k', 'retirement', 'workplace plan', 'saving', 'free money'],
    theme: 'orchard',
  },
  {
    slug: 'weather-the-storm',
    title: t`Weather the Storm`,
    href: './weather-the-storm.html',
    topic: 'investing',
    concept: t`Diversification`,
    summary: t`Owning many industries narrows the range of outcomes, and most single industries end up behind the market.`,
    tags: ['diversification', 'risk', 'spreading risk', 'portfolio', 'index funds', 'stocks', 'industries', 'sectors', 'history'],
    theme: 'harbor',
  },
  {
    slug: 'brick-by-brick',
    title: t`Brick by Brick`,
    href: './brick-by-brick.html',
    topic: 'debt',
    concept: t`Loan term`,
    summary: t`A 15-year mortgage costs more each month, but far less in interest overall.`,
    tags: ['loans', 'loan repayment', 'mortgage', 'home loan', 'house', 'interest', '15-year', '30-year'],
    theme: 'brick',
  },
  {
    slug: 'nip-it-in-the-bud',
    title: t`Nip It in the Bud`,
    href: './nip-it-in-the-bud.html',
    topic: 'debt',
    concept: t`Credit card interest`,
    summary: t`Paying only the minimum keeps you in debt for years and costs far more in interest.`,
    tags: ['loans', 'loan repayment', 'credit card', 'minimum payment', 'apr', 'interest'],
    theme: 'vine',
  },
  {
    slug: 'on-a-roll',
    title: t`On a Roll`,
    href: './on-a-roll.html',
    topic: 'debt',
    concept: t`Debt payoff order`,
    summary: t`Paying the smallest debt first brings quicker wins; the highest rate first costs less.`,
    tags: ['loans', 'loan repayment', 'snowball', 'avalanche', 'debt payoff', 'credit card', 'car loan', 'interest'],
    theme: 'snow',
  },
  {
    slug: 'against-the-current',
    title: t`Against the Current`,
    href: './against-the-current.html',
    topic: 'inflation',
    concept: t`Inflation`,
    summary: t`As prices rise, the same dollars buy a little less each year.`,
    tags: ['prices', 'purchasing power', 'cost of living', 'saving', 'cash'],
    theme: 'river',
  },
  {
    slug: 'bread-and-butter',
    title: t`Bread and Butter`,
    href: './bread-and-butter.html',
    topic: 'inflation',
    concept: t`Prices vs pay`,
    summary: t`Prices rise most years, but what counts is how many minutes of work your groceries cost.`,
    tags: ['groceries', 'food prices', 'wages', 'pay', 'cost of living', 'purchasing power', 'real wages', 'eggs', 'history'],
    theme: 'grocer',
  },
];

const topicHeading = (id: TopicId): string => TOPICS.find((t) => t.id === id)?.heading ?? '';

/**
 * Demonstrations matching a search (not on the page yet; for the search field the collection will get once it
 * has around ten demonstrations). Every word of the query must appear somewhere in the entry's title, concept,
 * summary, topic or search words. An empty query matches everything.
 */
export function searchCatalog<T extends CatalogEntry>(query: string, entries: readonly T[]): T[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...entries];
  return entries.filter((e) => {
    const text = [e.title, e.concept, e.summary, topicHeading(e.topic), ...e.tags].join(' ').toLowerCase();
    return words.every((w) => text.includes(w));
  });
}
