'use client';

/*
 * The form as a document (T8). Sections and questions are edited where they read: titles and
 * question text are typed in place; "+" between any two questions opens a searchable list of
 * question types; each card states in plain words when it is shown. Every change goes through the
 * pure builder-model ops — the canvas owns no form rules.
 */
import { Command } from 'cmdk';
import {
  ArrowDown,
  ArrowUp,
  CalendarClock,
  Check,
  ChevronDown,
  Copy,
  GitBranch,
  GripVertical,
  MoreHorizontal,
  Plus,
  Send,
  Sparkles,
  Trash2,
  TriangleAlert,
  UserPlus,
} from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useState } from 'react';
import {
  addQuestion,
  addSection,
  configureAnswerType,
  dependentQuestionsFor,
  dropQuestion,
  duplicateQuestion,
  eligibleConditionSources,
  findInvalidDependencies,
  isNonAnswerable,
  moveSection,
  nextUniqueChoiceValue,
  patchQuestion,
  questionsOf,
  removeQuestion,
  removeSection,
  stepQuestion,
  type QuestionPreset,
} from '../../../lib/forms/builder-model';
import type {
  LocalizedFormsCopy,
  StaffFormDraft,
  StaffFormQuestion,
} from '../../../lib/forms/staff-contracts';
import { flattenApplicability } from '../../../lib/forms/validation';
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '../../ds/Overlays';
import { AlertDialog } from '../../ui/AlertDialog';
import { moveAnnouncement } from './move';
import {
  fillN,
  PRESET_GROUPS,
  PRESET_HINT,
  PRESET_ICON,
  PRESET_LABEL,
  TYPE_ICON,
  type StudioCopy,
} from './studio-copy';

export type WritingLang = 'en' | 'ar' | 'both';
type Locale = 'en' | 'ar';

export type CanvasDocumentHeader = {
  isDefault: boolean;
  isWeekly: boolean;
  liveVersion: number | null;
  missingAr: number;
  missingEn: number;
  hasDeliveryRule: boolean;
  titleInvalid?: boolean;
  onFixTranslations?: () => void;
  onOpenSettings?: () => void;
  onOpenDelivery?: () => void;
};

const QUICK_SWITCH_TYPES = [
  'shortText',
  'longText',
  'singleChoice',
  'multiChoice',
  'number',
  'slider',
  'boolean',
  'date',
  'displayOnly',
] as const;

