import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { detect, readPasted } from '../../../lib/forms/engine/detect';
import { KINDS } from '../../../lib/forms/engine/kinds';
import { READY, fromReady } from '../../../lib/forms/engine/ready';
import { validateFormDefinition } from '../../../lib/forms/validation';
import { CORPUS } from './corpus';

const score = (rows: typeof CORPUS) => {
  let first = 0,
    offered = 0,
    sure = 0,
    sureWrong = 0;
  const wrong: string[] = [];
  for (const [text, ...ok] of rows) {
    const d = detect(text);
    if (ok.includes(d.kind)) first += 1;
    else
      wrong.push(`${text} -> ${d.kind} (${d.confidence}) want ${ok.join('|')}`);
    if (ok.includes(d.kind) || d.others.some((k) => ok.includes(k)))
      offered += 1;
    if (d.confidence === 'sure') {
      sure += 1;
      if (!ok.includes(d.kind)) sureWrong += 1;
    }
  }
  return {
    n: rows.length,
    first: first / rows.length,
    offered: offered / rows.length,
    sure,
    sureWrong,
    wrong,
  };
};

describe('wording detector', () => {
  const tuned = score(CORPUS.filter((_, i) => i % 2 === 0));
  const held = score(CORPUS.filter((_, i) => i % 2 === 1));
  it('reports honestly', () => {
    if (process.env.SHOW)
      writeFileSync(process.env.SHOW, JSON.stringify({ tuned, held }, null, 1));
  });
  it('is right first time often enough on questions it was not tuned on', () =>
    expect(held.first).toBeGreaterThanOrEqual(0.85));
  it('has the right answer on the line almost always', () =>
    expect(held.offered).toBeGreaterThanOrEqual(0.93));
  it('is rarely sure and wrong', () =>
    expect(held.sureWrong / Math.max(1, held.sure)).toBeLessThanOrEqual(0.08));
  it('reads options, required marks and ranges from the line', () => {
    const d = detect('جودة النوم: وحشة / عادية / كويسة *');
    expect(d.kind).toBe('one');
    expect(d.required).toBe(true);
    expect(d.text).toBe('جودة النوم');
    expect(d.patch.optionLabels?.map((l) => l.ar)).toEqual([
      'وحشة',
      'عادية',
      'كويسة',
    ]);
    expect(detect('قيم التزامك من 1 لـ 5').patch.validation).toEqual({
      min: 1,
      max: 5,
      step: 1,
    });
  });
  it('splits a pasted note into sections and questions', () => {
    const lines = readPasted(
      'المتابعة الأسبوعية\n1) وزنك كام؟\n2- نمت كام ساعة؟\n\n# الأكل\n• التزمت بالأكل من 10؟',
    );
    expect(lines).toEqual([
      { type: 'section', text: 'المتابعة الأسبوعية' },
      { type: 'question', text: '1) وزنك كام؟' },
      { type: 'question', text: '2- نمت كام ساعة؟' },
      { type: 'section', text: 'الأكل' },
      { type: 'question', text: '• التزمت بالأكل من 10؟' },
    ]);
    expect(detect('1) وزنك كام؟').text).toBe('وزنك كام؟');
  });
});

describe('every kind and ready question is publishable as it is', () => {
  it('kinds', () => {
    for (const kind of Object.values(KINDS)) {
      if (!kind.offered) continue;
      const { label, ...q } = {
        id: `q-${kind.id}`,
        sectionId: 's',
        required: false,
        label: { en: 'x', ar: 'س' },
        ...kind.shape(),
      };
      void label;
      if (q.optionLabels)
        q.optionLabels = q.optionLabels.map(() => ({ en: 'a', ar: 'ا' }));
      if (kind.id === 'note') q.displayText = { en: 'x', ar: 'س' };
      expect([kind.id, validateFormDefinition([q])]).toEqual([kind.id, []]);
    }
  });
  it('ready questions', () => {
    for (const r of READY) {
      const { label, ...q } = fromReady(r, 's');
      expect(label.ar && label.en).toBeTruthy();
      expect([r.id, validateFormDefinition([q])]).toEqual([r.id, []]);
    }
    expect(new Set(READY.map((r) => r.id)).size).toBe(READY.length);
  });
});

describe('context', () => {
  it('"where" after a pain question means on the body, and only then', () => {
    expect(detect('فين بالظبط', { ar: 'عندك أي وجع؟', en: '' }).kind).toBe(
      'body',
    );
    expect(
      detect('Where exactly?', { ar: '', en: 'Any pain while training?' }).kind,
    ).toBe('body');
    expect(
      detect('فين بالظبط', { ar: 'بتتمرن في جيم؟', en: '' }).kind,
    ).not.toBe('body');
  });
});
