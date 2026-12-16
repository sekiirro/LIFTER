import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';

const moduleCss = readFileSync(
  join(
    __dirname,
    '../../app/dev/vendor/_legacy-demos/PublishButton.module.css',
  ),
  'utf8',
);
const buttonCss = readFileSync(
  join(__dirname, '../../components/ui/Button.module.css'),
  'utf8',
);

function rules(css: string) {
  const found: { selector: string; declarations: Map<string, string> }[] = [];
  postcss.parse(css).walkRules((rule) => {
    const declarations = new Map<string, string>();
    rule.walkDecls((decl) => {
      declarations.set(decl.prop, decl.value);
    });
    found.push({ selector: rule.selector, declarations });
  });
  return found;
}

function specificity(selector: string): [number, number, number] {
  // `:not()` contributes the specificity of its argument, not its own pseudo-class.
  const expanded = selector.replace(/:not\(([^()]*)\)/g, '$1');
  const ids = (expanded.match(/#[\w-]+/g) ?? []).length;
  const classes = (
    expanded.match(/\.[\w-]+|\[[^\]]+\]|:(?!:)[\w-]+(?:\([^)]*\))?/g) ?? []
  ).length;
  const withoutNonTypes = expanded.replace(
    /#[\w-]+|\.[\w-]+|\[[^\]]+\]|::?[\w-]+(?:\([^)]*\))?/g,
    ' ',
  );
  const types = (
    withoutNonTypes.match(/(^|[\s>+~])(?:[a-zA-Z][\w-]*|\*)/g) ?? []
  ).filter((part) => part.trim() !== '*').length;
  return [ids, classes, types];
}

function greater(a: [number, number, number], b: [number, number, number]) {
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return (a[i] ?? 0) > (b[i] ?? 0);
  }
  return false;
}

const moduleRules = rules(moduleCss);
const primitiveRules = rules(buttonCss);
const target = (fragment: string, property: string) => {
  const found = moduleRules.find(
    (rule) =>
      rule.selector.includes(fragment) && rule.declarations.has(property),
  );
  if (!found) throw new Error(`Missing ${fragment} rule for ${property}`);
  return found;
};

describe('PublishButton CSS cascade', () => {
  it('holding padding beats the primitive button padding regardless of chunk order', () => {
    const holding = target('button.holding.holding', 'padding-inline-end');
    const primitive = primitiveRules.find(
      (rule) =>
        rule.selector.includes('.button') && rule.declarations.has('padding'),
    );
    expect(primitive).toBeDefined();
    expect(
      greater(specificity(holding.selector), specificity(primitive!.selector)),
    ).toBe(true);
  });

  it('published colors beat the primitive hover rule at rest, hover, active, and focus-visible', () => {
    const primitiveHover = primitiveRules.find(
      (rule) =>
        rule.selector.includes(':hover:not(:disabled):not([aria-disabled=') &&
        rule.declarations.has('background'),
    );
    expect(primitiveHover).toBeDefined();
    const primitiveSpecificity = specificity(primitiveHover!.selector);
    for (const state of [
      'button.published.published,',
      'button.published.published:hover',
      'button.published.published:active',
      'button.published.published:focus-visible',
    ]) {
      const published = target(state, 'background-color');
      expect(published.declarations.get('color')).toBe(
        'var(--color-success-fg)',
      );
      expect(
        greater(specificity(published.selector), primitiveSpecificity),
      ).toBe(true);
    }
  });
});
