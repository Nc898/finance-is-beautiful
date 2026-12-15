/** The About page: Nick's note, with soft watercolor washes in the margins beside it (decor.ts). */
import '../i18n/page';
import '@fontsource/libre-caslon-display';
import '@fontsource/libre-caslon-text/400.css';
import '@fontsource/libre-caslon-text/400-italic.css';
import '@fontsource-variable/figtree';
import '../styles/about.css';

import { LANG, LOCALE } from '../i18n';
import { paintMarginDecor } from './decor';

// the date with its month in words: 11/9 is the 11th of September to many readers of other languages
const date = document.querySelector<HTMLTimeElement>('.about-date time');
if (date && LANG !== 'en') date.textContent = new Date(`${date.dateTime}T12:00`).toLocaleDateString(LOCALE, { dateStyle: 'long' });

paintMarginDecor(document.getElementById('about-decor') as HTMLCanvasElement, document.querySelector('.about') as HTMLElement);
