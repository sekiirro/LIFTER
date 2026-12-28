'use client';

/*
 * The plans of one client, and what can be taken out of the published one. Switching, archiving and removing are
 * imitated here; the Excel file, the printed page and the text for an AI are made by the product's own builders.
 */
import { createElement } from 'react';
import type { WorkoutExportPayload } from '../../lib/workout-planner/export-payload';
import { linesOf } from '../../lib/workout-lab/spoken';
import { rirOf, type Item, type Program } from '../../lib/workout-lab/types';
import { dayText } from './actions';
import type { Plan } from './client';
import { backToSaved, give, leave, unsaved } from './Template';
import { whose } from './whose';
import { capture } from './motion';
import { exercise, type Lab } from './store';
import type { Entry } from './ui';

const BLANK: Program = { note: '', days: [] };
const worthKeeping = (p: Plan) =>
  Boolean(p.name || p.versions.length || p.program.days.length);

/** Opens another plan and puts the one on screen back on the shelf, with its steps back. */
export function openPlan(lab: Lab, id: string, say?: string) {
  const s = lab.get();
  const next = s.shelf.find((p) => p.id === id);
  if (!next) return;
  capture();
  lab.swap(
    { ...next, archived: false },
    [lab.plan(), ...s.shelf.filter((p) => p !== next)].filter(worthKeeping),
  );
  if (say) lab.say(say);
}
export function newPlan(lab: Lab) {
  const s = lab.get();
  capture();
  lab.swap(
    {
      id: `p-${Date.now()}`,
      name: '',
      program: BLANK,
      versions: [],
      past: [],
      future: [],
      when: { ar: 'دلوقتي', en: 'just now' },
    },
    [lab.plan(), ...s.shelf].filter(worthKeeping),
  );
}
/** A published plan is archived, never removed. One that never reached the client can be removed. */
export function putAway(lab: Lab) {
  const s = lab.get(),
    t = lab.t;
  const was = lab.plan(),
    shelf = s.shelf;
  const published = s.versions.length > 0;
  const name = s.name || t('الخطة', 'the plan');
  const rest = published ? [...shelf, { ...was, archived: true }] : shelf;
  const next = shelf.find((p) => !p.archived);
  capture();
  if (next)
    lab.swap(
      next,
      rest.filter((p) => p !== next),
    );
  else
    lab.swap(
      {
        id: `p-${Date.now()}`,
        name: '',
        program: BLANK,
        versions: [],
        past: [],
        future: [],
        when: was.when,
      },
      rest,
    );
  lab.set({
    toast: {
      text: published
        ? t(`${name} في الأرشيف`, `${name} is archived`)
        : t(`اتشالت ${name}`, `Removed ${name}`),
      undo: true,
      back: () => {
        capture();
        lab.swap(was, shelf);
      },
      at: Date.now(),
    },
  });
}

/* ---- out of the lab ---- */
/** What the stored plan has no field for is said in the note, so nothing goes missing on the way out. */
export const extras = (item: Item, program: Program, ar: boolean): string[] =>
  linesOf(
    item,
    {
      mates: item.group
        ? program.days
            .flatMap((d) => d.items)
            .filter((x) => x.group === item.group && x.id !== item.id)
            .map((x) => exercise(x.ex).en)
        : [],
      sides: item.perSide ?? exercise(item.ex).perSide,
      rest: null,
    },
    ar,
  );
