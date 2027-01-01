'use client';
/** One of the ticked clients can no longer be opened: the next one opens instead, and says so. */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { fileHref, listHref, TABS } from '../../po/clients/Record';
import type { Tab } from '../../po/clients/steps';
import { useShellCopy } from '../../shell/wo/hooks';
import { goneWords, skip } from '../clients/chosen';

export function GoneChosen({
  id,
  ws,
  list,
  tab,
}: {
  id: string;
  ws: string;
  list: string;
  tab: string | undefined;
}) {
  const ar = useShellCopy().locale === 'ar',
    router = useRouter(),
    [last, setLast] = useState(false);
  useEffect(() => {
    const now = skip(id),
      to = TABS.includes(tab as Tab) ? (tab as Tab) : 'overview';
    if (now)
      router.replace(fileHref(now[0], now[1], to, list, null), {
        scroll: false,
      });
    // eslint-disable-next-line react-hooks/set-state-in-effect -- only the browser knows who was chosen
    else setLast(true);
  }, [id, list, router, tab]);
  return (
    <main className="cx" aria-busy={!last || undefined}>
      {last && (
        <p className="cx-left" role="status">
          <span>
            {goneWords(null, ar)}{' '}
            <Link href={listHref(list, ws)}>
              {ar ? 'ارجع للعملاء' : 'Back to Clients'}
            </Link>
          </span>
        </p>
      )}
    </main>
  );
}
