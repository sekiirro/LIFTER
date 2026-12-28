import { describe, expect, it } from 'vitest';
import {
  TEMPLATES,
  duplicateRelease,
  effectiveStatus,
  move,
  newRelease,
  screensFor,
  templateScreens,
  validateTour,
  type Release,
} from '../../../lib/platform-owner/releases';
import { realPathFor } from '../../../lib/platform-owner/tour-pages';
import { rowsFor, TOURS } from '../../../components/po/releases-desk/samples';

const NOW = new Date('2026-12-14T10:00:00.000Z');
const ready = (): Release =>
  structuredClone(rowsFor('day').find((r) => r.status === 'published')!);

describe('releases model', () => {
  it('every template starts with at least one screen and a button block', () => {
    for (const t of ['blank', ...TEMPLATES] as const) {
      const screens = templateScreens(t);
      expect(screens.length).toBeGreaterThan(0);
      expect(screens.at(-1)!.blocks.some((b) => b.type === 'buttons')).toBe(
        true,
      );
    }
    expect(newRelease('important', NOW).dismissal).toBe('until_finished');
  });

  it('a due schedule reads as live', () => {
    const r = {
      ...ready(),
      status: 'scheduled' as const,
      publishAt: '2026-12-01T00:00:00.000Z',
    };
    expect(effectiveStatus(r, NOW)).toBe('published');
    expect(
      effectiveStatus({ ...r, publishAt: '2027-01-01T00:00:00.000Z' }, NOW),
    ).toBe('scheduled');
  });

  it('per-portal content falls back to the shared screens', () => {
    const r = ready();
    r.contentMode = 'per_portal';
    r.screensByPortal = { trainer: templateScreens('simple') };
    expect(screensFor(r, 'trainer')).toBe(r.screensByPortal.trainer);
    expect(screensFor(r, 'client')).toBe(r.screens);
  });

  it('duplicates as a fresh draft with new ids and no shared references', () => {
    const r = ready();
    const copy = duplicateRelease(r, NOW);
    expect(copy.id).not.toBe(r.id);
    expect(copy.status).toBe('draft');
    expect(copy.version).toBe('');
    expect(copy.publishAt).toBeNull();
    expect(copy.screens[0]!.id).not.toBe(r.screens[0]!.id);
    copy.title.en = 'changed';
    expect(r.title.en).not.toBe('changed');
  });

  it('move reorders without mutating', () => {
    const list = ['a', 'b', 'c'];
    expect(move(list, 0, 2)).toEqual(['b', 'c', 'a']);
    expect(list).toEqual(['a', 'b', 'c']);
  });

  it('tours need a name, steps, bilingual titles and pages', () => {
    const [tour] = TOURS;
    expect(validateTour(tour!)).toEqual([]);
    expect(validateTour({ ...tour!, name: ' ', steps: [] })).toEqual([
      'name',
      'steps',
    ]);
    const bad = {
      ...tour!,
      steps: [{ ...tour!.steps[0]!, path: 'home', title: { en: 'x', ar: '' } }],
    };
    expect(validateTour(bad)).toEqual(['step_text', 'step_path']);
  });

  it('maps sample pages back to real routes', () => {
    expect(realPathFor('client', '/showcase/client/workout/')).toBe(
      '/plans/workout',
    );
    expect(realPathFor('client', '/showcase/client/home?x=1')).toBe('/home');
    expect(realPathFor('trainer', '/showcase/client/home')).toBeNull();
  });
});
