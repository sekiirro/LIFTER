import Link from 'next/link';
import { Apple, ClipboardList, Plus } from 'lucide-react';
import { PageHeader } from '../ds/PageHeader';
import type { ReactNode } from 'react';
import { dirFor, type Locale } from '../../lib/design/preferences';
import { templatesHref } from '../../lib/food-library/model';
import './food-library.css';

export type FoodTab = 'foods' | 'templates' | 'new';

export function FoodLibraryFrame({
  locale,
  workspaceId,
  tab,
  title,
  subtitle,
  actions,
  back,
  children,
  templateCount,
  onSavedNavigate,
}: {
  locale: Locale;
  workspaceId: string | null;
  tab: FoodTab | null;
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  back?: ReactNode;
  children: ReactNode;
  templateCount?: number;
  onSavedNavigate?: (event: { preventDefault: () => void }) => void;
}) {
  const templates = tab === 'templates' || tab === 'new';
  return (
    <main
      dir={dirFor(locale)}
      className="nutrition-library"
      data-library-directory={
        tab === 'foods' || tab === 'templates' || undefined
      }
    >
      <PageHeader
        icon={templates ? <ClipboardList /> : <Apple />}
        title={title}
        subtitle={subtitle}
        eyebrow={back}
        actions={
          templates || actions ? (
            <>
              {templates && (
                <nav className="fl-tabs" aria-label={title}>
                  <Link
                    href={templatesHref(workspaceId)}
                    onNavigate={onSavedNavigate}
                    aria-current={tab === 'templates' ? 'page' : undefined}
                  >
                    {locale === 'ar' ? 'القوالب المحفوظة' : 'Saved templates'}
                    {templateCount !== undefined && (
                      <small>{templateCount}</small>
                    )}
                  </Link>
                  <Link
                    href={templatesHref(workspaceId, 'new')}
                    aria-current={tab === 'new' ? 'page' : undefined}
                    className={
                      tab === 'templates' ? 'fl-cta-primary' : undefined
                    }
                  >
                    <Plus size={14} aria-hidden />
                    {locale === 'ar' ? 'قالب جديد' : 'New template'}
                  </Link>
                </nav>
              )}
              {actions && <div className="fl-head-actions">{actions}</div>}
            </>
          ) : null
        }
      />
      {children}
    </main>
  );
}
