#!/usr/bin/env node
/** G-A11Y: WCAG contrast for every semantic text pair, light and dark. Exit 1 on any failure. */
import * as T from '../design-system/tokens.source.mjs';

const parse = (c) => {
  if (c.startsWith('#')) {
    const h = c.slice(1);
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).concat(1);
  }
  const m = c.match(/rgb\(\s*(\d+)\s+(\d+)\s+(\d+)\s*(?:\/\s*([\d.]+))?\)/);
  return [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]];
};
const over = (fg, bg) => {
  const a = fg[3];
  return [0, 1, 2].map((i) => fg[i] * a + bg[i] * (1 - a)).concat(1);
};
const lum = ([r, g, b]) => {
  const f = (v) =>
    (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
export const ratio = (fg, bg) => {
  const f = over(parse(fg), parse(bg));
  const b = parse(bg);
  const [x, y] = [lum(f), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
export const rows = [];
function pair(mode, name, fg, bg, min) {
  const r = ratio(fg, bg);
  rows.push({ mode, name, fg, bg, ratio: +r.toFixed(2), min, pass: r >= min });
}
for (const mode of ['light', 'dark']) {
  const s = T.semantic[mode];
  const text = mode === 'light' ? 'textLight' : 'textDark';
  const surfaces = ['bg', 'bg-secondary', 'bg-grouped', 'bg-grouped-secondary'];
  for (const bgk of surfaces) {
    const bg = s[bgk];
    pair(mode, `label on ${bgk}`, s.label, bg, 7);
    pair(mode, `label-2 on ${bgk}`, s['label-2'], bg, 4.5);
    pair(mode, `tint-text on ${bgk}`, T.tint[mode]['tint-text'], bg, 4.5);
    for (const k of Object.keys(T.system)) {
      if (k === 'brown') continue;
      pair(mode, `${k}-text on ${bgk}`, T.system[k][text], bg, 4.5);
    }
    // tinted status pill: text variant on (colour @ alpha over surface)
    for (const k of Object.keys(T.system)) {
      if (k === 'brown') continue;
      const c = parse(T.system[k][mode]);
      const pill = over([c[0], c[1], c[2], T.tintedAlpha[mode]], parse(bg));
      const hex =
        '#' +
        pill
          .slice(0, 3)
          .map((v) => Math.round(v).toString(16).padStart(2, '0'))
          .join('');
      pair(
        mode,
        `${k}-text on tinted ${k} over ${bgk}`,
        T.system[k][text],
        hex,
        4.5,
      );
    }
  }
  pair(
    mode,
    'on-tint on tint-fill',
    T.tint[mode]['on-tint'],
    T.tint[mode]['tint-fill'],
    4.5,
  );
  pair(
    mode,
    'on-tint on tint-fill-hover',
    T.tint[mode]['on-tint'],
    T.tint[mode]['tint-fill-hover'],
    4.5,
  );
  pair(
    mode,
    'on-color on destructive-fill',
    s['on-color'],
    T.tint[mode]['destructive-fill'],
    4.5,
  );
  // graphic (non-text) contrast 3:1: tint, focus ring against base surface
  pair(mode, 'tint (focus ring) on bg', T.tint[mode].tint, s.bg, 3);
  pair(
    mode,
    'tint (focus ring) on bg-grouped-secondary',
    T.tint[mode].tint,
    s['bg-grouped-secondary'],
    3,
  );
}
if (process.argv[1] && process.argv[1].endsWith('check-token-contrast.mjs')) {
  const fails = rows.filter((r) => !r.pass);
  for (const r of fails)
    console.error(
      `FAIL ${r.mode} ${r.name}: ${r.ratio} < ${r.min} (${r.fg} on ${r.bg})`,
    );
  console.log(`${rows.length} pairs, ${fails.length} fail`);
  process.exit(fails.length ? 1 : 0);
}
