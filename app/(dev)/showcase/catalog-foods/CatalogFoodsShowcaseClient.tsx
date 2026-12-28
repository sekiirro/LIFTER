'use client';

import { useState } from 'react';
import { DuplicateReview } from '../../../../components/catalog/DuplicateReview';
import { getMessages } from '../../../../lib/i18n';
import type { Locale } from '../../../../lib/design/preferences';
import type { DuplicateCandidate } from '../../../../lib/catalog/food-editor';

const candidates: DuplicateCandidate[] = [
  {
    id: 'fixture-food-1',
    names: { ar: 'أرز مطبوخ', en: 'Cooked rice' },
    basis: 'g',
    kcal: 130,
  },
];

export function CatalogFoodsShowcaseClient({
  locale,
  state,
}: {
  locale: Locale;
  state?: string;
}) {
  const messages = getMessages(locale);
  const [selected, setSelected] = useState<DuplicateCandidate | null>(null);
  if (state === 'exact' || state === 'near')
    return (
      <>
        {selected && (
          <p role="status">
            {messages['catalog.duplicateExistingSelected']}{' '}
            {selected.names[locale]}
          </p>
        )}
        <DuplicateReview
          locale={locale}
          role="trainer"
          state={state}
          candidates={candidates}
          onSelectExisting={(candidate) => setSelected(candidate)}
        />
      </>
    );
  return null;
}
