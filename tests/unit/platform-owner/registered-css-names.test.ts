import { globSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * `@property` belongs to the whole document, whichever file it is written in, and stays after its page was left. A page
 * that registers a name somebody else uses for something different breaks them: `--bar` as a colour once squeezed the
 * shell's menu, which uses it as a length.
 */
const read = (f: string) =>
  readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const files = globSync(['app/**/*.{css,tsx}', 'components/**/*.{css,tsx}'])
  .map((f) => f.split('\\').join('/'))
  /* Vendored copies and prototypes never load with the app. */
  .filter((f) => !/\/vendor\/|-lab\/|\/\(dev\)\//.test(f))
  .map((path) => ({ path, home: dirname(path), text: read(path) }));

const registered = files.flatMap(({ home, path, text }) =>
  [...text.matchAll(/@property\s+(--[\w-]+)/g)].map((m) => ({
    name: m[1]!,
    home,
    path,
  })),
);
const strangers = ({ name, home }: { name: string; home: string }) =>
  files
    .filter(
      (f) => f.home !== home && new RegExp(`${name}(?![\\w-])`).test(f.text),
    )
    .map((f) => f.path);

describe('registered CSS names', () => {
  it('finds them', () => {
    expect(registered.map((r) => r.name)).toContain('--ap-bar');
  });
  it('are used by nobody outside the folder that registers them', () => {
    const clashes = registered
      .map((r) => ({ name: r.name, by: r.path, also: strangers(r) }))
      .filter((r) => r.also.length);
    expect(clashes).toEqual([]);
  });
});
