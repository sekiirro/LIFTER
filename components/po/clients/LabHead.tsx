'use client';

/** In a Lab the client's own header folds into the bar above it. Nothing of this page's styles reaches the Labs. */
import type { PlaceInList } from '../../../lib/client-directory/owner-list.server';
import { CompactClientHeader } from '../../client-record/CompactClientHeader';
import { StatusPill, type StatusKey } from '../../ds/StatusPill';
import { useShellCopy } from '../../shell/wo/hooks';
import { sayIn } from './kit';
import { LabBar } from './LabBar';
import type { Life } from './model';
import {
  fileHref,
  lifeWords,
  sectionNames,
  TABS,
  wayBack,
  type From,
} from './Record';

const TONE: Record<string, StatusKey> = {
  pending_approval: 'pending',
  active: 'active',
  expiring: 'expiring',
  expired: 'expired',
  frozen: 'frozen',
};
export function LabHead({
  id,
  ws,
  name,
  life,
  tab,
  list,
  from,
  place,
}: {
  id: string;
  ws: string;
  name: string;
  life: Life;
  tab: 'nutrition' | 'workout';
  list: string;
  from: From;
  place: PlaceInList | null;
}) {
  const { locale } = useShellCopy(),
    { t, n } = sayIn(locale),
    names = sectionNames(t),
    word = lifeWords(sayIn(locale))[life];
  const step = (x: PlaceInList['prev'] | undefined, l: string) =>
    x
      ? {
          href: fileHref(x.id, x.ws, tab, list, from),
          label: `${l}: ${x.name}`,
        }
      : null;
  const back = {
      href: wayBack(list, ws, id, from),
      label:
        from === 'priority'
          ? t('Priorities', 'الأولويات')
          : t('Clients', 'العملاء'),
    },
    tabs = TABS.map((x) => ({
      id: x,
      label: names[x],
      href: fileHref(id, ws, x, list, from),
    })),
    prev = step(place?.prev, t('Previous', 'السابق')),
    next = step(place?.next, t('Next', 'التالي'));
  return (
    <>
      <LabBar
        rtl={locale === 'ar'}
        back={back}
        name={name}
        tabs={tabs}
        active={tab}
        label={t('Section', 'القسم')}
        prev={prev}
        next={next}
      />
      <CompactClientHeader
        rtl={locale === 'ar'}
        back={back}
        name={name}
        status={
          <StatusPill status={TONE[life] ?? 'awaitingActivation'}>
            {word}
          </StatusPill>
        }
        tabs={tabs}
        active={tab}
        tabsLabel={t('Sections', 'الأقسام')}
        prev={prev}
        next={next}
        position={
          place?.position
            ? t(
                `${n(place.position)} of ${n(place.total)}`,
                `${n(place.position)} من ${n(place.total)}`,
              )
            : null
        }
        orderLabel={t('Clients in this list', 'العملاء اللي في القايمة')}
      />
    </>
  );
}
