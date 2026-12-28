import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * The studio's styles are global, and a style sheet stays loaded when a person moves to another page. A name shared with
 * any other page would restyle one of them, so every name here begins with the studio's own prefix and nobody else uses it.
 */
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)],
  );
const root = process.cwd();
const css = ['app', 'components']
  .flatMap((d) => files(join(root, d)))
  .filter((f) => f.endsWith('.css') && !f.endsWith('.module.css'));
const studio = join(root, 'components', 'forms-studio');
const bare = (f: string) =>
  readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const classes = (f: string) =>
  [...bare(f).matchAll(/([^{};]+)\{/g)]
    .filter(([, s]) => !/^\s*@/.test(s!))
    .flatMap(([, s]) =>
      [...s!.matchAll(/\.([a-zA-Z_][\w-]*)/g)].map((m) => m[1]!),
    );
const keyframes = (f: string) =>
  [...bare(f).matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]!);

describe('Forms Studio style names', () => {
  const mine = css.filter((f) => f.startsWith(studio));
  const others = css.filter((f) => !f.startsWith(studio));
  it('all begin with fr-', () => {
    expect(mine.length).toBeGreaterThan(3);
    const loose = mine
      .flatMap((f) => [...classes(f), ...keyframes(f)])
      .filter((n) => !n.startsWith('fr-'));
    expect([...new Set(loose)]).toEqual([]);
  });
  it('are used by no other page', () => {
    const taken = others.flatMap((f) =>
      [...classes(f), ...keyframes(f)]
        .filter((n) => n.startsWith('fr-'))
        .map((n) => `${relative(root, f)}: ${n}`),
    );
    expect(taken).toEqual([]);
  });
  it('registers no global property', () => {
    for (const f of mine) expect(bare(f)).not.toMatch(/@property/);
  });
});
