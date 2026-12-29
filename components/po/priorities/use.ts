'use client';

import type { Locale } from '../../../lib/design/preferences';
import { usePriorities } from './context';
import type { LineCopy } from './copy';
import { useParts } from './parts';

export function useLine(): { t: LineCopy; locale: Locale } {
  const { locale } = useParts();
  return { t: usePriorities().plan.words(locale), locale };
}