export function Canvas({
  form,
  editable,
  locale,
  lang,
  c,
  selectedId,
  header,
  onSelect,
  onInspectLogic,
  onChange,
  onLimit,
  onAnnounce,
}: {
  form: StaffFormDraft;
  editable: boolean;
  locale: Locale;
  lang: WritingLang;
  c: StudioCopy;
  selectedId: string | null;
  header?: CanvasDocumentHeader;
  /** Highlight a question (typing in it must not open anything over it). */
  onSelect: (id: string | null) => void;
  /** Jump directly to the question's conditional logic editor. */
  onInspectLogic?: (id: string) => void;
  onChange: (next: StaffFormDraft) => void;
  onLimit: () => void;
  onAnnounce: (message: string) => void;
}) {
  const reducedMotion = useReducedMotion() === true;
  const [removing, setRemoving] = useState<{
    kind: 'question' | 'section';
    id: string;
  } | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  let number = 0;
  const numbers = new Map<string, number>();
  for (const s of form.sections)
    for (const q of questionsOf(form, s.id))
      if (!isNonAnswerable(q.type)) numbers.set(q.id, ++number);
  const totalAnswerable = number;
  const totalMissing = (header?.missingAr ?? 0) + (header?.missingEn ?? 0);

  const insert = (
    sectionId: string,
    preset: QuestionPreset,
    position: number,
  ) => {
    const result = addQuestion(form, sectionId, preset, position);
    if (!result.ok) return onLimit();
    onChange(result.form);
    onSelect(result.questionId);
    const id = result.questionId;
    requestAnimationFrame(() => {
      const card = document.querySelector<HTMLElement>(
        `[data-qid="${CSS.escape(id)}"]`,
      );
      card?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      card
        ?.querySelector<HTMLInputElement>('.tfs-q-label')
        ?.focus({ preventScroll: true });
    });
  };

  const step = (id: string, offset: -1 | 1) => {
    const next = stepQuestion(form, id, offset);
    if (next === form) return onLimit();
    onChange(next);
    onAnnounce(moveAnnouncement(next, id, locale, c));
  };

  const removedIds = new Set(
    !removing
      ? []
      : removing.kind === 'question'
        ? [removing.id]
        : questionsOf(form, removing.id).map((q) => q.id),
  );
  const dependents = removing ? dependentQuestionsFor(form, removedIds) : [];
  const closeRemove = () => {
    const id = removing?.id;
    setRemoving(null);
    // The menu item that opened the dialog is gone; hand focus back to its menu button.
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLElement>(`[data-menu-for="${CSS.escape(id ?? '')}"]`)
        ?.focus(),
    );
  };

  return (
    <div className="tfs-doc">
      <header className="tfs-doc-cover">
        <CopyInput
          value={form.title}
          lang={lang}
          editable={editable}
          className="tfs-title-input"
          placeholder={c.titlePlaceholder}
          label={c.titlePlaceholder}
          invalid={header?.titleInvalid}
          onChange={(title) => onChange({ ...form, title })}
        />
        <div className="tfs-cover-meta">
          <span className="tfs-meta-pill tabular-nums">
            {totalAnswerable === 1 && locale === 'en'
              ? '1 question'
              : fillN(c.questions, { n: totalAnswerable })}
          </span>
          <button
            type="button"
            className="tfs-meta-pill tfs-meta-pill-btn tabular-nums"
            onClick={() => header?.onOpenSettings?.()}
          >
            {header?.isDefault
              ? c.fixedDefault
              : fillN(c.deadline, { n: form.deadlineDays })}
          </button>
          {header?.isDefault ? (
            <span className="tfs-meta-pill" data-tone="accent">
              <UserPlus size={12} aria-hidden />
              {c.onboarding}
            </span>
          ) : null}
          {header?.isWeekly ? (
            <span className="tfs-meta-pill" data-tone="accent">
              <CalendarClock size={12} aria-hidden />
              {c.weekly}
            </span>
          ) : null}
          {form.status === 'draft' && header?.liveVersion ? (
            <span className="tfs-meta-pill" data-tone="warn">
              {fillN(c.draftOverLive, { n: header.liveVersion })}
            </span>
          ) : null}
          {totalMissing > 0 && header?.onFixTranslations ? (
            <button
              type="button"
              className="tfs-meta-pill tfs-meta-pill-btn"
              data-tone="warn"
              onClick={header.onFixTranslations}
            >
              {locale === 'ar'
                ? `${totalMissing} ترجمة ناقصة`
                : `${totalMissing} missing translations`}
            </button>
          ) : totalAnswerable > 0 ? (
            <span className="tfs-meta-pill" data-tone="success">
              <Check size={12} aria-hidden />
              {c.complete}
            </span>
          ) : null}
          {header?.onOpenDelivery ? (
            <button
              type="button"
              className="tfs-meta-pill tfs-meta-pill-btn"
              data-tone={header.hasDeliveryRule ? 'accent' : undefined}
              onClick={header.onOpenDelivery}
            >
              <Send size={12} aria-hidden />
              {c.modes.delivery}
            </button>
          ) : null}
        </div>
        {header?.isDefault ? (
          <p className="tfs-cover-note">{c.noticeDefault}</p>
        ) : header?.isWeekly ? (
          <p className="tfs-cover-note">{c.noticeWeekly}</p>
        ) : form.status === 'retired' ? (
          <p className="tfs-cover-note">{c.noticeRetired}</p>
        ) : null}
      </header>

      {form.sections.map((section, si) => {
        const qs = questionsOf(form, section.id);
        return (
          <section
            key={section.id}
            className="tfs-section"
            aria-label={
              pick(section.title, locale) || fillN(c.sectionN, { n: si + 1 })
            }
          >
            <header className="tfs-section-head">
              <div className="tfs-section-title-group">
                <span className="tfs-section-kicker tabular-nums">
                  {fillN(c.sectionN, { n: si + 1 })}
                </span>
                <CopyInput
                  value={section.title}
                  lang={lang}
                  editable={editable}
                  className="tfs-section-title"
                  placeholder={fillN(c.sectionN, { n: si + 1 })}
                  label={c.sectionPlaceholder}
                  onChange={(title) =>
                    onChange({
                      ...form,
                      sections: form.sections.map((s) =>
                        s.id === section.id ? { ...s, title } : s,
                      ),
                    })
                  }
                />
              </div>
              {editable ? (
                <Menu>
                  <MenuTrigger
                    className="tfs-icon-btn"
                    data-menu-for={section.id}
                    aria-label={`${c.more} — ${pick(section.title, locale)}`}
                  >
                    <MoreHorizontal size={18} aria-hidden />
                  </MenuTrigger>
                  <MenuContent align="end">
                    <MenuItem
                      disabled={si === 0}
                      onSelect={() =>
                        onChange(moveSection(form, section.id, -1))
                      }
                    >
                      <ArrowUp size={15} aria-hidden /> {c.moveUp}
                    </MenuItem>
                    <MenuItem
                      disabled={si === form.sections.length - 1}
                      onSelect={() =>
                        onChange(moveSection(form, section.id, 1))
                      }
                    >
                      <ArrowDown size={15} aria-hidden /> {c.moveDown}
                    </MenuItem>
                    <MenuItem
                      destructive
                      disabled={form.sections.length === 1}
                      onSelect={() =>
                        setRemoving({ kind: 'section', id: section.id })
                      }
                    >
                      <Trash2 size={15} aria-hidden /> {c.deleteSection}
                    </MenuItem>
                  </MenuContent>
                </Menu>
              ) : null}
            </header>

            <ol className="tfs-questions">
              {editable && qs.length > 0 ? (
                <li>
                  <InsertBar
                    c={c}
                    locale={locale}
                    label={c.insertHere}
                    onPick={(p) => insert(section.id, p, 0)}
                    quiet
                  />
                </li>
              ) : null}
              {qs.length === 0 && editable ? (
                <li>
                  <EmptySectionCard
                    c={c}
                    locale={locale}
                    isFirstForm={form.questions.length === 0}
                    onPick={(p) => insert(section.id, p, 0)}
                  />
                </li>
              ) : null}
              {qs.map((q, qi) => (
                <motion.li
                  key={q.id}
                  className="tfs-q-wrap"
                  layout={reducedMotion ? false : 'position'}
                  initial={
                    reducedMotion ? false : { opacity: 0, y: 8, scale: 0.99 }
                  }
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{
                    duration: 0.16,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                >
                  <QuestionCard
                    form={form}
                    q={q}
                    n={numbers.get(q.id) ?? null}
                    first={qi === 0 && si === 0}
                    last={
                      qi === qs.length - 1 && si === form.sections.length - 1
                    }
                    editable={editable}
                    locale={locale}
                    lang={lang}
                    c={c}
                    selected={selectedId === q.id}
                    dragging={draggingId === q.id}
                    dragOver={dragOverId === q.id && draggingId !== q.id}
                    onDragStart={() => setDraggingId(q.id)}
                    onDragOver={() => {
                      if (draggingId && draggingId !== q.id)
                        setDragOverId(q.id);
                    }}
                    onDrop={() => {
                      if (!draggingId || draggingId === q.id || !editable)
                        return;
                      const next = dropQuestion(
                        form,
                        draggingId,
                        section.id,
                        qi,
                      );
                      setDraggingId(null);
                      setDragOverId(null);
                      if (next === form) return onLimit();
                      onChange(next);
                      onAnnounce(moveAnnouncement(next, draggingId, locale, c));
                    }}
                    onDragEnd={() => {
                      setDraggingId(null);
                      setDragOverId(null);
                    }}
                    onSelect={() => onSelect(q.id)}
                    onInspectLogic={() => onInspectLogic?.(q.id)}
                    onMove={(offset) => step(q.id, offset)}
                    onChange={onChange}
                    onDuplicate={() => {
                      const r = duplicateQuestion(form, q.id);
                      if (!r.ok) return onLimit();
                      onChange(r.form);
                      onSelect(r.questionId);
                    }}
                    onDelete={() => setRemoving({ kind: 'question', id: q.id })}
                  />
                  {editable ? (
                    <InsertBar
                      c={c}
                      locale={locale}
                      label={c.insertHere}
                      onPick={(p) => insert(section.id, p, qi + 1)}
                      quiet={qi < qs.length - 1}
                    />
                  ) : null}
                </motion.li>
              ))}
            </ol>
          </section>
        );
      })}
      {editable ? (
        <div className="tfs-doc-footer-actions">
          {form.questions.length > 0 ? (
            <InsertBar
              c={c}
              locale={locale}
              label={c.insert}
              quiet={false}
              onPick={(p) => {
                const targetSection = form.sections[form.sections.length - 1];
                if (!targetSection) return;
                insert(
                  targetSection.id,
                  p,
                  questionsOf(form, targetSection.id).length,
                );
              }}
            />
          ) : null}
          <button
            type="button"
            className="tfs-add-section"
            onClick={() => {
              const r = addSection(form);
              onChange(r.form);
            }}
          >
            <Plus size={16} aria-hidden />
            {c.addSection}
          </button>
        </div>
      ) : null}
      <div onClick={(e) => e.stopPropagation()}>
        <AlertDialog
          open={removing !== null}
          onOpenChange={(open) => !open && closeRemove()}
          title={
            removing?.kind === 'section'
              ? c.deleteSectionTitle
              : c.deleteQuestionTitle
          }
          description={
            <>
              <span className="tfs-confirm-line">
                {removing?.kind === 'section'
                  ? fillN(c.deleteSectionBody, { n: removedIds.size })
                  : c.deleteQuestionBody}
              </span>
              {dependents.length ? (
                <span className="tfs-confirm-line tfs-warn">
                  {fillN(c.deleteDependents, {
                    names: dependents
                      .map((q) => pick(q.label, locale) || q.id)
                      .join(locale === 'ar' ? '، ' : ', '),
                  })}
                </span>
              ) : null}
            </>
          }
          confirmLabel={c.delete}
          cancelLabel={c.cancel}
          onConfirm={() => {
            if (!removing) return;
            if (removing.kind === 'section')
              onChange(removeSection(form, removing.id));
            else {
              onChange(removeQuestion(form, removing.id));
              if (selectedId === removing.id) onSelect(null);
            }
            setRemoving(null);
          }}
        />
      </div>
    </div>
  );
}

