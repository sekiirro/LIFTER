'use client';

/* Who this is for, which plan, and what stands between it and the client. */
import {
  Archive,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ClipboardCopy,
  CloudOff,
  FileSpreadsheet,
  History,
  NotebookText,
  Plus,
  Printer,
  LayoutList,
  Redo2,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  Undo2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  checkProgram,
  countChanges,
  type Look,
  type Stop,
} from '../../lib/workout-lab/diff';
import { dayName, openDay } from './actions';
import { changesOf, wholeChanges } from './changed';
import type { Client } from './client';
import { capture } from './motion';
import { planEntries } from './plans';
import { useBehind } from './Elsewhere';
import { exercise, useLab, useLabStore, type Lab } from './store';
import {
  saveTemplate,
  SaveTemplate,
  TemplateState,
  TemplateWho,
} from './Template';
import { Icon, Menu, Pop, useKey } from './ui';
import { whose } from './whose';
import { changes, exercises } from './words';

export type Gate = { text: string; go?: () => void; hard: boolean };
/** Another part of this client's file, with whatever the address already says about the way back. */
const home = (lab: Lab, tab: string) => {
  const url = new URL(window.location.href);
  url.searchParams.set('tab', tab);
  url.searchParams.delete('plan');
  return url.pathname + url.search;
};
export function gates(lab: Lab): Gate[] {
  const { program, blocked, client, locale } = lab.get();
  const t = lab.t;
  const { stops, looks } = checkProgram(program);
  const day = (id?: string) => program.days.find((d) => d.id === id)!;
  const stop = (s: Stop): Gate =>
    s.kind === 'no_days'
      ? {
          hard: true,
          text: t(
            'الخطة لسه من غير أيام تمرين',
            'The plan has no training days yet',
          ),
        }
      : {
          hard: true,
          text: t(
            `${dayName(lab, day(s.dayId))} فاضي`,
            `${dayName(lab, day(s.dayId))} is empty`,
          ),
          go: () => openDay(lab, s.dayId!),
        };
  const first = (ids: string[], field: 'sets' | 'reps' | 'rest') => () => {
    const place = lab.item(ids[0]!);
    if (!place) return;
    openDay(lab, place.day.id);
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLElement>(`.ec [data-cell="${ids[0]}:${field}"]`)
        ?.focus(),
    );
  };
  const names = (ids: string[]) =>
    ids.length === 1
      ? exercise(lab.item(ids[0]!)?.item.ex ?? '')[locale]
      : exercises(ids.length, locale);
  const look = (l: Look): Gate =>
    l.kind === 'no_sets'
      ? {
          hard: false,
          text: t(
            `${names(l.ids)} من غير مجموعات`,
            `${names(l.ids)} without sets`,
          ),
          go: first(l.ids, 'sets'),
        }
      : l.kind === 'no_reps'
        ? {
            hard: false,
            text: t(
              `${names(l.ids)} من غير عدّات`,
              `${names(l.ids)} without reps`,
            ),
            go: first(l.ids, 'reps'),
          }
        : {
            hard: false,
            text: t(
              `${names(l.ids)} من غير راحة`,
              `${names(l.ids)} without rest`,
            ),
            go: first(l.ids, 'rest'),
          };
  return [
    ...(lab.get().save === 'stale' && lab.live()?.behind(lab.get().planId)
      ? [{ hard: true, text: t('اختار نسختك الأول', 'Choose a version first') }]
      : []),
    ...(lab.get().save === 'refused' && !lab.get().template
      ? [
          {
            hard: true,
            text: t(
              'مش مسموحلك تعدّل الخطة دي',
              'You may not change this plan',
            ),
          },
        ]
      : []),
    ...(blocked.includes('intake')
      ? [
          {
            hard: true,
            text: t(
              `${client.first.ar} لسه مبعتش استمارته`,
              `${client.first.en} has not sent the intake yet`,
            ),
          },
        ]
      : []),
    ...(blocked.includes('seats')
      ? [
          {
            hard: true,
            text: t(
              'مفيش مكان فاضي لعميل شغال في الباقة',
              'No free client seat is left in the package',
            ),
          },
        ]
      : []),
    ...(blocked.includes('subscription')
      ? [
          {
            hard: true,
            text: t(
              `مفيش اشتراك شغال لـ ${client.first.ar}`,
              `${client.first.en} has no running subscription`,
            ),
            go: () => lab.go(home(lab, 'subscription')),
          },
        ]
      : []),
    ...stops.map(stop),
    ...looks.map(look),
  ];
}

