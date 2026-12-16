'use client';

/*
 * Food-replacement requests inbox (T8-1). List + detail (inbox pattern). The detail answers:
 * who asked, about which plan/day/meal/food, in their words, what alternatives already exist, and
 * what state the request is in. Adding an alternative happens in the Nutrition Lab (existing draft
 * → Ready & Publish workflow); "added to draft" is never presented as available to the client.
 */
import {
  ArrowLeft,
  CircleCheck,
  CircleDashed,
  CircleSlash,
  Clock,
  ExternalLink,
  FilePen,
  Undo2,
  UtensilsCrossed,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useClock } from '../../../lib/trainer-portal/hooks';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '../../ds/Overlays';
import { useShellCopy } from '../../shell/wo/hooks';
import { rejectTrainerRequestAction } from '../../../app/(app)/trainer-actions';
import { remaining } from '../../../lib/trainer-portal/model';
import { tpClientHref } from '../../../lib/trainer-portal/navigation';
import type { TrainerRequest } from '../../../lib/trainer-portal/requests-load';
import { useTpPreview } from '../shell/preview';
import '../today/today.css';
import '../clients/clients.css';
import '../subscription/subscription.css';
import './requests.css';

type Filter = 'open' | 'draft' | 'closed';

const COPY = {
  en: {
    title: 'Food requests',
    subtitle: 'Clients asking for a different food in their nutrition plan',
    tabs: { open: 'Waiting for you', draft: 'In a draft', closed: 'Closed' },
    emptyOpen: 'No one is waiting on a food change.',
    emptyDraft: 'No alternatives are waiting to be published.',
    emptyClosed: 'Nothing closed yet.',
    choose: 'Choose a request to see the details.',
    asked: 'Asked {d}',
    plan: 'Nutrition plan',
    day: 'Day {n}',
    meal: 'Meal',
    food: 'Current food',
    alts: 'Alternatives already in the plan',
    noAlts: 'None yet',
    altCap:
      'This food already has 3 alternatives — adding one will replace an existing one.',
    words: 'In the client’s words',
    contextMissing: 'This food is no longer in that plan revision.',
    add: 'Add an alternative in Nutrition Lab',
    addHint:
      'You’ll pick the food and amount in the lab. It’s saved to a draft first.',
    openLab: 'Open Nutrition Lab to publish',
    decline: 'Decline',
    declineQ: 'Decline this request?',
    declineBody:
      'The client will see it was declined. Their current foods stay as they are.',
    cancel: 'Keep it',
    declined: 'Request declined.',
    failed: 'That didn’t go through. Try again.',
    notOpen: 'This request was already closed.',
    back: 'All requests',
    mine: 'My client',
    status: {
      open: 'Waiting for you',
      draft:
        'Added to a draft — not sent yet. Publish the plan so the client gets it.',
      approved: 'Published — the client can use the new alternative.',
      rejected: 'Declined',
      stale_closed: 'Closed — the plan changed before it was handled',
      cancelled: 'Withdrawn by the client',
    },
    agoM: '{n} min ago',
    agoH: '{n} h ago',
    agoD: '{n} d ago',
  },
  ar: {
    title: 'طلبات البدائل',
    subtitle: 'عملاء طالبين أكلة مختلفة في خطة الأكل',
    tabs: { open: 'مستنيين ردّك', draft: 'في مسودة', closed: 'اتقفلت' },
    emptyOpen: 'مفيش حد مستني تغيير في الأكل.',
    emptyDraft: 'مفيش بدائل مستنية تتنشر.',
    emptyClosed: 'مفيش حاجة اتقفلت لسه.',
    choose: 'اختار طلب عشان تشوف تفاصيله.',
    asked: 'طلب {d}',
    plan: 'خطة الأكل',
    day: 'يوم {n}',
    meal: 'الوجبة',
    food: 'الأكلة الحالية',
    alts: 'البدائل الموجودة في الخطة',
    noAlts: 'مفيش لسه',
    altCap: 'الأكلة دي عليها 3 بدائل خلاص — إضافة بديل هتستبدل واحد منهم.',
    words: 'كلام العميل',
    contextMissing: 'الأكلة دي مبقتش موجودة في نسخة الخطة دي.',
    add: 'ضيف بديل من معمل الأكل',
    addHint: 'هتختار الأكلة والكمية في المعمل، وبتتحفظ في مسودة الأول.',
    openLab: 'افتح معمل الأكل عشان تنشر',
    decline: 'ارفض',
    declineQ: 'ترفض الطلب ده؟',
    declineBody: 'العميل هيعرف إن الطلب اترفض، وأكله الحالي هيفضل زي ما هو.',
    cancel: 'سيبه',
    declined: 'الطلب اترفض.',
    failed: 'ماتمّش. جرّب تاني.',
    notOpen: 'الطلب ده اتقفل قبل كده.',
    back: 'كل الطلبات',
    mine: 'عميلي',
    status: {
      open: 'مستني ردّك',
      draft: 'اتضاف لمسودة — لسه ماوصلش للعميل. انشر الخطة عشان يوصله.',
      approved: 'اتنشر — العميل يقدر يستخدم البديل الجديد.',
      rejected: 'اترفض',
      stale_closed: 'اتقفل — الخطة اتغيرت قبل الرد',
      cancelled: 'العميل سحب الطلب',
    },
    agoM: 'من {n} د',
    agoH: 'من {n} س',
    agoD: 'من {n} يوم',
  },
} as const;

