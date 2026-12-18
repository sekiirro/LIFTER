'use client';

import { CircleCheck, Search } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import {
  assignNutritionDraft,
  readNutritionAssignmentContext,
} from '../../app/(app)/food-library/actions';
import type { Locale } from '../../lib/design/preferences';
import {
  searchAssignClientsAction,
  type AssignClient,
} from '../workout-templates/actions';
import { Skeleton } from '../ds/Skeleton';
import { ResponsiveDialog } from '../ui/ResponsiveDialog';
import { buttonVariants } from '../ds/Button';
import { EnergyBar } from './LibraryPanels';
import { nutritionCopy } from './nutrition-copy';
import { templateNumber, type TemplateRowView } from './TemplateInspector';

export function AssignNutritionDialog({
  locale,
  workspaceId,
  template,
  onClose,
}: {
  locale: Locale;
  workspaceId: string;
  template: TemplateRowView;
  onClose: () => void;
}) {
  const c = nutritionCopy(locale);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [found, setFound] = useState<Awaited<
    ReturnType<typeof searchAssignClientsAction>
  > | null>(null);
  const [client, setClient] = useState<AssignClient | null>(null);
  const [context, setContext] = useState<Awaited<
    ReturnType<typeof readNutritionAssignmentContext>
  > | null>(null);
  const [status, setStatus] = useState<'idle' | 'busy' | 'error' | 'success'>(
    'idle',
  );
  const [planId, setPlanId] = useState<string>();
  const operations = useRef(new Map<string, string>());
  const saving = useRef(false);
  const clients = useRef<HTMLDivElement>(null);
  const average = template.preview?.average;
  const active =
    context?.active[locale] || context?.active.en || context?.active.ar;

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(
      async () => {
        const result = await searchAssignClientsAction({
          workspaceId,
          query,
          page,
        }).catch(() => ({ status: 'unavailable' as const }));
        if (!cancelled) setFound(result);
      },
      query ? 250 : 0,
    );
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [workspaceId, query, page]);

  useEffect(() => {
    if (!client) return;
    let cancelled = false;
    void readNutritionAssignmentContext({
      workspaceId,
      clientId: client.clientId,
    })
      .then((result) => {
        if (!cancelled) setContext(result);
      })
      .catch(() => {
        if (!cancelled) setContext(null);
      });
    return () => {
      cancelled = true;
    };
  }, [workspaceId, client]);

  async function assign() {
    if (!client || saving.current) return;
    const key = operations.current.get(client.clientId) ?? crypto.randomUUID();
    operations.current.set(client.clientId, key);
    saving.current = true;
    setStatus('busy');
    const result = await assignNutritionDraft({
      workspaceId,
      clientId: client.clientId,
      templateId: template.id,
      version: template.version,
      operationKey: key,
    }).catch(() => null);
    saving.current = false;
    if (!result) {
      setStatus('error');
      return;
    }
    setPlanId(result);
    setStatus('success');
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(next) => {
        if (!next && status !== 'busy') onClose();
      }}
      title={c.assign}
      className="fl-assign-dialog"
      description={
        locale === 'ar'
          ? 'العميل هياخد نسخة خاصة بيه من القالب ده.'
          : 'The client gets an independent copy of this template.'
      }
      closeLabel={c.close}
    >
      <div
        className="nutrition-library fl-assignment"
        dir={locale === 'ar' ? 'rtl' : 'ltr'}
      >
        <div className="fl-assignment-summary">
          <div>
            <strong>
              <bdi>{template.name}</bdi>
            </strong>
            <p className="fl-caption">
              {c.version} {template.version}
            </p>
          </div>
          {average && (
            <div>
              <bdi>{templateNumber(average.kcal, locale)} kcal</bdi>
              <EnergyBar values={average} />
            </div>
          )}
        </div>
        {status === 'success' && client && planId ? (
          <div role="status" className="fl-assignment-success">
            <CircleCheck size={40} />
            <strong>
              {locale === 'ar' ? 'المسودة اتعملت' : 'Draft created'}
            </strong>
            <Link
              className={buttonVariants({ variant: 'filled', size: 'md' })}
              href={`/clients/${client.clientId}?workspace=${workspaceId}&tab=nutrition&plan=${planId}`}
            >
              {locale === 'ar' ? 'افتح المسودة' : 'Open draft'}
              <button
                type="button"
                className={buttonVariants({ variant: 'gray', size: 'md' })}
                onClick={() => {
                  setClient(null);
                  setContext(null);
                  setPlanId(undefined);
                  setStatus('idle');
                }}
              >
                {locale === 'ar'
                  ? 'عيّن لعميل تاني'
                  : 'Assign to another client'}
              </button>{' '}
            </Link>
          </div>
        ) : (
          <>
            <label className="fl-search">
              <Search size={16} aria-hidden />
              <input
                type="search"
                aria-label={c.searchClients}
                placeholder={c.searchClients}
                disabled={status === 'busy'}
                value={query}
                onKeyDown={(event) => {
                  if (event.key !== 'ArrowDown') return;
                  const next =
                    clients.current?.querySelector<HTMLButtonElement>(
                      'button[aria-pressed=true], button:first-child',
                    );
                  if (next) {
                    event.preventDefault();
                    next.focus();
                  }
                }}
                onChange={(event) => {
                  setFound(null);
                  setPage(1);
                  setQuery(event.currentTarget.value);
                }}
              />
            </label>
            <div
              className="fl-assignment-clients"
              ref={clients}
              aria-busy={found === null}
              onKeyDown={(event) => {
                if (
                  !(event.target instanceof HTMLButtonElement) ||
                  !['ArrowDown', 'ArrowUp'].includes(event.key)
                )
                  return;
                const sibling =
                  event.key === 'ArrowDown'
                    ? event.target.nextElementSibling
                    : event.target.previousElementSibling;
                if (sibling instanceof HTMLButtonElement) {
                  event.preventDefault();
                  sibling.focus();
                }
              }}
            >
              {found === null &&
                Array.from({ length: 4 }, (_, index) => (
                  <div
                    className="flex min-h-12 items-center gap-3 p-2"
                    key={index}
                    aria-hidden
                  >
                    <Skeleton className="size-8 rounded-full" />
                    <Skeleton className="h-4 w-36" />
                  </div>
                ))}
              {found?.status === 'ok' &&
                found.clients.map((row) => (
                  <button
                    type="button"
                    key={row.clientId}
                    aria-pressed={client?.clientId === row.clientId}
                    disabled={status === 'busy'}
                    onClick={() => {
                      setContext(null);
                      setClient(row);
                      setStatus('idle');
                    }}
                  >
                    <span className="fl-avatar">{Array.from(row.name)[0]}</span>
                    <span>
                      <bdi>
                        <strong>{row.name}</strong>
                      </bdi>
                      <small>{row.code}</small>
                    </span>
                    {client?.clientId === row.clientId && (
                      <CircleCheck size={18} className="fl-client-check" />
                    )}
                  </button>
                ))}
              {found?.status === 'ok' && !found.clients.length && (
                <p className="fl-caption">
                  {locale === 'ar'
                    ? 'مفيش عملاء مطابقين'
                    : 'No matching clients'}
                </p>
              )}
              {found && found.status !== 'ok' && (
                <p className="fl-warning" role="status">
                  {c.unavailable}
                </p>
              )}
            </div>
            {(page > 1 || (found?.status === 'ok' && found.hasMore)) && (
              <div className="fl-chips">
                <button
                  className="fl-chip"
                  type="button"
                  disabled={page === 1 || status === 'busy'}
                  onClick={() => setPage(page - 1)}
                >
                  {locale === 'ar' ? 'السابق' : 'Previous'}
                </button>
                <button
                  className="fl-chip"
                  type="button"
                  disabled={
                    !(found?.status === 'ok' && found.hasMore) ||
                    status === 'busy'
                  }
                  onClick={() => setPage(page + 1)}
                >
                  {locale === 'ar' ? 'التالي' : 'Next'}
                </button>
              </div>
            )}
            {client && (
              <div className="fl-assignment-summary">
                <div>
                  <strong>{c.assignDraft}</strong>
                  <p className="fl-caption">{c.activePlan}</p>
                </div>
                {context && (
                  <div className="fl-caption">
                    {active && (
                      <p>
                        <bdi>{active}</bdi>
                      </p>
                    )}
                    {context.drafts > 0 && (
                      <p>
                        {locale === 'ar'
                          ? 'العميل عنده مسودة بالفعل'
                          : 'This client already has a draft.'}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
            {status === 'error' && (
              <p className="fl-warning" role="alert">
                {locale === 'ar'
                  ? 'مقدرناش نعمل المسودة. جرّب تاني.'
                  : 'Could not create the draft. Try again.'}
              </p>
            )}
            <div className="fl-chips justify-end">
              <button
                type="button"
                className={buttonVariants({ variant: 'gray', size: 'md' })}
                onClick={onClose}
                disabled={status === 'busy'}
              >
                {c.close}
              </button>
              <button
                type="button"
                className={buttonVariants({ variant: 'filled', size: 'md' })}
                onClick={() => void assign()}
                disabled={!client || status === 'busy'}
              >
                {status === 'busy' ? (
                  locale === 'ar' ? (
                    'جاري الحفظ…'
                  ) : (
                    'Saving…'
                  )
                ) : client ? (
                  <>
                    {c.assign} <bdi>{client.name}</bdi>
                  </>
                ) : (
                  c.assign
                )}
              </button>
            </div>
          </>
        )}
      </div>
    </ResponsiveDialog>
  );
}
