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
  ListTree,
  MoreHorizontal,
  Redo2,
  Settings2,
  Sparkles,
  TriangleAlert,
  Undo2,
  UserPlus,
  X,
} from 'lucide-react';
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
import { translationCounts } from './form-labels';
import { StudioLogic, StudioVersions } from './StudioMetadata';
import { StudioPreview } from './StudioPreview';
import { AlertDialog } from '../../ui/AlertDialog';
import { ResponsiveDialog } from '../../ui/ResponsiveDialog';
import { Canvas, CopyInput, type WritingLang } from './Canvas';
import { moveAnnouncement } from './move';
import { Outline } from './Outline';
import { Overview } from './Overview';
import { fillN, type StudioCopy } from './studio-copy';
import { needsReload, type StudioSession } from './useStudioSession';

export type PanelTab =
  'outline' | 'question' | 'logic' | 'preview' | 'sending' | 'history';
const PANEL_TABS: readonly PanelTab[] = [
  'outline',
  'question',
  'logic',
  'preview',
  'sending',
  'history',
];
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
  const [lang, setLang] = useState<WritingLang>(locale);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState<PanelTab>('question');
  const [sheet, setSheet] = useState(false);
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
  }, [readVersions, persisted]);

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
  const issuesLabel = issues.length
    ? fillN(c.issuesCount, { n: issues.length })
    : c.noIssues;

  const openTab = (t: PanelTab) => {
    setTab(t);
    setSheet(true);
  };
  const inspect = (id: string) => {
    setSelectedId(id);
    openTab('question');
    scrollToQuestion(id);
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
    if (await s.publish()) setAnnouncement(c.donePublished);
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
        onEdit={inspect}
      />
    ) : tab === 'preview' ? (
      <StudioPreview
        key={form.id}
        form={form}
        locale={locale}
        isDefault={isDefault}
        onEdit={inspect}
      />
    ) : tab === 'sending' ? (
      configureDelivery && snapshot ? (
        <StudioDelivery
          locale={locale}
          workspaceId={workspaceId}
          forms={persisted ? snapshot.forms : [...snapshot.forms, form]}
          selectedId={form.id}
          defaultId={snapshot.defaultOnboardingFormId ?? null}
          policies={policies}
          weekly={weekly}
          actions={{ configureDelivery, readWeekly, configureWeekly }}
          refresh={refreshDelivery}
        />
      ) : (
        <p className="tfs-panel-empty">{c.sendingUnavailable}</p>
      )
    ) : (
      <StudioVersions
        form={form}
        locale={locale}
        result={versions?.key === versionKey ? versions.result : undefined}
        readVersions={readVersions}
        onBuild={() => setTab('question')}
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
          <Tabs.Trigger
            key={t}
            value={t}
            disabled={(t === 'sending' || t === 'history') && s.isNew}
          >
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
          <CopyInput
            value={form.title}
            lang={lang}
            editable={s.editable}
            className="tfs-title-input"
            placeholder={c.titlePlaceholder}
            label={c.titlePlaceholder}
            invalid={s.issue === 'title'}
            onChange={(title) => edit({ ...form, title })}
          />
          <span className="tfs-bar-sub">
            <span className="tfs-status" data-status={form.status}>
              {c.status[form.status]}
            </span>
            {isWeekly ? <span className="tfs-badge">{c.weekly}</span> : null}
            {isDefault ? (
              <span className="tfs-badge">{c.onboarding}</span>
            ) : null}
            {s.editable ? (
              <span className="tfs-save" aria-live="polite">
                {saveLabel}
              </span>
            ) : null}
          </span>
        </div>

        <div className="tfs-bar-tools">
          <div
            role="group"
            aria-label={c.writing}
            className="tfs-seg tfs-seg-sm"
          >
            {(['en', 'ar', 'both'] as const).map((l) => (
              <button
                key={l}
                type="button"
                aria-pressed={lang === l}
                onClick={() => setLang(l)}
              >
                {l === 'en' ? 'EN' : l === 'ar' ? 'ع' : c.both}
              </button>
            ))}
          </div>
          {s.editable ? (
            <>
              <button
                type="button"
                className="tfs-icon-btn"
                aria-label={c.undo}
                disabled={!s.canUndo || s.busy}
                onClick={s.undo}
              >
                <Undo2 size={17} aria-hidden />
              </button>
              <button
                type="button"
                className="tfs-icon-btn"
                aria-label={c.redo}
                disabled={!s.canRedo || s.busy}
                onClick={s.redo}
              >
                <Redo2 size={17} aria-hidden />
              </button>
              <button
                type="button"
                className="tfs-text-btn"
                disabled={s.busy || !s.dirty}
                onClick={saveNow}
              >
                {c.save}
              </button>
              <Popover>
                <PopoverTrigger
                  className="tfs-icon-btn"
                  aria-label={c.settings}
                >
                  <Settings2 size={17} aria-hidden />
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
            </>
          ) : (
            <span className="tfs-readonly">{c.readOnly}</span>
          )}
          <button
            type="button"
            className="tfs-text-btn tfs-issues-btn"
            data-warn={issues.length > 0 || undefined}
            aria-haspopup="dialog"
            aria-label={issuesLabel}
            onClick={() => setIssuesOpen(true)}
          >
            {issues.length ? (
              <TriangleAlert size={15} aria-hidden />
            ) : (
              <Check size={15} aria-hidden />
            )}
            <span>{issuesLabel}</span>
          </button>

          {narrow ? (
            <>
              <button
                type="button"
                className="tfs-icon-btn"
                aria-label={c.panel.outline}
                onClick={() => openTab('outline')}
              >
                <ListTree size={18} aria-hidden />
              </button>
              <button
                type="button"
                className="tfs-icon-btn"
                aria-label={c.panel.preview}
                onClick={() => openTab('preview')}
              >
                <Eye size={18} aria-hidden />
              </button>
            </>
          ) : null}
          <Menu>
            <MenuTrigger className="tfs-icon-btn" aria-label={c.more}>
              <MoreHorizontal size={18} aria-hidden />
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
              <Sparkles size={15} aria-hidden />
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

      <div className="tfs-body">
        <main
          className="tfs-canvas tfs-reuse"
          onClick={(e) => {
            // Portaled menus bubble through React; only real canvas clicks clear the selection.
            if (e.currentTarget.contains(e.target as Node)) setSelectedId(null);
          }}
        >
          <Overview
            form={form}
            c={c}
            liveVersion={liveVersion}
            isDefault={isDefault}
            isWeekly={isWeekly}
            policies={policies}
            onSending={s.isNew ? undefined : () => openTab('sending')}
          />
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
            onSelect={(id) => {
              setSelectedId(id);
              if (id && !narrow)
                setTab((t) => (t === 'outline' ? t : 'question'));
            }}
            onInspect={inspect}
            onChange={edit}
            onLimit={() => setLimitHit(true)}
            onAnnounce={setAnnouncement}
          />
        </main>

        {narrow ? null : (
          <aside className="tfs-panel" aria-label={c.panel[tab]}>
            {panel}
          </aside>
        )}
      </div>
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
                      {code === 'condition_cycle'
                        ? c.issueCycle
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
              <span className="tfs-confirm-line">{c.notReadyBody}</span>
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
