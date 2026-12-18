'use client';

/*
 * New and saved templates open in the production Exercise Lab engine in its
 * template mode: same editor, one program, saved as an immutable version.
 */
import { ChevronLeft } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ResponsiveDialog } from '../ui/ResponsiveDialog';
import { writeWorkoutLabTemplate } from '../workout-planner/workout-lab-actions';
import { mountExerciseLab } from '../workout-planner/exercise-lab/engine';
import {
  fromDocument,
  parseRepsText,
  toDocument,
  type LabDay,
  type LabLibraryEntry,
} from '../workout-planner/exercise-lab/model';
import { useLocaleMessages } from '../../lib/i18n/LocaleProvider';
import type { Locale } from '../../lib/design/preferences';
import type { WorkoutDocumentV1 } from '../../lib/workout-planner/document';
import { copy } from './copy';
import { fold, type TemplateRecord } from './model';
import '../workout-planner/exercise-lab/exercise-lab.css';
import styles from './templates.module.css';

type Plan = { days: LabDay[]; notes: string };

/** Everything the editor can change, without view state such as expanded rows. */
const fingerprint = (title: string, plan: Plan) =>
  JSON.stringify([
    title.trim(),
    plan.notes,
    plan.days.map((d) => [
      d.id,
      d.name,
      d.rest,
      d.notes,
      d.ex.map((e) => [
        e.id,
        e.ref,
        e.warm,
        e.sets,
        e.reps,
        e.rir,
        e.rest,
        e.note,
        e.alts.map((a) => a.ref),
      ]),
    ]),
  ]);

const strings = {
  en: {
    planNotes: 'Program notes',
    planNotesPh: 'Notes that travel with this template',
    noDaysT: 'This template has no days yet',
    noDaysD: 'Add training and rest days, or start from a saved template.',
    quickStart: 'Start from a saved template',
    pkAltsD:
      'Alternatives don’t add sets. The client can switch to one when the equipment is taken.',
  },
  ar: {
    planNotes: 'ملاحظات البرنامج',
    planNotesPh: 'ملاحظات بتتنقل مع القالب',
    noDaysT: 'القالب ده لسه مفيهوش أيام',
    noDaysD: 'ضيف أيام تدريب وراحة، أو ابدأ من قالب محفوظ.',
    quickStart: 'ابدأ من قالب محفوظ',
    pkAltsD:
      'البدائل مش بتضيف مجموعات، والعميل يقدر يبدّل ليها لو الجهاز مشغول.',
  },
};

