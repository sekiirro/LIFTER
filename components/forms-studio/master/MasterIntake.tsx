'use client';

/*
 * The platform's master intake: the form every new workspace starts with a copy of. It belongs to the platform, not to a
 * workspace, so only the platform owner reaches it (`/forms?tab=master`), and the server asks again on every call.
 */
import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle2,
  GitBranch,
  History,
  RefreshCw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  MasterIntakeReadResult,
  MasterIntakeVersionRecord,
} from '../../../lib/forms/master-intake';
import { Button, buttonVariants } from '../../ds/Button';
import { PageHeader } from '../../ds/PageHeader';
import { Skeleton } from '../../ds/Skeleton';
import { Card } from '../../ui/Card';
import { EmptyState } from '../../ui/States';

const loadFormActions = () => import('../../../app/(app)/forms/actions');

const COPY = {
  en: {
    badge: 'System Template',
    title: 'Global Master Intake',
    subtitle:
      'Every newly created workspace automatically receives its own independent, published copy of the latest approved version. Existing customized workspaces are never overwritten.',
    published: 'Published',
    draft: 'Draft',
    noDraft: 'No draft in progress',
    terms: 'Terms policy',
    questions: 'Questions',
    sections: 'Sections',
    loadError: 'Unable to load the Master Intake template.',
    forbidden: 'Only the Platform Owner can manage the Master Intake.',
    emptyTitle: 'No Master Intake published yet',
    emptyBody:
      'Start from the approved first form. It opens as a draft, and new workspaces get it once you publish it.',
    start: 'Create the first draft',
    starting: 'Creating the draft',
    retry: 'Try again',
    refresh: 'Refresh',
    back: 'Back to forms',
    startDraft: 'Edit as new draft',
    saveDraft: 'Save draft',
    publishDraft: 'Publish master version',
    nameLabel: 'Template name',
    titleEnLabel: 'Form title (English)',
    titleArLabel: 'Form title (Arabic)',
    jsonToggleShow: 'Edit definition JSON',
    jsonToggleHide: 'Hide definition JSON',
    jsonLabel: 'Definition JSON',
    jsonInvalid: 'Definition JSON could not be parsed.',
    savedMsg: 'Draft saved.',
    failedMsg: 'Nothing was saved. Try again.',
    publishedMsg: 'Published new Master Intake version.',
    conflictMsg:
      'Another change updated the Master Intake first. Refresh and try again.',
    invalidMsg: 'The Master Intake definition failed validation.',
    historyTitle: 'Version history',
    versionPrefix: 'v',
    sectionsTitle: 'Template sections & questions',
    conditional: 'Conditional',
    prefill: 'Profile',
    required: 'Required',
    optional: 'Optional',
    workspaceSafety:
      'Changes only apply to workspaces created after publishing. Customized workspace copies and past submissions stay intact.',
  },
  ar: {
    badge: 'قالب نظام',
    title: 'الاستمارة الأساسية العامة',
    subtitle:
      'كل مساحة عمل جديدة بتستلم تلقائيًا نسخة مستقلة ومنشورة من أحدث إصدار معتمد. مساحات العمل الحالية أو المخصصة مش بتتغير أبدًا.',
    published: 'منشورة',
    draft: 'مسودة',
    noDraft: 'مفيش مسودة دلوقتي',
    terms: 'سياسة الشروط',
    questions: 'الأسئلة',
    sections: 'الأقسام',
    loadError: 'الاستمارة الأساسية ماتحمّلتش.',
    forbidden: 'مالك المنصة فقط يقدر يدير الاستمارة الأساسية العامة.',
    emptyTitle: 'لسه مفيش استمارة أساسية منشورة',
    emptyBody:
      'ابدأ من الاستمارة الأولى المعتمدة. هتتفتح كمسودة، ومساحات العمل الجديدة هتستلمها بعد ما تنشرها.',
    start: 'اعمل أول مسودة',
    starting: 'المسودة بتتعمل',
    retry: 'حاول تاني',
    refresh: 'تحديث',
    back: 'ارجع للاستمارات',
    startDraft: 'تعديل كمسودة جديدة',
    saveDraft: 'حفظ المسودة',
    publishDraft: 'نشر إصدار جديد',
    nameLabel: 'اسم القالب',
    titleEnLabel: 'عنوان الاستمارة (إنجليزي)',
    titleArLabel: 'عنوان الاستمارة (عربي)',
    jsonToggleShow: 'تعديل تعريف JSON',
    jsonToggleHide: 'إخفاء تعريف JSON',
    jsonLabel: 'تعريف JSON',
    jsonInvalid: 'تعريف الـ JSON مش مقروء.',
    savedMsg: 'المسودة اتحفظت.',
    failedMsg: 'مفيش حاجة اتحفظت. حاول تاني.',
    publishedMsg: 'تم نشر إصدار جديد من الاستمارة الأساسية.',
    conflictMsg: 'تم تعديل الاستمارة الأساسية مؤخرًا. حدّث الصفحة وحاول تاني.',
    invalidMsg: 'تعريف الاستمارة غير مطابق لقواعد التحقق.',
    historyTitle: 'سجل الإصدارات',
    versionPrefix: 'إصدار ',
    sectionsTitle: 'أقسام وأسئلة القالب',
    conditional: 'شرطي',
    prefill: 'من البروفايل',
    required: 'إجباري',
    optional: 'اختياري',
    workspaceSafety:
      'التغييرات بتتطبق على مساحات العمل اللي هتتعمل بعد النشر فقط. النسخ المخصصة والإجابات القديمة بتفضل زي ما هي.',
  },
} as const;

