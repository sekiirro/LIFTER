'use client';

/*
 * One form: the document on one side, a panel for everything that isn't the questions themselves
 * (outline, question details, logic, client preview, sending, history). Below 1100px the panel is
 * a real dialog sheet (focus trap, Escape, focus restore).
 */
import * as Tabs from '@radix-ui/react-tabs';
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Eye,
  GitBranch,
  History,
  Languages,
  ListTree,
  MoreHorizontal,
  PenLine,
  Redo2,
  Send,
  Settings2,
  Sparkles,
  TriangleAlert,
  Undo2,
  UserPlus,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import {
  clampDeadlineDays,
  dropQuestion,
  eligibleConditionSources,
  isNonAnswerable,
  questionsOf,
  titleIsValid,
} from '../../../lib/forms/builder-model';
import type { FormsSendingRulesResult } from '../../../lib/forms/sending-rules-reader';
import type {
  StudioVersionHistory,
  StudioVersionReader,
} from '../../../lib/forms/studio-versions';
import type { CheckinConfigurationResult } from '../../../lib/progress-coaching/checkins/configuration-types';
import {
  formIssues,
  publishReadiness,
} from '../../../lib/trainer-portal/forms-readiness';
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '../../ds/Overlays';
import { QuestionInspector } from './QuestionInspector';
import { StudioDelivery, type DeliveryActions } from './StudioDelivery';
import { localized, translationCounts } from './form-labels';
import { StudioLogic, StudioVersions } from './StudioMetadata';
import { StudioPreview } from './StudioPreview';
import { AlertDialog } from '../../ui/AlertDialog';
import { ResponsiveDialog } from '../../ui/ResponsiveDialog';
import { Canvas, type WritingLang } from './Canvas';
import { moveAnnouncement } from './move';
import { Outline } from './Outline';
import { fillN, type StudioCopy } from './studio-copy';
import { needsReload, type StudioSession } from './useStudioSession';

export type StudioMode = 'build' | 'logic' | 'delivery' | 'preview' | 'history';
const STUDIO_MODES: readonly StudioMode[] = [
  'build',
  'logic',
  'delivery',
  'preview',
  'history',
];

export type PanelTab = 'outline' | 'question' | 'logic';
const PANEL_TABS: readonly PanelTab[] = ['outline', 'question', 'logic'];
const NARROW = '(max-width: 1100px)';

function useNarrow() {
  return useSyncExternalStore(
    (notify) => {
      const query = window.matchMedia?.(NARROW);
      query?.addEventListener('change', notify);
      return () => query?.removeEventListener('change', notify);
    },
    () => window.matchMedia?.(NARROW).matches ?? false,
    () => false,
  );
}

function scrollToQuestion(id: string) {
  requestAnimationFrame(() =>
    document.querySelector(`[data-qid="${CSS.escape(id)}"]`)?.scrollIntoView({
      block: 'center',
      behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        ? 'instant'
        : 'smooth',
    }),
  );
}

