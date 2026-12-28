'use client';

/* A template goes to one client or to several, one after the other. Each client opens in place: what they have now, what
   will be added, and the draft once it is there. */
import { Check, ChevronDown, Search } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ResponsiveDialog } from '../ui/ResponsiveDialog';
import { DayMarks } from '../workout-lab/Marks';
import {
  assignTemplateAction,
  readAssignContextAction,
  searchAssignClientsAction,
  type AssignClient,
  type AssignContext,
} from './actions';
import type { Copy } from './copy';
import type { Template } from './model';
import styles from './send.module.css';

/** Where the clients come from and where the draft goes. The showcase has its own. */
const SERVER = {
  search: searchAssignClientsAction,
  read: readAssignContextAction,
  assign: assignTemplateAction,
};

type Found = { clients: AssignClient[]; page: number; hasMore: boolean };
type One = {
  context?: AssignContext | 'failed';
  state: 'idle' | 'busy' | 'failed';
  /** One key per client: a retry goes on with the same draft, never a second one. */
  key: string;
  planId?: string;
};

export function SendTemplate({
  workspaceId,
  template,
  t,
  api = SERVER,
  onClose,
}: {
  workspaceId: string;
  template: Template;
  t: Copy;
  api?: typeof SERVER;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<Found | 'failed' | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [known, setKnown] = useState<Record<string, One>>({});
  const request = useRef(0);
  const inFlight = useRef(false);
  const busy = Object.values(known).some((one) => one.state === 'busy');

  const search = async (q: string, page: number, previous: AssignClient[]) => {
    const current = ++request.current;
    const result = await api
      .search({ workspaceId, query: q, page })
      .catch(() => ({ status: 'unavailable' as const }));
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

  const learn = (id: string, patch: Partial<One>) =>
    setKnown((all) => ({
      ...all,
      [id]: {
        state: 'idle',
        key: crypto.randomUUID(),
        ...all[id],
        ...patch,
      },
    }));
  const show = async (client: AssignClient) => {
    const id = client.clientId;
    if (open === id) return setOpen(null);
    setOpen(id);
    const have = known[id]?.context;
    if (have && have !== 'failed') return;
    learn(id, { context: undefined });
    const result = await api
      .read({ workspaceId, clientId: id, name: client.name })
      .catch(() => ({ status: 'unavailable' as const }));
    learn(id, { context: result.status === 'ok' ? result : 'failed' });
  };
  const send = async (client: AssignClient) => {
    const id = client.clientId,
      one = known[id];
    if (!one || inFlight.current) return;
    inFlight.current = true;
    learn(id, { state: 'busy' });
    const result = await api
      .assign({
        workspaceId,
        clientId: id,
        templateId: template.id,
        version: template.version,
        title: template.title,
        operationKey: one.key,
      })
      .catch(() => ({ status: 'unavailable' as const }));
    inFlight.current = false;
    learn(
      id,
      result.status === 'ok'
        ? { state: 'idle', planId: result.planId }
        : { state: 'failed' },
    );
  };

  return (
    <ResponsiveDialog
      open
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
      title={t('assignTitle')}
      closeLabel={t('close')}
      className={styles.window}
      mobileBottom
    >
      <div className={styles.what}>
        <span aria-hidden>
          {template.days.slice(0, 7).map((day) => (
            <i key={day.id}>
              <DayMarks
                sets={day.sets}
                per={4}
                w={1.5}
                h={4}
                gap={1.25}
                lines={5}
              />
            </i>
          ))}
        </span>
        <div>
          <strong dir="auto">{template.title}</strong>
          <small>
            {t('rowMeta', {
              days: template.trainingDays,
              rest: template.restDays,
              exercises: template.exerciseCount,
              sets: template.sets,
            })}
          </small>
        </div>
      </div>
      {!template.days.length ? (
        <p className={styles.quiet}>{t('emptyTemplate')}</p>
      ) : (
        <>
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
              <p className={styles.quiet}>{t('assignNoClients')}</p>
            ) : (
              <ul>
                {found.clients.map((client) => (
                  <Client
                    key={client.clientId}
                    client={client}
                    one={known[client.clientId]}
                    open={open === client.clientId}
                    title={template.title}
                    href={(plan) =>
                      `/clients/${client.clientId}?workspace=${workspaceId}&tab=workout&plan=${plan}`
                    }
                    t={t}
                    onOpen={() => void show(client)}
                    onSend={() => void send(client)}
                  />
                ))}
              </ul>
            )}
            {found && found !== 'failed' && found.hasMore ? (
              <button
                type="button"
                className={styles.more}
                onClick={() =>
                  void search(query, found.page + 1, found.clients)
                }
              >
                {t('assignMore')}
              </button>
            ) : null}
          </div>
        </>
      )}
    </ResponsiveDialog>
  );
}

function Client({
  client,
  one,
  open,
  title,
  href,
  t,
  onOpen,
  onSend,
}: {
  client: AssignClient;
  one?: One;
  open: boolean;
  title: string;
  href: (planId: string) => string;
  t: Copy;
  onOpen: () => void;
  onSend: () => void;
}) {
  const id = `assign-${client.clientId}`;
  const context = one?.context;
  const named = (plan: string) => plan || t('unnamedPlan');
  const same =
    context && context !== 'failed'
      ? [...context.drafts, context.activePlan].some(
          (plan) => plan?.trim() === title.trim(),
        )
      : false;
  return (
    <li data-open={open ? '' : undefined}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={onOpen}
      >
        <bdi>{client.name}</bdi>
        {client.code ? <small dir="ltr">{client.code}</small> : null}
        {one?.planId ? (
          <Check size={16} aria-label={t('sendDone')} />
        ) : (
          <ChevronDown size={16} aria-hidden />
        )}
      </button>
      <div id={id} hidden={!open} aria-live="polite">
        {one?.planId ? (
          <p className={styles.assigned}>
            <span>{t('assigned', { client: client.name })}</span>
            <Link className={styles.go} href={href(one.planId)}>
              {t('sendOpen')}
            </Link>
          </p>
        ) : context === 'failed' ? (
          <p role="alert">{t('loadFailed')}</p>
        ) : !context ? (
          <div className={styles.skeleton} aria-busy="true" />
        ) : (
          <>
            <dl>
              <dt>{t('activePlan')}</dt>
              <dd dir="auto">
                {context.activePlan === null
                  ? t('noActivePlan')
                  : named(context.activePlan)}
              </dd>
              {context.drafts.length ? (
                <>
                  <dt>{t('drafts')}</dt>
                  <dd dir="auto">{context.drafts.map(named).join('، ')}</dd>
                </>
              ) : null}
              <dt>{t('trainer')}</dt>
              <dd dir="auto">{context.trainer ?? t('noTrainer')}</dd>
            </dl>
            <p>{t('sendImpact', { name: title, client: client.name })}</p>
            {same ? <p className={styles.warning}>{t('sameName')}</p> : null}
            {one?.state === 'failed' ? (
              <p className={styles.warning} role="alert">
                {t('assignFailed')}
              </p>
            ) : null}
            <button
              type="button"
              className={styles.go}
              disabled={one?.state === 'busy'}
              onClick={onSend}
            >
              {one?.state === 'busy' ? t('creating') : t('confirm')}
            </button>
          </>
        )}
      </div>
    </li>
  );
}