type DefShape = {
  title?: { en?: string; ar?: string };
  sections?: { id: string; title?: { en?: string; ar?: string } }[];
  questions?: {
    id: string;
    sectionId: string;
    type: string;
    required?: boolean;
    condition?: unknown;
    dependsOn?: unknown;
    profileField?: string;
    dateOfBirthField?: string;
    label?: { en?: string; ar?: string };
  }[];
};

function asDef(record: MasterIntakeVersionRecord | null): DefShape {
  return (record?.definition ?? {}) as DefShape;
}

export function MasterIntake({
  locale,
  workspaceId,
}: {
  locale: 'en' | 'ar';
  /** The workspace the platform owner came from, to go back to. */
  workspaceId?: string;
}) {
  const c = COPY[locale];
  return (
    <main className="mx-auto flex w-full max-w-[var(--content-width)] min-w-0 flex-col gap-5 px-4 py-6 md:px-5 md:py-8">
      <PageHeader
        icon={<ShieldCheck size={18} />}
        title={c.title}
        subtitle={c.subtitle}
        actions={
          <Link
            href={workspaceId ? `/forms?workspace=${workspaceId}` : '/forms'}
            className={buttonVariants({ variant: 'gray', size: 'lg' })}
          >
            <ArrowRight
              size={16}
              aria-hidden
              className="rotate-180 rtl:rotate-0"
            />
            {c.back}
          </Link>
        }
      />
      <Panel locale={locale} />
    </main>
  );
}

/** The page while its address opens, the same shape as the panel while it reads. */
export function MasterIntakeOpening() {
  return (
    <div className="mx-auto w-full max-w-[var(--content-width)] px-4 py-6 md:px-5 md:py-8">
      <Reading />
    </div>
  );
}