export function ClientFacts({ client }: { client: Client }) {
  const { locale, t } = {
    locale: useLabStore().get().locale,
    t: useLabStore().t,
  };
  return (
    <div className="ec-facts">
      <h3>{client.name[locale]}</h3>
      {(client.goal[locale] || client.level[locale]) && (
        <p>
          {[client.goal[locale], client.level[locale]]
            .filter(Boolean)
            .join(t('، ', ', '))}
        </p>
      )}
      {client.care && <p className="ec-facts-care">{client.care[locale]}</p>}
      <dl>
        {client.answers.map((a) => (
          <div key={a.ask.en}>
            <dt>{a.ask[locale]}</dt>
            <dd>{a.say[locale]}</dd>
          </div>
        ))}
      </dl>
      <small>{client.answered[locale]}</small>
    </div>
  );
}

export function SaveState() {
  const lab = useLabStore();
  const t = lab.t;
  const save = useLab((s) => s.save);
  const kept = useLab((s) => s.kept !== false);
  const { template } = lab.get();
  /* A template has its own word for this: TemplateState. */
  if (template && (save === 'saved' || save === 'saving')) return null;
  /* Said once, across the desk, with what can be done about it: Elsewhere. */
  if (save === 'stale') return null;
  return (
    <span className="ec-save" data-s={save} role="status">
      {save === 'saved' ? (
        t('محفوظ', 'Saved')
      ) : save === 'saving' ? (
        t('بيتحفظ', 'Saving')
      ) : (
        <CloudOff size={14} aria-hidden />
      )}
      {save === 'offline' ? (
        kept ? (
          t('مفيش نت، محفوظ على جهازك', 'No connection, kept on this device')
        ) : (
          t('مفيش نت، ما تقفلش الصفحة', 'No connection, keep the page open')
        )
      ) : save === 'refused' ? (
        t('مش مسموحلك تعدّل هنا', 'You may not change this plan')
      ) : save === 'failed' ? (
        <>
          {t('لسه ما اتحفظش', 'Not saved yet')}
          <button
            type="button"
            className="ec-text"
            onClick={() =>
              template ? void saveTemplate(lab) : lab.live()?.again()
            }
          >
            {t('جرّب تاني', 'Try again')}
          </button>
        </>
      ) : null}
    </span>
  );
}