export function payloadOf(lab: Lab): WorkoutExportPayload | null {
  const { versions, name, locale } = lab.get();
  const live = versions[0];
  if (!live) return null;
  const { program } = live;
  return {
    ...(name ? { planTitle: name } : {}),
    planIdentity: String(live.v),
    ...(program.note ? { documentNotes: program.note } : {}),
    days: program.days.map((d) => ({
      kind: d.kind,
      ...(d.title ? { title: d.title } : {}),
      ...(d.note ? { notes: d.note } : {}),
      items: d.items.map((i) => {
        const rir = rirOf(i),
          notes = [i.note, ...extras(i, program, locale === 'ar')]
            .filter(Boolean)
            .join('\n');
        return {
          name: exercise(i.ex).en,
          ...(i.reps
            ? {
                reps:
                  i.reps.min === i.reps.max
                    ? { value: i.reps.min }
                    : { min: i.reps.min, max: i.reps.max },
              }
            : {}),
          ...(i.rest !== null ? { restSec: i.rest } : {}),
          ...(typeof rir === 'number' ? { rir } : {}),
          ...(notes ? { notes } : {}),
          alternatives: i.alts.map((a) => ({ name: exercise(a).en })),
          sets: i.sets.map((s) => ({ type: s.kind, load: s.load })),
        };
      }),
    })),
  };
}
export async function saveExcel(lab: Lab) {
  const live = lab.live(),
    revision = lab.get().versions[0]?.id;
  try {
    /* Real plans: the server gives the published version and records that it was taken out. */
    const payload = live
      ? revision
        ? await live.excel(revision)
        : null
      : payloadOf(lab);
    if (!payload) {
      if (live) throw new Error('excel');
      return;
    }
    const { buildWorkoutWorkbook } =
      await import('../../lib/workout-planner/excel-export');
    const file = await buildWorkoutWorkbook(
      payload,
      lab.get().locale,
    ).xlsx.writeBuffer();
    const url = URL.createObjectURL(
      new Blob([file], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
    );
    const link = Object.assign(document.createElement('a'), {
      href: url,
      download: `${(payload.planTitle ?? lab.t('خطة تمرين', 'Workout plan')).replace(/[\\/:*?"<>|]+/g, '-')} ${live ? lab.get().versions[0]!.v : payload.planIdentity}.xlsx`,
    });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    lab.say(lab.t('ملف Excel نزل عندك', 'The Excel file is downloaded'));
  } catch {
    lab.say(
      lab.t(
        'الملف ماتعملش. جرّب تاني',
        'The file could not be made. Try again',
      ),
    );
  }
}
/** The product's own printed page, in a frame of its own so this page stays as it is. */
export async function printPlan(lab: Lab) {
  const live = lab.live(),
    revision = lab.get().versions[0]?.id;
  /* The workspace's own published book, on a page of its own. */
  if (live) return revision ? live.print(revision) : undefined;
  const payload = payloadOf(lab);
  if (!payload) return;
  const { locale } = lab.get();
  const [{ createRoot }, { flushSync }, { WorkoutPrintView }] =
    await Promise.all([
      import('react-dom/client'),
      import('react-dom'),
      import('../workout-planner/WorkoutPrintView'),
    ]);
  document.querySelector('.ec-print')?.remove();
  const place = Object.assign(document.createElement('div'), {
    className: 'ec-print',
  });
  document.body.append(place);
  const root = createRoot(place);
  flushSync(() =>
    root.render(createElement(WorkoutPrintView, { payload, locale })),
  );
  document.documentElement.dataset.ecPrint = '';
  const done = () => {
    delete document.documentElement.dataset.ecPrint;
    root.unmount();
    place.remove();
  };
  window.addEventListener('afterprint', done, { once: true });
  window.print();
}
const copy = async (lab: Lab, text: string, say: string) => {
  try {
    await navigator.clipboard.writeText(text);
    lab.say(say);
  } catch {
    lab.say(lab.t('المتصفح منع النسخ', 'The browser blocked copying'));
  }
};
export async function copyForAi(lab: Lab) {
  const live = lab.live(),
    revision = lab.get().versions[0]?.id,
    done = lab.t(
      'اتنسخ. الصقه في أي AI وهيرتّبهولك',
      'Copied. Paste it into any AI and it lays the plan out',
    );
  if (live) {
    if (!revision) return;
    /* The text comes from the server, and a browser only copies while it still remembers the press: so it is given the
       promise, where it can take one. */
    const text = live.prompt(revision);
    try {
      if (typeof ClipboardItem === 'undefined')
        await navigator.clipboard.writeText(await text);
      else
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/plain': text.then(
              (x) => new Blob([x], { type: 'text/plain' }),
            ),
          }),
        ]);
      lab.say(done);
    } catch {
      lab.say(
        lab.t(
          'النص ما اتنسخش. جرّب تاني',
          'The text was not copied. Try again',
        ),
      );
    }
    return;
  }
  const payload = payloadOf(lab);
  if (!payload) return;
  const { locale } = lab.get();
  const [{ buildAiPrompt }, { formatWorkoutPromptContent }] = await Promise.all(
    [
      import('../../lib/workout-planner/ai-prompt'),
      import('../../lib/workout-planner/copy-prompt'),
    ],
  );
  await copy(
    lab,
    buildAiPrompt(locale, formatWorkoutPromptContent(payload, locale)),
    done,
  );
}
export const copyPlan = (lab: Lab) =>
  copy(
    lab,
    lab
      .get()
      .program.days.filter((d) => d.kind === 'session')
      .map((d) => dayText(lab, d))
      .join('\n\n'),
    lab.t('الخطة اتنسخت كنص', 'The plan is copied as text'),
  );

