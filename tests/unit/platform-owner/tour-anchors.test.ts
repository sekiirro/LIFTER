import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  TOUR_ANCHORS,
  TOUR_PAGES,
} from '../../../lib/platform-owner/tour-pages';

const anchorPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const source = readFileSync('lib/platform-owner/tour-pages.ts', 'utf8');

describe('tour page previews and anchor contracts', () => {
  it('provides a sample preview for every tour page', () => {
    expect(TOUR_PAGES.length).toBe(17);
    expect(TOUR_PAGES.every((page) => page.preview !== null)).toBe(true);
  });

  it('lists three to six valid anchors for every portal route', () => {
    for (const page of TOUR_PAGES) {
      const anchors = TOUR_ANCHORS[`${page.portal}:${page.path}`];
      expect(anchors, `${page.portal}:${page.path}`).toBeDefined();
      expect(anchors!.length).toBeGreaterThanOrEqual(3);
      expect(anchors!.length).toBeLessThanOrEqual(6);
      for (const anchor of anchors!) {
        expect(anchor).toMatch(anchorPattern);
        expect(source).toContain(`'${anchor}'`);
      }
    }
  });

  it('keeps every literal data-tour value valid', () => {
    const files = [...listSources('app'), ...listSources('components')];
    const literal = /data-tour\s*=\s*["']([^"']+)["']/g;
    for (const file of files) {
      const contents = readFileSync(file, 'utf8');
      for (const match of contents.matchAll(literal)) {
        if (match[1]?.includes('${')) continue;
        expect(match[1], `${file}: ${match[1]}`).toMatch(anchorPattern);
      }
    }
  });
});

function listSources(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return listSources(path);
    return /\.(?:tsx?|jsx?)$/.test(entry.name) ? [path] : [];
  });
}