const pick = (v: LocalizedFormsCopy, locale: Locale) =>
  (v[locale] || v.en || v.ar || '').trim();

export function CopyInput({
  value,
  lang,
  editable,
  className,
  placeholder,
  label,
  multiline,
  invalid,
  onChange,
}: {
  value: LocalizedFormsCopy;
  lang: WritingLang;
  editable: boolean;
  className: string;
  placeholder: string;
  label: string;
  multiline?: boolean;
  invalid?: boolean;
  onChange: (next: LocalizedFormsCopy) => void;
}) {
  const langs: Locale[] = lang === 'both' ? ['en', 'ar'] : [lang];
  return (
    <div className="tfs-copy" data-both={lang === 'both' || undefined}>
      {langs.map((l) => {
        const missing =
          Boolean(value[l === 'ar' ? 'en' : 'ar'].trim()) && !value[l].trim();
        const props = {
          className,
          dir: l === 'ar' ? 'rtl' : 'ltr',
          lang: l,
          value: value[l],
          placeholder:
            lang === 'both'
              ? `${placeholder} (${l.toUpperCase()})`
              : placeholder,
          'aria-label':
            lang === 'both'
              ? `${label} (${l === 'ar' ? 'العربي' : 'English'})`
              : label,
          readOnly: !editable,
          'aria-invalid': (invalid && l === 'en') || undefined,
          'data-missing': missing || undefined,
          onChange: (e: { target: { value: string } }) =>
            onChange({ ...value, [l]: e.target.value }),
        } as const;
        if (lang === 'both') {
          return (
            <div
              key={l}
              className="tfs-copy-lang"
              data-lang={l}
              data-missing={missing || undefined}
            >
              <span className="tfs-copy-tag" aria-hidden>
                {l === 'ar' ? 'AR' : 'EN'}
              </span>
              {multiline ? (
                <textarea rows={2} {...props} />
              ) : (
                <input {...props} />
              )}
            </div>
          );
        }
        return multiline ? (
          <textarea key={l} rows={2} {...props} />
        ) : (
          <input key={l} {...props} />
        );
      })}
    </div>
  );
}