export function PublishButton({ short }: { short?: boolean }) {
  return useLabStore().get().template ? (
    <SaveTemplate short={short} />
  ) : (
    <Publish short={short} />
  );
}
function Publish({ short }: { short?: boolean }) {
  const lab = useLabStore();
  const t = lab.t;
  const program = useLab((s) => s.program),
    versions = useLab((s) => s.versions),
    review = useLab((s) => s.review),
    publishing = useLab((s) => s.publishing),
    name = useLab((s) => s.name);
  useLab((s) => s.blocked);
  useLab((s) => (s.save === 'stale' || s.save === 'refused' ? s.save : ''));
  const [open, setOpen] = useState(false);
  const key = useKey('publish');
  const n =
    useMemo(
      () => countChanges(changesOf(program, versions)),
      [program, versions],
    ) + wholeChanges(name, program, versions).length;
  const list = gates(lab);
  const hard = list.filter((g) => g.hard);
  const late = useBehind();
  const behind = late !== null && late === lab.get().planId;
  const live = versions[0]?.v;
  if (review) return null;
  if (!n && live)
    return (
      <span
        className="ec-live"
        data-new={publishing === 'done' ? '' : undefined}
      >
        <Check size={15} aria-hidden />
        {short
          ? t(`نسخة ${live}`, `Version ${live}`)
          : t(
              `النسخة ${live} عند ${lab.get().client.first.ar}`,
              `${lab.get().client.first.en} has version ${live}`,
            )}
      </span>
    );
  if (hard.length)
    return (
      <Pop
        open={open}
        onOpenChange={setOpen}
        align="end"
        label={t('قبل النشر', 'Before publishing')}
        trigger={
          <button type="button" className="ec-publish" data-stopped="">
            {short
              ? behind
                ? t('اختار الأول', 'Choose first')
                : t('لسه ناقصة', 'Not ready')
              : hard.length === 1
                ? hard[0]!.text
                : t(
                    `${hard.length} حاجات قبل النشر`,
                    `${hard.length} things before publishing`,
                  )}
            <ChevronDown size={14} aria-hidden />
          </button>
        }
      >
        <div className="ec-gates">
          <h3>{t('قبل ما تنشر', 'Before you publish')}</h3>
          <GateList list={list} onGo={() => setOpen(false)} />
        </div>
      </Pop>
    );
  return (
    <button
      type="button"
      className="ec-publish"
      data-key={key}
      onClick={() =>
        lab.set({ review: true, side: null, picked: new Set(), paste: null })
      }
    >
      {short || !live
        ? t('راجع وانشر', 'Review and publish')
        : t('راجع وانشر', 'Review and publish')}
      {live ? <small>{short ? n : changes(n, lab.get().locale)}</small> : null}
    </button>
  );
}
export function GateList({ list, onGo }: { list: Gate[]; onGo?: () => void }) {
  const lab = useLabStore();
  return (
    <ul>
      {list.map((g) => (
        <li key={g.text} data-hard={g.hard ? '' : undefined}>
          {g.go ? (
            <button
              type="button"
              onClick={() => {
                onGo?.();
                lab.set({ review: false });
                g.go!();
              }}
            >
              <span dir="auto">{g.text}</span>
              <em>{lab.t('روحله', 'Go')}</em>
            </button>
          ) : (
            <p>{g.text}</p>
          )}
        </li>
      ))}
    </ul>
  );
}

export function PlanName({ like }: { like?: string }) {
  const lab = useLabStore();
  const name = useLab((s) => s.name);
  const { untitled, name: label } = whose(lab);
  return (
    <span className="ec-plan-name" data-value={name || (like ?? untitled)}>
      <input
        key={name}
        defaultValue={name}
        size={1}
        maxLength={120}
        dir="auto"
        placeholder={like ?? untitled}
        aria-label={label}
        data-plan-name=""
        onInput={(e) => {
          (e.currentTarget.parentNode as HTMLElement).dataset.value =
            e.currentTarget.value || e.currentTarget.placeholder;
        }}
        onBlur={(e) => lab.rename(e.target.value.trim())}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') {
            e.currentTarget.value = name;
            e.currentTarget.blur();
          }
        }}
      />
    </span>
  );
}

const at = (size: number) => ({
  on: <Check size={size} />,
  plan: <NotebookText size={size} />,
  add: <Plus size={size} />,
  text: <ClipboardCopy size={size} />,
  excel: <FileSpreadsheet size={size} />,
  print: <Printer size={size} />,
  ai: <Sparkles size={size} />,
  away: <Archive size={size} />,
  remove: <Trash2 size={size} />,
  send: <Send size={size} className="ec-turn" />,
  back: <RotateCcw size={size} />,
  list: <LayoutList size={size} />,
});
/** Everything about the plan as a whole, read again whenever one of its parts changes. */
export function usePlanEntries(size = 16) {
  const lab = useLabStore();
  useLab((s) => (s.save === 'stale' || s.save === 'refused' ? s.save : ''));
  useLab((s) => s.shelf);
  useLab((s) => s.versions);
  useLab((s) => s.name);
  useLab((s) => s.program);
  return planEntries(lab, at(size));
}
function PlanMenu() {
  const lab = useLabStore();
  const { more: label } = whose(lab);
  return (
    <Menu
      align="start"
      label={label}
      entries={usePlanEntries()}
      trigger={
        <button
          type="button"
          className="ec-icon ec-plan-more"
          aria-label={label}
        >
          <ChevronDown size={16} aria-hidden />
        </button>
      }
    />
  );
}

