'use client';

/**
 * Everything a coach can do to the questions of one form, as plain commands. All of it runs on the pure engine.
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { keptFor, readNote, writeNote } from '../../../lib/device/kept';
import { APPROVED_FORM_BOUNDS } from '../../../lib/forms/validation';
import {
  detect,
  readPasted,
  type Detection,
} from '../../../lib/forms/engine/detect';
import {
  KINDS,
  kindOf,
  takenKinds,
  withKind,
  type KindId,
} from '../../../lib/forms/engine/kinds';
import { fromReady, type ReadyQuestion } from '../../../lib/forms/engine/ready';
import {
  mayBeOptional,
  mayBeRequired,
  readClauses,
  refuseChange,
  type ChangeRefusal,
  type Limit,
  duplicateMany,
  insertQuestions,
  insertSection,
  overLimit,
  moveTo,
  nest,
  nudge,
  placeForm,
  removeMany,
  reorderSections,
  replaceRule,
  ruleFor,
  settleFollowUps,
  unnest,
  withFollowUps,
  type MoveRefusal,
  type MoveResult,
  type Spot,
} from '../../../lib/forms/engine/tree';
import type {
  StaffFormDraft,
  StaffFormQuestion,
} from '../../../lib/forms/staff-contracts';
import type {
  ApplicabilityRule,
  LocalizedFormText,
} from '../../../lib/forms/types';
import { questionsCount } from '../../../lib/forms-studio/dates';
import type { StudioForm } from '../../../lib/forms-studio/model';
import { useStudio } from './studio';

const CLIP = 'questions';
const WHY_NOT: Record<ChangeRefusal, { ar: string; en: string }> = {
  adherence: {
    ar: 'سؤال الالتزام لازم يفضل من 0 لـ 10 عشان يظهر في متابعة العميل. تقدر تغيّر كلامه',
    en: 'The commitment rating stays 0 to 10 so it can show in client progress. You can change its words',
  },
  pictures: {
    ar: 'صور الجسم بتعتمد على إجابة السؤال ده، فاختياراته ثابتة. تقدر تغيّر كلامه',
    en: 'The body pictures depend on this answer, so its options stay. You can change its words',
  },
  source: {
    ar: 'فيه سؤال تاني بياخد اختياراته من ده، فطريقة إجابته ثابتة. تقدر تغيّر كلامه',
    en: 'Another question takes its options from this one, so its answer stays. You can change its words',
  },
};
const TOO_MUCH: Record<Limit, { ar: string; en: string }> = {
  words: {
    ar: 'الكلام ده أطول من اللازم. قصّره شوية',
    en: 'That text is too long. Shorten it a little',
  },
  options: {
    ar: `آخر عدد للاختيارات هو ${APPROVED_FORM_BOUNDS.maxChoices}`,
    en: `A question can have up to ${APPROVED_FORM_BOUNDS.maxChoices} options`,
  },
  conditions: {
    ar: 'الشروط بقت أكتر من اللازم. شيل شرط الأول',
    en: 'That is too many conditions. Remove one first',
  },
  size: {
    ar: 'الاستمارة وصلت لأقصى حجم. قسّمها على اتنين',
    en: 'This form has reached its full size. Split it in two',
  },
};
export type Hint = { from: string; others: KindId[] };

export function refusalText(
  form: StaffFormDraft,
  r: MoveRefusal,
  ar: boolean,
): string {
  if (r.reason === 'inside-itself')
    return ar
      ? 'مينفعش السؤال يبقى جوه نفسه'
      : 'A question cannot go inside itself';
  if (r.reason === 'section-full')
    return ar
      ? `القسم ده مليان (${APPROVED_FORM_BOUNDS.maxQuestionsPerSection} سؤال)`
      : `This section is full (${APPROVED_FORM_BOUNDS.maxQuestionsPerSection} questions)`;
  const name = (id: string) => {
    const q = form.questions.find((x) => x.id === id);
    return (
      (ar ? q?.label.ar || q?.label.en : q?.label.en || q?.label.ar) || '…'
    );
  };
  return ar
    ? `«${name(r.questionId)}» لازم يفضل بعد «${name(r.sourceId)}»`
    : `“${name(r.questionId)}” has to stay after “${name(r.sourceId)}”`;
}

export function useEditor(form: StudioForm) {
  const { edit, undo, redo, say, lang, ar, person } = useStudio();
  // Copied questions wait in this browser for the person who copied them, in every form and every tab of theirs.
  useEffect(() => keptFor(person), [person]);
  const draft = form.draft;
  const latest = useRef(draft);
  useLayoutEffect(() => {
    latest.current = draft;
  });
  /** The newest form, for commands that run between renders. */
  const now = useCallback(() => latest.current, []);
  const sections = useMemo(() => placeForm(draft), [draft]);
  const placed = useMemo(
    () =>
      new Map(
        sections.flatMap((s) =>
          s.items.map((i) => [i.question.id, i] as const),
        ),
      ),
    [sections],
  );
  const [open, setOpen] = useState<string | null>(null);
  const [picked, setPicked] = useState<readonly string[]>([]);
  const anchor = useRef<string | null>(null);
  /** Guesses the wording did not settle. Shown on the line until the coach looks; never blocks. */
  const [hints, setHints] = useState<ReadonlyMap<string, Hint>>(new Map());
  /** Conditions whose answer no longer exists. They got a stand-in, and the coach is told until they look. */
  const [stands, setStands] = useState<ReadonlyMap<string, string>>(new Map());
  const [pulse, setPulse] = useState<{ id: string; n: number } | null>(null);

  const apply = useCallback(
    (next: StaffFormDraft, merge?: string): boolean => {
      const limit = overLimit(next);
      if (limit && !overLimit(latest.current)) {
        say(TOO_MUCH[limit][lang], { tone: 'bad' });
        return false;
      }
      latest.current = next;
      edit(next, merge ? { merge } : {});
      return true;
    },
    [edit, lang, say],
  );
  const text = useCallback(
    (t: string): LocalizedFormText =>
      ar ? { ar: t, en: '' } : { ar: '', en: t },
    [ar],
  );
  const settle = useCallback(
    (id: string) =>
      setHints((h) => {
        if (!h.has(id)) return h;
        const n = new Map(h);
        n.delete(id);
        return n;
      }),
    [],
  );
  const moved = useCallback(
    (r: MoveResult | null, silent = false): boolean => {
      if (!r) return false;
      if (!r.ok) {
        if (!silent)
          say(refusalText(latest.current, r.refusal, ar), { tone: 'bad' });
        return false;
      }
      return r.form === latest.current || apply(r.form);
    },
    [apply, ar, say],
  );

  const patch = useCallback(
    (q: StaffFormQuestion, merge?: string) => {
      const before = latest.current.questions.find((x) => x.id === q.id);
      const no =
        before &&
        refuseChange(latest.current, before, q, form.role === 'checkin');
      if (no) {
        say(WHY_NOT[no][lang]);
        return;
      }
      const swapped = {
        ...latest.current,
        questions: latest.current.questions.map((x) => (x.id === q.id ? q : x)),
      };
      const settled = settleFollowUps(swapped, q.id, before);
      if (!apply(settled.form, merge)) return;
      if (before && !(before.type === 'slider' && q.type === 'slider')) {
        const valuesOf = (f: StaffFormDraft, id: string) => {
          const t = readClauses(
            f.questions.find((x) => x.id === id)?.when,
          )?.clauses.find((c) => c.sourceId === q.id)?.trigger;
          return t?.type === 'values' ? t.values.map(String) : [];
        };
        const lost = settled.changed.filter((id) => {
          const now = valuesOf(settled.form, id);
          return !valuesOf(swapped, id).some((v) => now.includes(v));
        });
        if (lost.length)
          setStands((m) => {
            const n = new Map(m);
            for (const id of lost)
              n.set(
                id,
                JSON.stringify(
                  settled.form.questions.find((x) => x.id === id)?.when,
                ),
              );
            return n;
          });
      }
      if (settled.changed[0])
        setPulse((p) => ({ id: settled.changed[0]!, n: (p?.n ?? 0) + 1 }));
    },
    [apply, form.role, lang, say],
  );

  const setKind = useCallback(
    (id: string, kind: KindId) => {
      const q = latest.current.questions.find((x) => x.id === id);
      if (!q) return;
      settle(id);
      if (kindOf(q).id === kind) return;
      if (takenKinds(latest.current.questions, id).has(kind)) return;
      patch(withKind(q, kind));
    },
    [patch, settle],
  );

  const full = useCallback(
    () =>
      say(
        ar
          ? `وصلت لأقصى عدد: ${APPROVED_FORM_BOUNDS.maxQuestionsPerSection} سؤال في القسم، ${APPROVED_FORM_BOUNDS.maxQuestionsPerForm} في الاستمارة`
          : `That is the limit: ${APPROVED_FORM_BOUNDS.maxQuestionsPerSection} questions a section, ${APPROVED_FORM_BOUNDS.maxQuestionsPerForm} a form`,
        { tone: 'bad' },
      ),
    [ar, say],
  );

  const addAll = useCallback(
    (list: readonly StaffFormQuestion[], spot: Spot): string[] => {
      const r = insertQuestions(latest.current, list, spot);
      if (!r) {
        full();
        return [];
      }
      return apply(r.form) ? r.ids : [];
    },
    [apply, full],
  );

  /** Written words become a question. `kind` wins over the guess. */
  const write = useCallback(
    (
      raw: string,
      spot: Spot,
      kind?: KindId,
      after?: StaffFormQuestion,
    ): string | null => {
      const d: Detection = detect(
        raw,
        after?.label,
        takenKinds(latest.current.questions),
      );
      const label = text(d.text || raw.trim());
      const base: StaffFormQuestion = {
        id: 'question-1',
        sectionId: spot.sectionId,
        label,
        required: d.required ?? false,
        ...KINDS.short.shape(),
      };
      const q = withKind(
        base,
        kind ?? d.kind,
        kind && kind !== d.kind ? {} : d.patch,
      );
      const [id] = addAll([q], spot);
      if (!id) return null;
      if (!kind && d.confidence !== 'sure')
        setHints((h) => new Map(h).set(id, { from: raw, others: d.others }));
      return id;
    },
    [addAll, text],
  );

  const place = useCallback(
    (ready: ReadyQuestion, spot: Spot): string | null => {
      const q = fromReady(ready, spot.sectionId);
      if (!ready.followUp) return addAll([q], spot)[0] ?? null;
      const next = {
        ...fromReady(
          {
            id: ready.followUp.id,
            kind: ready.followUp.kind,
            label: ready.followUp.label,
          },
          spot.sectionId,
        ),
        when: ruleFor(q, { type: 'values', values: [true] }),
      };
      return addAll([q, next], spot)[0] ?? null;
    },
    [addAll],
  );

  /** Many lines at once: titles open sections, the rest become questions. */
  const paste = useCallback(
    (raw: string, spot: Spot): string[] => {
      let next = latest.current;
      let where = spot;
      const made: string[] = [];
      const unsure = new Map<string, Hint>();
      let refused = false,
        named = false;
      for (const line of readPasted(raw)) {
        if (line.type === 'section') {
          const empty = next.sections.find(
            (s) =>
              s.id === where.sectionId &&
              !next.questions.some((q) => q.sectionId === s.id) &&
              ((!s.title.ar && !s.title.en) ||
                (next.questions.length === 0 &&
                  next.sections.length === 1 &&
                  !named)),
          );
          named = true;
          if (empty) {
            next = {
              ...next,
              sections: next.sections.map((s) =>
                s.id === empty.id ? { ...s, title: text(line.text) } : s,
              ),
            };
            continue;
          }
          const r = insertSection(next, text(line.text), where.sectionId);
          next = r.form;
          where = { sectionId: r.id, beforeId: null, parentId: null };
          continue;
        }
        const d = detect(line.text, undefined, takenKinds(next.questions));
        const base: StaffFormQuestion = {
          id: 'question-1',
          sectionId: where.sectionId,
          label: text(d.text || line.text),
          required: d.required ?? false,
          ...KINDS.short.shape(),
        };
        const r = insertQuestions(
          next,
          [withKind(base, d.kind, d.patch)],
          where,
        );
        if (!r) {
          refused = true;
          break;
        }
        next = r.form;
        made.push(r.ids[0]!);
        if (d.confidence !== 'sure')
          unsure.set(r.ids[0]!, { from: line.text, others: d.others });
      }
      if ((made.length || next !== latest.current) && !apply(next)) return [];
      if (unsure.size) setHints((h) => new Map([...h, ...unsure]));
      if (refused) full();
      else if (made.length > 1)
        say(
          ar
            ? `${questionsCount(made.length, lang)} من اللي لزقته${unsure.size ? `، بص على ${unsure.size} منهم` : ''}`
            : `${questionsCount(made.length, lang)} from your text${unsure.size ? `, ${unsure.size} worth a look` : ''}`,
          { undo },
        );
      return made;
    },
    [apply, ar, full, lang, say, text, undo],
  );

  const remove = useCallback(
    (ids: readonly string[]) => {
      const r = removeMany(latest.current, ids);
      if (r.removed.length === 0) return;
      apply(r.form);
      setPicked([]);
      setOpen((o) => (o && r.removed.includes(o) ? null : o));
      const n = questionsCount(r.removed.length, lang);
      say(
        ar
          ? `اتمسح ${n}${r.loosened.length ? '، وأسئلة كانت معتمدة عليه بقت تظهر دايمًا' : ''}`
          : `Deleted ${n}${r.loosened.length ? '. Questions that depended on it now always show' : ''}`,
        { undo },
      );
    },
    [apply, ar, lang, say, undo],
  );

  /** An empty question nobody wrote in is not worth a message. */
  const discard = useCallback(
    (id: string) => {
      apply(removeMany(latest.current, [id]).form);
    },
    [apply],
  );
  const blank = useCallback(
    (spot: Spot, when?: ApplicabilityRule): string | null =>
      addAll(
        [
          {
            id: 'question-1',
            sectionId: spot.sectionId,
            label: { ar: '', en: '' },
            required: false,
            ...KINDS.short.shape(),
            ...(when ? { when } : {}),
          },
        ],
        spot,
      )[0] ?? null,
    [addAll],
  );

  const duplicate = useCallback(
    (ids: readonly string[]): string[] => {
      const r = duplicateMany(latest.current, ids);
      if (!r) {
        full();
        return [];
      }
      return apply(r.form) ? r.ids : [];
    },
    [apply, full],
  );

  const setRequired = useCallback(
    (ids: readonly string[], on?: boolean) => {
      const chosen = latest.current.questions.filter(
        (q) => ids.includes(q.id) && mayBeRequired(q),
      );
      if (chosen.length === 0) return;
      const to = on ?? !chosen.every((q) => q.required);
      const list = to ? chosen : chosen.filter(mayBeOptional);
      if (list.length < chosen.length)
        say(
          ar
            ? 'صور الجسم بتعتمد على إجابة السؤال ده، فلازم يتجاوب'
            : 'The body pictures depend on this answer, so it has to be answered',
        );
      if (list.length === 0) return;
      apply({
        ...latest.current,
        questions: latest.current.questions.map((q) =>
          list.includes(q) ? { ...q, required: to } : q,
        ),
      });
    },
    [apply, ar, say],
  );

  const move = useCallback(
    (ids: readonly string[], spot: Spot) =>
      moved(moveTo(latest.current, ids, spot)),
    [moved],
  );
  const step = useCallback(
    (ids: readonly string[], dir: -1 | 1) =>
      moved(nudge(latest.current, ids, dir)),
    [moved],
  );
  const inward = useCallback(
    (id: string) => {
      const r = nest(latest.current, id);
      return r ? moved(r) : false;
    },
    [moved],
  );
  const outward = useCallback(
    (id: string) => {
      const r = unnest(latest.current, id);
      return r ? moved(r) : false;
    },
    [moved],
  );
  const setRule = useCallback(
    (id: string, rule: ApplicabilityRule | undefined) => {
      setStands((m) => {
        if (!m.has(id)) return m;
        const n = new Map(m);
        n.delete(id);
        return n;
      });
      return moved(replaceRule(latest.current, id, rule));
    },
    [moved],
  );
  // Undo brings the old condition back, and with it there is nothing left to look at.
  const loose = useMemo(
    () =>
      [...stands]
        .filter(
          ([id, w]) =>
            JSON.stringify(draft.questions.find((x) => x.id === id)?.when) ===
            w,
        )
        .map(([id]) => id),
    [stands, draft.questions],
  );

  const addSection = useCallback(
    (title: string, afterId?: string) => {
      const r = insertSection(latest.current, text(title), afterId);
      apply(r.form);
      return r.id;
    },
    [apply, text],
  );
  const setSection = useCallback(
    (id: string, title: LocalizedFormText) =>
      apply(
        {
          ...latest.current,
          sections: latest.current.sections.map((s) =>
            s.id === id ? { ...s, title } : s,
          ),
        },
        `sec-${id}`,
      ),
    [apply],
  );
  const moveSection = useCallback(
    (id: string, to: number) => moved(reorderSections(latest.current, id, to)),
    [moved],
  );
  const removeSection = useCallback(
    (id: string) => {
      const now = latest.current;
      if (now.sections.length < 2) return;
      const r = removeMany(
        now,
        now.questions.filter((q) => q.sectionId === id).map((q) => q.id),
      );
      apply({
        ...r.form,
        sections: r.form.sections.filter((s) => s.id !== id),
      });
      say(ar ? 'القسم اتمسح بأسئلته' : 'Section deleted with its questions', {
        undo,
      });
    },
    [apply, ar, say, undo],
  );
  const setTitle = useCallback(
    (title: LocalizedFormText) => apply({ ...latest.current, title }, 'title'),
    [apply],
  );

  /** Click, Ctrl/⌘-click, Shift-click. Follow-ups travel with their question, so they light up too. */
  const pick = useCallback(
    (id: string, how: 'only' | 'toggle' | 'range' = 'only') => {
      const order = latest.current.questions.map((q) => q.id);
      setPicked((now) => {
        if (how === 'range' && anchor.current) {
          const a = order.indexOf(anchor.current),
            b = order.indexOf(id);
          return order.slice(Math.min(a, b), Math.max(a, b) + 1);
        }
        anchor.current = id;
        return how === 'toggle'
          ? now.includes(id)
            ? now.filter((x) => x !== id)
            : order.filter((x) => x === id || now.includes(x))
          : [id];
      });
    },
    [],
  );
  const pickedAll = useMemo(
    () => new Set(withFollowUps(draft, picked)),
    [draft, picked],
  );

  const copy = useCallback(
    (ids: readonly string[]) => {
      const all = withFollowUps(latest.current, ids);
      const list = latest.current.questions.filter((q) => all.includes(q.id));
      if (list.length === 0) return;
      writeNote(person, CLIP, JSON.stringify(list));
      void navigator.clipboard
        ?.writeText(
          list.map((q) => q.label[lang] || q.label.ar || q.label.en).join('\n'),
        )
        .catch(() => {});
      say(
        ar
          ? `اتنسخ ${questionsCount(list.length, lang)}. الزقه هنا أو في استمارة تانية`
          : `Copied ${questionsCount(list.length, lang)}. Paste here or in another form`,
      );
    },
    [ar, lang, person, say],
  );
  const pasteCopied = useCallback(
    (spot: Spot): string[] => {
      const raw = readNote(person, CLIP);
      if (!raw) return [];
      try {
        return addAll(JSON.parse(raw) as StaffFormQuestion[], spot);
      } catch {
        return [];
      }
    },
    [addAll, person],
  );

  /** Undo and redo point at what changed, so nothing moves behind the coach's back. */
  const travel = useCallback(
    (dir: 'undo' | 'redo') => {
      const r = dir === 'undo' ? undo() : redo();
      if (!r) return;
      latest.current = r.to;
      const was = new Map(
        r.from.questions.map((q, i) => [q.id, [q, i] as const]),
      );
      const hit =
        r.to.questions.find(
          (q) =>
            !was.has(q.id) ||
            JSON.stringify(was.get(q.id)![0]) !== JSON.stringify(q),
        ) ?? r.to.questions.find((q, i) => was.get(q.id)![1] !== i);
      setPicked([]);
      setOpen((o) => (o && r.to.questions.some((q) => q.id === o) ? o : null));
      if (hit) setPulse((p) => ({ id: hit.id, n: (p?.n ?? 0) + 1 }));
    },
    [redo, undo],
  );

  /** Right after a question and everything that belongs to it. */
  const spotAfter = useCallback((id: string): Spot => {
    const now = placeForm(latest.current);
    for (const s of now) {
      const i = s.items.findIndex((x) => x.question.id === id);
      if (i < 0) continue;
      const me = s.items[i]!;
      return {
        sectionId: s.id,
        beforeId: s.items[i + 1 + me.descendants.length]?.question.id ?? null,
        parentId: me.parentId,
      };
    }
    return {
      sectionId: latest.current.sections.at(-1)!.id,
      beforeId: null,
      parentId: null,
    };
  }, []);

  return {
    form,
    draft,
    sections,
    placed,
    now,
    apply,
    open,
    setOpen,
    picked,
    pickedAll,
    pick,
    setPicked,
    hints,
    settle,
    loose,
    pulse,
    setPulse,
    patch,
    setKind,
    discard,
    blank,
    write,
    place,
    paste,
    remove,
    duplicate,
    setRequired,
    move,
    step,
    inward,
    outward,
    setRule,
    addSection,
    setSection,
    moveSection,
    removeSection,
    setTitle,
    copy,
    pasteCopied,
    undo: () => travel('undo'),
    redo: () => travel('redo'),
    spotAfter,
  };
}
export type Editor = ReturnType<typeof useEditor>;
