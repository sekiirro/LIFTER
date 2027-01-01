'use client';

/*
 * P04c C10 empty directory (arihantcodes table-empty, "Overlay" variant): the table keeps its real column header and six ghost
 * rows so the shape of the page is visible; the overlay fades in over them with the upstream spring and carries the two actions
 * of CT-LD-2: Add Client and CSV Import. Adapted to the Apple tokens; icons are lucide (upstream inlines Iconly paths).
 */
import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion, useReducedMotion } from 'motion/react';
import { FileText, Plus, Upload } from 'lucide-react';
import type { Locale } from '../../lib/design/preferences';
import { clientsActionsCopy } from '../../lib/client-directory/table-actions-copy';
import { clientsTableCopy } from '../../lib/client-directory/table-copy';
import { CLIENT_COLUMNS } from '../../lib/client-directory/table-columns';
import { buttonVariants } from '../ds/Button';
import { useAddPeople } from '../people-in/add/ask';
import './clients-table.css';

const SPRING_FLUID = { type: 'spring', stiffness: 300, damping: 30 } as const;

export function ClientsEmptyState({
  locale,
  workspaceId,
  canAdd,
  body,
}: {
  locale: Locale;
  workspaceId: string;
  canAdd: boolean;
  /** What to say to somebody who cannot add clients. */
  body?: string;
}) {
  const copy = clientsActionsCopy(locale);
  const tableCopy = clientsTableCopy(locale);
  const reduced = Boolean(useReducedMotion());
  const router = useRouter();
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const adding = useAddPeople();
  /* The first client ever: the page asks again and becomes the list. */
  const came = adding?.came ?? 0;
  const had = useRef(came);
  useEffect(() => {
    if (had.current === came) return;
    had.current = came;
    router.refresh();
  }, [came, router]);
  const columns = CLIENT_COLUMNS.filter(
    /* One gym is empty here, so no column says which. */
    (column) => column.id !== 'client' && column.id !== 'workspace',
  );
  return (
    <section
      className="ct-empty"
      dir={dir}
      data-testid="clients-empty"
      aria-label={tableCopy.tableLabel}
    >
      <div className="ct-empty-head" aria-hidden="true">
        <span>{tableCopy.columns.client}</span>
        {columns.map((column) => (
          <span key={column.id}>{tableCopy.columns[column.id]}</span>
        ))}
      </div>
      <div className="ct-empty-ghosts" aria-hidden="true">
        {Array.from({ length: 6 }).map((_, index) => (
          <div className="ct-empty-ghost" key={index}>
            {Array.from({ length: columns.length + 1 }).map((__, cell) => (
              <motion.span
                key={cell}
                initial={{ opacity: 0 }}
                animate={{ opacity: Math.max(0.1, 0.34 - index * 0.05) }}
                transition={reduced ? { duration: 0 } : SPRING_FLUID}
              />
            ))}
          </div>
        ))}
      </div>
      <motion.div
        className="ct-empty-overlay"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={reduced ? { duration: 0 } : SPRING_FLUID}
      >
        <div className="ct-empty-card">
          <span className="ct-empty-medallion" aria-hidden="true">
            <FileText />
          </span>
          <h2 className="ct-empty-title">{copy.empty.title}</h2>
          <p className="ct-empty-body">{body ?? copy.empty.description}</p>
          {canAdd ? (
            <div className="ct-empty-actions">
              {adding ? (
                <button
                  type="button"
                  className={buttonVariants({ variant: 'filled', size: 'md' })}
                  aria-haspopup="dialog"
                  onPointerEnter={adding.near}
                  onClick={(e) =>
                    adding.open('client', e.currentTarget, !e.detail)
                  }
                >
                  <Plus size={16} aria-hidden />
                  <span data-words>{copy.empty.add}</span>
                </button>
              ) : (
                <Link
                  className={buttonVariants({ variant: 'filled', size: 'md' })}
                  href={`/clients/add?workspace=${workspaceId}`}
                >
                  <Plus size={16} aria-hidden />
                  {copy.empty.add}
                </Link>
              )}
              {adding ? (
                <button
                  type="button"
                  className={buttonVariants({ variant: 'gray', size: 'md' })}
                  aria-haspopup="dialog"
                  onPointerEnter={adding.near}
                  onClick={(e) =>
                    adding.open('sheet', e.currentTarget, !e.detail)
                  }
                >
                  <Upload size={16} aria-hidden />
                  <span data-words>{copy.empty.import}</span>
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </motion.div>
    </section>
  );
}
