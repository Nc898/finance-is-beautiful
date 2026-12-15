/**
 * The site's languages, built into each page (src/i18n, docs/LANGUAGES.md): the script that settles the language at the
 * head, the language card after <body>, and one phrase file per language and page (common.json and the page's own,
 * merged), hashed so the host can cache it for a year. The dev server makes the same files as they are asked for, and
 * reloads the page when a phrase changes.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import type { Plugin } from 'vite';
import { CARD_HTML, LOADER_SCRIPT, headScript } from '../src/i18n/cardHtml';
import { LANGUAGES } from '../src/i18n/languages';

let ROOT = resolve('src/i18n');
const read = (lang: string, name: string): Record<string, unknown> => {
  const f = resolve(ROOT, lang, `${name}.json`);
  return existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as Record<string, unknown>) : {};
};
const script = (lang: string, page: string): string =>
  `window.__fibI18n.dict=${JSON.stringify({ ...read(lang, 'common'), ...read(lang, page) }).replace(/</g, '\\u003c')};`;

export function i18n(): Plugin {
  let dev = false;
  const files = new Map<string, string>();
  return {
    name: 'fib-i18n',
    config(_c, env) {
      dev = env.command === 'serve';
    },
    configResolved(c) {
      ROOT = resolve(c.root, 'src/i18n');
    },
    configureServer(server) {
      server.watcher.add(ROOT);
      server.watcher.on('change', (f) => {
        if (f.endsWith('.json') && resolve(f).startsWith(ROOT)) server.ws.send({ type: 'full-reload' });
      });
      server.middlewares.use((req, res, next) => {
        const m = /^\/bundle\/i18n-([a-z-]+)\.([a-z0-9-]+)\.dev\.js/.exec((req as { url?: string }).url ?? '');
        if (!m) return next();
        res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(script(m[1]!, m[2]!));
      });
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        const page = basename(ctx.filename, '.html');
        const sources: Record<string, string> = {};
        for (const { code } of LANGUAGES) {
          if (code === 'en') continue;
          if (dev) sources[code] = `/bundle/i18n-${code}.${page}.dev.js`;
          else {
            const body = script(code, page);
            const name = `bundle/i18n-${code}.${page}-${createHash('sha256').update(body).digest('hex').slice(0, 10)}.js`;
            files.set(name, body);
            sources[code] = `/${name}`;
          }
        }
        return html
          .replace(/(<meta charset="[^"]*"\s*\/?>)/, (m) => `${m}\n${headScript(sources, dev)}`)
          .replace(/(<!--\s*loader:.*?-->)/, (m) => `${m}\n${LOADER_SCRIPT}`)
          .replace(/<body[^>]*>/, (m) => `${m}\n${CARD_HTML}`);
      },
    },
    generateBundle() {
      for (const [fileName, source] of files) this.emitFile({ type: 'asset', fileName, source });
    },
  };
}