export function TemplateLab({
  workspaceId,
  userId,
  locale: initialLocale,
  template,
  others,
  library,
}: {
  workspaceId: string;
  userId: string;
  locale: Locale;
  template: TemplateRecord | null;
  /** Other saved templates: starters for a new program and name warnings. */
  others: TemplateRecord[];
  library: LabLibraryEntry[];
}) {
  const { locale, messages } = useLocaleMessages(initialLocale);
  const t = copy(messages);
  const saveLabel = t('saveTemplate');
  const router = useRouter();
  const root = useRef<HTMLDivElement>(null);
  const [toolbar, setToolbar] =
    useState<ReturnType<typeof mountExerciseLab>['templateToolbar']>(null);
  const initial = useRef({ template, others, library });
  const [title, setTitle] = useState(template?.title ?? '');
  const [dirty, setDirty] = useState(false);
  const [savedId, setSavedId] = useState(template?.id);
  const [state, setState] = useState<
    'idle' | 'saving' | 'saved' | 'failed' | 'stale' | 'noName'
  >('idle');
  const [leaving, setLeaving] = useState<string | null>(null);

  // The editor's live program and what was last saved.
  const titleRef = useRef(title);
  const plan = useRef<Plan | null>(null);
  const saved = useRef('');
  const version = useRef(template?.version ?? 0);
  const templateId = useRef(template?.id);
  const operation = useRef({ key: '', print: '' });
  const saving = useRef(false);
  const dirtyRef = useRef(false);

  const base = `/exercise-library?tab=templates&workspace=${workspaceId}`;
  const back = savedId ? `${base}&selected=${savedId}` : base;

  const measure = useCallback(() => {
    if (!plan.current) return;
    const next = fingerprint(titleRef.current, plan.current) !== saved.current;
    dirtyRef.current = next;
    setDirty(next);
    if (next) setState((s) => (s === 'stale' ? s : 'idle'));
  }, []);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const {
      template: record,
      others: rest,
      library: entries,
    } = initial.current;
    const parsed = (document: WorkoutDocumentV1) =>
      fromDocument(document, entries);
    // Remounting (a language switch) keeps the unsaved program.
    const start =
      plan.current ??
      (record ? parsed(record.document) : { days: [], notes: '' });
    if (!plan.current) {
      plan.current = start;
      saved.current = fingerprint(record?.title ?? '', start);
    }
    const timestamp = record ? Date.parse(record.updatedAt) : 0;
    const lab = mountExerciseLab(el, {
      locale,
      userId,
      clientName: '',
      template: true,
      strings: { ...strings[locale], saveTemplate: saveLabel },
      plans: [
        {
          id: record?.id ?? 'new-template',
          name: record?.title ?? '',
          status: 'draft' as const,
          delivered: false,
          created: timestamp,
          edited: timestamp,
          order: 0,
          notes: start.notes,
          days: start.days,
          selDay: null,
          revisions: [],
        },
      ],
      library: entries,
      templates: rest.map((other) => ({
        id: other.id,
        title: other.title,
        days: parsed(other.document).days,
      })),
      submissions: [],
      validReps: (text: string) => parseRepsText(text) !== null,
      changed(current: () => Plan[]) {
        const [next] = current();
        if (!next) return;
        plan.current = next;
        measure();
      },
      selected() {},
      readSubmission: async () => ({ status: 'unavailable' }),
      createPlan: async () => null,
      publish: async () => null,
    });
    const frame = window.requestAnimationFrame(() =>
      setToolbar(lab.templateToolbar),
    );
    return () => {
      window.cancelAnimationFrame(frame);
      lab.destroy();
    };
  }, [locale, userId, measure, saveLabel]);

  const save = useCallback(
    async (then?: string) => {
      const current = plan.current;
      const name = titleRef.current.trim();
      if (!current || saving.current) return;
      if (!name) {
        setState('noName');
        setLeaving(null);
        return;
      }
      saving.current = true;
      setState('saving');
      const print = fingerprint(name, current);
      // The same content retried reuses its key, so it saves exactly once.
      if (operation.current.print !== print)
        operation.current = { key: crypto.randomUUID(), print };
      let status = 'unavailable';
      let id = templateId.current;
      try {
        const result = await writeWorkoutLabTemplate({
          workspaceId,
          ...(templateId.current
            ? { templateId: templateId.current, version: version.current }
            : {}),
          title: name,
          document: toDocument(current),
          operationKey: operation.current.key,
        });
        status = result.status;
        if (result.status === 'ok') {
          id = result.id;
          templateId.current = result.id;
          setSavedId(result.id);
          version.current = result.version;
        }
      } catch {
        /* reported below; the program stays in the editor */
      }
      saving.current = false;
      if (status !== 'ok') {
        setState(status === 'stale_version' ? 'stale' : 'failed');
        setLeaving(null);
        return;
      }
      saved.current = print;
      measure();
      setState('saved');
      setLeaving(null);
      const wasNew = !template;
      if (then !== undefined || wasNew) {
        router.push(then || `${base}&selected=${id}`);
        router.refresh();
      }
    },
    [base, measure, router, template, workspaceId],
  );

  useEffect(() => {
    const unload = (event: BeforeUnloadEvent) => {
      if (dirtyRef.current) event.preventDefault();
    };
    // In-app navigation (sidebar, breadcrumbs) goes through the same guard.
    const click = (event: MouseEvent) => {
      const link = (event.target as Element).closest?.('a[href]');
      if (
        !dirtyRef.current ||
        !link ||
        event.metaKey ||
        event.ctrlKey ||
        link.getAttribute('target') === '_blank'
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      setLeaving(link.getAttribute('href'));
    };
    const key = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.code === 'KeyS') {
        event.preventDefault();
        void save();
      }
    };
    window.addEventListener('beforeunload', unload);
    document.addEventListener('click', click, true);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('beforeunload', unload);
      document.removeEventListener('click', click, true);
      window.removeEventListener('keydown', key);
    };
  }, [save]);

  const leave = (href: string) => {
    dirtyRef.current = false;
    setLeaving(null);
    router.push(href);
  };
  const nameTaken =
    title.trim() !== '' &&
    others.some((other) => fold(other.title) === fold(title));
  const status =
    state === 'saving'
      ? t('saving')
      : state === 'failed'
        ? t('failed')
        : state === 'stale'
          ? t('stale')
          : state === 'noName'
            ? t('nameRequired')
            : dirty
              ? t('unsaved')
              : state === 'saved'
                ? t('saved')
                : '';

  return (
    <div className={styles.lab} data-lab-canvas>
      {toolbar &&
        createPortal(
          <header className={styles.labBar}>
            <button
              type="button"
              className={`btn ${styles.crumb}`}
              onClick={() =>
                dirtyRef.current ? setLeaving(back) : leave(back)
              }
            >
              <ChevronLeft size={16} aria-hidden />
              {t('back')}
            </button>
            <input
              className={styles.labName}
              value={title}
              maxLength={200}
              dir="auto"
              placeholder={t('untitled')}
              aria-label={t('name')}
              aria-invalid={state === 'noName' || undefined}
              onChange={(event) => {
                setTitle(event.target.value);
                titleRef.current = event.target.value;
                measure();
              }}
            />
            {!savedId ? (
              <span className={styles.chip}>{t('newBadge')}</span>
            ) : null}
            <span
              className={styles.labStatus}
              role="status"
              data-bad={
                state === 'failed' || state === 'stale' || state === 'noName'
                  ? true
                  : undefined
              }
            >
              {status}
              {nameTaken && state !== 'stale' ? ` · ${t('nameTaken')}` : ''}
            </span>
          </header>,
          toolbar.leading,
        )}
      {toolbar &&
        createPortal(
          <>
            {state === 'stale' ? (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  dirtyRef.current = false;
                  window.location.reload();
                }}
              >
                {t('reload')}
              </button>
            ) : null}
            <button
              type="button"
              className="btn primary"
              disabled={
                state === 'saving' || state === 'stale' || (!dirty && !!savedId)
              }
              onClick={() => void save()}
            >
              {t('saveTemplate')}
            </button>
          </>,
          toolbar.trailing,
        )}
      <div
        ref={root}
        className="xl"
        dir={locale === 'ar' ? 'rtl' : 'ltr'}
        lang={locale}
        data-testid="template-lab"
      />
      <ResponsiveDialog
        open={leaving !== null}
        onOpenChange={(open) => !open && setLeaving(null)}
        title={t('guardTitle')}
        description={t('guardBody')}
        closeLabel={t('close')}
      >
        <div className={styles.form}>
          <button
            type="button"
            className={styles.confirm}
            disabled={state === 'saving'}
            onClick={() => void save(leaving ?? back)}
          >
            {t('save')}
          </button>
          <button
            type="button"
            className={styles.confirmDestructive}
            onClick={() => leave(leaving ?? back)}
          >
            {t('discard')}
          </button>
          <button
            type="button"
            className={styles.plain}
            onClick={() => setLeaving(null)}
          >
            {t('keep')}
          </button>
        </div>
      </ResponsiveDialog>
    </div>
  );
}
