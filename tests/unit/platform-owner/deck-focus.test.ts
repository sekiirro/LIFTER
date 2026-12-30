import { readFileSync } from 'node:fs';
import postcss, { type Rule } from 'postcss';
import { expect, it } from 'vitest';

const rules: { file: string; rule: Rule }[] = [];
for (const file of ['base', 'deck', 'oneLevel', 'bell'])
  postcss
    .parse(readFileSync(`components/po/deck/${file}.css`, 'utf8'))
    .walkRules((rule) => void rules.push({ file, rule }));
const says = (rule: Rule, prop: string) => {
  let value: string | undefined;
  rule.each((n) => {
    if (n.type === 'decl' && n.prop === prop) value = n.value;
  });
  return value;
};
const last = (selector: string) => selector.split(/[\s>+~]+/).at(-1)!;

it('a control cut off at its own edge says where its focus ring goes', () => {
  const cut = new Set<string>();
  for (const { rule } of rules)
    if (/^inset\(0/.test(says(rule, 'clip-path') ?? ''))
      for (const name of rule.selector.match(/\.dk-[\w-]+/g) ?? [])
        if (name !== '.dk-side') cut.add(name);
  expect([...cut].sort()).toEqual([
    '.dk-nav-row',
    '.dk-side-back',
    '.dk-side-logo',
  ]);
  for (const name of cut) {
    const own = rules.filter(
      ({ rule }) =>
        rule.selectors.some((s) => last(s).startsWith(name)) &&
        says(rule, '--ring-at'),
    );
    expect(own.length, name).toBeGreaterThan(0);
    for (const { rule } of own)
      expect(parseFloat(says(rule, '--ring-at')!), name).toBeLessThanOrEqual(
        -2,
      );
  }
});

it('no focus rule is written that the general one overrules', () => {
  /* The general rule counts one class, one state and one element. */
  for (const { file, rule } of rules)
    for (const selector of rule.selectors) {
      if (!/:focus-visible$/.test(selector)) continue;
      if (!says(rule, 'outline-offset') && !says(rule, 'outline-color'))
        continue;
      const weight = (selector.match(/[.[]|:(?!:|is|not|where|has)/g) ?? [])
        .length;
      const element = /(^|[\s(])(button|a|input)\b/.test(selector);
      expect(
        weight > 2 || (weight === 2 && element),
        `${file}.css ${selector}`,
      ).toBe(true);
    }
});