function Panel({ locale }: { locale: 'en' | 'ar' }) {
  const c = COPY[locale];
  const [state, setState] = useState<MasterIntakeReadResult | 'loading'>(
    'loading',
  );
  const [editing, setEditing] = useState(false);
  const [showJson, setShowJson] = useState(false);
  const [name, setName] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [titleAr, setTitleAr] = useState('');
  const [jsonText, setJsonText] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{
    tone: 'ok' | 'err';
    text: string;
  } | null>(null);

  const applyResult = useCallback((res: MasterIntakeReadResult) => {
    setState(res);
    if (res.status === 'ok') {
      const active = res.draft ?? res.published;
      if (active) {
        const def = asDef(active);
        setName(active.name);
        setTitleEn(def.title?.en ?? '');
        setTitleAr(def.title?.ar ?? '');
        setJsonText(JSON.stringify(active.definition, null, 2));
      }
      setEditing(Boolean(res.draft));
    }
  }, []);

  const load = useCallback(async () => {
    setState('loading');
    const res = await (await loadFormActions()).formsMasterIntakeRead();
    applyResult(res);
  }, [applyResult]);

  useEffect(() => {
    let active = true;
    void loadFormActions().then((actions) =>
      actions.formsMasterIntakeRead().then((res) => {
        if (active) applyResult(res);
      }),
    );
    return () => {
      active = false;
    };
  }, [applyResult]);

  const activeRecord = useMemo(() => {
    if (state === 'loading' || state.status !== 'ok') return null;
    return state.draft ?? state.published;
  }, [state]);

  const activeDef = useMemo(() => asDef(activeRecord), [activeRecord]);

  const handleSave = async () => {
    if (state === 'loading' || state.status !== 'ok' || !activeRecord) return;
    setNotice(null);
    let parsed: Record<string, unknown>;
    try {
      const raw = showJson
        ? (JSON.parse(jsonText) as Record<string, unknown>)
        : structuredClone(activeRecord.definition);
      const nextTitle = {
        en: titleEn.trim(),
        ar: titleAr.trim(),
      };
      parsed = showJson ? raw : { ...raw, title: nextTitle };
    } catch {
      setNotice({ tone: 'err', text: c.jsonInvalid });
      return;
    }

    setBusy(true);
    const res = await (
      await loadFormActions()
    ).formsMasterIntakeSaveDraft(
      activeRecord.versionNumber,
      name.trim(),
      parsed,
      crypto.randomUUID(),
    );
    setBusy(false);

    if (res.status === 'ok') {
      setNotice({ tone: 'ok', text: c.savedMsg });
      await load();
      return;
    }
    if (res.status === 'conflict') {
      setNotice({ tone: 'err', text: c.conflictMsg });
      return;
    }
    if (res.status === 'invalid') {
      setNotice({ tone: 'err', text: c.invalidMsg });
      return;
    }
    setNotice({ tone: 'err', text: c.failedMsg });
  };

  const handleStart = async () => {
    if (busy) return;
    setNotice(null);
    setBusy(true);
    const res = await (
      await loadFormActions()
    ).formsMasterIntakeStart(crypto.randomUUID());
    setBusy(false);
    // Somebody else was first: what they made is what to look at.
    if (res.status === 'ok' || res.status === 'conflict') {
      if (res.status === 'ok') setNotice({ tone: 'ok', text: c.savedMsg });
      await load();
      return;
    }
    setNotice({
      tone: 'err',
      text: res.status === 'invalid' ? c.invalidMsg : c.failedMsg,
    });
  };

  const handlePublish = async () => {
    if (state === 'loading' || state.status !== 'ok' || !state.draft) return;
    setNotice(null);
    setBusy(true);
    const res = await (
      await loadFormActions()
    ).formsMasterIntakePublish(crypto.randomUUID());
    setBusy(false);
    if (res.status === 'ok') {
      setNotice({ tone: 'ok', text: c.publishedMsg });
      await load();
      return;
    }
    setNotice({ tone: 'err', text: c.failedMsg });
  };

  if (state === 'loading') return <Reading />;

  if (state.status === 'forbidden') {
    return (
      <Card className="p-6">
        <p className="m-0 text-sm text-[var(--label-2)]" role="alert">
          {c.forbidden}
        </p>
      </Card>
    );
  }

  if (state.status !== 'ok') {
    return (
      <Card className="flex flex-col items-center gap-3 p-8 text-center">
        <p className="m-0 text-sm text-[var(--label-2)]" role="alert">
          {c.loadError}
        </p>
        <Button variant="gray" size="lg" onClick={() => void load()}>
          <RefreshCw size={15} aria-hidden />
          {c.retry}
        </Button>
      </Card>
    );
  }

  if (!activeRecord) {
    return (
      <Card className="p-8">
        <EmptyState
          title={c.emptyTitle}
          description={c.emptyBody}
          align="center"
          actionLabel={busy ? c.starting : c.start}
          onAction={() => void handleStart()}
        />
        {notice ? (
          <p
            role="alert"
            className="m-0 mt-3 text-center text-sm text-[var(--sys-red-text)]"
          >
            {notice.text}
          </p>
        ) : null}
      </Card>
    );
  }

  const sections = activeDef.sections ?? [];
  const questions = activeDef.questions ?? [];

  return (
    <div className="flex flex-col gap-6">
      <Card className="flex flex-col gap-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--tinted-blue)] px-2.5 py-0.5 text-xs font-semibold text-[var(--tint-text)]">
                <ShieldCheck size={12} aria-hidden />
                {c.badge}
              </span>
              {state.published ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--tinted-green)] px-2.5 py-0.5 text-xs font-semibold text-[var(--sys-green-text)]">
                  <CheckCircle2 size={12} aria-hidden />
                  <span>{c.published}</span>
                  <bdi className="tabular-nums">
                    {c.versionPrefix}
                    {state.published.versionNumber}
                  </bdi>
                </span>
              ) : null}
              {state.draft ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--tinted-orange)] px-2.5 py-0.5 text-xs font-semibold text-[var(--sys-orange-text)]">
                  <GitBranch size={12} aria-hidden />
                  <span>{c.draft}</span>
                  <bdi className="tabular-nums">
                    {c.versionPrefix}
                    {state.draft.versionNumber}
                  </bdi>
                </span>
              ) : (
                <span className="text-xs text-[var(--label-2)]">
                  {c.noDraft}
                </span>
              )}
            </div>
            <h2 className="m-0 text-base font-semibold tracking-tight text-[var(--label)]">
              <bdi>{activeRecord.name}</bdi>
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="gray"
              size="lg"
              onClick={() => void load()}
              disabled={busy}
            >
              <RefreshCw size={14} aria-hidden />
              {c.refresh}
            </Button>
            {!editing ? (
              <Button size="lg" onClick={() => setEditing(true)}>
                <GitBranch size={14} aria-hidden />
                {c.startDraft}
              </Button>
            ) : null}
            {state.draft ? (
              <Button
                size="lg"
                onClick={() => void handlePublish()}
                disabled={busy}
              >
                <Upload size={14} aria-hidden />
                {c.publishDraft}
              </Button>
            ) : null}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 border-t border-[var(--separator)] pt-4 sm:grid-cols-3">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs text-[var(--label-2)]">{c.sections}</span>
            <span className="text-sm font-semibold tabular-nums text-[var(--label)]">
              {sections.length}
            </span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-xs text-[var(--label-2)]">{c.questions}</span>
            <span className="text-sm font-semibold tabular-nums text-[var(--label)]">
              {questions.length}
            </span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-xs text-[var(--label-2)]">{c.terms}</span>
            <span className="truncate font-mono text-xs text-[var(--label)]">
              <bdi>{state.currentTermsPolicyVersion ?? '—'}</bdi>
            </span>
          </div>
        </div>

        {notice ? (
          <div
            role={notice.tone === 'err' ? 'alert' : 'status'}
            className={`text-sm font-medium ${
              notice.tone === 'err'
                ? 'text-[var(--sys-red-text)]'
                : 'text-[var(--sys-green-text)]'
            }`}
          >
            {notice.text}
          </div>
        ) : null}
      </Card>

      {editing ? (
        <Card className="flex flex-col gap-4 p-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="font-medium text-[var(--label)]">
                {c.nameLabel}
              </span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="rounded-lg border border-[var(--separator)] bg-[var(--bg-grouped-secondary)] px-3 py-2 text-base text-[var(--label)] focus-visible:outline-2 focus-visible:outline-[var(--ring)]"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="font-medium text-[var(--label)]">
                {c.titleEnLabel}
              </span>
              <input
                type="text"
                dir="ltr"
                value={titleEn}
                onChange={(e) => setTitleEn(e.target.value)}
                className="rounded-lg border border-[var(--separator)] bg-[var(--bg-grouped-secondary)] px-3 py-2 text-base text-[var(--label)] focus-visible:outline-2 focus-visible:outline-[var(--ring)]"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="font-medium text-[var(--label)]">
                {c.titleArLabel}
              </span>
              <input
                type="text"
                dir="rtl"
                value={titleAr}
                onChange={(e) => setTitleAr(e.target.value)}
                className="rounded-lg border border-[var(--separator)] bg-[var(--bg-grouped-secondary)] px-3 py-2 text-base text-[var(--label)] focus-visible:outline-2 focus-visible:outline-[var(--ring)]"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              variant="gray"
              size="lg"
              onClick={() => setShowJson((v) => !v)}
            >
              {showJson ? c.jsonToggleHide : c.jsonToggleShow}
            </Button>
            <Button
              size="lg"
              onClick={() => void handleSave()}
              disabled={busy || !name.trim()}
            >
              {c.saveDraft}
            </Button>
          </div>

          {showJson ? (
            <textarea
              aria-label={c.jsonLabel}
              dir="ltr"
              rows={14}
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
              className="w-full rounded-lg border border-[var(--separator)] bg-[var(--bg-grouped-secondary)] p-3 font-mono text-base text-[var(--label)] focus-visible:outline-2 focus-visible:outline-[var(--ring)]"
            />
          ) : null}

          <p className="m-0 text-xs text-[var(--label-2)]">
            {c.workspaceSafety}
          </p>
        </Card>
      ) : null}

      <Card className="flex flex-col gap-4 p-5">
        <h3 className="m-0 text-sm font-semibold text-[var(--label)]">
          {c.sectionsTitle}
        </h3>
        <div className="flex flex-col gap-4">
          {sections.map((sec) => {
            const secQuestions = questions.filter(
              (q) => q.sectionId === sec.id,
            );
            return (
              <div
                key={sec.id}
                className="flex flex-col gap-2 border-t border-[var(--separator)] pt-3 first:border-t-0 first:pt-0"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[var(--label)]">
                    {locale === 'ar'
                      ? (sec.title?.ar ?? sec.title?.en ?? sec.id)
                      : (sec.title?.en ?? sec.title?.ar ?? sec.id)}
                  </span>
                  <span className="text-xs tabular-nums text-[var(--label-2)]">
                    {secQuestions.length} {c.questions}
                  </span>
                </div>
                <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0 md:grid-cols-2">
                  {secQuestions.map((q) => {
                    const isConditional = Boolean(q.condition || q.dependsOn);
                    const isPrefill = Boolean(
                      q.profileField || q.dateOfBirthField,
                    );
                    return (
                      <li
                        key={q.id}
                        className="flex flex-col gap-1 border-b border-[var(--separator)] pb-2"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-xs font-semibold text-[var(--label)]">
                            <bdi>{q.id}</bdi>
                          </span>
                          <span className="text-xs text-[var(--label-2)]">
                            <bdi>{q.type}</bdi>
                          </span>
                          <span className="text-xs text-[var(--label-2)]">
                            · {q.required ? c.required : c.optional}
                          </span>
                          {isConditional ? (
                            <span className="rounded-full bg-[var(--tinted-orange)] px-2 py-0.5 text-xs font-medium text-[var(--sys-orange-text)]">
                              {c.conditional}
                            </span>
                          ) : null}
                          {isPrefill ? (
                            <span className="rounded-full bg-[var(--tinted-blue)] px-2 py-0.5 text-xs font-medium text-[var(--tint-text)]">
                              {c.prefill}
                            </span>
                          ) : null}
                        </div>
                        <span className="text-sm text-[var(--label)]">
                          {locale === 'ar'
                            ? (q.label?.ar ?? q.label?.en ?? q.id)
                            : (q.label?.en ?? q.label?.ar ?? q.id)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      </Card>

      <Card className="flex flex-col gap-3 p-5">
        <div className="flex items-center gap-2">
          <History size={15} aria-hidden className="text-[var(--label-2)]" />
          <h3 className="m-0 text-sm font-semibold text-[var(--label)]">
            {c.historyTitle}
          </h3>
        </div>
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {state.history.map((h) => (
            <li
              key={h.versionNumber}
              className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--separator)] pt-2 first:border-t-0 first:pt-0 text-sm"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold tabular-nums text-[var(--label)]">
                  <bdi>
                    {c.versionPrefix}
                    {h.versionNumber}
                  </bdi>
                </span>
                <span className="text-[var(--label)]">
                  <bdi>{h.name}</bdi>
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                    h.status === 'published'
                      ? 'bg-[var(--tinted-green)] text-[var(--sys-green-text)]'
                      : 'bg-[var(--tinted-orange)] text-[var(--sys-orange-text)]'
                  }`}
                >
                  {h.status === 'published' ? c.published : c.draft}
                </span>
              </div>
              <span className="text-xs tabular-nums text-[var(--label-2)]">
                {h.questionCount} {c.questions} ·{' '}
                <bdi>{h.termsPolicyVersion}</bdi>
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

function Reading() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <Card className="p-5">
        <div className="flex flex-col gap-3">
          <Skeleton className="h-5 w-32 rounded-full" />
          <Skeleton className="h-6 w-64" />
          <Skeleton className="h-4 w-full" />
        </div>
      </Card>
      <Card className="p-5">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-4 w-48" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      </Card>
    </div>
  );
}
