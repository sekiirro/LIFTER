/* Showcase only: the page the Lab's Back leads to. In LIFTER that is the client's own page. */
import Link from 'next/link';
import { HOME, OMAR } from './client';

export function SampleClients({ locale }: { locale: 'ar' | 'en' }) {
  return (
    <main
      className="ec ec-clients"
      lang={locale}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
    >
      <h1>{locale === 'ar' ? 'العملاء' : 'Clients'}</h1>
      <ul>
        {[
          { c: OMAR, scene: 'omar' },
          { c: HOME, scene: 'home' },
        ].map(({ c, scene }) => (
          <li key={c.id}>
            <Link
              href={`/showcase/exercise-lab/${scene}/clients/omar?workspace=ws-nile`}
            >
              <b>{c.name[locale]}</b>
              <small>{c.goal[locale]}</small>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