function ruleSentence(
  form: StaffFormDraft,
  q: StaffFormQuestion,
  locale: Locale,
  c: StudioCopy,
): string | null {
  const conditions = flattenApplicability(q.when);
  if (!conditions.length) return null;
  const first = conditions[0]!;
  const source = form.questions.find((x) => x.id === first.questionId);
  const name = source
    ? pick(source.label, locale) || source.id
    : first.questionId;
  const valueText = (v: unknown) => {
    if (!source) return String(v);
    const i = source.choices?.findIndex((ch) => ch === String(v)) ?? -1;
    const opt = i >= 0 ? source.optionLabels?.[i] : undefined;
    if (opt) return pick(opt, locale) || String(v);
    if (typeof v === 'boolean')
      return v
        ? locale === 'ar'
          ? 'آه'
          : 'Yes'
        : locale === 'ar'
          ? 'لأ'
          : 'No';
    return String(v);
  };
  const op =
    first.operator === 'isAnswered'
      ? c.opAnswered
      : `${first.operator === 'equals' ? c.opEquals : first.operator === 'notEquals' ? c.opNotEquals : c.opContains} ${valueText(first.value)}`;
  const extra = conditions.length - 1;
  return `${c.shownWhen} “${name}” ${op}${extra ? ` ${fillN(c.moreRules, { n: extra })}` : ''}`;
}