export function Header({
  lead,
  keys,
  told,
  onLeave,
}: {
  lead?: number;
  keys?: React.ReactNode;
  told?: React.ReactNode;
  onLeave?: () => void;
}) {
  const lab = useLabStore();
  const t = lab.t;
  const { client, locale, template } = lab.get();
  const own = whose(lab);
  const undo = useLab((s) => s.past.length > 0),
    redo = useLab((s) => s.future.length > 0);
  const side = useLab((s) => s.side?.kind ?? null);
  const review = useLab((s) => s.review);
  const versions = useLab((s) => s.versions.length);
  return (
    <header
      className="ec-top"
      style={
        lead ? ({ '--ec-lead': `${lead}px` } as React.CSSProperties) : undefined
      }
    >
      {onLeave && (
        <Icon label={own.back} onClick={onLeave}>
          {locale === 'ar' ? (
            <ArrowRight size={19} aria-hidden />
          ) : (
            <ArrowLeft size={19} aria-hidden />
          )}
        </Icon>
      )}
      {template ? (
        /* A template is known by its own name, so that stands where a client's stands on a plan. */
        <>
          <div className="ec-top-who ec-top-tpl">
            <span>
              <PlanName />
              <PlanMenu />
            </span>
            <TemplateWho />
          </div>
          <div className="ec-top-plan">
            <SaveState />
            <TemplateState />
            {told}
          </div>
        </>
      ) : (
        <>
          <div className="ec-top-who">
            <Pop
              label={t('إجابات العميل', "The client's answers")}
              trigger={
                <button
                  type="button"
                  className="ec-client"
                  title={client.name[locale]}
                >
                  <span dir="auto">{client.name[locale]}</span>
                  <ChevronDown size={16} aria-hidden />
                </button>
              }
            >
              <ClientFacts client={client} />
            </Pop>
            {client.care && (
              <p className="ec-care" title={client.care[locale]}>
                {client.care[locale]}
              </p>
            )}
          </div>
          <div className="ec-top-plan">
            <PlanName />
            <PlanMenu />
            <SaveState />
            {told}
          </div>
        </>
      )}
      <div className="ec-top-do">
        <Icon
          label={t('ارجع خطوة', 'Undo')}
          cmd="undo"
          disabled={!undo}
          onClick={() => undoStep(lab)}
        >
          <Undo2 size={18} className="ec-turn" aria-hidden />
        </Icon>
        <Icon
          label={t('قدّم خطوة', 'Redo')}
          cmd="redo"
          disabled={!redo}
          onClick={() => redoStep(lab)}
        >
          <Redo2 size={18} className="ec-turn" aria-hidden />
        </Icon>
        <Icon
          label={own.versions}
          cmd="versions"
          aria-pressed={side === 'versions'}
          disabled={!versions || review}
          onClick={() =>
            lab.set({ side: side === 'versions' ? null : { kind: 'versions' } })
          }
        >
          <History size={18} aria-hidden />
        </Icon>
        <Icon
          label={t('هات من خطة تانية', 'Bring from another plan')}
          cmd="bring"
          aria-pressed={side === 'bring'}
          disabled={review}
          onClick={() =>
            lab.set({ side: side === 'bring' ? null : { kind: 'bring' } })
          }
        >
          <ArrowDownToLine size={18} aria-hidden />
        </Icon>
        {keys}
        <PublishButton />
      </div>
    </header>
  );
}
export function undoStep(lab: Lab) {
  capture();
  lab.undo();
}
export function redoStep(lab: Lab) {
  capture();
  lab.redo();
}
