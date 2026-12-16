import Link from 'next/link';
import type { ReactNode } from 'react';
import { cookies } from 'next/headers';
import { cpCopy } from '../../../lib/client-portal/copy';
import { LOCALE_COOKIE, parseLocale } from '../../../lib/design/preferences';
import { CpPreferences } from '../core/CpPreferences';
import { BrandScope } from '../../ui/BrandScope';
import { CpRoot } from '../core/CpRoot';
import styles from './PreviewFrame.module.css';

export type PreviewState = { id: string; label: string };

/**
 * Showcase-only frame: synthetic-data banner, state switcher (every state one
 * click away) and preference toggles. Real routes never render this.
 */
export async function PreviewFrame({
  title,
  banner,
  basePath,
  states,
  active,
  brand,
  children,
}: {
  title: string;
  banner: string;
  basePath: string;
  states: readonly PreviewState[];
  active: string;
  brand?: string;
  children: ReactNode;
}) {
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  const t = cpCopy(locale);
  return (
    <BrandScope color={brand}>
      <CpRoot>
        <div
          className={styles.bar}
          role="region"
          aria-label={banner}
          data-preview-bar=""
        >
          <span className={styles.badge}>{banner}</span>
          <Link href="/showcase/client" className={styles.home}>
            {title}
          </Link>
          <nav className={styles.states} aria-label="States">
            {states.map((s) => (
              <Link
                key={s.id}
                href={`${basePath}?state=${s.id}${brand ? `&brand=${encodeURIComponent(brand)}` : ''}`}
                aria-current={s.id === active ? 'page' : undefined}
                className={styles.state}
                scroll={false}
              >
                {s.label}
              </Link>
            ))}
          </nav>
          <div className={styles.prefs}>
            <CpPreferences
              locale={locale}
              labels={{
                language: t('prefs.language'),
                switchTo: t('prefs.switchTo'),
                dark: t('prefs.dark'),
                light: t('prefs.light'),
              }}
            />
          </div>
        </div>
        {children}
      </CpRoot>
    </BrandScope>
  );
}