export function Editor({
  locale,
  workspaceId,
  readVersions,
  configureDelivery,
  removeDelivery,
  readWeekly,
  configureWeekly,
  c,
  session: s,
  weeklyId,
  policies,
  weekly,
  refreshDelivery,
}: DeliveryActions & {
  locale: 'en' | 'ar';
  workspaceId: string;
  readVersions?: StudioVersionReader;
  c: StudioCopy;
  session: StudioSession;
  weeklyId?: string;
  policies?: FormsSendingRulesResult;
  weekly?: CheckinConfigurationResult;
  refreshDelivery: () => Promise<void>;
}) {
  const form = s.form!;
  const narrow = useNarrow();
  const reducedMotion = useReducedMotion();
  const [lang, setLang] = useState<WritingLang>(locale);
  const [mode, setMode] = useState<StudioMode>('build');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState<PanelTab>('outline');
  const [panelOpen, setPanelOpen] = useState(true);
  const [sheet, setSheet] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirm, setConfirm] = useState<
    null | 'publish' | 'retire' | 'discard' | 'reload' | 'weeklyCopy'
  >(null);
  const [issuesOpen, setIssuesOpen] = useState(false);
  const [limitHit, setLimitHit] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const [versions, setVersions] = useState<{
    formId: string;
    key: string;
    result: StudioVersionHistory;
  }>();
  const snapshot = typeof s.snapshot === 'string' ? null : s.snapshot;
  const persisted = snapshot?.forms.find((f) => f.id === form.id);
  const versionKey = persisted ? `${persisted.id}:${persisted.revision}` : '';
  const isDefault = snapshot?.defaultOnboardingFormId === form.id;
  const isWeekly = weeklyId === form.id;
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const Back = locale === 'ar' ? ArrowRight : ArrowLeft;

  useEffect(() => {
    if (!readVersions || !persisted) return;
    let live = true;
    const formId = persisted.id;
    const key = `${formId}:${persisted.revision}`;
    readVersions(formId)
      .then((result) => live && setVersions({ formId, key, result }))
      .catch(
        () =>
          live &&
          setVersions({ formId, key, result: { status: 'unavailable' } }),
      );
    return () => {
      live = false;
    };
  }, [readVersions, persisted, form.status, form.revision]);

  const liveVersion =
    form.status === 'published'
      ? form.revision
      : form.status === 'draft' &&
          versions?.formId === form.id &&
          versions.result.status === 'ok'
        ? versions.result.versions.find((v) => v.status === 'published')?.number
        : undefined;

  const selected = selectedId
    ? (form.questions.find((q) => q.id === selectedId) ?? null)
    : null;
  const number = useMemo(() => {
    if (!selected) return 0;
    let n = 0;
    for (const sec of form.sections)
      for (const q of questionsOf(form, sec.id)) {
        if (!isNonAnswerable(q.type)) n++;
        if (q.id === selected.id) return n;
      }
    return n;
  }, [form, selected]);

  const readiness = useMemo(() => publishReadiness(form), [form]);
  const issues = useMemo(() => formIssues(form), [form]);
  const translations = useMemo(() => translationCounts(form), [form]);
  const qCount = form.questions.filter((q) => !isNonAnswerable(q.type)).length;
  const conditionalCount = form.questions.filter((q) => q.when).length;
  const issuesLabel = issues.length
    ? fillN(c.issuesCount, { n: issues.length })
    : c.noIssues;
  const missingTransTotal = translations.ar + translations.en;

  const hasDeliveryRule =
    policies?.status === 'ok' &&
    (policies.rules.policies.some((p) => p.formId === form.id) ||
      Boolean(policies.rules.draftRules?.some((d) => d.formId === form.id)));

  const openBuildTab = (t: PanelTab) => {
    setMode('build');
    setTab(t);
    if (narrow) setSheet(true);
    else setPanelOpen(true);
  };
  const toggleBuildTab = (t: PanelTab) => {
    if (mode !== 'build') {
      openBuildTab(t);
      return;
    }
    if (!narrow && panelOpen && tab === t) {
      setPanelOpen(false);
      if (t === 'question') setSelectedId(null);
      return;
    }
    setTab(t);
    if (narrow) setSheet(true);
    else setPanelOpen(true);
  };
  const inspect = (id: string) => {
    setMode('build');
    setSelectedId(id);
    setTab('question');
    if (narrow) setSheet(true);
    else setPanelOpen(true);
    scrollToQuestion(id);
  };
  const inspectLogic = (id: string) => {
    setSelectedId(id);
    const target = form.questions.find((q) => q.id === id);
    if (target && !target.when && s.editable) {
      const eligible = eligibleConditionSources(form, id);
      // Prefer the closest preceding answerable question so follow-ups default naturally (e.g. Q2 after Q1).
      const source = eligible.at(-1);
      if (source) {
        const starter =
          source.type === 'boolean'
            ? {
                questionId: source.id,
                operator: 'equals' as const,
                value: true,
              }
            : source.choices?.length
              ? {
                  questionId: source.id,
                  operator: 'equals' as const,
                  value: source.choices[0]!,
                }
              : { questionId: source.id, operator: 'isAnswered' as const };
        edit({
          ...form,
          questions: form.questions.map((q) =>
            q.id === id
              ? { ...q, when: { mode: 'all', conditions: [starter] } }
              : q,
          ),
        });
      }
    }
    setMode('logic');
  };
  const edit = (next: typeof form) => {
    setLimitHit(false);
    s.edit(next);
  };

  const saveNow = () => {
    // An empty English title blocks saving: show the field that is missing.
    if (!titleIsValid(form)) setLang('both');
    void s.save();
  };
  /** Back to the library; never drops edits the server didn't take without asking. */
  const leave = async () => {
    if (!s.dirty || !s.editable) return s.close();
    const saved = await s.save();
    if (saved && !s.hasUnsaved(saved)) s.close();
    else setConfirm('discard');
  };
  const duplicate = async () => {
    let id = form.id;
    if (s.editable && s.dirty) {
      const saved = await s.save();
      if (!saved) return;
      id = saved.id;
    }
    if (await s.copy(id)) setAnnouncement(c.doneCopied);
  };
  const retire = async () => {
    if (s.editable && s.dirty && !(await s.save())) return setConfirm(null);
    if (await s.retire()) setAnnouncement(c.doneRetired);
    setConfirm(null);
  };
  const publish = async () => {
    if (await s.publish()) {
      setAnnouncement(c.donePublished);
      await refreshDelivery();
    }
    setConfirm(null);
  };

  // ⌘/Ctrl+Z, ⇧⌘Z, ⌘S — outside text fields, where the browser's own undo applies.
  const { undo, redo, canUndo, canRedo, editable } = s;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      const k = e.key.toLowerCase();
      if (k === 's') {
        e.preventDefault();
        if (editable) saveNow();
        return;
      }
      const t = e.target as HTMLElement | null;
      if (t?.closest('input, textarea, [contenteditable="true"]')) return;
      if (k === 'z' && !e.shiftKey && canUndo) {
        e.preventDefault();
        undo();
      } else if ((k === 'z' && e.shiftKey) || k === 'y') {
        if (!canRedo) return;
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const saveLabel = s.busy
    ? c.saving
    : s.dirty
      ? s.isNew
        ? c.notSavedYet
        : c.unsaved
      : s.savedAt
        ? c.saved
        : '';

  const panelBody: ReactNode =
    tab === 'outline' ? (
      <Outline
        form={form}
        editable={s.editable}
        locale={locale}
        c={c}
        selectedId={selectedId}
        onReveal={(id) => {
          setSelectedId(id);
          setSheet(false);
          scrollToQuestion(id);
        }}
        onChange={edit}
        onAnnounce={setAnnouncement}
        onLimit={() => setLimitHit(true)}
      />
    ) : tab === 'question' ? (
      selected ? (
        <QuestionInspector
          key={selected.id}
          locale={locale}
          form={form}
          question={selected}
          number={number}
          editable={s.editable}
          onChange={edit}
          onRenameId={(_old, nextId, nextForm) => {
            edit(nextForm);
            setSelectedId(nextId);
          }}
          onClose={() => setSelectedId(null)}
          onMoveRuleSource={(sourceId, targetId) => {
            const target = form.questions.find((q) => q.id === targetId);
            if (!target) return;
            const next = dropQuestion(
              form,
              sourceId,
              target.sectionId,
              questionsOf(form, target.sectionId).findIndex(
                (q) => q.id === targetId,
              ),
            );
            if (next === form) return setLimitHit(true);
            edit(next);
            setAnnouncement(moveAnnouncement(next, sourceId, locale, c));
          }}
          bare
          studioLanguage={lang}
        />
      ) : (
        <p className="tfs-panel-empty">{c.pickQuestion}</p>
      )
    ) : tab === 'logic' ? (
      <StudioLogic
        form={form}
        locale={locale}
        issues={issues as Parameters<typeof StudioLogic>[0]['issues']}
        editable={s.editable}
        focusedQuestionId={selectedId}
        onEdit={inspect}
        onChange={edit}
      />
    ) : (
      <StudioLogic
        form={form}
        locale={locale}
        issues={issues as Parameters<typeof StudioLogic>[0]['issues']}
        editable={s.editable}
        focusedQuestionId={selectedId}
        onEdit={inspect}
        onChange={edit}
      />
    );

  const panel = (
    <Tabs.Root
      className="tfs-panel-root"
      dir={dir}
      value={tab}
      onValueChange={(v) => setTab(v as PanelTab)}
    >
      <Tabs.List className="tfs-panel-tabs" aria-label={c.settings}>
        {PANEL_TABS.map((t) => (
          <Tabs.Trigger key={t} value={t}>
            {c.panel[t]}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      <Tabs.Content value={tab} className="tfs-panel-body tfs-reuse">
        {panelBody}
      </Tabs.Content>
    </Tabs.Root>
  );

  return (
    <div className="tfs" dir={dir}>
      <header className="tfs-bar">
        <div className="tfs-bar-start">
          <button
            type="button"
            className="tfs-icon-btn"
            aria-label={c.back}
            disabled={s.busy}
            onClick={() => void leave()}
          >
            <Back size={18} aria-hidden />
          </button>
          <div className="tfs-bar-title">
            <button
              type="button"
              className="tfs-bar-name"
              onClick={() => {
                if (mode !== 'build') setMode('build');
                requestAnimationFrame(() => {
                  const titleEl =
                    document.querySelector<HTMLInputElement>(
                      '.tfs-title-input',
                    );
                  titleEl?.focus();
                  titleEl?.scrollIntoView({
                    block: 'nearest',
                    behavior: reducedMotion ? 'instant' : 'smooth',
                  });
                });
              }}
            >
              <bdi>{localized(form.title, locale) || c.untitled}</bdi>
            </button>
            <span className="tfs-bar-sub">
              <span className="tfs-status" data-status={form.status}>
                {c.status[form.status]}
              </span>
              {liveVersion ? (
                <span className="tfs-bar-ver tabular-nums">v{liveVersion}</span>
              ) : null}
              {s.editable ? (
                <span
                  className="tfs-save"
                  data-dirty={s.dirty || undefined}
                  aria-live="polite"
                >
                  {saveLabel}
                </span>
              ) : null}
            </span>
          </div>
        </div>

        <nav className="tfs-modebar" aria-label={c.modes.build}>
          <div className="tfs-mode-pills" role="tablist">
            {STUDIO_MODES.map((mKey) => {
              const ModeIcon =
                mKey === 'build'
                  ? PenLine
                  : mKey === 'logic'
                    ? GitBranch
                    : mKey === 'delivery'
                      ? Send
                      : mKey === 'preview'
                        ? Eye
                        : History;
              const badge =
                mKey === 'logic' && conditionalCount > 0
                  ? conditionalCount
                  : mKey === 'build' && qCount > 0
                    ? qCount
                    : mKey === 'delivery' && hasDeliveryRule
                      ? '•'
                      : mKey === 'history' &&
                          versions?.formId === form.id &&
                          versions.result.status === 'ok' &&
                          versions.result.versions.length > 0
                        ? versions.result.versions.length
                        : null;
              const active = mode === mKey;
              return (
                <button
                  key={mKey}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className="tfs-mode-tab"
                  onClick={() => {
                    setMode(mKey);
                    setSheet(false);
                  }}
                >
                  {active ? (
                    <motion.span
                      layoutId="tfs-mode-pill"
                      className="tfs-mode-pill-bg"
                      transition={
                        reducedMotion
                          ? { duration: 0 }
                          : {
                              type: 'spring',
                              stiffness: 480,
                              damping: 36,
                              mass: 0.7,
                            }
                      }
                      aria-hidden
                    />
                  ) : null}
                  <ModeIcon size={14} aria-hidden />
                  <span>{c.modes[mKey]}</span>
                  {badge !== null ? (
                    <span className="tfs-mode-badge tabular-nums">{badge}</span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </nav>

        <div className="tfs-bar-end">
          <div className="tfs-bar-tools">
            <div
              role="group"
              aria-label={c.writing}
              className="tfs-seg tfs-seg-sm tfs-lang-seg"
            >
              <Languages size={13} className="tfs-lang-icon" aria-hidden />
              {(['en', 'ar', 'both'] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  aria-pressed={lang === l}
                  onClick={() => setLang(l)}
                >
                  {l === 'en' ? 'EN' : l === 'ar' ? 'AR' : c.both}
                </button>
              ))}
            </div>
            {missingTransTotal > 0 ? (
              <button
                type="button"
                className="tfs-badge tfs-trans-badge"
                data-tone="warn"
                onClick={() => {
                  setLang('both');
                  setMode('build');
                }}
              >
                {fillN(translations.ar > 0 ? c.missingAr : c.missingEn, {
                  n: translations.ar > 0 ? translations.ar : translations.en,
                })}
              </button>
            ) : null}
            {s.editable ? (
              <div className="tfs-tool-cluster">
                <button
                  type="button"
                  className="tfs-icon-btn"
                  aria-label={c.undo}
                  title={c.undo}
                  disabled={!s.canUndo || s.busy}
                  onClick={s.undo}
                >
                  <Undo2 size={16} aria-hidden />
                </button>
                <button
                  type="button"
                  className="tfs-icon-btn"
                  aria-label={c.redo}
                  title={c.redo}
                  disabled={!s.canRedo || s.busy}
                  onClick={s.redo}
                >
                  <Redo2 size={16} aria-hidden />
                </button>
                <Popover open={settingsOpen} onOpenChange={setSettingsOpen}>
                  <PopoverTrigger
                    className="tfs-icon-btn"
                    aria-label={c.settings}
                    title={c.settings}
                  >
                    <Settings2 size={16} aria-hidden />
                  </PopoverTrigger>
                  <PopoverContent
                    aria-label={c.settings}
                    align="end"
                    className="tfs-settings"
                  >
                    {isDefault ? (
                      <>
                        <p>
                          <strong>{c.deadlineLabel}</strong>
                        </p>
                        <p className="tp-muted">{c.fixedDefault}</p>
                      </>
                    ) : (
                      <>
                        <label className="tfs-field">
                          <span>{c.deadlineLabel}</span>
                          <input
                            type="number"
                            min={1}
                            max={14}
                            inputMode="numeric"
                            value={form.deadlineDays}
                            onChange={(e) =>
                              edit({
                                ...form,
                                deadlineDays:
                                  clampDeadlineDays(
                                    Number(e.target.value) || 1,
                                  ) ?? form.deadlineDays,
                              })
                            }
                          />
                        </label>
                        <p className="tp-muted">
                          {fillN(c.deadline, { n: form.deadlineDays })}
                        </p>
                      </>
                    )}
                  </PopoverContent>
                </Popover>
              </div>
            ) : (
              <span className="tfs-readonly">{c.readOnly}</span>
            )}
            <button
              type="button"
              className="tfs-text-btn tfs-issues-btn"
              data-warn={issues.length > 0 || undefined}
              aria-haspopup="dialog"
              aria-label={issuesLabel}
              title={issuesLabel}
              onClick={() => setIssuesOpen(true)}
            >
              {issues.length ? (
                <TriangleAlert size={14} aria-hidden />
              ) : (
                <Check size={14} aria-hidden />
              )}
              <span>{issuesLabel}</span>
            </button>

            {mode === 'build' ? (
              <button
                type="button"
                className="tfs-icon-btn"
                aria-label={c.panel.outline}
                title={c.panel.outline}
                aria-pressed={
                  (!narrow && panelOpen && tab === 'outline') ||
                  (narrow && sheet)
                }
                onClick={() =>
                  narrow ? openBuildTab('outline') : toggleBuildTab('outline')
                }
              >
                <ListTree size={16} aria-hidden />
              </button>
            ) : null}
            <Menu>
              <MenuTrigger className="tfs-icon-btn" aria-label={c.more}>
                <MoreHorizontal size={17} aria-hidden />
              </MenuTrigger>
              <MenuContent align="end">
                {!s.isNew ? (
                  <MenuItem
                    disabled={s.busy}
                    onSelect={() =>
                      isWeekly ? setConfirm('weeklyCopy') : void duplicate()
                    }
                  >
                    <Copy size={15} aria-hidden /> {c.copy}
                  </MenuItem>
                ) : null}
                {form.status === 'published' && !isDefault ? (
                  <MenuItem
                    disabled={s.busy}
                    onSelect={async () => {
                      if (await s.selectDefault(form.id))
                        setAnnouncement(c.doneDefault);
                    }}
                  >
                    <UserPlus size={15} aria-hidden /> {c.makeDefault}
                  </MenuItem>
                ) : null}
                {!s.isNew &&
                form.status !== 'retired' &&
                !isDefault &&
                !isWeekly ? (
                  <MenuItem
                    destructive
                    disabled={s.busy}
                    onSelect={() => setConfirm('retire')}
                  >
                    <Archive size={15} aria-hidden /> {c.retire}
                  </MenuItem>
                ) : null}
              </MenuContent>
            </Menu>
          </div>
          <div className="tfs-bar-cta">
            {s.editable ? (
              <button
                type="button"
                className="tp-sub-btn tfs-save-btn"
                data-variant="secondary"
                disabled={s.busy || !s.dirty}
                onClick={saveNow}
              >
                {c.save}
              </button>
            ) : null}
            {form.status === 'draft' ? (
              <button
                type="button"
                className="tp-sub-btn"
                data-variant="primary"
                disabled={s.busy}
                onClick={() => {
                  if (!titleIsValid(form)) setLang('both');
                  setConfirm('publish');
                }}
              >
                <Sparkles size={14} aria-hidden />
                {c.publish}
              </button>
            ) : form.status === 'published' ? (
              <button
                type="button"
                className="tp-sub-btn"
                data-variant="secondary"
                disabled={s.busy}
                title={c.editHint}
                onClick={() => void s.startEditing()}
              >
                {c.edit}
              </button>
            ) : null}
          </div>
        </div>
      </header>

      {s.issue ? (
        <div className="tfs-issue" role="alert">
          <span>{c.issue[s.issue]}</span>
          {needsReload(s.issue) ? (
            <button
              type="button"
              className="tp-sub-btn"
              data-variant="secondary"
              onClick={() =>
                s.dirty ? setConfirm('reload') : void s.reloadOpen()
              }
            >
              {c.reload}
            </button>
          ) : (
            <button
              type="button"
              className="tfs-icon-btn"
              aria-label={c.close}
              onClick={s.clearIssue}
            >
              <X size={16} aria-hidden />
            </button>
          )}
        </div>
      ) : null}
      {limitHit ? (
        <div className="tfs-issue" role="status">
          <span>{c.limit}</span>
          <button
            type="button"
            className="tfs-icon-btn"
            aria-label={c.close}
            onClick={() => setLimitHit(false)}
          >
            <X size={16} aria-hidden />
          </button>
        </div>
      ) : null}

      {mode === 'preview' ? (
        <main className="tfs-preview-stage tfs-reuse">
          <StudioPreview
            key={form.id}
            form={form}
            locale={locale}
            isDefault={isDefault}
            onEdit={(id) => inspect(id)}
          />
        </main>
      ) : mode === 'logic' ? (
        <main className="tfs-stage-center tfs-reuse">
          <StudioLogic
            form={form}
            locale={locale}
            issues={issues as Parameters<typeof StudioLogic>[0]['issues']}
            editable={s.editable}
            focusedQuestionId={selectedId}
            onEdit={(id) => inspect(id)}
            onChange={edit}
          />
        </main>
      ) : mode === 'delivery' ? (
        <main className="tfs-stage-center tfs-reuse">
          {s.isNew ? (
            <div className="fs-block tfs-save-first">
              <p className="m-0">{c.saveDraftForDelivery}</p>
              <button
                type="button"
                className="fs-button fs-primary"
                disabled={s.busy}
                onClick={() => void s.save()}
              >
                {c.saveNow}
              </button>
            </div>
          ) : configureDelivery && snapshot ? (
            <StudioDelivery
              locale={locale}
              workspaceId={workspaceId}
              forms={persisted ? snapshot.forms : [...snapshot.forms, form]}
              selectedId={form.id}
              defaultId={snapshot.defaultOnboardingFormId ?? null}
              policies={policies}
              weekly={weekly}
              actions={{
                configureDelivery,
                removeDelivery,
                readWeekly,
                configureWeekly,
              }}
              refresh={refreshDelivery}
            />
          ) : (
            <p className="tfs-panel-empty">{c.sendingUnavailable}</p>
          )}
        </main>
      ) : mode === 'history' ? (
        <main className="tfs-stage-center tfs-reuse">
          {s.isNew ? (
            <div className="fs-block tfs-save-first">
              <p className="m-0">{c.saveDraftForHistory}</p>
              <button
                type="button"
                className="fs-button fs-primary"
                disabled={s.busy}
                onClick={() => void s.save()}
              >
                {c.saveNow}
              </button>
            </div>
          ) : (
            <StudioVersions
              form={form}
              locale={locale}
              result={
                versions?.key === versionKey ? versions.result : undefined
              }
              readVersions={readVersions}
              onBuild={() => setMode('build')}
            />
          )}
        </main>
      ) : (
        <div
          className="tfs-body"
          data-panel={!narrow && panelOpen ? 'open' : 'closed'}
        >
          <main
            className="tfs-canvas tfs-reuse"
            onClick={(e) => {
              // Portaled menus bubble through React; only real blank-canvas clicks clear the selection.
              const target = e.target as HTMLElement | null;
              if (
                target &&
                e.currentTarget.contains(target) &&
                !target.closest(
                  '[data-qid], .tfs-empty-canvas, .tfs-insert, button, input, textarea, a',
                )
              ) {
                setSelectedId(null);
                if (tab === 'question') setPanelOpen(false);
              }
            }}
          >
            {form.status === 'published' ? (
              <p className="tfs-hint">{c.editHint}</p>
            ) : null}
            <Canvas
              form={form}
              editable={s.editable}
              locale={locale}
              lang={lang}
              c={c}
              selectedId={selectedId}
              header={{
                isDefault,
                isWeekly,
                liveVersion: liveVersion ?? null,
                missingAr: translations.ar,
                missingEn: translations.en,
                hasDeliveryRule: Boolean(hasDeliveryRule),
                titleInvalid: s.issue === 'title',
                onFixTranslations: () => setLang('both'),
                onOpenSettings: s.editable
                  ? () => setSettingsOpen(true)
                  : undefined,
                onOpenDelivery: s.isNew ? undefined : () => setMode('delivery'),
              }}
              onSelect={(id) => {
                setSelectedId(id);
                if (id && !narrow) {
                  setTab('question');
                  setPanelOpen(true);
                } else if (!id && tab === 'question') {
                  setPanelOpen(false);
                }
              }}
              onInspectLogic={inspectLogic}
              onChange={edit}
              onLimit={() => setLimitHit(true)}
              onAnnounce={setAnnouncement}
            />
          </main>

          <AnimatePresence initial={false}>
            {!narrow && panelOpen ? (
              <motion.aside
                key="inspector-panel"
                className="tfs-panel"
                aria-label={c.panel[tab]}
                initial={
                  reducedMotion
                    ? false
                    : { opacity: 0, x: dir === 'rtl' ? -12 : 12 }
                }
                animate={{ opacity: 1, x: 0 }}
                exit={
                  reducedMotion
                    ? { opacity: 0 }
                    : { opacity: 0, x: dir === 'rtl' ? -10 : 10 }
                }
                transition={{
                  duration: reducedMotion ? 0 : 0.16,
                  ease: [0.22, 1, 0.36, 1],
                }}
              >
                <div className="tfs-panel-head">
                  <span className="tfs-panel-title">
                    {tab === 'question' && selected
                      ? number > 0
                        ? `Q${number}`
                        : c.panel.question
                      : c.panel[tab]}
                  </span>
                  <button
                    type="button"
                    className="tfs-icon-btn"
                    aria-label={c.close}
                    onClick={() => {
                      setPanelOpen(false);
                      if (tab === 'question') setSelectedId(null);
                    }}
                  >
                    <X size={16} aria-hidden />
                  </button>
                </div>
                {panel}
              </motion.aside>
            ) : null}
          </AnimatePresence>
        </div>
      )}
      {narrow ? (
        <ResponsiveDialog
          open={sheet}
          onOpenChange={setSheet}
          title={c.panel[tab]}
          closeLabel={c.close}
          mobileBottom
          className="tfs-sheet"
        >
          {panel}
        </ResponsiveDialog>
      ) : null}

      <span className="tfs-sr" role="status">
        {announcement}
      </span>

      <ResponsiveDialog
        open={issuesOpen}
        onOpenChange={setIssuesOpen}
        title={c.issuesTitle}
        closeLabel={c.close}
        mobileBottom
      >
        <div className="tfs-issues">
          {issues.length ? (
            <ul>
              {issues.map(({ code, questionId }, i) => {
                const question = form.questions.find(
                  (q) => q.id === questionId,
                );
                return (
                  <li key={`${code}:${questionId}:${i}`}>
                    <span>
                      {code === 'condition_cycle' ||
                      code === 'cyclic_applicability'
                        ? c.issueCycle
                        : code === 'condition_order' ||
                            code === 'forward_condition_dependency'
                          ? c.issueOrder
                          : code === 'self_condition' ||
                              code === 'self_referencing_condition'
                            ? c.issueSelf
                            : code === 'condition_missing_source' ||
                                code === 'unknown_question_id'
                              ? c.issueMissingSource
                              : code === 'condition_non_answerable'
                                ? c.issueNonAnswerable
                                : locale === 'ar'
                                  ? c.issueCheck
                                  : code.replaceAll('_', ' ')}
                    </span>
                    {question ? (
                      <button
                        type="button"
                        className="tfs-link"
                        onClick={() => {
                          setIssuesOpen(false);
                          inspect(question.id);
                        }}
                      >
                        {question.label[locale].trim() ||
                          question.label.en.trim() ||
                          c.questionPlaceholder}
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p>{c.noIssues}</p>
          )}
          {translations.ar + translations.en > 0 ? (
            <p>
              {fillN(c.issuesTranslations, {
                ar: translations.ar,
                en: translations.en,
              })}
            </p>
          ) : null}
        </div>
      </ResponsiveDialog>

      {readiness.ready ? (
        <AlertDialog
          open={confirm === 'publish'}
          onOpenChange={(o) => !o && setConfirm(null)}
          title={c.publishTitle}
          description={
            <>
              <span className="tfs-confirm-line">{c.publishBody}</span>
              {isWeekly ||
              (policies?.status === 'ok' &&
                policies.rules.policies.some((p) => p.formId === form.id)) ? (
                <span className="tfs-confirm-line">
                  {c.publishDeliveryHint}
                </span>
              ) : null}
              <span className="tfs-confirm-line">
                {fillN(c.publishSummary, {
                  q: qCount,
                  s: form.sections.length,
                })}
              </span>
            </>
          }
          confirmLabel={c.publish}
          cancelLabel={c.cancel}
          destructive={false}
          busy={s.busy}
          onConfirm={() => void publish()}
        />
      ) : (
        <AlertDialog
          open={confirm === 'publish'}
          onOpenChange={(o) => !o && setConfirm(null)}
          title={c.notReadyTitle}
          description={
            <>
              <span className="tfs-confirm-line">
                {readiness.missingAr === 0 &&
                readiness.missingEn === 0 &&
                readiness.invalid.length > 0
                  ? c.notReadyLogicBody
                  : c.notReadyBody}
              </span>
              <span className="tfs-todo">
                {form.questions.length === 0 ? (
                  <span>{c.notReadyEmpty}</span>
                ) : null}
                {readiness.missingAr ? (
                  <span>{fillN(c.notReadyAr, { n: readiness.missingAr })}</span>
                ) : null}
                {readiness.missingEn ? (
                  <span>{fillN(c.notReadyEn, { n: readiness.missingEn })}</span>
                ) : null}
                {readiness.invalid.length ? (
                  <span>
                    {fillN(c.notReadyInvalid, { n: readiness.invalid.length })}
                  </span>
                ) : null}
              </span>
            </>
          }
          confirmLabel={c.showMe}
          cancelLabel={c.cancel}
          destructive={false}
          onConfirm={() => {
            setConfirm(null);
            if (readiness.missingAr || readiness.missingEn) setLang('both');
            const id = readiness.firstQuestionId;
            if (id) {
              setSelectedId(id);
              setTab('question');
              scrollToQuestion(id);
            }
          }}
        />
      )}
      <AlertDialog
        open={confirm === 'retire'}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={c.retireTitle}
        description={c.retireBody}
        confirmLabel={c.retire}
        cancelLabel={c.cancel}
        busy={s.busy}
        onConfirm={() => void retire()}
      />
      <AlertDialog
        open={confirm === 'weeklyCopy'}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={c.weeklyCopyTitle}
        description={c.weeklyCopyBody}
        confirmLabel={c.duplicate}
        cancelLabel={c.cancel}
        destructive={false}
        onConfirm={() => {
          setConfirm(null);
          void duplicate();
        }}
      />
      <AlertDialog
        open={confirm === 'discard' || confirm === 'reload'}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm === 'reload' ? c.reloadTitle : c.discardTitle}
        description={confirm === 'reload' ? c.reloadBody : c.discardBody}
        confirmLabel={confirm === 'reload' ? c.reload : c.discard}
        cancelLabel={c.cancel}
        onConfirm={() => {
          const reload = confirm === 'reload';
          setConfirm(null);
          if (reload) void s.reloadOpen();
          else s.close();
        }}
      />
    </div>
  );
}
