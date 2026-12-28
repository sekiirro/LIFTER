'use client';

import type { Locale } from '../../../lib/design/preferences';
import { useParts } from './parts';
import { lineCopy, type LineCopy } from './copy';

export function useLine(): { t: LineCopy; locale: Locale } {
  const { locale } = useParts();
  return { t: lineCopy(locale), locale };
}
