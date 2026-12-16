'use client';

import { CircleCheck, Search } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ResponsiveDialog } from '../ui/ResponsiveDialog';
import {
  assignTemplateAction,
  readAssignContextAction,
  searchAssignClientsAction,
  type AssignClient,
  type AssignContext,
} from './actions';
import type { Copy } from './copy';
import type { Template } from './model';
import { Ribbon } from './parts';
import styles from './templates.module.css';

type Found = { clients: AssignClient[]; page: number; hasMore: boolean };

export function AssignDialog({
  workspaceId,
  template,
  scale,
  t,
  onClose,
}: {
  workspaceId: string;
  template: Template;
  scale: number;
  t: Copy;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<Found | 'failed' | null>(null);
  const [client, setClient] = useState<AssignClient | null>(null);
  const [context, setContext] = useState<AssignContext | 'failed' | null>(null);
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  const [planId, setPlanId] = useState<string | null>(null);
  // One key per chosen client: a retry resumes the same draft, never a second one.
  const operation = useRef('');
  const picked = useRef('');
  const request = useRef(0);
  const inFlight = useRef(false);

  const search = async (q: string, page: number, previous: AssignClient[]) => {
    const current = ++request.current;
    const result = await searchAssignClientsAction({
      workspaceId,
      query: q,
      page,
    }).catch(() => ({ status: 'unavailable' as const }));
    if (current !== request.current) return;
    setFound(
      result.status === 'ok'
        ? {
            clients: [...previous, ...result.clients],
            page,
            hasMore: result.hasMore,
          }
        : 'failed',
    );
  };

  useEffect(() => {
    const timer = setTimeout(() => void search(query, 1, []), query ? 250 : 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- search is stable for this workspace
  }, [query, workspaceId]);

  const pick = async (next: AssignClient) => {
    picked.current = next.clientId;
    operation.current = crypto.randomUUID();
    setClient(next);
    setContext(null);
    setState('idle');
    const result = await readAssignContextAction({
      workspaceId,
      clientId: next.clientId,
      name: next.name,
    }).catch(() => ({ status: 'unavailable' as const }));
    if (picked.current === next.clientId)
      setContext(result.status === 'ok' ? result : 'failed');
  };

  const confirm = async () => {
    if (!client || inFlight.current) return;
    inFlight.current = true;
    setState('busy');
    const result = await assignTemplateAction({
      workspaceId,
      clientId: client.clientId,
      templateId: template.id,
      version: template.version,
      title: template.title,
      operationKey: operation.current,
    }).catch(() => ({ status: 'unavailable' as const }));
    inFlight.current = false;
    if (result.status === 'ok') {
      setPlanId(result.planId);
      setState('idle');
    } else setState('failed');
  };

  const planName = (title: string) => title || t('unnamedPlan');
  const sameName =
    context && context !== 'failed'
      ? [...context.drafts, context.activePlan].some(
          (title) => title?.trim() === template.title.trim(),
        )
      : false;

  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => {
        if (!open && state !== 'busy') onClose();
      }}
      title={t('assignTitle')}
      closeLabel={t('close')}
      className={styles.assignDialog}
      mobileBottom
    >
      <div className={styles.assignSummary}>
        <div>
          <strong>
            <bdi>{template.title}</bdi>
          </strong>
          <span>
            {t('rowMeta', {
              days: template.trainingDays,
              rest: template.restDays,
              exercises: template.exerciseCount,
              sets: template.sets,
            })}
          </span>
        </div>
        <Ribbon days={template.days} scale={scale} t={t} />
      </div>

      {planId && client ? (
        <div className={styles.success} role="status">
          <CircleCheck size={40} aria-hidden />
          <p>{t('assigned', { client: client.name })}</p>
          <div>
            <button
              type="button"
              className={styles.plain}
              onClick={() => {
                picked.current = '';
                setPlanId(null);
                setClient(null);
                setContext(null);
              }}
            >
              {t('another')}
            </button>
            <Link
              className={styles.confirm}
              href={`/clients/${client.clientId}?workspace=${workspaceId}&tab=workout&plan=${planId}`}
            >
              {t('openClient')}
            </Link>
          </div>
        </div>
      ) : !template.days.length ? (
        <p className={styles.muted}>{t('emptyTemplate')}</p>
      ) : (
        <div className={styles.assignGrid}>
          <div className={styles.clientColumn}>
            <label className={styles.search}>
              <Search size={16} aria-hidden />
              <input
                type="search"
                value={query}
                maxLength={100}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t('assignSearch')}
                aria-label={t('assignSearch')}
              />
            </label>
            <div className={styles.clients}>
              {found === 'failed' ? (
                <p role="alert">{t('loadFailed')}</p>
              ) : !found ? (
                <div className={styles.skeleton} aria-busy="true" />
              ) : !found.clients.length ? (
                <p className={styles.muted}>{t('assignNoClients')}</p>
              ) : (
                <ul>
                  {found.clients.map((row) => (
                    <li key={row.clientId}>
                      <button
                        type="button"
                        aria-pressed={client?.clientId === row.clientId}
                        disabled={state === 'busy'}
                        onClick={() => void pick(row)}
                      >
                        <bdi>{row.name}</bdi>
                        {row.code ? <span dir="ltr">{row.code}</span> : null}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {found && found !== 'failed' && found.hasMore ? (
                <button
                  type="button"
                  className={styles.plain}
                  onClick={() =>
                    void search(query, found.page + 1, found.clients)
                  }
                >
                  {t('assignMore')}
                </button>
              ) : null}
            </div>
          </div>
          <div className={styles.impact} aria-live="polite">
            {!client ? (
              <p className={styles.muted}>{t('assignPick')}</p>
            ) : context === 'failed' ? (
              <p role="alert">{t('loadFailed')}</p>
            ) : !context ? (
              <div className={styles.skeleton} aria-busy="true" />
            ) : (
              <>
                <h3>
                  <bdi>{client.name}</bdi>
                </h3>
                <dl>
                  <dt>{t('trainer')}</dt>
                  <dd>{context.trainer ?? t('noTrainer')}</dd>
                  <dt>{t('activePlan')}</dt>
                  <dd>
                    {context.activePlan === null
                      ? t('noActivePlan')
                      : planName(context.activePlan)}
                  </dd>
                  {context.drafts.length ? (
                    <>
                      <dt>{t('drafts')}</dt>
                      <dd>{context.drafts.map(planName).join('، ')}</dd>
                    </>
                  ) : null}
                </dl>
                <p>
                  {t('impact', { name: template.title, client: client.name })}
                </p>
                {sameName ? (
                  <p className={styles.warning}>{t('sameName')}</p>
                ) : null}
                {state === 'failed' ? (
                  <p className={styles.warning} role="alert">
                    {t('assignFailed')}
                  </p>
                ) : null}
                <button
                  type="button"
                  className={styles.confirm}
                  disabled={state === 'busy'}
                  onClick={() => void confirm()}
                >
                  {state === 'busy' ? t('creating') : t('confirm')}
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </ResponsiveDialog>
  );
}