const QUICK_PRESETS: readonly QuestionPreset[] = [
  'shortText',
  'singleChoice',
  'multiChoice',
  'number',
  'boolean',
  'date',
];

function EmptySectionCard({
  c,
  locale,
  isFirstForm,
  onPick,
}: {
  c: StudioCopy;
  locale: Locale;
  isFirstForm: boolean;
  onPick: (preset: QuestionPreset) => void;
}) {
  const ar = locale === 'ar';
  return (
    <div className="tfs-empty-canvas">
      <div className="tfs-empty-icon" aria-hidden>
        <Sparkles size={20} />
      </div>
      <div className="tfs-empty-copy">
        <h3>
          {isFirstForm
            ? ar
              ? 'ابدأ ببناء الاستمارة'
              : 'Start building your form'
            : ar
              ? 'هذا القسم فارغ'
              : 'This section is empty'}
        </h3>
        <p>
          {ar
            ? 'اختر نوع سؤال للبدء فوراً، أو تصفح كل الأنواع.'
            : 'Pick a block below to insert your first question, or browse all types.'}
        </p>
      </div>
      <div className="tfs-empty-presets">
        {QUICK_PRESETS.map((p) => {
          const Icon = PRESET_ICON[p];
          return (
            <button
              key={p}
              type="button"
              className="tfs-preset-chip"
              onClick={() => onPick(p)}
            >
              <Icon size={14} aria-hidden />
              <span>{PRESET_LABEL[p][locale]}</span>
            </button>
          );
        })}
      </div>
      <InsertBar
        c={c}
        locale={locale}
        label={c.insert}
        quiet={false}
        onPick={onPick}
      />
    </div>
  );
}

