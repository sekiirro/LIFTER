'use client';

/* Writing a template's name, goal and tags, inside the picture of the template itself. What is private is shown staying behind. */
import { Check, Lock, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { DiscoveryPort } from '../../lib/plan-discovery/contract';
import { TAGS } from '../../lib/plan-discovery/lexicon';
import type { Goal, Match } from '../../lib/plan-discovery/types';
import { GOAL_WORD, TAG_WORD } from '../../lib/plan-discovery/write';
import type { SaveInput } from './actions';
import { discoveryCopy, num, type Locale } from './copy';
import { GoalGlyph } from './art';
import { cap, Face, firstName } from './kit';
import { words } from './words';
import { subjectOf, suggestedName } from './subject';
import { useOpenDocument } from './use-document';
import { calm } from './move';
import { Scene } from './Scene';
import { Window } from './Window';
import { say } from './say';

const GOALS: Goal[] = ['cut', 'maintain', 'bulk', 'recomp'];
export function Editor({
  m,
  from,
  port,
  tags: known,
  locale,
  onSave,
  onClose,
}: {
  m: Match;
  from: DOMRect | null;
  port: DiscoveryPort;
  tags: readonly string[];
  locale: Locale;
  onSave: (input: SaveInput) => void;
  onClose: () => void;
}) {
  const c = discoveryCopy(locale);
  const w = words(locale);
  const t = say(locale);
  const subject = useMemo(() => subjectOf(m), [m]);
  const [goal, setGoal] = useState<Goal | null>(subject.goal);
  const [typed, setTyped] = useState<string | null>(subject.name ?? null);
  const [tags, setTags] = useState<string[]>(subject.tags);
  const [adding, setAdding] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const name = typed ?? suggestedName({ ...subject, goal }, locale);
  const person = m.entry.client?.name;
  const open = useOpenDocument(port, m.entry, m.version.version, locale);
  const notes = person ? (open?.notes ?? 0) : 0;
  const add = () => {
    const tag = adding?.trim();
    if (tag) setTags((old) => [...new Set([...old, tag])]);
    setAdding(null);
  };
  const list = useMemo(
    () => [...new Set([...subject.tags, ...TAGS, ...known])].slice(0, 9),
    [subject.tags, known],
  );
  return (
    <Window
      from={from}
      label={subject.editing ? t.editing : t.saveNew}
      close={t.close}
      onClose={onClose}
      className="d3-editor"
    >
      {(close) => (
        <form
          data-leaving={leaving || undefined}
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim() || leaving) return;
            setLeaving(true);
            setTimeout(
              () => {
                onSave({
                  name: name.trim(),
                  goal,
                  tags,
                  from: m.entry,
                  version: m.version.version,
                });
                close();
              },
              calm() ? 0 : person ? 520 : 240,
            );
          }}
        >
          <div className="d3-stage">
            <Scene
              version={m.version}
              goal={goal}
              tags={tags}
              locale={locale}
            />
            <label>
              <span>{subject.editing ? t.editing : t.saveNew}</span>
              <textarea
                data-first
                rows={1}
                dir="auto"
                value={name}
                maxLength={200}
                aria-label={t.editName}
                onChange={(e) => setTyped(e.target.value.replace(/\n/g, ' '))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    e.currentTarget.form?.requestSubmit();
                  }
                }}
                onFocus={(e) =>
                  subject.editing || typed !== null
                    ? e.target.setSelectionRange(name.length, name.length)
                    : e.target.select()
                }
              />
            </label>
            <p>
              <b>
                <bdi>{num(subject.facts.kcal)}</bdi>
              </b>{' '}
              {c.kcal}
              <span>
                <bdi>{num(subject.facts.protein)}</bdi> {c.g} {c.protein}
              </span>
              <span>{c.meals(subject.meals)}</span>
              {subject.days > 1 && <span>{c.days(subject.days)}</span>}
            </p>
          </div>
          <div className="d3-form">
            <fieldset>
              <legend>{t.goalAsk}</legend>
              <div className="d3-goals" data-row>
                {GOALS.map((g) => (
                  <button
                    key={g}
                    type="button"
                    aria-pressed={goal === g}
                    onClick={() => setGoal(goal === g ? null : g)}
                  >
                    <GoalGlyph goal={g} size={30} />
                    <span>{cap(GOAL_WORD[locale][g])}</span>
                  </button>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend>{t.tagsAsk}</legend>
              <div className="d3-kinds">
                {[...new Set([...list, ...tags])].map((tag) => {
                  const on = tags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        setTags((old) =>
                          on ? old.filter((x) => x !== tag) : [...old, tag],
                        )
                      }
                    >
                      <i aria-hidden>
                        <Check size={13} strokeWidth={2.6} />
                      </i>
                      {TAG_WORD[locale][tag] ?? tag}
                    </button>
                  );
                })}
                {adding === null ? (
                  <button type="button" data-add onClick={() => setAdding('')}>
                    <Plus size={15} aria-hidden />
                    {c.save.addTag}
                  </button>
                ) : (
                  <input
                    autoFocus
                    aria-label={c.save.addTag}
                    value={adding}
                    maxLength={24}
                    onChange={(e) => setAdding(e.target.value)}
                    onBlur={add}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        add();
                      }
                      if (e.key === 'Escape') {
                        e.stopPropagation();
                        setAdding(null);
                      }
                    }}
                  />
                )}
              </div>
            </fieldset>
            {person && (
              <p className="d3-stays">
                <Face name={person} size={26} />
                <b>{t.stays(firstName(person))}</b>
                <span>
                  <Lock size={13} aria-hidden />
                  {w.herName}
                </span>
                {notes > 0 && (
                  <span>
                    <Lock size={13} aria-hidden />
                    {w.notes(notes)}
                  </span>
                )}
                <span>
                  <Lock size={13} aria-hidden />
                  {w.targets}
                </span>
              </p>
            )}
          </div>
          <footer>
            <button type="submit" className="nt-go" disabled={!name.trim()}>
              <span className="d3-done" aria-hidden>
                <Check size={18} />
              </span>
              {subject.editing ? c.save.update : c.save.submit}
            </button>
          </footer>
        </form>
      )}
    </Window>
  );
}
