import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * Below 16 px an iPhone zooms the page when a text field is touched. Every rule of these pages that gives a field a size is
 * read here: a number, or a token of the same folder at its smallest.
 */
const FOLDERS = [
  'forms-studio',
  'food-library',
  'exercise-library',
  'workout-lab',
  'plans/nutrition',
  'workout-templates',
  'plan-discovery',
  // The client's own form.
  'forms',
  'cp/questionnaire',
  'clients-table',
  'wo/coaches',
  'po/links',
  'po/priorities',
];
/** Fields that carry a class of their own, so their rule does not say "input". */
const BY_CLASS =
  /\.(gm-(input|figure|find-field)[\w-]*|xlb-(input|make-name|make-ar)|ec-(num-in|start-in|day-note|plan-note|note-in|side-find|bar-type|ex-note)|nx-(num|note|pastebox|meal-name)|nl-(input|select)|zchField|tagInput|growField|(num|height|rctDirect)Input)$/;

const sheets = (folder: string) =>
  readdirSync(join('components', folder), { recursive: true })
    .map(String)
    .filter((name) => name.endsWith('.css'))
    .map((name) =>
      readFileSync(join('components', folder, name), 'utf8').replace(
        /\/\*[\s\S]*?\*\//g,
        '',
      ),
    );
const px = (text: string) => {
  const found = /(\d+(?:\.\d+)?)px/.exec(text);
  return found ? Number(found[1]) : null;
};

describe.each(FOLDERS)('text fields of %s', (folder) => {
  const css = sheets(folder).join('\n');
  const token = (name: string) =>
    Math.min(
      ...[...css.matchAll(new RegExp(`${name}:\\s*([^;]+);`, 'g'))].map(
        ([, value]) => px(value!) ?? Infinity,
      ),
    );
  /** The smallest a declared size can be. `null`: it takes the size of what stands around it. */
  const smallest = (value: string): number | null => {
    const floor = /max\(\s*(\d+)px/.exec(value);
    if (floor) return Number(floor[1]);
    const name = /var\((--[\w-]+)\)/.exec(value);
    if (/^\s*var\(/.test(value) && name) {
      const known = token(name[1]!);
      // A token from somewhere else says nothing here, so the rule has to say 16 px itself.
      return Number.isFinite(known) ? known : null;
    }
    const rem = /^\s*([\d.]+)rem/.exec(value);
    return rem ? Number(rem[1]) * 16 : px(value);
  };

  it('are never under 16 px', () => {
    // A rule shared with buttons may come first: the last word on the same field counts.
    const last = new Map<string, string>();
    for (const [, head, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const size = [
        ...body!.matchAll(/(?:^|[;\s])font(?:-size)?:\s*([^;]+)/g),
      ].at(-1)?.[1];
      if (!size) continue;
      for (const one of head!.split(/,(?![^(]*\))/)) {
        const field = one
          .replace(/\s+/g, ' ')
          .trim()
          .replace(':not(:lang(ar))', '')
          .replace(
            /:(?:is|where)\([^()]*\b(?:input|textarea)\b[^()]*\)$/,
            'input',
          );
        if (/::/.test(field)) continue;
        if (/\b(input|textarea|select)$/.test(field) || BY_CLASS.test(field))
          last.set(field, size.trim());
      }
    }
    expect(last.size).toBeGreaterThan(0);
    const small = [...last].filter(
      ([, size]) => !((smallest(size) ?? 0) >= 16),
    );
    expect(small).toEqual([]);
  });
});
