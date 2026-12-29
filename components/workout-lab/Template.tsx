'use client';

/* What only a template has: it is saved when the coach says so, it can be sent to a client, and it needs things instead of
   being asked for them. Everything else is the lab as it is. */
import { Check, Send, X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { lazy, Suspense, useEffect, useMemo } from 'react';
import { countChanges } from '../../lib/workout-lab/diff';
import { useLocaleMessages } from '../../lib/i18n/LocaleProvider';
import { settled } from '../../lib/workout-lab/ops';
import { working } from '../../lib/workout-lab/types';
import { copy } from '../workout-templates/copy';
import type { Template as TemplateSummary } from '../workout-templates/model';
import { dayName, openDay } from './actions';
import { changesOf, wholeChanges } from './changed';
import { capture } from './motion';
import {
  exercise,
  useLab,
  useLabStore,
  useShown,
  type Lab,
  type State,
} from './store';
import { Pop, Tip, useKey } from './ui';
import { changes, days as daysText, EQUIP, exercises, minutes } from './words';

/* ---- saved, or not ---- */
/** How much is written here that the saved template does not have yet. A new one has everything to save. */
export function unsaved(
  s: Pick<State, 'program' | 'versions' | 'name'>,
): number {
  const program = settled(s.program);
  if (!s.versions.length)
    return Number(Boolean(s.name.trim() || program.days.length));
  /* What is stored is settled as well, so a page that was only opened is no change on either side. */
  const versions = s.versions.map((v, i) =>
    i ? v : { ...v, program: settled(v.program) },
  );
  return (
    countChanges(changesOf(program, versions)) +
    wholeChanges(s.name, program, versions).length
  );
}
export const useUnsaved = () => useLab(unsaved);
const fold = (s: string) => s.trim().toLocaleLowerCase();
/** Another template of this workspace is called the same. It is said, and nothing more: two may share a name. */
export const useNameTaken = () =>
  useLab(
    (s) =>
      s.template &&
      s.name.trim() !== '' &&
      s.shelf.some((p) => fold(p.name) === fold(s.name)),
  );

/** A template without a name cannot be found again. The place to write it is shown, wherever that is now. */
export function askName(lab: Lab) {
  lab.set({ naming: Date.now() });
  const input =
    document.querySelector<HTMLInputElement>('.ec-start [data-plan-name]') ??
    document.querySelector<HTMLInputElement>('.ec-top [data-plan-name]');
  input?.focus();
  lab.say(lab.t('اكتب اسم القالب الأول', 'Name the template first'));
}
/** True once it is on the server. */
export async function saveTemplate(lab: Lab): Promise<boolean> {
  const s = lab.get(),
    t = lab.t;
  if (s.publishing === 'busy') return false;
  if (s.save === 'stale') {
    lab.say(
      t(
        'القالب اتعدل من مكان تاني. افتح الأحدث، أو احفظ بتاعتك كقالب لوحده',
        'This template was changed somewhere else. Open the newest, or keep yours as its own template',
      ),
    );
    return false;
  }
  if (!s.name.trim()) {
    askName(lab);
    return false;
  }
  lab.set({ publishing: 'busy' });
  const r = await lab.publish().catch(() => ({ why: 'failed' as const }));
  if ('why' in r) {
    lab.set({
      publishing: 'no',
      save:
        r.why === 'stale'
          ? 'stale'
          : r.why === 'permission'
            ? 'refused'
            : 'failed',
    });
    if (r.why !== 'stale')
      lab.say(
        r.why === 'permission'
          ? t(
              'مش مسموحلك تعدّل القوالب هنا',
              'You may not change the templates here',
            )
          : t(
              'القالب ما اتحفظش. اللي كتبته لسه هنا، جرّب تاني',
              'The template was not saved. What you wrote is still here. Try again',
            ),
      );
    return false;
  }
  lab.set({ save: 'saved' });
  lab.say(t(`القالب اتحفظ، النسخة ${r.v}`, `Template saved, version ${r.v}`));
  return true;
}
/** Back to what is saved. It is one step, so it can be taken back like any other. */
export function backToSaved(lab: Lab) {
  const saved = lab.get().versions[0];
  capture();
  lab.edit(() => structuredClone(saved?.program ?? { note: '', days: [] }), {
    label: 'back-to-saved',
    say: saved
      ? lab.t(`رجع زي النسخة ${saved.v}`, `Back to version ${saved.v}`)
      : lab.t('القالب بقى فاضي', 'The template is empty again'),
  });
  if (saved?.name) lab.rename(saved.name);
}
/** To another page: at once when everything is saved, else the coach is asked first. */
export function leave(lab: Lab, href: string) {
  if (lab.get().template && unsaved(lab.get()))
    lab.set({ leaving: href, side: null });
  else lab.go(href);
}
/** A client gets what is saved, so what is open is saved first. */
export async function give(lab: Lab) {
  if (unsaved(lab.get()) && !(await saveTemplate(lab))) return;
  if (lab.get().versions.length) lab.set({ giving: true });
}

export function SaveTemplate({ short }: { short?: boolean }) {
  const lab = useLabStore();
  const t = lab.t;
  const { locale } = lab.get();
  const n = useUnsaved(),
    live = useLab((s) => s.versions[0]?.v),
    publishing = useLab((s) => s.publishing),
    empty = useLab((s) => !s.program.days.some((d) => d.items.length));
  const key = useKey('publish');
  const busy = publishing === 'busy';
  return (
    <>
      {!short && !empty && (
        <Tip
          text={
            n
              ? t(
                  'بيتحفظ الأول، وبعدين تختار العميل',
                  'It is saved first, then you choose the client',
                )
              : t(
                  'العميل بياخد نسخة لوحده',
                  'The client gets a copy of their own',
                )
          }
        >
          <button
            type="button"
            className="ec-text ec-give"
            disabled={busy}
            onClick={() => void give(lab)}
          >
            <Send size={16} className="ec-turn" aria-hidden />
            <span>{t('ابعت لعميل', 'Assign to client')}</span>
          </button>
        </Tip>
      )}
      {!n && live ? (
        <span
          className="ec-live"
          data-new={publishing === 'done' ? '' : undefined}
        >
          <Check size={15} aria-hidden />
          {short
            ? t(`نسخة ${live}`, `Version ${live}`)
            : t(`محفوظ، النسخة ${live}`, `Saved, version ${live}`)}
        </span>
      ) : (
        <button
          type="button"
          className="ec-publish"
          data-key={key}
          data-busy={busy ? '' : undefined}
          aria-disabled={busy || undefined}
          onClick={() => void saveTemplate(lab)}
        >
          {busy
            ? t('بيتحفظ', 'Saving')
            : short
              ? t('احفظ', 'Save')
              : t('احفظ القالب', 'Save template')}
          {live && !busy ? (
            <small>{short ? n : changes(n, locale)}</small>
          ) : null}
        </button>
      )}
    </>
  );
}
/** Beside the name: what is written here and nobody else has yet. */
export function TemplateState() {
  const lab = useLabStore();
  const t = lab.t;
  const n = useUnsaved(),
    live = useLab((s) => s.versions[0]?.v),
    taken = useNameTaken(),
    kept = useLab((s) => s.kept !== false),
    stale = useLab((s) => s.save === 'stale');
  return (
    <>
      {taken && (
        <span className="ec-save" data-s="taken" role="status">
          {t('فيه قالب تاني بالاسم ده', 'Another template has this name')}
        </span>
      )}
      {n > 0 && live !== undefined && !taken && !stale && (
        <Pop
          label={t('تعديلات متحفظتش', 'Changes not saved')}
          trigger={
            <button
              type="button"
              className="ec-save ec-save-ask"
              data-s="saved"
            >
              {t('لسه متحفظش', 'Not saved yet')}
            </button>
          }
        >
          <div className="ec-gates ec-stale">
            <h3>
              {t(
                `${changes(n, 'ar')} عن النسخة ${live}`,
                `${changes(n, 'en')} since version ${live}`,
              )}
            </h3>
            <p>
              {kept
                ? t(
                    'مستنية على الجهاز ده لحد ما تحفظ القالب، حتى لو قفلت الصفحة.',
                    'They wait on this device until you save the template, even if you close the page.',
                  )
                : t(
                    'ما تقفلش الصفحة قبل ما تحفظ القالب.',
                    'Keep the page open until you save the template.',
                  )}
            </p>
            <p>
              <button
                type="button"
                className="ec-text"
                onClick={() => backToSaved(lab)}
              >
                {t(`ارجع للنسخة ${live}`, `Go back to version ${live}`)}
              </button>
            </p>
          </div>
        </Pop>
      )}
    </>
  );
}

/* ---- where the client's name stands on a plan ---- */
export function TemplateFacts() {
  const lab = useLabStore();
  const t = lab.t;
  return (
    <div className="ec-facts">
      <h3>{t('قالب تمرين', 'Workout template')}</h3>
      <p>
        {t(
          'تكتبه مرة وتبعته لأي عميل. كل واحد بياخد نسخة لوحده.',
          'Written once, sent to any client. Each of them gets a copy of their own.',
        )}
      </p>
      <p>
        {t(
          'تعديلك هنا مبيغيرش خطة أي عميل خده قبل كده.',
          'Changing it here changes no plan of a client who already has it.',
        )}
      </p>
    </div>
  );
}
/** Under the name: what this is, and what happens to a client who gets it. */
export function TemplateWho() {
  const lab = useLabStore();
  const t = lab.t;
  const live = useLab((s) => s.versions[0]?.v);
  return (
    <Pop
      label={t('عن القالب', 'About this template')}
      trigger={
        <button type="button" className="ec-tpl-what">
          {live
            ? t(
                `قالب تمرين، النسخة ${live}`,
                `Workout template, version ${live}`,
              )
            : t('قالب تمرين، لسه متحفظش', 'Workout template, not saved yet')}
        </button>
      }
    >
      <TemplateFacts />
    </Pop>
  );
}

/* ---- what it asks of a client ---- */
export function useNeeds() {
  const lab = useLabStore();
  const shown = useShown();
  useLab((s) => s.settings);
  return useMemo(() => {
    const a = lab.analysis(shown);
    const a7 = a.cycle ? (a.trainingDays * 7) / a.cycle : 0;
    let longest = { m: 0, id: '' };
    const gear = new Map<string, Set<string>>();
    for (const d of shown.days) {
      if (d.kind !== 'session') continue;
      const m = d.items.some((i) => working(i))
        ? minutes(lab.clock(d).total[1])
        : 0;
      if (m > longest.m) longest = { m, id: d.id };
      for (const i of d.items) {
        const { equip } = exercise(i.ex);
        gear.set(equip, (gear.get(equip) ?? new Set()).add(i.id));
      }
    }
    return {
      days: Math.round(a7 * 10) / 10,
      longest,
      gear: [...gear].sort((x, y) => y[1].size - x[1].size),
    };
  }, [lab, shown]);
}
export function Needs({ wide }: { wide?: boolean }) {
  const lab = useLabStore();
  const t = lab.t;
  const { locale } = lab.get();
  const { days, longest, gear } = useNeeds();
  const day = useShown().days.find((d) => d.id === longest.id);
  const most = gear[0]?.[1].size ?? 1;
  if (!gear.length)
    return (
      <p className="ec-calc-none">
        {t(
          'هنا هتلاقي القالب محتاج إيه من العميل، أول ما تكتب فيه تمارين.',
          'What this template asks of a client shows here once it has exercises.',
        )}
      </p>
    );
  return (
    <div className="ec-intake ec-needs" data-wide={wide ? '' : undefined}>
      <div>
        <h3>{t('العميل محتاج', 'A client needs')}</h3>
        <dl className="ec-intake-both">
          <div>
            <dt>{t('أيام في الأسبوع', 'Days a week')}</dt>
            <dd>{days}</dd>
          </div>
          <div>
            <dt>
              {t('دقايق في أطول تمرينة', 'Minutes for the longest session')}
            </dt>
            <dd>
              {day ? (
                <button
                  type="button"
                  title={dayName(lab, day)}
                  onClick={() => openDay(lab, day.id)}
                >
                  {longest.m}
                </button>
              ) : (
                '–'
              )}
            </dd>
          </div>
        </dl>
      </div>
      <div>
        <h4>{t('الأدوات', 'Equipment')}</h4>
        <ul className="ec-gear">
          {gear.map(([q, items]) => (
            <li key={q}>
              <button
                type="button"
                onPointerEnter={() => lab.light({ items })}
                onPointerLeave={() => lab.light(null)}
                onFocus={() => lab.light({ items })}
                onBlur={() => lab.light(null)}
                onClick={() => {
                  const first = [...items][0]!,
                    at = lab.item(first);
                  if (!at) return;
                  openDay(lab, at.day.id);
                  requestAnimationFrame(() =>
                    document
                      .querySelector<HTMLElement>(
                        `.ec-page [data-name="${first}"]`,
                      )
                      ?.focus(),
                  );
                }}
              >
                <span>{EQUIP[q]![locale]}</span>
                <i aria-hidden>
                  <b style={{ inlineSize: `${(100 * items.size) / most}%` }} />
                </i>
                <small aria-hidden>{items.size}</small>
                <span className="sr-only">{exercises(items.size, locale)}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
export const needsText = (lab: Lab, n: ReturnType<typeof useNeeds>) => {
  const { locale } = lab.get();
  return n.days && n.longest.m
    ? lab.t(`${n.days} × ${n.longest.m} د`, `${n.days} × ${n.longest.m} min`)
    : n.days
      ? daysText(n.days, locale)
      : '–';
};

/* ---- the two windows a template has ---- */
const Give = lazy(() =>
  import('../workout-templates/SendTemplate').then((m) => ({
    default: m.SendTemplate,
  })),
);
function Sending() {
  const lab = useLabStore();
  const { locale } = lab.get();
  const { messages } = useLocaleMessages(locale);
  const open = useLab((s) => s.giving),
    version = useLab((s) => s.versions[0]),
    id = useLab((s) => s.planId),
    name = useLab((s) => s.name);
  const template = useMemo(() => {
    if (!open || !version) return null;
    const days = version.program.days.map((d) => ({
      id: d.id,
      name: d.title,
      rest: d.kind === 'rest',
      sets: d.items.reduce((n, i) => n + working(i), 0),
      exercises: d.items.map((i) => ({
        id: i.id,
        name: exercise(i.ex)[locale],
        muscle: exercise(i.ex).primary,
        sets: working(i),
      })),
    }));
    const training = days.filter((d) => !d.rest);
    return {
      id,
      version: version.v,
      title: name,
      updatedAt: '',
      notes: version.program.note,
      days,
      trainingDays: training.length,
      restDays: days.length - training.length,
      exerciseCount: training.reduce((n, d) => n + d.exercises.length, 0),
      sets: training.reduce((n, d) => n + d.sets, 0),
      muscles: [],
      unclassified: 0,
    } satisfies TemplateSummary;
  }, [open, version, id, name, locale]);
  if (!template) return null;
  return (
    <Suspense fallback={null}>
      <Give
        workspaceId={lab.get().workspaceId}
        template={template}
        t={copy(messages)}
        api={lab.live() ? undefined : SAMPLE_CLIENTS}
        onClose={() => lab.set({ giving: false })}
      />
    </Suspense>
  );
}
/** The showcase has no server behind it. Invented people. */
const SAMPLE_CLIENTS: React.ComponentProps<typeof Give>['api'] = {
  search: async ({ query }) => ({
    status: 'ok',
    hasMore: false,
    clients: [
      { clientId: 'omar', name: 'عمر خالد', code: 'NL-1042' },
      { clientId: 'salma', name: 'سلمى عادل', code: 'NL-1057' },
      { clientId: 'karim', name: 'كريم مصطفى', code: 'NL-1090' },
      { clientId: 'nour', name: 'Nour Hassan', code: 'NL-1101' },
    ].filter((c) => `${c.name} ${c.code}`.includes(query.trim())),
  }),
  read: async ({ clientId }) => ({
    status: 'ok',
    trainer: 'محمود سامي',
    activePlan: clientId === 'omar' ? 'فول بودي 3 أيام' : null,
    drafts: [],
  }),
  assign: async () => ({ status: 'ok', planId: 'omar' }),
};

/** Going away with something unsaved. It waits on this device either way, so nothing here can lose work. */
function Leaving() {
  const lab = useLabStore();
  const t = lab.t;
  const { locale } = lab.get();
  const kept = useLab((s) => s.kept !== false);
  const to = useLab((s) => s.leaving),
    busy = useLab((s) => s.publishing === 'busy');
  /* Links of the app round the lab ask as well. */
  useEffect(() => {
    const click = (e: MouseEvent) => {
      const link = (e.target as Element).closest?.<HTMLAnchorElement>(
        'a[href]',
      );
      if (
        !link ||
        link.target === '_blank' ||
        link.hasAttribute('download') ||
        e.button ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        !unsaved(lab.get())
      )
        return;
      const href = link.getAttribute('href')!;
      if (href.startsWith('#')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      lab.set({ leaving: href });
    };
    /* On the window, so this is asked before the app's shell starts to show the next page. */
    window.addEventListener('click', click, true);
    return () => window.removeEventListener('click', click, true);
  }, [lab]);
  const stay = () => lab.set({ leaving: null });
  return (
    <Dialog.Root
      open={to !== null}
      onOpenChange={(o) => {
        if (!o && !busy) stay();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="ec-veil" />
        <Dialog.Content
          className="ec-keys ec-ask"
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          lang={locale}
        >
          <header>
            <Dialog.Title>
              {t('تحفظ القالب قبل ما تطلع؟', 'Save the template first?')}
            </Dialog.Title>
            <Dialog.Close asChild>
              <button
                type="button"
                className="ec-icon"
                aria-label={t('كمّل تعديل', 'Keep editing')}
              >
                <X size={18} aria-hidden />
              </button>
            </Dialog.Close>
          </header>
          <Dialog.Description>
            {kept
              ? t(
                  'لو طلعت من غير حفظ، تعديلاتك هتستناك على الجهاز ده، والعملاء هيفضلوا ياخدوا آخر نسخة محفوظة.',
                  'If you leave without saving, your changes wait for you on this device, and clients still get the last saved version.',
                )
              : t(
                  'لو طلعت من غير حفظ، تعديلاتك هتضيع، والعملاء هيفضلوا ياخدوا آخر نسخة محفوظة.',
                  'If you leave without saving, your changes will be lost, and clients still get the last saved version.',
                )}
          </Dialog.Description>
          <footer>
            <button
              type="button"
              className="ec-text"
              disabled={busy}
              onClick={() => {
                stay();
                lab.go(to!);
              }}
            >
              {kept
                ? t('اطلع وكمّل بعدين', 'Leave and continue later')
                : t('اطلع من غير حفظ', 'Leave without saving')}
            </button>
            <button
              type="button"
              className="ec-go"
              aria-disabled={busy || undefined}
              onClick={() => {
                const href = to!;
                void saveTemplate(lab).then((ok) => {
                  stay();
                  if (ok) lab.go(href);
                });
              }}
            >
              {busy ? t('بيتحفظ', 'Saving') : t('احفظ واطلع', 'Save and leave')}
            </button>
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function TemplateWindows() {
  return (
    <>
      <Leaving />
      <Sending />
    </>
  );
}