/** Everything about the plan as a whole. The header's menu and the phone's page read the same list. */
export function planEntries(
  lab: Lab,
  icons: Record<
    | 'on'
    | 'plan'
    | 'add'
    | 'text'
    | 'excel'
    | 'print'
    | 'ai'
    | 'away'
    | 'remove'
    | 'send'
    | 'back'
    | 'list',
    React.ReactNode
  >,
): Entry[] {
  const { shelf, versions, client, name, program, save: saving } = lab.get();
  const t = lab.t;
  const live = versions[0];
  const own = whose(lab),
    { untitled } = own;
  const say = (p: Pick<Plan, 'versions' | 'when'>) =>
    p.versions[0]
      ? t(
          `النسخة ${p.versions[0].v}، ${p.versions[0].when.ar}`,
          `Version ${p.versions[0].v}, ${p.versions[0].when.en}`,
        )
      : t('مسودة', 'Draft');
  const away = shelf.filter((p) => p.archived),
    near = shelf.filter((p) => !p.archived);
  if (lab.get().template) return templateEntries(lab, icons);
  return [
    ...(saving === 'stale'
      ? [
          {
            title: own.elsewhere,
          } as Entry,
          {
            label: own.keep,
            icon: icons.add,
            run: () => lab.live()?.keepMine(),
          } as Entry,
          {
            label: t('افتح الأحدث', 'Open the newest'),
            icon: icons.plan,
            run: () => lab.live()?.openNewest(),
          } as Entry,
          'line' as Entry,
        ]
      : []),
    { title: own.others },
    {
      label: name || untitled,
      note: say({ versions, when: { ar: '', en: '' } }),
      on: true,
      icon: icons.on,
      run: () => undefined,
    },
    ...near.map((p): Entry => ({
      label: p.name || untitled,
      note: say(p),
      icon: icons.plan,
      run: () => openPlan(lab, p.id),
    })),
    {
      label: own.fresh,
      icon: icons.add,
      run: () => newPlan(lab),
      off: !name && !live && !program.days.length,
    },
    ...(away.length
      ? [
          { title: t('في الأرشيف', 'Archived') } as Entry,
          ...away.map((p): Entry => ({
            label: p.name || untitled,
            note: say(p),
            icon: icons.away,
            run: () =>
              openPlan(
                lab,
                p.id,
                t(
                  `${p.name || untitled} رجعت من الأرشيف`,
                  `${p.name || untitled} is back from the archive`,
                ),
              ),
          })),
        ]
      : []),
    'line',
    ...(live
      ? [
          {
            title: t(
              `النسخة ${live.v} اللي عند ${client.first.ar}`,
              `Version ${live.v}, the one ${client.first.en} has`,
            ),
          } as Entry,
          {
            label: t('نزّلها Excel', 'Download as Excel'),
            icon: icons.excel,
            run: () => void saveExcel(lab),
          } as Entry,
          {
            label: t('اطبعها أو احفظها PDF', 'Print or save as PDF'),
            icon: icons.print,
            run: () => void printPlan(lab),
          } as Entry,
          {
            label: t('انسخها لـ AI يرتّبها', 'Copy for an AI to lay out'),
            icon: icons.ai,
            run: () => void copyForAi(lab),
          } as Entry,
          'line' as Entry,
        ]
      : []),
    {
      label: t('انسخ المسودة كنص', 'Copy the draft as text'),
      icon: icons.text,
      run: () => void copyPlan(lab),
      off: !program.days.some((d) => d.items.length),
    },
    live
      ? {
          label: t('حطها في الأرشيف', 'Archive this plan'),
          icon: icons.away,
          run: () => putAway(lab),
        }
      : {
          label: t('شيل الخطة', 'Remove this plan'),
          icon: icons.remove,
          danger: true,
          run: () => putAway(lab),
          off: !name && !program.days.length,
        },
  ] satisfies Entry[] as Entry[];
}
/** A template: the others of the workspace, and what can be done with this one. Removing it is done on their own page. */
const NEAR = 8;
function templateEntries(
  lab: Lab,
  icons: Parameters<typeof planEntries>[1],
): Entry[] {
  const { shelf, versions, name, program, save, links } = lab.get();
  const t = lab.t,
    own = whose(lab),
    live = versions[0],
    n = unsaved(lab.get());
  const some = program.days.some((d) => d.items.length),
    many = shelf.length > NEAR ? ` (${shelf.length + 1})` : '';
  return [
    ...(save === 'stale'
      ? [
          { title: own.elsewhere } as Entry,
          {
            label: own.keep,
            icon: icons.add,
            run: () => lab.live()?.keepMine(),
          } as Entry,
          {
            label: t('افتح الأحدث', 'Open the newest'),
            icon: icons.plan,
            run: () => lab.live()?.openNewest(),
          } as Entry,
          'line' as Entry,
        ]
      : []),
    {
      label: t('ابعت لعميل', 'Assign to client'),
      icon: icons.send,
      run: () => void give(lab),
      off: !some,
    },
    {
      label: t('انسخه كنص', 'Copy as text'),
      icon: icons.text,
      run: () => void copyPlan(lab),
      off: !some,
    },
    {
      label: live
        ? t(`ارجع للنسخة ${live.v}`, `Go back to version ${live.v}`)
        : t('امسح اللي هنا وابدأ من جديد', 'Clear this and start over'),
      icon: icons.back,
      run: () => backToSaved(lab),
      off: !n || (!live && !program.days.length),
    },
    'line',
    { title: own.others },
    {
      label: name || own.untitled,
      note: live ? t(`النسخة ${live.v}`, `Version ${live.v}`) : own.fresh,
      on: true,
      icon: icons.on,
      run: () => undefined,
    },
    ...(links
      ? [
          ...shelf.slice(0, NEAR).map((p): Entry => ({
            label: p.name || own.untitled,
            icon: icons.plan,
            run: () => leave(lab, links.one(p.id)),
          })),
          {
            label: t(`كل القوالب${many}`, `All templates${many}`),
            icon: icons.list,
            run: () => leave(lab, links.list),
          } as Entry,
          {
            label: own.fresh,
            icon: icons.add,
            run: () => leave(lab, links.fresh),
            off: !live && !n,
          } as Entry,
        ]
      : []),
  ];
}
