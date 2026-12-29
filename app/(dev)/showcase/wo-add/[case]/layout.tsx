import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import {
  Sample,
  type Scene,
} from '../../../../../components/people-in/showcase/Sample';
import { phoneCountryOptions } from '../../../../../lib/client-accounts/phone';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { isShowcaseEnabled } from '../../../../../lib/design/showcase';
import '../../../../../components/ds/ds.css';
import '../../../../../components/po/shell/po-shell.css';

const CASES = [
  'busy',
  'lost',
  'lost-out',
  'gone',
  'cut',
  'none',
  'blue',
  'days',
  'po',
];

/** Bringing people in, on invented people. 404 unless LIFTER_SHOWCASE=1. */
export default async function Layout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ case: string }>;
}) {
  if (!isShowcaseEnabled(process.env)) notFound();
  const { case: scene } = await params;
  if (!CASES.includes(scene)) notFound();
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  return (
    <Suspense fallback={null}>
      <Sample
        key={scene}
        scene={scene as Scene}
        countries={phoneCountryOptions(locale)}
      >
        {children}
      </Sample>
    </Suspense>
  );
}
