// A hash of the site's source (every file under src, by its path and its bytes), for Weather the Storm's return-visit
// copies of its paintings (src/storm/scene/artCache.ts): a copy made by other code is never restored. All of src, not
// only the storm's: a change anywhere costs one fresh paint, a stale painting would cost more. (vite.config.ts)
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export function sourceHash() {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const h = createHash('sha256');
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else {
        h.update(relative(root, p).split('\\').join('/'));
        // (line endings left out, so a checkout on another system makes the same hash)
        h.update(readFileSync(p, 'latin1').replace(/\r\n/g, '\n'));
      }
    }
  };
  walk(join(root, 'src'));
  return h.digest('hex').slice(0, 16);
}
