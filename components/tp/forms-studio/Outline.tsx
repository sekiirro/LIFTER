'use client';

/*
 * The form's table of contents: find a question, filter the ones missing text, collapse sections,
 * and reorder across sections by drag, or with Alt+↑/↓ from the keyboard.
 */
import { ChevronDown, GitBranch, GripVertical, Search } from 'lucide-react';
import { useRef, useState, type KeyboardEvent } from 'react';
import {
  dropQuestion,
  questionsOf,
  stepQuestion,
} from '../../../lib/forms/builder-model';
import type {
  StaffFormDraft,
  StaffFormQuestion,
} from '../../../lib/forms/staff-contracts';
import { moveAnnouncement } from './move';
import { fillN, searchKey, TYPE_ICON, type StudioCopy } from './studio-copy';

const missingText = (q: StaffFormQuestion) =>
  [q.label, ...(q.optionLabels ?? [])].some(
    (copy) => !copy.en.trim() || !copy.ar.trim(),
  );

export function Outline({
  form,
  editable,
  locale,
  c,
  selectedId,
  onReveal,
  onChange,
  onAnnounce,
  onLimit,
}: {
  form: StaffFormDraft;
  editable: boolean;
  locale: 'en' | 'ar';
  c: StudioCopy;
  selectedId: string | null;
  onReveal: (id: string) => void;
  onChange: (next: StaffFormDraft) => void;
  onAnnounce: (message: string) => void;
  onLimit: () => void;
}) {
  const [query, setQuery] = useState('');
  const [missingOnly, setMissingOnly] = useState(false);
  const [collapsed, setCollapsed] = useState<readonly string[]>([]);
  const dragging = useRef<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const needle = searchKey(query);

  const commit = (id: string, next: StaffFormDraft) => {
    if (next === form) return;
    onChange(next);
    onAnnounce(moveAnnouncement(next, id, locale, c));
  };

  const drop = (sectionId: string, position: number) => {
    const id = dragging.current;
    dragging.current = null;
    if (!id || !editable) return;
    const next = dropQuestion(form, id, sectionId, position);
    const from = form.questions.find((q) => q.id === id)?.sectionId;
    if (next === form && from !== sectionId) return onLimit();
    commit(id, next);
  };

  const onKey = (e: KeyboardEvent<HTMLButtonElement>, id: string) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const delta = e.key === 'ArrowUp' ? -1 : 1;
    if (e.altKey) {
      if (!editable) return;
      commit(id, stepQuestion(form, id, delta));
      // The row may have moved to another section's list: keep the keyboard on it.
      requestAnimationFrame(() =>
        list.current
          ?.querySelector<HTMLElement>(`[data-outline="${CSS.escape(id)}"]`)
          ?.focus(),
      );
      return;
    }
    const rows = Array.from(
      list.current?.querySelectorAll<HTMLElement>('[data-outline]') ?? [],
    );
    rows[rows.indexOf(e.currentTarget) + delta]?.focus();
  };

  const matches = (q: StaffFormQuestion) =>
    (!missingOnly || missingText(q)) &&
    (!needle ||
      searchKey(q.label.en).includes(needle) ||
      searchKey(q.label.ar).includes(needle));
  const noneShown = !form.questions.some(matches);
  const sections = form.sections.map((section, si) => {
    const all = questionsOf(form, section.id);
    const rows = all
      .map((q, position) => ({ q, position }))
      .filter(({ q }) => matches(q));
    const open = !collapsed.includes(section.id);
    const title =
      section.title[locale].trim() ||
      section.title.en.trim() ||
      section.title.ar.trim() ||
      fillN(c.sectionN, { n: si + 1 });
    return (
      <section
        key={section.id}
        aria-label={title}
        onDragOver={(e) => {
          if (dragging.current) e.preventDefault();
        }}
        onDrop={(e) => {
          e.preventDefault();
          drop(section.id, all.length);
        }}
      >
        <button
          type="button"
          className="tfs-outline-section"
          aria-expanded={open}
          onClick={() =>
            setCollapsed((current) =>
              open
                ? [...current, section.id]
                : current.filter((id) => id !== section.id),
            )
          }
        >
          <ChevronDown size={14} aria-hidden />
          <bdi>{title}</bdi>
          <span className="tfs-seg-n">{all.length}</span>
        </button>
        {open ? (
          <ul>
            {rows.map(({ q, position }) => {
              const Icon = TYPE_ICON[q.type];
              const label =
                q.label[locale].trim() ||
                q.label.en.trim() ||
                q.label.ar.trim() ||
                c.questionPlaceholder;
              return (
                <li
                  key={q.id}
                  draggable={editable}
                  onDragStart={(e) => {
                    dragging.current = q.id;
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', q.id);
                  }}
                  onDragEnd={() => {
                    dragging.current = null;
                  }}
                  onDragOver={(e) => {
                    if (dragging.current) e.preventDefault();
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    drop(section.id, position);
                  }}
                >
                  <button
                    type="button"
                    className="tfs-outline-q"
                    data-outline={q.id}
                    aria-current={selectedId === q.id || undefined}
                    aria-keyshortcuts={
                      editable ? 'Alt+ArrowUp Alt+ArrowDown' : undefined
                    }
                    onClick={() => onReveal(q.id)}
                    onKeyDown={(e) => onKey(e, q.id)}
                  >
                    {editable ? (
                      <GripVertical
                        size={14}
                        aria-hidden
                        className="tfs-grip"
                      />
                    ) : null}
                    <Icon size={14} aria-hidden />
                    <bdi>{label}</bdi>
                    {q.when ? (
                      <GitBranch size={13} aria-label={c.conditional} />
                    ) : null}
                    {missingText(q) ? (
                      <span
                        className="tfs-dot"
                        role="img"
                        aria-label={c.missingText}
                      />
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}
      </section>
    );
  });

  return (
    <div className="tfs-outline">
      <label className="tfs-search">
        <Search size={16} aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={c.outlineSearch}
          aria-label={c.outlineSearch}
        />
      </label>
      <label className="tfs-check">
        <input
          type="checkbox"
          checked={missingOnly}
          onChange={(e) => setMissingOnly(e.target.checked)}
        />
        {c.missingOnly}
      </label>
      <div ref={list} className="tfs-outline-list">
        {sections}
      </div>
      {(needle || missingOnly) && noneShown ? (
        <p className="tfs-panel-empty">{c.noQuestionMatch}</p>
      ) : null}
      {editable ? <p className="tfs-outline-hint">{c.outlineHint}</p> : null}
    </div>
  );
}
