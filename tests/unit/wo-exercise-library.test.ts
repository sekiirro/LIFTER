import { describe, expect, it } from 'vitest';
import {
  activeCount,
  editorDraft,
  facetCounts,
  filterExercises,
  fold,
  indexExercises,
  noFilters,
  videoLink,
  type Exercise,
} from '../../components/exercise-library-wo/model';
import { regionOf, toneOf } from '../../lib/anatomy/regions';

const terms = {
  muscle: (code: string) => (code === 'chest' ? ['Chest', 'الصدر'] : [code]),
  equipment: (code: string) => [code],
};

const exercise = (id: string, over: Partial<Exercise> = {}): Exercise => ({
  id,
  scope: 'global',
  version: 1,
  nameEn: id,
  nameAr: null,
  primary: 'chest',
  secondary: [],
  equipment: ['barbell'],
  reps: 10,
  rest: 90,
  rir: 2,
  alternatives: null,
  description: null,
  notes: null,
  ownVideo: null,
  overrideVideo: null,
  overrideNotes: null,
  overrideVersion: 0,
  otherVideos: 0,
  overridden: [],
  ...over,
});

const rows = indexExercises(
  [
    exercise('Bench', { secondary: ['triceps'] }),
    exercise('Row', {
      scope: 'workspace',
      primary: 'upper_back',
      equipment: ['cable'],
      overrideVideo: 'https://youtu.be/abcdefghijk',
    }),
    exercise('Pushdown', { primary: 'triceps', equipment: ['cable'] }),
  ],
  terms,
);

const ids = (filters: Partial<typeof noFilters>) =>
  filterExercises(rows, { ...noFilters, ...filters }, 'en', terms).map(
    (row) => row.id,
  );

describe('library filtering', () => {
  it('searches Arabic without hamza or diacritic sensitivity', () => {
    expect(fold('أَلصَّدْر')).toBe(fold('الصدر'));
    expect(ids({ query: 'الصدر' })).toEqual(['Bench']);
  });

  it('matches secondary muscles only when asked', () => {
    expect(ids({ muscles: ['triceps'] })).toEqual(['Pushdown']);
    expect(ids({ muscles: ['triceps'], secondaryToo: true })).toEqual([
      'Bench',
      'Pushdown',
    ]);
  });

  it('filters by source, video and equipment together', () => {
    expect(
      ids({ source: 'workspace', video: 'with', equipment: ['cable'] }),
    ).toEqual(['Row']);
    expect(ids({ video: 'without' })).toEqual(['Bench', 'Pushdown']);
    expect(activeCount({ ...noFilters, video: 'with', source: 'global' })).toBe(
      2,
    );
  });

  it('counts a facet ignoring its own selection but not the others', () => {
    const counts = facetCounts(rows, {
      ...noFilters,
      muscles: ['chest'],
      equipment: ['cable'],
    });
    expect(counts.muscles.triceps).toBe(1);
    expect(counts.muscles.chest).toBe(0);
    expect(counts.equipment.barbell).toBe(1);
  });

  it('starts a new exercise at 8-12 reps, 90 s rest, RIR 2', () => {
    expect(editorDraft(null)).toMatchObject({
      repsMode: 'range',
      repsMin: '8',
      repsMax: '12',
      restSeconds: '90',
      rir: '2',
    });
  });
});

describe('videoLink', () => {
  it('embeds recognised YouTube and Drive files', () => {
    expect(videoLink('https://youtu.be/abcdefghijk').embed).toContain(
      'youtube-nocookie.com/embed/abcdefghijk',
    );
    expect(
      videoLink('https://drive.google.com/file/d/1234567890ab/view').provider,
    ).toBe('drive');
  });

  it.each([
    'http://youtu.be/abcdefghijk',
    'https://youtu.be/short',
    'https://vimeo.com/123456789',
    'https://youtube.com.evil.test/watch?v=abcdefghijk',
    'not a url',
  ])('rejects %s', (url) => {
    expect(videoLink(url).embed).toBeNull();
  });
});

describe('anatomy regions', () => {
  it('splits lats from the upper back', () => {
    expect(regionOf('male', 'back', 'upper-back', 1)?.muscle).toBe('lats');
    expect(regionOf('male', 'back', 'upper-back', 0)?.muscle).toBe(
      'upper_back',
    );
  });

  it('lights glute medius for glutes and abductors', () => {
    const region = regionOf('male', 'back', 'gluteal', 0)!;
    expect(region.muscle).toBe('abductors');
    expect(toneOf(region, { primary: ['glutes'] })).toBe('primary');
  });

  it('leaves unsupported outlines inert', () => {
    expect(regionOf('male', 'front', 'obliques', 0)).toBeNull();
    expect(regionOf('male', 'front', 'head', 0)).toBeNull();
  });

  it('prefers selected over primary over secondary', () => {
    const region = { muscle: 'chest' as const };
    expect(toneOf(region, { primary: ['chest'], selected: ['chest'] })).toBe(
      'selected',
    );
    expect(toneOf(region, { secondary: ['chest'] })).toBe('secondary');
  });
});
