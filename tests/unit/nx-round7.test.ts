import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
import { solve, startCalc } from '../../components/plans/nutrition/nx/calc';
import { portion } from '../../components/plans/nutrition/nx/foods-ui';
import {
  firstMeals,
  isHeavy,
} from '../../components/plans/nutrition/nx/motion';
import {
  DEFAULT_GOALS,
  DEFAULT_PRESET,
  targetFor,
} from '../../lib/nutrition-lab/energy';
import {
  usablePresets,
  validatePresets,
} from '../../lib/nutrition-lab/presets';
import { wayOf } from '../../lib/nutrition-lab/text';

const rules = {
  setting: { mode: 'kcal', value: -400 },
  protein: { basis: 'weight', perKg: 1.8 },
  fat: { basis: 'percent', value: 28 },
};

describe('keep and recomp are the need itself', () => {
  it('does not round a goal that changes nothing', () => {
    expect(targetFor(DEFAULT_GOALS.maintain, 2284, 62)).toBe(2284);
    expect(targetFor(DEFAULT_GOALS.recomp, 2556, 80)).toBe(2556);
    expect(targetFor({ mode: 'pace', value: 0 }, 2284, 62)).toBe(2284);
  });
  it('leaves the other goals as they were decided', () => {
    expect(targetFor(DEFAULT_GOALS.cut, 2556, 80)).toBe(2056);
    expect(targetFor(DEFAULT_GOALS['cut-hard'], 2556, 80)).toBe(1556);
    expect(targetFor(DEFAULT_GOALS.bulk, 2284, 62)).toBe(2510);
  });
});

describe('presets kept in the account', () => {
  it('takes what a coach can make', () => {
    expect(validatePresets({ cut: rules })).toEqual({ cut: rules });
    expect(validatePresets({})).toEqual({});
  });
  it('writes only what a preset is made of', () => {
    expect(
      validatePresets({ cut: { ...rules, clientName: 'Someone' } }),
    ).toEqual({ cut: rules });
  });
  it.each([
    ['a goal nobody has', { shred: rules }],
    [
      'no numbers',
      { cut: { ...rules, setting: { mode: 'kcal', value: NaN } } },
    ],
    [
      'an impossible change',
      { cut: { ...rules, setting: { mode: 'kcal', value: -99999 } } },
    ],
    [
      'another way of counting',
      { cut: { ...rules, protein: { basis: 'height', perKg: 2 } } },
    ],
    ['a list', [rules]],
    ['nothing', null],
  ])('refuses %s', (_, input) => {
    expect(validatePresets(input)).toBeNull();
  });
  it('keeps the method beside the goals, and only a real one', () => {
    const method = { equation: 'cunningham-1991', activityMethod: 'split' };
    expect(validatePresets({ cut: rules, method })).toEqual({
      cut: rules,
      method,
    });
    expect(
      validatePresets({ method: { ...method, equation: 'magic' } }),
    ).toBeNull();
    expect(usablePresets({ cut: rules, method: 'x' })).toEqual({ cut: rules });
  });
  it('starts every client with the account’s method, then an older one of the workspace', () => {
    const calc = startCalc();
    const workspace = { ...DEFAULT_PRESET, equation: 'harris' as const };
    expect(solve(calc, null, workspace, {}).equation).toBe('harris');
    expect(
      solve(calc, null, workspace, {
        method: { equation: 'ten-haaf', activityMethod: 'multiplier' },
      }),
    ).toMatchObject({ equation: 'ten-haaf', method: 'multiplier' });
  });
  it('keeps the good ones of a damaged copy on the device', () => {
    expect(usablePresets({ cut: rules, bulk: 'x', other: rules })).toEqual({
      cut: rules,
    });
    expect(usablePresets('broken')).toEqual({});
  });
});

/* ---- Mistakes that no type and no flow test sees. Each was in the lab once. ---- */
const NX = 'components/plans/nutrition/nx';
const files = (dir: string, end: RegExp): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? files(join(dir, entry.name), end)
      : end.test(entry.name)
        ? [join(dir, entry.name)]
        : [],
  );
const read = (path: string) => readFileSync(path, 'utf8');

