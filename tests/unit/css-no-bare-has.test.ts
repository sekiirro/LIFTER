import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * A selector that begins with a bare `:has(` asks its question of every element, so the browser restyles the whole page
 * whenever anything is added: about 230 ms instead of 60 on the list of 10,000 clients. Name the element in front of it.
 */
function bareHas(css: string): string[] {
  const found: string[] = [];
  let selector = '';
  let depth = 0;
  const check = () => {
    if (/^\s*:has\(/.test(selector)) found.push(selector.trim());
    selector = '';
  };
  for (const c of css.replace(/\/\*[\s\S]*?\*\//g, '')) {
    if (c === '(') depth++;
    if (c === ')') depth--;
    /* A comma inside `:is(.a, :has(.b))` parts nothing: something is named in front of it. */
    if (!depth && '{};,'.includes(c)) check();
    else selector += c;
  }
  return found;
}

/** Repaired by B-list in the same round (W04-18); take the line out then. */
const WAITING = ['components/shell/page-content.css'];

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return files(path);
    return entry.name.endsWith('.css') ? [path] : [];
  });

describe('no style asks :has() of every element', () => {
  it('knows one when it sees it', () => {
    expect(bareHas(':has(> .a) > .b { color: red }')).toHaveLength(1);
    expect(bareHas('.c, :has(.a) { color: red }')).toHaveLength(1);
    expect(bareHas('@media (min-width: 1px) { :has(.a) {} }')).toHaveLength(1);
    expect(bareHas('.c:has(.a) {} /* :has(.a) {} */')).toEqual([]);
    expect(bareHas('.c:not(:hover, :has(.a)), .d > e {}')).toEqual([]);
  });
  it('in none of our files', () => {
    const all = ['app', 'components'].flatMap(files);
    expect(all.length).toBeGreaterThan(20);
    expect(
      all.filter(
        (path) =>
          !WAITING.includes(path) &&
          bareHas(readFileSync(join(process.cwd(), path), 'utf8')).length,
      ),
    ).toEqual([]);
  });
});
