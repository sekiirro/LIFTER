import { afterAll, describe, expect, it } from 'vitest';
import { sql } from './harness';

const db = sql();
afterAll(() => db.end());

const translated = {
  title: { en: 'Form', ar: 'نموذج' },
  sections: [{ title: { en: 'Section', ar: 'قسم' } }],
  questions: [
    {
      label: { en: 'Question', ar: 'سؤال' },
      optionDescriptions: [{ en: 'Option', ar: 'اختيار' }],
    },
  ],
};

async function missingTranslations(definition: Parameters<typeof db.json>[0]) {
  const [row] = await db`
    select app_private.f15_builder_has_missing_translations(
      ${db.json(definition)}::jsonb
    ) as missing`;
  return row!.missing as boolean;
}

describe('W10 builder translation completeness', () => {
  it('checks missing English and Arabic keys without returning early', async () => {
    const missingEnglish = structuredClone(translated);
    missingEnglish.sections[0]!.title.en = '';
    missingEnglish.questions[0]!.label.ar = '';
    const missingArabic = structuredClone(translated);
    delete (missingArabic.sections[0]!.title as { en: string; ar?: string }).ar;
    expect(await missingTranslations(missingEnglish)).toBe(true);
    expect(await missingTranslations(missingArabic)).toBe(true);
  });

  it('checks every optionDescriptions entry and accepts a fully translated definition', async () => {
    const missingOptionTranslation = structuredClone(translated);
    delete (
      missingOptionTranslation.questions[0]!.optionDescriptions[0] as {
        en: string;
        ar?: string;
      }
    ).ar;
    expect(await missingTranslations(missingOptionTranslation)).toBe(true);
    expect(await missingTranslations(translated)).toBe(false);
  });
});