describe('what the server may read', () => {
  it('never reads the clients table, which is closed to signed-in roles', () => {
    /* The read fails without a word: saving a template said "not saved" and recent meals stayed empty. */
    for (const file of [
      ...files('lib/nutrition-lab', /\.ts$/),
      ...files('lib/plan-discovery', /\.ts$/),
      'components/plans/nutrition/nutrition-lab-actions.ts',
    ])
      expect(read(file), file).not.toMatch(/from\('clients'\)|clients\(name/);
  });
});

describe('the lab inside the three shells', () => {
  it('puts away every bar the shells lay over a page', () => {
    const css = read(`${NX}/nx.css`);
    const rule =
      /html:is\(\[data-nx-focus\], \[data-nx-phone\]\)\s*:is\(([^{]*)\)\s*\{\s*display: none;/.exec(
        css,
      )?.[1];
    expect(rule).toBeDefined();
    const bars: [string, string, string][] = [
      ['.dk-side', 'components/po/deck/DeckView.tsx', 'dk-side'],
      ['.dk-bar', 'components/po/deck/DeckView.tsx', 'dk-bar'],
      ['.dk-ph-top', 'components/po/deck/DeckView.tsx', 'dk-ph-top'],
      ['.dk-ph-bottom', 'components/po/deck/DeckView.tsx', 'dk-ph-bottom'],
      ['.dk-sel', 'components/po/deck/wallet.tsx', 'dk-sel'],
      [
        '[data-shell-topbar]',
        'components/shell/wo/TopBar.tsx',
        'data-shell-topbar',
      ],
      [
        '[data-mobile-nav-mount]',
        'components/shell/wo/WoShell.tsx',
        'data-mobile-nav-mount',
      ],
      [
        '[data-tp-topbar]',
        'components/tp/shell/TrainerShell.tsx',
        'data-tp-topbar',
      ],
    ];
    /* Its line beside the sidebar is painted on the page, above the lab. */
    expect(css).toMatch(/\.dk-stage::before \{\s*display: none;/);
    for (const [selector, file, name] of bars) {
      /* When a shell renames its bar this fails here, not on a coach's phone. */
      expect(read(file), `${file} no longer has ${name}`).toContain(name);
      expect(rule, selector).toContain(selector);
    }
  });
  it('starts no React transition of its own: the owners’ shell would drop the keys typed meanwhile', () => {
    for (const file of [
      ...files(NX, /\.tsx?$/),
      ...files('components/plan-discovery', /\.tsx?$/),
    ])
      expect(
        /\buseDeferredValue\(|\bstartTransition\(/.test(read(file)),
        file,
      ).toBe(false);
  });
});

describe('a very long day', () => {
  const day = (...foods: number[]) =>
    foods.map((n) => ({ items: Array.from({ length: n }, () => 0) }));
  it('is one with more foods than two screens hold', () => {
    expect(isHeavy(day(5, 5, 4, 4))).toBe(false);
    expect(isHeavy(day(15, 15, 15))).toBe(false);
    expect(isHeavy(day(15, 15, 16))).toBe(true);
  });
  it('draws the first meals at once and the rest in turn', () => {
    expect(firstMeals(day(15, 15, 15, 15), 24)).toBe(2);
    expect(firstMeals(day(40, 15), 24)).toBe(1);
    expect(firstMeals(day(3, 3), 24)).toBe(2);
  });
  it('works out no menu before it is opened', () => {
    /* Every food offers every other meal of the plan: 200 foods made 28,000 entries on each redraw. */
    for (const file of [`${NX}/Row.tsx`, `${NX}/Sheet.tsx`, `${NX}/Day.tsx`])
      expect(read(file), file).not.toMatch(
        /items=\{(?:items\(\)|mealMenu\(|dayMenu\()/,
      );
  });
});

describe('who has the keyboard', () => {
  it('no ref callback takes the focus: it runs again on every redraw', () => {
    for (const file of files(NX, /\.tsx$/))
      for (const [, body] of read(file).matchAll(
        /ref=\{\((?:node|n)\) =>([\s\S]{0,240})/g,
      ))
        expect(
          /\.focus\(/.test(
            body!.split(/\n\s*\}\}?\n|\}\s*\n\s*[a-zA-Z]+=/)[0]!,
          ),
          file,
        ).toBe(false);
  });
});

describe('a change typed without a sign', () => {
  it('keeps the way it had; a written sign always counts', () => {
    expect(wayOf('650', -500)).toBe(-1);
    expect(wayOf('650', 300)).toBe(1);
    expect(wayOf('+650', -500)).toBe(1);
    expect(wayOf('-650', 300)).toBe(-1);
    expect(wayOf('−650', 300)).toBe(-1);
  });
  it('goes the goal’s way when nothing stood', () => {
    expect(wayOf('650', 0, -1)).toBe(-1);
    expect(wayOf('650', null)).toBe(1);
  });
  it('and a cut asks for it', () => {
    expect(read(`${NX}/Calculator.tsx`)).toContain(
      "leans={goal === 'cut' || goal === 'cut-hard' ? -1 : 1}",
    );
  });
});

describe('what is put away', () => {
  it('a scroll box is put away whole, not only what is in it', () => {
    const scroll = read(`${NX}/Scroll.tsx`);
    expect(scroll).toMatch(/className="nx-scrollbox"[\s\S]{0,90}inert=\{inert/);
  });
  it('quick actions measure the room beside the words, they do not count letters', () => {
    const row = read(`${NX}/Row.tsx`);
    expect(row).toMatch(/onPointerEnter=\{\(event\) => fitQuick\(/);
    expect(row).not.toMatch(/className="nx-quick" data-long/);
  });
  it('a box that only cuts may still shrink, or a long name in it runs over the numbers', () => {
    /* `hidden` may shrink by itself, `clip` may not. */
    expect(read('components/plan-discovery/day.css')).toMatch(
      /\.d3-name small \{[^}]*min-inline-size: 0;[^}]*overflow: clip;/,
    );
    for (const [file, box] of [
      ['sheet', 'nx-sheet'],
      ['calc', 'nx-calc'],
    ])
      expect(read(`${NX}/css/${file}.css`), box).toMatch(
        new RegExp(`\\n\\.${box} \\{[^}]*min-inline-size: 0;`),
      );
  });
  it('an Arabic example in an empty field reads from the right', () => {
    expect(read(`${NX}/nx.css`)).toMatch(
      /html\[dir='rtl'\] \.nx :is\(input, textarea\)\[dir='auto'\]:placeholder-shown \{\s*direction: rtl;/,
    );
  });
  it('a column that only cuts cannot be pushed sideways by the focus', () => {
    const css = read(`${NX}/css/frame.css`);
    for (const box of ['frame', 'col', 'stage', 'tool'])
      expect(css, box).toMatch(
        new RegExp(`\\n\\.nx-${box} \\{[^}]*overflow: clip;`),
      );
    expect(read(`${NX}/css/sheet.css`)).toMatch(
      /\n\.nx-sheet \{[^}]*overflow: clip;/,
    );
    expect(read(`${NX}/css/calc.css`)).toMatch(
      /\n\.nx-calc \{[^}]*overflow: clip;/,
    );
    const phone = read(`${NX}/nx.css`);
    expect(phone).toMatch(/\n\.nxp-composer \{[^}]*overflow: clip;/);
    expect(phone).toMatch(/\n\.nxp-results \{[^}]*position: relative;/);
  });
  it('leaving the phone lab does not ask for a page fade, which ends the page in Safari', () => {
    const phone = read(`${NX}/phone/Phone.tsx`);
    /* Both ways out: the arrow, before it changes the page, and the browser's own Back. */
    expect(phone).toMatch(/leaveAtOnce\(\);\s*router\.push\(/);
    expect(phone).toContain("addEventListener('popstate', leaveAtOnce, true)");
    /* And the app has its fades again once the lab is gone. */
    expect(phone).toContain(
      "Reflect.deleteProperty(document, 'startViewTransition')",
    );
  });

  it('the page behind the phone’s adding sheet cannot be reached', () => {
    expect(read(`${NX}/phone/Phone.tsx`)).toMatch(
      /className="nxp-behind"[\s\S]{0,40}inert=\{adding/,
    );
  });
  it('the head of a folded meal is no sheet over the words under it', () => {
    expect(read(`${NX}/css/sheet.css`)).toMatch(
      /\.nx-meal\[data-folded\] \.nx-meal-head::before \{\s*display: none;/,
    );
  });
});

describe('a portion after its amount', () => {
  it('never reads as another number', () => {
    expect(portion('1 large egg')).toBe('large egg');
    expect(portion('1/4 cup')).toBe('× 1/4 cup');
    expect(portion('85 g pot')).toBe('× 85 g pot');
    expect(portion('ربع كوباية')).toBe('ربع كوباية');
  });
});

describe('words in the language of the page', () => {
  it('lists are never joined with the Arabic comma alone', () => {
    /* Fine inside an Arabic sentence, wrong where one line serves both languages. */
    for (const file of files(NX, /\.tsx$/))
      for (const line of read(file).split('\n'))
        if (/\.join\('، '\)|&& '، '/.test(line))
          expect(line.replaceAll('،', ''), file).toMatch(/[\u0621-\u064a]/);
  });
  it('no Arabic question mark stands alone on an English page', () => {
    for (const file of files(NX, /\.tsx$/))
      for (const line of read(file).split('\n'))
        if (/'؟'/.test(line) && !/event\.key/.test(line))
          expect(line, file).toMatch(/t\('؟', '\?'\)/);
  });
});
