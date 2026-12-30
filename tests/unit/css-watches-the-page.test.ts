import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * A `:has()` without a name in front of it, or one that looks from a label at a ticked button and then styles what is inside the
 * label, makes the browser work out the whole page again whenever anything is added to it: 0.35 s on a slow computer in a list
 * of clients (W04-18, measured 2026-12-30).
 */
const selectors = (file: string) =>
  [
    ...readFileSync(file, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .matchAll(/([^{}]+)\{/g),
  ].map((m) => m[1]!.trim().replace(/\s+/g, ' '));

describe('styles that would watch the whole page', () => {
  it('names the frame round a client file before looking into it', () => {
    const all = selectors('components/shell/page-content.css');
    expect(all.filter((s) => /^:where\(.*:has\(.*record/.test(s))).toHaveLength(
      1,
    );
    expect(all.filter((s) => /(^|,\s*):has\(/.test(s))).toEqual([]);
  });
  it('styles the words after a ticked button from the button', () => {
    const all = selectors('components/people-in/add/add.css');
    expect(all).toContain('.ad-lengths :checked ~ span');
    expect(all).toContain('.ad-counts :checked ~ span');
    expect(all.filter((s) => /:has\(:checked\) \w/.test(s))).toEqual([]);
  });
});
