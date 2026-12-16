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
  Copy,
  GitBranch,
  MoreHorizontal,
  Plus,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import {
  addQuestion,
  addSection,
  dependentQuestionsFor,
  duplicateQuestion,
  isNonAnswerable,
  moveSection,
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

export function Canvas({
  form,
  editable,
  locale,
  lang,
  c,
  selectedId,
  onSelect,
  onInspect,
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
  /** Highlight a question (typing in it must not open anything over it). */
  onSelect: (id: string | null) => void;
  /** Open the question's details. */
  onInspect: (id: string) => void;
  onChange: (next: StaffFormDraft) => void;
  onLimit: () => void;
  onAnnounce: (message: string) => void;
}) {
  const [removing, setRemoving] = useState<{
    kind: 'question' | 'section';
    id: string;
  } | null>(null);
  let number = 0;
  const numbers = new Map<string, number>();
  for (const s of form.sections)
    for (const q of questionsOf(form, s.id))
      if (!isNonAnswerable(q.type)) numbers.set(q.id, ++number);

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
              {editable ? (
                <li>
                  <InsertBar
                    c={c}
                    locale={locale}
                    label={c.insertHere}
                    onPick={(p) => insert(section.id, p, 0)}
                    quiet={qs.length > 0}
                  />
                </li>
              ) : null}
              {qs.map((q, qi) => (
                <li key={q.id} className="tfs-q-wrap">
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
                    onSelect={() => onSelect(q.id)}
                    onInspect={() => onInspect(q.id)}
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
                </li>
              ))}
            </ol>
          </section>
        );
      })}
      {editable ? (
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
          'data-missing':
            (value[l === 'ar' ? 'en' : 'ar'].trim() && !value[l].trim()) ||
            undefined,
          onChange: (e: { target: { value: string } }) =>
            onChange({ ...value, [l]: e.target.value }),
        } as const;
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
  onSelect,
  onInspect,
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
  onSelect: () => void;
  onInspect: () => void;
  onMove: (offset: -1 | 1) => void;
  onChange: (next: StaffFormDraft) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const Icon = TYPE_ICON[q.type];
  const rule = ruleSentence(form, q, locale, c);
  const answerable = !isNonAnswerable(q.type);
  return (
    <article
      className="tfs-q"
      data-selected={selected || undefined}
      data-type={q.type}
      data-qid={q.id}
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
        <span className="tfs-q-n">{n ?? ''}</span>
      </div>
      <div className="tfs-q-body">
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
        <div className="tfs-q-meta">
          <button
            type="button"
            className="tfs-chip"
            onClick={(e) => {
              e.stopPropagation();
              onInspect();
            }}
          >
            <Icon size={14} aria-hidden />
            {PRESET_LABEL[q.type][locale]}
          </button>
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
          {q.choices?.length ? (
            <span className="tfs-q-choices">
              {q.choices.slice(0, 4).map((ch, i) => (
                <span key={ch} className="tfs-choice">
                  {pick(q.optionLabels?.[i] ?? { en: ch, ar: ch }, locale) ||
                    ch}
                </span>
              ))}
              {q.choices.length > 4 ? (
                <span className="tfs-choice">+{q.choices.length - 4}</span>
              ) : null}
            </span>
          ) : null}
        </div>
        {rule ? (
          <p className="tfs-rule">
            <GitBranch size={14} aria-hidden />
            {rule}
          </p>
        ) : null}
      </div>
      {editable ? (
        <div className="tfs-q-actions" onClick={(e) => e.stopPropagation()}>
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
