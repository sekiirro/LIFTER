import { getMessages, type MessageKey } from '../i18n';
import type { Locale } from '../design/preferences';

export type HungerBandTone = 'blue' | 'teal' | 'yellow' | 'orange' | 'red';

export const N11_FEEDBACK_BANDS = [
  {
    min: 0,
    max: 2,
    tone: 'blue',
    key: 'forms.intake.n11.feedback.0_2',
    ar: 'مش بجوع تقريبًا',
    en: 'I barely feel hungry',
  },
  {
    min: 3,
    max: 4,
    tone: 'teal',
    key: 'forms.intake.n11.feedback.3_4',
    ar: 'جوع خفيف',
    en: 'Mild hunger',
  },
  {
    min: 5,
    max: 6,
    tone: 'yellow',
    key: 'forms.intake.n11.feedback.5_6',
    ar: 'جوع متوسط',
    en: 'Moderate hunger',
  },
  {
    min: 7,
    max: 8,
    tone: 'orange',
    key: 'forms.intake.n11.feedback.7_8',
    ar: 'جوع مرتفع',
    en: 'High hunger',
  },
  {
    min: 9,
    max: 10,
    tone: 'red',
    key: 'forms.intake.n11.feedback.9_10',
    ar: 'جوع شديد جدًا',
    en: 'Very strong hunger',
  },
] as const satisfies readonly {
  min: number;
  max: number;
  tone: HungerBandTone;
  key: MessageKey;
  ar: string;
  en: string;
}[];

export function getN11Band(
  score: number,
): (typeof N11_FEEDBACK_BANDS)[number] | null {
  if (!Number.isInteger(score)) return null;
  return (
    N11_FEEDBACK_BANDS.find(({ min, max }) => score >= min && score <= max) ??
    null
  );
}

export function getN11Feedback(score: number, locale: Locale): string | null {
  const band = getN11Band(score);
  if (!band) return null;
  return getMessages(locale)[band.key];
}
