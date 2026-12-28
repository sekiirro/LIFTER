import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  MODES,
  PORTALS,
  TOPICS,
  route,
} from '../../scripts/design-context.mjs';

describe('design:context (LIFTER v5 routing)', () => {
  it('lists only existing v5 files and the gate, never RC2 guidance', () => {
    for (const mode of MODES) {
      for (const portal of [...PORTALS, 'all']) {
        const r = route([mode, portal, ...Object.keys(TOPICS)]);
        for (const file of [...r.read, ...r.openIfNeeded]) {
          expect(existsSync(file), file).toBe(true);
          expect(file).toMatch(
            /^docs\/(?:lifter-design-v5\/|09-frontend-design-gate\.md$)/,
          );
        }
        expect(r.read.slice(0, 2)).toEqual([
          'docs/lifter-design-v5/DESIGN.md',
          'docs/lifter-design-v5/WORKFLOW.md',
        ]);
      }
    }
  });

  it('keeps a repair small and a full redesign researched and critiqued', () => {
    expect(route(['repair', 'cp', 'type']).read).toHaveLength(4);
    const full = route(['full', 'po', 'dashboard', 'chart']);
    expect(full.topics).toEqual(['data']);
    expect(full.notes.join(' ')).toMatch(/21st\.dev.*Reuse is optional/);
    expect(full.notes.join(' ')).toMatch(/CRITIC\.md/);
  });

  it('rejects unknown modes, portals and topics', () => {
    expect(() => route(['redo', 'po'])).toThrow(/Usage/);
    expect(() => route(['full'])).toThrow(/Usage/);
    expect(() => route(['full', 'admin'])).toThrow(/Unknown portal/);
    expect(() => route(['full', 'po', 'zzz'])).toThrow(/Unknown topic/);
  });

  it('is what the package script runs', () => {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
    expect(pkg.scripts['design:context']).toBe(
      'node scripts/design-context.mjs',
    );
  });
});
