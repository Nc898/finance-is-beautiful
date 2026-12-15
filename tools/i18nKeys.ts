/**
 * The phrases a page's code can say: every key of t`…`, plural(…) and phrase('…') in the modules its entry reaches.
 * The unit test (tests/i18n/phrases.test.ts) checks each language's lists against them. Phrases that come from data
 * (industries, groceries) are added there; the page's markup is checked in the browser (tests/e2e/languages.spec.ts).
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { parseSync } from 'vite';

interface AstNode {
  type: string;
  [k: string]: unknown;
}

/** every node under n, n first */
function* walk(n: unknown): Generator<AstNode> {
  if (Array.isArray(n)) for (const x of n) yield* walk(x);
  else if (n && typeof n === 'object') {
    if (typeof (n as AstNode).type === 'string') yield n as AstNode;
    for (const v of Object.values(n)) if (v && typeof v === 'object') yield* walk(v);
  }
}

const text = (n: unknown): string | undefined => {
  const l = n as AstNode | undefined;
  return l?.type === 'Literal' && typeof l.value === 'string' ? l.value : undefined;
};

/** the keys a module uses, and the project's modules it imports */
function readModule(file: string): { keys: string[]; imports: string[] } {
  const { program } = parseSync(file, readFileSync(file, 'utf8'));
  const keys: string[] = [];
  const imports: string[] = [];
  const follow = (n: unknown): void => {
    const from = text(n);
    if (!from?.startsWith('.')) return;
    const at = resolve(dirname(file), from);
    const found = [at, `${at}.ts`, resolve(at, 'index.ts')].find((f) => f.endsWith('.ts') && existsSync(f));
    if (found) imports.push(found);
  };
  // (plural may be imported under another name, where a module has a "plural" of its own)
  let pluralName = 'plural';
  for (const n of walk(program)) {
    if (n.type === 'ImportDeclaration' && text(n.source)?.endsWith('i18n')) {
      for (const s of n.specifiers as { imported?: { name: string }; local: { name: string } }[]) if (s.imported?.name === 'plural') pluralName = s.local.name;
    }
  }
  for (const n of walk(program)) {
    if (n.type === 'ImportDeclaration' || n.type === 'ExportNamedDeclaration' || n.type === 'ExportAllDeclaration') follow(n.source);
    else if (n.type === 'ImportExpression') follow(n.source);
    else if (n.type === 'TaggedTemplateExpression' && (n.tag as { name?: string }).name === 't') {
      const quasis = (n.quasi as { quasis: { value: { cooked: string } }[] }).quasis;
      keys.push(quasis.map((q) => q.value.cooked).reduce((k, s, i) => `${k}{${i - 1}}${s}`));
    } else if (n.type === 'CallExpression') {
      const name = (n.callee as { name?: string }).name;
      const args = n.arguments as unknown[];
      // (two demos load their scene with import.meta.glob('./scene/index.ts'))
      if ((n.callee as { property?: { name?: string } }).property?.name === 'glob') follow(args[0]);
      if (name === 'phrase' && text(args[0])) keys.push(text(args[0])!);
      const one = text(args[1]);
      // (the demos' own "plural(n, unit)" helpers pass their units on to the shared one)
      if ((name === pluralName || name === 'plural') && one) keys.push(`${one}|${text(args[2]) ?? `${one}s`}`);
    }
  }
  return { keys, imports };
}

const modules = new Map<string, ReturnType<typeof readModule>>();

/** the phrases of a page ("time-to-grow"), from its html file's entry on */
export function pageKeys(page: string, root = process.cwd()): Set<string> {
  const html = readFileSync(resolve(root, `${page}.html`), 'utf8');
  const keys = new Set<string>();
  const seen = new Set<string>();
  const queue = [...html.matchAll(/<script type="module" src="\/?([^"]+)"/g)].map((m) => resolve(root, m[1]!));
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    let m = modules.get(file);
    if (!m) modules.set(file, (m = readModule(file)));
    m.keys.forEach((k) => keys.add(k));
    queue.push(...m.imports);
  }
  return keys;
}