function QuestionCard({
  form,
  q,
  n,
  first,
  last,
  editable,
  locale,
  lang,
  c,
  selected,
  dragging,
  dragOver,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onSelect,
  onInspectLogic,
  onMove,
  onChange,
  onDuplicate,
  onDelete,
}: {
  form: StaffFormDraft;
  q: StaffFormQuestion;
  n: number | null;
  first: boolean;
  last: boolean;
  editable: boolean;
  locale: Locale;
  lang: WritingLang;
  c: StudioCopy;
  selected: boolean;
  dragging: boolean;
  dragOver: boolean;
  onDragStart: () => void;
  onDragOver: () => void;
  onDrop: () => void;
  onDragEnd: () => void;
  onSelect: () => void;
  onInspectLogic: () => void;
  onMove: (offset: -1 | 1) => void;
  onChange: (next: StaffFormDraft) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const Icon = TYPE_ICON[q.type];
  const rule = ruleSentence(form, q, locale, c);
  const depIssues = findInvalidDependencies(form).filter(
    (d) => d.questionId === q.id,
  );
  const primaryDepIssue = depIssues[0];
  const invalidRuleNote = primaryDepIssue
    ? primaryDepIssue.code === 'condition_order'
      ? c.issueOrder
      : primaryDepIssue.code === 'self_condition'
        ? c.issueSelf
        : primaryDepIssue.code === 'condition_cycle'
          ? c.issueCycle
          : primaryDepIssue.code === 'condition_non_answerable'
            ? c.issueNonAnswerable
            : c.issueMissingSource
    : null;
  const answerable = !isNonAnswerable(q.type);
  const canHaveCondition = eligibleConditionSources(form, q.id).length > 0;
  return (
    <article
      className="tfs-q"
      data-selected={selected || undefined}
      data-dragging={dragging || undefined}
      data-drag-over={dragOver || undefined}
      data-type={q.type}
      data-qid={q.id}
      draggable={editable}
      onDragStart={(e) => {
        if (!editable) return;
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', q.id);
        onDragStart();
      }}
      onDragOver={(e) => {
        if (!editable) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        onDragOver();
      }}
      onDrop={(e) => {
        if (!editable) return;
        e.preventDefault();
        onDrop();
      }}
      onDragEnd={onDragEnd}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      aria-label={pick(q.label, locale) || c.questionPlaceholder}
      onKeyDown={(e) => {
        // "/" outside a text field opens "add a question" right after this one.
        const field = (e.target as HTMLElement).closest('input, textarea');
        if (e.key !== '/' || field || !editable) return;
        e.preventDefault();
        e.currentTarget.parentElement
          ?.querySelector<HTMLElement>('.tfs-insert-btn')
          ?.click();
      }}
    >
      <div className="tfs-q-rail" aria-hidden>
        {editable ? (
          <span className="tfs-drag-handle">
            <GripVertical size={14} />
          </span>
        ) : null}
        <span className="tfs-q-n">{n ? `Q${n}` : '¶'}</span>
      </div>
      <div className="tfs-q-body">
        <div className="tfs-q-head">
          {editable ? (
            <Menu>
              <MenuTrigger
                className="tfs-chip tfs-chip-type"
                onClick={(e) => e.stopPropagation()}
              >
                <Icon size={13} aria-hidden />
                <span>{PRESET_LABEL[q.type][locale]}</span>
                <ChevronDown size={12} aria-hidden className="opacity-65" />
              </MenuTrigger>
              <MenuContent align="start">
                {QUICK_SWITCH_TYPES.map((t) => {
                  const TIcon = TYPE_ICON[t];
                  return (
                    <MenuItem
                      key={t}
                      onSelect={() => {
                        onChange(
                          patchQuestion(form, q.id, (x) =>
                            configureAnswerType(x, t),
                          ),
                        );
                      }}
                    >
                      <TIcon size={14} aria-hidden />
                      <span>{PRESET_LABEL[t][locale]}</span>
                    </MenuItem>
                  );
                })}
              </MenuContent>
            </Menu>
          ) : (
            <span className="tfs-chip">
              <Icon size={13} aria-hidden />
              {PRESET_LABEL[q.type][locale]}
            </span>
          )}
          {answerable ? (
            <button
              type="button"
              className="tfs-chip"
              data-on={q.required || undefined}
              aria-pressed={q.required}
              disabled={!editable}
              onClick={(e) => {
                e.stopPropagation();
                onChange(
                  patchQuestion(form, q.id, (x) => ({
                    ...x,
                    required: !x.required,
                  })),
                );
              }}
            >
              {q.required ? c.required : c.optional}
            </button>
          ) : null}
          {canHaveCondition && !rule ? (
            <button
              type="button"
              className="tfs-chip tfs-chip-logic"
              disabled={!editable}
              onClick={(e) => {
                e.stopPropagation();
                onInspectLogic();
              }}
            >
              <GitBranch size={13} aria-hidden />
              {c.addCondition}
            </button>
          ) : null}
        </div>
        <CopyInput
          value={q.label}
          lang={lang}
          editable={editable}
          className="tfs-q-label"
          placeholder={
            q.type === 'displayOnly'
              ? c.textBlockPlaceholder
              : c.questionPlaceholder
          }
          label={c.questionPlaceholder}
          multiline={q.type === 'displayOnly'}
          onChange={(label) =>
            onChange(patchQuestion(form, q.id, (x) => ({ ...x, label })))
          }
        />

        {/* Inline answer preview / live option editor */}
        {(q.type === 'singleChoice' || q.type === 'multiChoice') &&
        q.choices?.length ? (
          selected && editable ? (
            <div
              className="tfs-inline-choices"
              onClick={(e) => e.stopPropagation()}
            >
              {q.choices.map((ch, i) => {
                const opt = q.optionLabels?.[i] ?? { en: ch, ar: '' };
                const editLocale = lang === 'ar' ? 'ar' : 'en';
                return (
                  <div key={ch} className="tfs-inline-choice-row">
                    <span
                      className="tfs-choice-bullet"
                      data-multi={q.type === 'multiChoice' || undefined}
                      aria-hidden
                    />
                    <input
                      type="text"
                      className="tfs-inline-choice-input"
                      dir={editLocale === 'ar' ? 'rtl' : 'ltr'}
                      value={opt[editLocale]}
                      placeholder={`${c.optionPlaceholder} (${editLocale.toUpperCase()})`}
                      aria-label={`${c.optionPlaceholder} ${i + 1}`}
                      onChange={(e) =>
                        onChange(
                          patchQuestion(form, q.id, (x) => {
                            const nextLabels = [...(x.optionLabels ?? [])];
                            while (nextLabels.length <= i)
                              nextLabels.push({ en: '', ar: '' });
                            nextLabels[i] = {
                              ...nextLabels[i]!,
                              [editLocale]: e.target.value,
                            };
                            return { ...x, optionLabels: nextLabels };
                          }),
                        )
                      }
                    />
                    {lang === 'both' ? (
                      <input
                        type="text"
                        className="tfs-inline-choice-input"
                        dir="rtl"
                        value={opt.ar}
                        placeholder={`${c.optionPlaceholder} (AR)`}
                        aria-label={`${c.optionPlaceholder} ${i + 1} (AR)`}
                        onChange={(e) =>
                          onChange(
                            patchQuestion(form, q.id, (x) => {
                              const nextLabels = [...(x.optionLabels ?? [])];
                              while (nextLabels.length <= i)
                                nextLabels.push({ en: '', ar: '' });
                              nextLabels[i] = {
                                ...nextLabels[i]!,
                                ar: e.target.value,
                              };
                              return { ...x, optionLabels: nextLabels };
                            }),
                          )
                        }
                      />
                    ) : null}
                    {q.choices && q.choices.length > 1 ? (
                      <button
                        type="button"
                        className="tfs-inline-choice-del"
                        aria-label={`${c.delete} ${ch}`}
                        onClick={() =>
                          onChange(
                            patchQuestion(form, q.id, (x) => ({
                              ...x,
                              choices: x.choices?.filter((_, idx) => idx !== i),
                              optionLabels: x.optionLabels?.filter(
                                (_, idx) => idx !== i,
                              ),
                            })),
                          )
                        }
                      >
                        ×
                      </button>
                    ) : null}
                  </div>
                );
              })}
              <button
                type="button"
                className="tfs-inline-add-opt"
                onClick={() =>
                  onChange(
                    patchQuestion(form, q.id, (x) => ({
                      ...x,
                      choices: [
                        ...(x.choices ?? []),
                        nextUniqueChoiceValue(x.choices),
                      ],
                      optionLabels: [
                        ...(x.optionLabels ?? []),
                        { en: '', ar: '' },
                      ],
                    })),
                  )
                }
              >
                <Plus size={13} aria-hidden />
                {c.addOption}
              </button>
            </div>
          ) : (
            <div className="tfs-q-choices">
              {q.choices.slice(0, 5).map((ch, i) => (
                <span key={ch} className="tfs-choice">
                  <span
                    className="tfs-choice-bullet"
                    data-multi={q.type === 'multiChoice' || undefined}
                    aria-hidden
                  />
                  {pick(q.optionLabels?.[i] ?? { en: ch, ar: ch }, locale) ||
                    ch}
                </span>
              ))}
              {q.choices.length > 5 ? (
                <span className="tfs-choice">+{q.choices.length - 5}</span>
              ) : null}
            </div>
          )
        ) : q.type === 'shortText' || q.type === 'longText' ? (
          <div
            className="tfs-q-preview-line"
            data-tall={q.type === 'longText' || undefined}
          >
            {q.type === 'shortText' ? c.shortAnswerHint : c.longAnswerHint}
          </div>
        ) : q.type === 'number' || q.type === 'date' ? (
          <div className="tfs-q-preview-line">
            {q.type === 'number' ? c.numberHint : c.dateHint}
          </div>
        ) : q.type === 'boolean' ? (
          <div className="tfs-q-choices">
            <span className="tfs-choice">
              {locale === 'ar' ? 'نعم' : 'Yes'}
            </span>
            <span className="tfs-choice">{locale === 'ar' ? 'لا' : 'No'}</span>
          </div>
        ) : null}

        {rule || invalidRuleNote ? (
          <div className="tfs-rule-bar">
            <button
              type="button"
              className="tfs-rule"
              data-invalid={Boolean(invalidRuleNote) || undefined}
              onClick={(e) => {
                e.stopPropagation();
                onInspectLogic();
              }}
            >
              {invalidRuleNote ? (
                <TriangleAlert size={14} aria-hidden />
              ) : (
                <GitBranch size={14} aria-hidden />
              )}
              <span>
                {invalidRuleNote
                  ? rule
                    ? `${rule} — ${invalidRuleNote}`
                    : invalidRuleNote
                  : rule}
              </span>
            </button>
            {editable && q.when ? (
              <button
                type="button"
                className="tfs-rule-clear"
                aria-label={c.removeCondition}
                title={c.removeCondition}
                onClick={(e) => {
                  e.stopPropagation();
                  onChange(
                    patchQuestion(form, q.id, (x) => ({
                      ...x,
                      when: undefined,
                    })),
                  );
                }}
              >
                ×
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
      {editable ? (
        <div className="tfs-q-actions" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            className="tfs-icon-btn tfs-q-quick"
            aria-label={c.duplicate}
            title={c.duplicate}
            onClick={onDuplicate}
          >
            <Copy size={15} aria-hidden />
          </button>
          <button
            type="button"
            className="tfs-icon-btn tfs-q-quick"
            aria-label={c.delete}
            title={c.delete}
            onClick={onDelete}
          >
            <Trash2 size={15} aria-hidden />
          </button>
          <Menu>
            <MenuTrigger
              className="tfs-icon-btn"
              data-menu-for={q.id}
              aria-label={`${c.more} — ${pick(q.label, locale) || q.id}`}
            >
              <MoreHorizontal size={18} aria-hidden />
            </MenuTrigger>
            <MenuContent align="end">
              <MenuItem disabled={first} onSelect={() => onMove(-1)}>
                <ArrowUp size={15} aria-hidden /> {c.moveUp}
              </MenuItem>
              <MenuItem disabled={last} onSelect={() => onMove(1)}>
                <ArrowDown size={15} aria-hidden /> {c.moveDown}
              </MenuItem>
              <MenuItem onSelect={onDuplicate}>
                <Copy size={15} aria-hidden /> {c.duplicate}
              </MenuItem>
              <MenuItem destructive onSelect={onDelete}>
                <Trash2 size={15} aria-hidden /> {c.delete}
              </MenuItem>
            </MenuContent>
          </Menu>
        </div>
      ) : null}
    </article>
  );
}

function InsertBar({
  c,
  locale,
  label,
  quiet,
  onPick,
}: {
  c: StudioCopy;
  locale: Locale;
  label: string;
  quiet: boolean;
  onPick: (preset: QuestionPreset) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  return (
    <div
      className="tfs-insert"
      data-quiet={quiet || undefined}
      data-open={open || undefined}
    >
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setQuery('');
        }}
      >
        <PopoverTrigger className="tfs-insert-btn" aria-label={label}>
          <Plus size={15} aria-hidden />
          <span className="tfs-insert-text">{c.insert}</span>
        </PopoverTrigger>
        <PopoverContent
          aria-label={c.insert}
          align="start"
          className="tfs-insert-pop"
        >
          <Command shouldFilter={false} loop label={c.insertSearch}>
            <Command.Input
              className="tfs-insert-input"
              value={query}
              onValueChange={setQuery}
              placeholder={c.insertSearch}
              autoFocus
            />
            <Command.List className="tfs-insert-list">
              {PRESET_GROUPS.map((g) => {
                const items = g.presets.filter(
                  (p) =>
                    !needle ||
                    PRESET_LABEL[p].en.toLowerCase().includes(needle) ||
                    PRESET_LABEL[p].ar.includes(query.trim()),
                );
                if (!items.length) return null;
                return (
                  <Command.Group key={g.label.en} heading={g.label[locale]}>
                    {items.map((p) => {
                      const Icon = PRESET_ICON[p];
                      return (
                        <Command.Item
                          key={p}
                          value={p}
                          className="tfs-insert-item"
                          onSelect={() => {
                            setOpen(false);
                            setQuery('');
                            onPick(p);
                          }}
                        >
                          <Icon size={16} aria-hidden />
                          <span className="grid">
                            <span>{PRESET_LABEL[p][locale]}</span>
                            {PRESET_HINT[p] ? (
                              <span className="tfs-insert-hint">
                                {PRESET_HINT[p]![locale]}
                              </span>
                            ) : null}
                          </span>
                        </Command.Item>
                      );
                    })}
                  </Command.Group>
                );
              })}
            </Command.List>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}