const filterOf = (r: TrainerRequest): Filter =>
  r.status === 'open' ? (r.draftPrepared ? 'draft' : 'open') : 'closed';

export function RequestsView({
  workspaceId,
  requests,
  failed = false,
  serverNow,
}: {
  workspaceId: string;
  requests: TrainerRequest[];
  failed?: boolean;
  serverNow: number;
}) {
  const { locale, dir } = useShellCopy();
  const c = COPY[locale === 'ar' ? 'ar' : 'en'];
  const preview = useTpPreview();
  const router = useRouter();
  const pathname = usePathname() ?? '/requests';
  const params = useSearchParams();
  const now = useClock(serverNow);
  const selectedId = params.get('request');
  const selected = requests.find((r) => r.id === selectedId) ?? null;
  const [filter, setFilter] = useState<Filter>(
    selected ? filterOf(selected) : 'open',
  );
  const [feedback, setFeedback] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();
  const [local, setLocal] = useState<Record<string, TrainerRequest['status']>>(
    {},
  );
  const list = requests
    .map((r) => (local[r.id] ? { ...r, status: local[r.id]! } : r))
    .filter((r) => filterOf(r) === filter)
    .sort((a, b) =>
      filter === 'closed'
        ? b.createdAt.localeCompare(a.createdAt)
        : a.createdAt.localeCompare(b.createdAt),
    );
  const counts = { open: 0, draft: 0, closed: 0 };
  for (const r of requests)
    counts[filterOf(local[r.id] ? { ...r, status: local[r.id]! } : r)] += 1;
  const current = selected
    ? { ...selected, status: local[selected.id] ?? selected.status }
    : null;
  const L = (label: { ar: string; en: string }) =>
    locale === 'ar' ? label.ar : label.en;

  const select = (id: string | null) => {
    const next = new URLSearchParams(params.toString());
    if (id) next.set('request', id);
    else next.delete('request');
    setFeedback(null);
    // Client-only selection: update the URL without a server round trip.
    window.history.replaceState(null, '', `${pathname}?${next.toString()}`);
  };

  const ago = (iso: string) => {
    const r = remaining(iso, now);
    return (
      r.unit === 'minutes' ? c.agoM : r.unit === 'hours' ? c.agoH : c.agoD
    ).replace('{n}', String(r.n));
  };

  const statusText = (r: TrainerRequest) =>
    r.status === 'open'
      ? r.draftPrepared
        ? c.status.draft
        : c.status.open
      : c.status[r.status];

  const labHref = (r: TrainerRequest) =>
    `${tpClientHref(r.clientId, workspaceId, preview, 'nutrition')}&plan=${encodeURIComponent(r.planId)}&request=${encodeURIComponent(r.id)}`;

  const decline = (r: TrainerRequest) =>
    start(async () => {
      if (preview) {
        setLocal((prev) => ({ ...prev, [r.id]: 'rejected' }));
        setFeedback(c.declined);
        return;
      }
      const result = await rejectTrainerRequestAction(r.id).catch(
        () => 'unavailable' as const,
      );
      if (result === 'rejected') {
        setLocal((prev) => ({ ...prev, [r.id]: 'rejected' }));
        setFeedback(c.declined);
        router.refresh();
      } else if (result === 'not_open') {
        setFeedback(c.notOpen);
        router.refresh();
      } else setFeedback(c.failed);
    });

  return (
    <div
      className="tp-req"
      data-tour="tp-requests-list"
      dir={dir}
      data-has-selection={current ? true : undefined}
    >
      <div className="tp-req-list-pane">
        <header className="grid gap-1 px-1">
          <h1 className="tp-page-title" data-tour="tp-title">
            {c.title}
          </h1>
          <p className="m-0 text-subheadline text-label-secondary">
            {c.subtitle}
          </p>
        </header>
        <div
          className="tp-seg tp-req-tabs"
          role="group"
          aria-label={c.title}
          data-tour="tp-requests-filter"
        >
          {(['open', 'draft', 'closed'] as const).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
            >
              {c.tabs[key]}
              {counts[key] ? (
                <span className="tp-req-count">{counts[key]}</span>
              ) : null}
            </button>
          ))}
        </div>
        {failed ? (
          <div className="tp-empty" role="alert">
            <p className="m-0">{c.failed}</p>
            <button
              type="button"
              className="tp-btn-secondary"
              onClick={() => router.refresh()}
            >
              {locale === 'ar' ? 'جرّب تاني' : 'Try again'}
            </button>
          </div>
        ) : list.length === 0 ? (
          <div className="tp-empty">
            <UtensilsCrossed size={24} aria-hidden />
            <p className="m-0">
              {filter === 'open'
                ? c.emptyOpen
                : filter === 'draft'
                  ? c.emptyDraft
                  : c.emptyClosed}
            </p>
          </div>
        ) : (
          <ul className="tp-req-list" role="list">
            {list.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  className="tp-req-item"
                  aria-current={r.id === current?.id || undefined}
                  onClick={() => select(r.id)}
                >
                  <span className="tp-req-item-top">
                    <span className="tp-row-name">{r.clientName}</span>
                    <span className="tp-muted">{ago(r.createdAt)}</span>
                  </span>
                  <span className="tp-req-food">
                    {r.context
                      ? `${L(r.context.mealName)} · ${L(r.context.food)}`
                      : c.plan}
                  </span>
                  <span className="tp-req-text">{r.text}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <section
        className="tp-req-detail"
        aria-label={current ? current.clientName : c.choose}
      >
        {!current ? (
          <div className="tp-empty tp-req-placeholder">
            <UtensilsCrossed size={26} aria-hidden />
            <p className="m-0">{c.choose}</p>
          </div>
        ) : (
          <article className="tp-req-card">
            <button
              type="button"
              className="tp-req-back"
              onClick={() => select(null)}
            >
              <ArrowLeft size={16} aria-hidden className="rtl:-scale-x-100" />
              {c.back}
            </button>
            <header className="grid gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="m-0 text-title-2 font-bold">
                  <Link
                    href={tpClientHref(current.clientId, workspaceId, preview)}
                    className="tp-row-name"
                  >
                    {current.clientName}
                  </Link>
                </h2>
                {current.mine ? (
                  <span className="tp-pill">{c.mine}</span>
                ) : null}
              </div>
              <p className="m-0 flex items-center gap-1.5 text-subheadline text-label-secondary">
                <Clock size={14} aria-hidden />
                {c.asked.replace('{d}', ago(current.createdAt))}
              </p>
            </header>

            <p
              className="tp-req-status"
              data-state={
                current.status === 'open'
                  ? current.draftPrepared
                    ? 'draft'
                    : 'open'
                  : current.status
              }
            >
              {current.status === 'open' ? (
                current.draftPrepared ? (
                  <FilePen size={16} aria-hidden />
                ) : (
                  <CircleDashed size={16} aria-hidden />
                )
              ) : current.status === 'approved' ? (
                <CircleCheck size={16} aria-hidden />
              ) : current.status === 'rejected' ? (
                <XCircle size={16} aria-hidden />
              ) : current.status === 'cancelled' ? (
                <Undo2 size={16} aria-hidden />
              ) : (
                <CircleSlash size={16} aria-hidden />
              )}
              {statusText(current)}
            </p>

            <figure className="tp-req-quote">
              <figcaption>{c.words}</figcaption>
              <blockquote dir="auto">{current.text}</blockquote>
            </figure>

            {current.context ? (
              <dl className="tp-req-facts">
                <div>
                  <dt>{c.meal}</dt>
                  <dd>
                    {L(current.context.mealName)}
                    {current.context.dayIndex !== null ? (
                      <span className="tp-muted">
                        {' '}
                        ·{' '}
                        {c.day.replace(
                          '{n}',
                          String(current.context.dayIndex + 1),
                        )}
                      </span>
                    ) : null}
                    {current.context.dayLabel ? (
                      <span className="tp-muted">
                        {' '}
                        · {L(current.context.dayLabel)}
                      </span>
                    ) : null}
                  </dd>
                </div>
                <div>
                  <dt>{c.food}</dt>
                  <dd>
                    <bdi>{L(current.context.food)}</bdi>{' '}
                    <span className="tp-muted">
                      · <bdi>{L(current.context.quantity)}</bdi>
                    </span>
                  </dd>
                </div>
                <div>
                  <dt>{c.alts}</dt>
                  <dd>
                    {current.context.alternatives.length === 0 ? (
                      <span className="tp-muted">{c.noAlts}</span>
                    ) : (
                      <ul className="tp-req-alts">
                        {current.context.alternatives.map((alt, index) => (
                          <li key={index}>
                            <bdi>{L(alt.food)}</bdi>{' '}
                            <span className="tp-muted">
                              · <bdi>{L(alt.quantity)}</bdi>
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {current.context.alternatives.length >= 3 ? (
                      <p className="tp-sub-note mt-2">{c.altCap}</p>
                    ) : null}
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="tp-sub-note">{c.contextMissing}</p>
            )}

            {current.status === 'open' ? (
              <div className="tp-req-actions">
                <div className="grid gap-1">
                  <Link
                    href={labHref(current)}
                    className="tp-sub-btn"
                    data-variant="primary"
                  >
                    <ExternalLink size={15} aria-hidden />
                    {current.draftPrepared ? c.openLab : c.add}
                  </Link>
                  {!current.draftPrepared ? (
                    <p className="tp-sub-hint">{c.addHint}</p>
                  ) : null}
                </div>
                {!current.draftPrepared ? (
                  <button
                    type="button"
                    className="tp-sub-btn"
                    data-variant="secondary"
                    disabled={pending}
                    onClick={() => setAsking(true)}
                  >
                    {c.decline}
                  </button>
                ) : null}
              </div>
            ) : null}
            {feedback ? (
              <p className="tp-sub-note" role="status">
                {feedback}
              </p>
            ) : null}
          </article>
        )}
      </section>

      <Dialog open={asking} onOpenChange={setAsking}>
        <DialogContent className="grid gap-4">
          <DialogTitle className="m-0 text-title-3 font-semibold">
            {c.declineQ}
          </DialogTitle>
          <DialogDescription className="m-0 text-subheadline text-label-secondary">
            {c.declineBody}
          </DialogDescription>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="tp-sub-btn"
              data-variant="plain"
              onClick={() => setAsking(false)}
            >
              {c.cancel}
            </button>
            <button
              type="button"
              className="tp-sub-btn"
              data-variant="destructive"
              onClick={() => {
                setAsking(false);
                if (current) decline(current);
              }}
            >
              {c.decline}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
