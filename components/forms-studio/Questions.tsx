'use client';

/** What the form asks: a page of sentences on one side, the client's phone on the other, both alive. */
import {
  ArrowDown,
  ArrowUp,
  Copy,
  MoreHorizontal,
  Plus,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { kindOf, takenKinds, type KindId } from '../../lib/forms/engine/kinds';
import {
  moveTo,
  nest,
  placeForm,
  replaceRule,
  ruleFor,
  defaultTrigger,
  type Placed,
  type Spot,
  type Trigger,
} from '../../lib/forms/engine/tree';
import type {
  StaffFormDraft,
  StaffFormQuestion,
} from '../../lib/forms/staff-contracts';
import type { FormAnswer } from '../../lib/forms/types';
import type { Issue } from '../../lib/forms-studio/check';
import { questionsCount } from '../../lib/forms-studio/dates';
import { applicable } from '../../lib/forms-studio/review';
import {
  layerOpen,
  typingIn,
  useKeydown,
  useMedia,
  usePhone,
} from './shared/kit';
import { useStudio } from './shared/studio';
import { refusalText, type Editor } from './shared/useEditor';
import { useLift } from './shared/useLift';
import { Composer } from './Composer';
import { FAMILY, Glyph } from './glyphs';
import { take } from './shared/handoff';
import { EdCtx, Line, type LineApi } from './Line';
import { LivePhone } from './LivePhone';
import { LitText } from './Lit';
import { settle, travel } from './move';
import { whenLine } from './saying';
import { wordsOf } from './Strand';
import { Hand, type Child } from './Tools';
import { Icon, Pop } from './ui';
import { findSpot, pickUp, sameSpot } from './useDrag';

export type QuestionsApi = {
  show: (id: string, code?: Issue['code']) => void;
  write: () => void;
};
const still = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Motion puts the page back where it was after measuring what opens, so the page moves one frame later. */
const revealSoon = (find: () => HTMLElement | null) =>
  requestAnimationFrame(() => requestAnimationFrame(() => reveal(find())));
function reveal(el: HTMLElement | null) {
  if (!el) return;
  // What covers the page: the bar and its tabs above, or on a phone the workspace dock below.
  const phone = window.matchMedia('(max-width: 767px)').matches,
    room = phone ? 76 : 150,
    foot = phone ? 140 : 90;
  const now = el.getBoundingClientRect();
  // A line on its way open is judged by the size it will have, so its tools arrive on screen with it.
  const body = el.querySelector<HTMLElement>('.fr-ln-body');
  const r = {
    top: now.top,
    bottom:
      now.bottom + (body ? body.scrollHeight - body.offsetHeight + 16 : 0),
  };
  const by =
    r.top < room
      ? r.top - room
      : r.bottom > innerHeight - foot
        ? Math.min(r.bottom - innerHeight + foot, r.top - room)
        : 0;
  if (by) window.scrollBy({ top: by, behavior: still() ? 'auto' : 'smooth' });
}
/** Which upright lines pass beside each row, so a branch is drawn whole. */
function railsOf(items: readonly Placed[]): Map<string, string> {
  const out = new Map<string, string>();
  items.forEach((x, i) => {
    let s = '';
    for (let l = 0; l < x.depth; l += 1) {
      let more = false;
      for (let k = i + 1; k < items.length; k += 1) {
        if (items[k]!.depth <= l) break;
        if (items[k]!.depth === l + 1) {
          more = true;
          break;
        }
      }
      s += more ? '1' : '0';
    }
    out.set(x.question.id, s);
  });
  return out;
}

export function Questions({
  ed,
  issues,
  busy,
  api: outer,
  onTry,
  onTranslate,
  titleBox,
}: {
  ed: Editor;
  issues: readonly Issue[];
  busy: boolean;
  api: React.RefObject<QuestionsApi | null>;
  onTry: () => void;
  onTranslate: () => void;
  titleBox: React.RefObject<HTMLTextAreaElement | null>;
}) {
  const { ar, lang, say } = useStudio();
  const phone = usePhone();
  const roomy = useMedia('(min-width: 1180px)');
  const { draft, now, open, setOpen, picked, pickedAll } = ed;
  const sheet = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLElement | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const [spot, setSpot] = useState<Spot | null>(null);
  const [trigger, setTrigger] = useState<Trigger | null>(null);
  const [pickNow, setPickNow] = useState<string | null>(null);
  const [ruleNow, setRuleNow] = useState<string | null>(null);
  const [spoken, setSpoken] = useState('');
  const [answers, setAnswers] = useState<Record<string, FormAnswer>>({});
  const put = useCallback(
    (id: string, v: FormAnswer | undefined) =>
      setAnswers((a) => {
        const next = { ...a };
        if (v === undefined) delete next[id];
        else next[id] = v;
        return next;
      }),
    [],
  );
  const hand = useMemo(() => ({ answers, put }), [answers, put]);
  const [draftQ, setDraftQ] = useState<{ text: string; kind: KindId } | null>(
    null,
  );
  const [look, setLook] = useState<{ id: string; kind: KindId } | null>(null);
  const [at, setAt] = useState<string | null>(null);
  useEffect(() => {
    page.current = document.scrollingElement as HTMLElement;
  }, []);

  // When the writing line is out of sight, a way to it stays in sight.
  const [far, setFar] = useState(false);
  useEffect(() => {
    const el = sheet.current?.querySelector('[data-composer]');
    if (!el) return;
    const watch = new IntersectionObserver(
      ([e]) =>
        setFar(Boolean(e && !e.isIntersecting && e.boundingClientRect.top > 0)),
      { rootMargin: '0px 0px -40px' },
    );
    watch.observe(el);
    return () => watch.disconnect();
  }, [spot, draft.sections.length]);

  const last = draft.sections.at(-1)!;
  const rest: Spot = useMemo(
    () => ({ sectionId: last.id, beforeId: null, parentId: null }),
    [last.id],
  );
  const here =
    spot &&
    draft.sections.some((s) => s.id === spot.sectionId) &&
    (!spot.parentId || ed.placed.has(spot.parentId)) &&
    (!spot.beforeId || ed.placed.has(spot.beforeId))
      ? spot
      : rest;

  const caret = useCallback(
    (id: string, to?: number) =>
      requestAnimationFrame(() => {
        const el = document.getElementById(
          `w-${id}`,
        ) as HTMLTextAreaElement | null;
        if (!el) return;
        el.focus({ preventScroll: true });
        const n = to ?? el.value.length;
        el.setSelectionRange(n, n);
      }),
    [],
  );
  const openOne = useCallback(
    (id: string, to?: number, pick = false) => {
      // Asked twice in a row, it is still a new request.
      setPickNow(null);
      setRuleNow(null);
      if (pick) requestAnimationFrame(() => setPickNow(id));
      setSpot(null);
      setDraftQ(null);
      ed.setPicked([]);
      setOpen(id);
      setAt(id);
      if (!pick) caret(id, to);
      revealSoon(() => document.getElementById(`q-${id}`));
    },
    [caret, ed, setOpen],
  );
  const compose = useCallback(
    (next: Spot | null, t: Trigger | null = null) => {
      setSpot(next);
      setTrigger(t);
      setOpen(null);
      requestAnimationFrame(() => box.current?.focus({ preventScroll: true }));
      revealSoon(() => box.current);
    },
    [setOpen],
  );

  useImperativeHandle(
    outer,
    () => ({
      show: (id, code) => {
        openOne(id);
        // Land on the very thing that is missing, not on the question that has it.
        if (code === 'option-empty' || code === 'options')
          window.setTimeout(() => {
            const all = [
              ...document.querySelectorAll<HTMLInputElement>(
                `#q-${CSS.escape(id)} .fr-tl-opts input`,
              ),
            ];
            (all.find((x) => !x.value.trim()) ?? all.at(-1))?.focus({
              preventScroll: true,
            });
          }, 160);
        if (code === 'order' || code === 'loose')
          revealSoon(() => {
            setRuleNow(id);
            return null;
          });
      },
      write: () => compose(null),
    }),
    [openOne, compose],
  );
  // Words written on the list become the first question here.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const words = take(draft.id);
    if (words === null) return;
    if (/\n/.test(words.trim())) ed.paste(words, rest);
    else ed.write(words, rest);
    requestAnimationFrame(() => compose(null));
  }, [compose, draft.id, ed, rest]);
  const pulse = ed.pulse;
  useEffect(() => {
    if (pulse) revealSoon(() => document.getElementById(`q-${pulse.id}`));
  }, [pulse]);

  /**
   * A question that becomes a follow-up needs a reason to be asked. It starts at "once they answer", which hides it from
   * nobody who got that far, and its condition opens right away so the coach chooses the answer.
   */
  const hang = (next: StaffFormDraft, ids: readonly string[]) => {
    let f = next;
    for (const id of ids) {
      const parent = f.questions.find(
        (q) => q.id === placedIn(f, id)?.parentId,
      );
      if (!parent || parent.type === 'boolean') continue;
      const r = replaceRule(f, id, ruleFor(parent, { type: 'answered' }));
      if (r.ok) f = r.form;
    }
    ed.apply(f);
    if (ids[0]) {
      const id = ids[0];
      openOne(id);
      requestAnimationFrame(() => requestAnimationFrame(() => setRuleNow(id)));
    }
  };
  /** After a step back the keyboard stands at what came back, not at the top of the page. */
  const land = (was: StaffFormDraft) =>
    window.setTimeout(() => {
      if (document.activeElement && document.activeElement !== document.body)
        return;
      const before = new Map(
          was.questions.map((q) => [q.id, JSON.stringify(q)]),
        ),
        after = now().questions;
      const q =
        after.find((x) => before.get(x.id) !== JSON.stringify(x)) ??
        after.find((x) => x.id === at) ??
        after[0];
      const el = q ? document.getElementById(`q-${q.id}`) : null;
      el?.querySelector<HTMLElement>('textarea, .fr-ln-g')?.focus({
        preventScroll: true,
      });
      reveal(el);
    }, 60);
  const inward = (id: string) => {
    const r = nest(now(), id);
    if (!r) return false;
    if (!r.ok) {
      say(refusalText(now(), r.refusal, ar), { tone: 'bad' });
      return false;
    }
    hang(r.form, [id]);
    return true;
  };

  /* ── picking up ── */
  const lift = useLift<Spot>({
    scroller: page,
    begin: (id) => {
      const got = pickUp(ed, id);
      if (got) {
        (document.activeElement as HTMLElement | null)?.blur();
        setOpen(null);
        setSpot(null);
      }
      return got;
    },
    locate: (p, current, ids) => findSpot(ed, sheet, p, current, ids, ar),
    same: sameSpot,
    commit: (ids, to) => {
      const was = ed.placed.get(ids[0]!)?.parentId ?? null;
      const r = moveTo(now(), ids, to);
      if (!r.ok || r.form === now()) return;
      if (to.parentId && to.parentId !== was)
        hang(
          r.form,
          ids.filter((id) => placedIn(r.form, id)?.parentId === to.parentId),
        );
      else ed.apply(r.form);
    },
    overlay: (ids, refusal, to) => (
      <Lifted
        ids={ids}
        form={now().questions}
        refusal={refusal}
        parent={
          to.parentId
            ? now().questions.find((q) => q.id === to.parentId)
            : undefined
        }
      />
    ),
  });
  const { active } = lift;
  const shown = useMemo(() => {
    if (!active || active.refusal) return draft;
    const r = moveTo(draft, active.ids, active.spot);
    return r.ok ? r.form : draft;
  }, [active, draft]);
  const sections = useMemo(
    () => (shown === draft ? ed.sections : placeForm(shown)),
    [shown, draft, ed.sections],
  );
  const lifted = useMemo(() => new Set(active?.ids), [active?.ids]);
  const order = useMemo(
    () =>
      sections
        .map(
          (s) =>
            `${s.id}:${s.items.map((i) => `${i.question.id}.${i.depth}`).join()}`,
        )
        .join('|') + `${here.sectionId}${here.beforeId}${here.parentId}`,
    [sections, here],
  );
  const byId = useMemo(
    () => new Map(shown.questions.map((q) => [q.id, q])),
    [shown],
  );
  const kidsOf = useMemo(() => {
    const m = new Map<string, Child[]>();
    for (const s of sections)
      for (const i of s.items)
        if (i.parentId)
          m.set(i.parentId, [
            ...(m.get(i.parentId) ?? []),
            { q: i.question, trigger: i.trigger },
          ]);
    return m;
  }, [sections]);
  const used = useMemo(
    () => new Set(draft.questions.map((q) => q.id)),
    [draft.questions],
  );
  const taken = useMemo(() => takenKinds(draft.questions), [draft.questions]);
  const issueOf = useMemo(
    () =>
      new Map(
        issues.flatMap((i) =>
          i.questionId ? [[i.questionId, i.code] as const] : [],
        ),
      ),
    [issues],
  );
  // Answering on the phone lights the branch that opened.
  const woken = useMemo(() => {
    if (!Object.keys(answers).length) return new Set<string>();
    try {
      const on = applicable(draft.questions, answers);
      return new Set(
        ed.sections
          .flatMap((s) => s.items)
          .filter(
            (i) =>
              i.parentId &&
              answers[i.parentId] !== undefined &&
              on.has(i.question.id),
          )
          .map((i) => i.question.id),
      );
    } catch {
      return new Set<string>();
    }
  }, [answers, draft.questions, ed.sections]);

  const all = () =>
    ed.sections.flatMap((s) => s.items.map((i) => i.question.id));
  const ask = (id: string, t: Trigger) => {
    const me = ed.placed.get(id)!;
    const items = ed.sections.find(
      (s) => s.id === me.question.sectionId,
    )!.items;
    compose(
      {
        sectionId: me.question.sectionId,
        beforeId:
          items[items.indexOf(me) + 1 + me.descendants.length]?.question.id ??
          null,
        parentId: id,
      },
      t,
    );
  };
  const live = useRef<LineApi | null>(null);
  useLayoutEffect(() => {
    live.current = {
      ed,
      grip: lift.grip,
      open: openOne,
      close: () => setOpen(null),
      ask,
      look: (id) => {
        if (!open && !spot && !draftQ && !lift.lifting) setAt(id);
      },
      preview: (id, kind) => setLook(kind ? { id, kind } : null),
      after: (id) => compose(ed.spotAfter(id)),
      rule: (id) => {
        openOne(id);
        revealSoon(() => {
          setRuleNow(id);
          return null;
        });
      },
      inward: (id) => {
        if (!inward(id))
          say(
            ar
              ? 'محتاج سؤال فوقه يتبعه'
              : 'It needs a question above it to follow',
          );
      },
      shift: (id, dir) => {
        if (!ed.step([id], dir)) return;
        requestAnimationFrame(() => {
          const el = document.querySelector<HTMLElement>(
            `#q-${CSS.escape(id)} .fr-ln-g`,
          );
          el?.focus({ preventScroll: true });
          reveal(el?.closest('.fr-ln') as HTMLElement | null);
          const list = placeForm(now()).flatMap((x) => x.items);
          const i = list.findIndex((x) => x.question.id === id);
          setSpoken(
            ar
              ? `بقى رقم ${i + 1} من ${list.length}`
              : `Now ${i + 1} of ${list.length}`,
          );
        });
      },
      mark: (e, id) => {
        setOpen(null);
        ed.pick(
          id,
          e.shiftKey
            ? 'range'
            : e.ctrlKey ||
                e.metaKey ||
                (picked.length > 0 &&
                  !(picked.length === 1 && picked[0] === id))
              ? 'toggle'
              : picked[0] === id
                ? 'toggle'
                : 'only',
        );
      },
      key: (e, id) => {
        if (e.nativeEvent.isComposing) return;
        const el = e.currentTarget;
        const start = el.selectionStart === 0 && el.selectionEnd === 0,
          end = el.selectionStart === el.value.length;
        const one = el.offsetHeight < 40,
          list = all(),
          i = list.indexOf(id),
          mod = e.ctrlKey || e.metaKey;
        const hit = () => {
          e.preventDefault();
          e.stopPropagation();
        };
        if (e.key === 'Enter' && !mod) {
          hit();
          ed.settle(id);
          compose(ed.spotAfter(id));
        } else if (e.key === 'Tab' && start && !e.shiftKey) {
          hit();
          if (!inward(id))
            say(
              ar
                ? 'محتاج سؤال فوقه يتبعه'
                : 'It needs a question above it to follow',
            );
        } else if (
          e.key === 'Tab' &&
          start &&
          e.shiftKey &&
          ed.placed.get(id)?.parentId
        ) {
          hit();
          ed.outward(id);
          caret(id, 0);
        } else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
          hit();
          ed.step([id], e.key === 'ArrowUp' ? -1 : 1);
          caret(id);
        } else if (e.key === 'ArrowUp' && (one || start)) {
          hit();
          if (list[i - 1]) openOne(list[i - 1]!);
          else titleBox.current?.focus();
        } else if (e.key === 'ArrowDown' && (one || end)) {
          hit();
          if (list[i + 1]) openOne(list[i + 1]!);
          else compose(null);
        } else if (
          e.key === 'Backspace' &&
          !el.value &&
          !ed.placed.get(id)?.question.label[ar ? 'en' : 'ar']
        ) {
          hit();
          ed.remove([id]);
          if (list[i - 1]) openOne(list[i - 1]!);
        } else if (e.key === 'Escape') {
          hit();
          setOpen(null);
          el.blur();
          requestAnimationFrame(() =>
            document
              .querySelector<HTMLElement>(`#q-${CSS.escape(id)} .fr-ln-g`)
              ?.focus({ preventScroll: true }),
          );
        } else if (mod && e.code === 'KeyD') {
          hit();
          const [made] = ed.duplicate([id]);
          if (made) openOne(made);
        }
      },
    };
  });

  useKeydown((e) => {
    if (
      e.defaultPrevented ||
      e.isComposing ||
      busy ||
      lift.lifting ||
      layerOpen()
    )
      return;
    const mod = e.ctrlKey || e.metaKey;
    const hit = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    if (mod && (e.code === 'KeyZ' || e.code === 'KeyY')) {
      hit();
      const was = now();
      if (e.shiftKey || e.code === 'KeyY') ed.redo();
      else ed.undo();
      land(was);
      return;
    }
    if (mod && e.code === 'KeyS') {
      hit();
      say(ar ? 'كل حاجة بتتحفظ لوحدها' : 'Everything saves by itself');
      return;
    }
    if (e.altKey && !mod && e.code === 'KeyL') {
      hit();
      onTranslate();
      return;
    }
    if (e.altKey && !mod && e.code === 'KeyP') {
      hit();
      onTry();
      return;
    }
    if (typingIn(e.target)) return;
    if (mod && e.code === 'KeyA') {
      hit();
      ed.setPicked(draft.questions.map((q) => q.id));
      return;
    }
    if (mod && e.code === 'KeyV') {
      hit();
      const on = picked.at(-1);
      const made = ed.pasteCopied(on ? ed.spotAfter(on) : rest);
      if (made.length) ed.setPicked(made);
      return;
    }
    if (!picked.length) return;
    if (e.key === 'Escape') {
      hit();
      ed.setPicked([]);
    } else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      hit();
      ed.step(picked, e.key === 'ArrowUp' ? -1 : 1);
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      hit();
      ed.remove(picked);
    } else if (mod && e.code === 'KeyC') {
      hit();
      ed.copy(picked);
    } else if (mod && e.code === 'KeyD') {
      hit();
      ed.setPicked(ed.duplicate(picked));
    }
  });
  // A press outside puts the open question away.
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (
        t.closest(
          '.fr-ln[data-open], .fr-ph, [data-fs-layer], .fr-toasts, .fr-ed-bar, .dk-bar, .fr-ln',
        )
      )
        return;
      setOpen(null);
    };
    window.addEventListener('pointerdown', down);
    return () => window.removeEventListener('pointerdown', down);
  }, [open, setOpen]);

  const parentQ = here.parentId ? byId.get(here.parentId) : undefined;
  const when = parentQ ? (trigger ?? defaultTrigger(parentQ)) : null;
  const depth = parentQ ? (ed.placed.get(parentQ.id)?.depth ?? 0) + 1 : 0;
  /** A follow-up started from a chosen answer keeps that answer. */
  const tie = (id: string | null) => {
    if (!id) return;
    setAt(id);
    // The answer it was asked for is settled, so writing goes back to the form itself.
    if (parentQ && trigger) {
      ed.setRule(id, ruleFor(parentQ, trigger));
      setTrigger(null);
      setSpot(ed.spotAfter(parentQ.id));
    }
  };
  const composer = (
    <motion.li
      key="composer"
      layout="position"
      layoutDependency={order}
      transition={travel}
      className="fr-ln fr-ln-new"
      style={{ '--d': depth } as React.CSSProperties}
    >
      {parentQ && when ? (
        <span
          className="fr-ln-rails"
          aria-hidden
          data-f={FAMILY[kindOf(parentQ).id]}
        >
          <i
            className="fr-ln-turn"
            style={{ '--l': depth - 1 } as React.CSSProperties}
          />
        </span>
      ) : null}
      <div className="fr-ln-in">
        {parentQ && when ? (
          <div className="fr-cm-when">
            <span className="fr-ln-if" data-f={FAMILY[kindOf(parentQ).id]}>
              {whenLine(parentQ, when, lang)}
            </span>
            <button
              type="button"
              onClick={() => compose(ed.spotAfter(parentQ.id))}
            >
              {ar ? 'خليه سؤال مستقل' : 'Make it stand alone'}
            </button>
          </div>
        ) : null}
        <Composer
          ref={box}
          first={draft.questions.length === 0}
          after={parentQ}
          used={used}
          taken={taken}
          onDraft={setDraftQ}
          onWrite={(t, kind) => tie(ed.write(t, here, kind, parentQ))}
          onPaste={(t) => {
            ed.paste(t, here);
          }}
          onReady={(r) => tie(ed.place(r, here))}
          onSection={(t) => {
            const only =
              draft.sections.length === 1 && draft.questions.length === 0;
            if (only && t) {
              ed.setSection(last.id, { ...last.title, [lang]: t });
              return;
            }
            const id = ed.addSection(t, here.sectionId);
            setSpot({ sectionId: id, beforeId: null, parentId: null });
            requestAnimationFrame(() => {
              const el = document.getElementById(
                `s-${id}`,
              ) as HTMLInputElement | null;
              if (!t) el?.focus();
              else box.current?.focus();
              reveal(el);
            });
          }}
          onLeave={(dir) => {
            if (dir === 'out') {
              setSpot(null);
              box.current?.blur();
              return;
            }
            const list = all();
            const i = here.beforeId
              ? list.indexOf(here.beforeId) - 1
              : (() => {
                  const items = ed.sections.find(
                    (s) => s.id === here.sectionId,
                  )!.items;
                  return items.length
                    ? list.indexOf(items.at(-1)!.question.id)
                    : -1;
                })();
            if (list[i]) openOne(list[i]!);
            else titleBox.current?.focus();
          }}
        />
      </div>
    </motion.li>
  );

  return (
    <EdCtx.Provider value={ed}>
      <Hand.Provider value={hand}>
        {ed.sections.length > 2 && draft.questions.length > 14 ? (
          <Parts
            sections={sections.map((s) => ({
              id: s.id,
              name: draft.sections.find((x) => x.id === s.id)!.title,
              kinds: s.items.slice(0, 3).map((i) => kindOf(i.question).id),
            }))}
          />
        ) : null}
        <div className="fr-qs">
          <div
            className="fr-qs-sheet fr-card"
            ref={sheet}
            data-surface={draft.id}
            data-lifting={lift.lifting || undefined}
            data-choosing={picked.length > 0 || undefined}
            onPointerDown={(e) => {
              if (
                picked.length &&
                !(e.target as HTMLElement).closest(
                  '.fr-ln, button, input, textarea',
                )
              )
                ed.setPicked([]);
            }}
            onPointerLeave={() => {
              if (!open && !spot) setAt(null);
            }}
          >
            <LayoutGroup id="sheet">
              {sections.map((s, n) => {
                const section = shown.sections.find((x) => x.id === s.id)!;
                const rails = railsOf(s.items);
                const lines: React.ReactNode[] = [];
                for (const item of s.items) {
                  const q = item.question;
                  if (here.sectionId === s.id && here.beforeId === q.id)
                    lines.push(composer);
                  lines.push(
                    <Line
                      key={q.id}
                      item={item}
                      formId={draft.id}
                      parent={
                        item.parentId ? byId.get(item.parentId) : undefined
                      }
                      kids={kidsOf.get(q.id) ?? NONE}
                      rails={rails.get(q.id) ?? ''}
                      open={open === q.id}
                      pickNow={pickNow === q.id}
                      picked={pickedAll.has(q.id)}
                      hint={ed.hints.get(q.id)}
                      issue={issueOf.get(q.id)}
                      ruleNow={ruleNow === q.id}
                      lifted={lifted.has(q.id)}
                      woken={woken.has(q.id)}
                      pulse={pulse?.id === q.id ? pulse.n : 0}
                      order={order}
                      api={live}
                      phone={phone}
                    />,
                  );
                }
                if (here.sectionId === s.id && !here.beforeId)
                  lines.push(composer);
                return (
                  <section key={s.id} className="fr-qs-part">
                    <SectionHead
                      ed={ed}
                      id={s.id}
                      title={section.title}
                      index={n}
                      count={sections.length}
                      questions={s.items.length}
                    />
                    <ul>{lines}</ul>
                  </section>
                );
              })}
            </LayoutGroup>
            <AnimatePresence>
              {far && !open && !spot && !lift.lifting && !picked.length ? (
                <motion.div
                  key="add"
                  className="fr-qs-add"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0, transition: { duration: 0.12 } }}
                  transition={{ duration: 0.2, delay: 0.3 }}
                >
                  <button type="button" onClick={() => compose(null)}>
                    <Plus size={17} strokeWidth={2.4} aria-hidden />
                    {ar ? 'سؤال جديد' : 'New question'}
                  </button>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>
          {roomy ? (
            <LivePhone
              form={draft}
              at={open ?? (here.parentId && spot ? here.parentId : at)}
              look={look}
              draft={draftQ}
              answers={answers}
              onAnswer={put}
              onStep={(id) => openOne(id)}
              onTry={onTry}
            />
          ) : null}
        </div>
        {lift.node}
        <span className="sr-only" role="status" aria-live="polite">
          {spoken}
        </span>
        <AnimatePresence>
          {picked.length ? (
            <motion.div
              className="fr-bk"
              role="toolbar"
              aria-label={ar ? 'المحدد' : 'Selected'}
              initial={{ opacity: 0, y: 26, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{
                opacity: 0,
                y: 14,
                scale: 0.98,
                transition: { duration: 0.12 },
              }}
              transition={settle}
            >
              <span className="fr-bk-glyphs" aria-hidden>
                {draft.questions
                  .filter((q) => pickedAll.has(q.id))
                  .slice(0, 5)
                  .map((q) => (
                    <motion.i
                      key={q.id}
                      layout
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      transition={settle}
                    >
                      <Glyph kind={kindOf(q).id} size={22} />
                    </motion.i>
                  ))}
              </span>
              <b>{questionsCount(pickedAll.size, lang)}</b>
              <button type="button" onClick={() => ed.setRequired(picked)}>
                <Star size={16} aria-hidden />
                {ar ? 'لازم يجاوب' : 'Must answer'}
              </button>
              <button
                type="button"
                onClick={() => ed.setPicked(ed.duplicate(picked))}
              >
                <Copy size={16} aria-hidden />
                {ar ? 'كرّر' : 'Duplicate'}
              </button>
              <button type="button" onClick={() => ed.remove(picked)}>
                <Trash2 size={16} aria-hidden />
                {ar ? 'امسح' : 'Delete'}
              </button>
              <Icon
                label={ar ? 'سيبهم' : 'Clear'}
                keys="esc"
                onClick={() => ed.setPicked([])}
              >
                <X size={17} />
              </Icon>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </Hand.Provider>
    </EdCtx.Provider>
  );
}
const NONE: readonly Child[] = [];
const placedIn = (form: StaffFormDraft, id: string) =>
  placeForm(form)
    .flatMap((s) => s.items)
    .find((i) => i.question.id === id);

/** A long form's chapters. The light follows the reading. */
function Parts({
  sections,
}: {
  sections: { id: string; name: { ar: string; en: string }; kinds: KindId[] }[];
}) {
  const { ar, lang } = useStudio();
  const [on, setOn] = useState(sections[0]!.id);
  const ids = sections.map((s) => s.id).join('|');
  useEffect(() => {
    let raf = 0;
    const look = () => {
      raf = 0;
      let now = ids.split('|')[0]!;
      for (const id of ids.split('|')) {
        const el = document.querySelector(
          `.fr-qs-head[data-section="${CSS.escape(id)}"]`,
        );
        if (el && el.getBoundingClientRect().top < 260) now = id;
      }
      setOn(now);
    };
    const move = () => {
      if (!raf) raf = requestAnimationFrame(look);
    };
    window.addEventListener('scroll', move, { passive: true });
    return () => {
      window.removeEventListener('scroll', move);
      cancelAnimationFrame(raf);
    };
  }, [ids]);
  return (
    <nav
      className="fr-pt"
      data-calm="160"
      aria-label={ar ? 'الأقسام' : 'Sections'}
    >
      {sections.map((s) => (
        <button
          key={s.id}
          type="button"
          aria-current={s.id === on || undefined}
          onClick={() => {
            const el = document.querySelector(
              `.fr-qs-head[data-section="${CSS.escape(s.id)}"]`,
            );
            if (el)
              window.scrollBy({
                top: el.getBoundingClientRect().top - 190,
                behavior: still() ? 'auto' : 'smooth',
              });
          }}
        >
          {s.id === on ? (
            <motion.i
              layoutId="part-on"
              className="fr-pt-on"
              transition={settle}
              aria-hidden
            />
          ) : null}
          <span className="fr-pt-pic" aria-hidden>
            {s.kinds.map((k, i) => (
              <Glyph key={i} kind={k} size={18} />
            ))}
          </span>
          <span>
            {s.name[lang] || s.name.ar || s.name.en || (ar ? 'قسم' : 'Section')}
          </span>
        </button>
      ))}
    </nav>
  );
}

function SectionHead({
  ed,
  id,
  title,
  index,
  count,
  questions,
}: {
  ed: Editor;
  id: string;
  title: { ar: string; en: string };
  index: number;
  count: number;
  questions: number;
}) {
  const { ar, lang } = useStudio();
  const [menu, setMenu] = useState(false);
  const two = lang === 'ar' ? 'en' : 'ar';
  const act = (f: () => void) => () => {
    setMenu(false);
    f();
  };
  return (
    <header className="fr-qs-head" data-calm="240" data-stop data-section={id}>
      <input
        id={`s-${id}`}
        value={title[lang]}
        placeholder={title[two] || (ar ? 'اسم القسم' : 'Section name')}
        aria-label={ar ? 'اسم القسم' : 'Section name'}
        dir={title[lang] ? 'auto' : undefined}
        onChange={(e) =>
          ed.setSection(id, { ...title, [lang]: e.target.value })
        }
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
        }}
      />
      {count > 1 ? (
        <Pop
          open={menu}
          onOpenChange={setMenu}
          align="end"
          width={230}
          title={title[lang] || (ar ? 'القسم' : 'Section')}
          trigger={
            <Icon label={ar ? 'القسم' : 'Section'}>
              <MoreHorizontal size={18} />
            </Icon>
          }
        >
          <div className="fr-menu" role="menu">
            {index > 0 ? (
              <button
                type="button"
                role="menuitem"
                onClick={act(() => ed.moveSection(id, index - 1))}
              >
                <ArrowUp size={17} />
                {ar ? 'طلّعه فوق' : 'Move up'}
              </button>
            ) : null}
            {index < count - 1 ? (
              <button
                type="button"
                role="menuitem"
                onClick={act(() => ed.moveSection(id, index + 1))}
              >
                <ArrowDown size={17} />
                {ar ? 'نزّله تحت' : 'Move down'}
              </button>
            ) : null}
            <button
              type="button"
              role="menuitem"
              data-bad
              onClick={act(() => ed.removeSection(id))}
            >
              <Trash2 size={17} />
              {questions
                ? ar
                  ? 'امسحه بأسئلته'
                  : 'Delete with its questions'
                : ar
                  ? 'امسحه'
                  : 'Delete'}
            </button>
          </div>
        </Pop>
      ) : null}
    </header>
  );
}

function Lifted({
  ids,
  form,
  refusal,
  parent,
}: {
  ids: readonly string[];
  form: readonly StaffFormQuestion[];
  refusal: string | null;
  parent?: StaffFormQuestion;
}) {
  const { ar, lang } = useStudio();
  const list = ids.flatMap((id) => form.find((q) => q.id === id) ?? []);
  const q = list[0]!;
  return (
    <div
      className="fr-studio fr-lf"
      dir={ar ? 'rtl' : 'ltr'}
      data-stack={Math.min(3, list.length)}
      data-bad={refusal ? '' : undefined}
    >
      <div className="fr-lf-in" data-f={FAMILY[kindOf(q).id]}>
        <span className="fr-ln-g">
          <Glyph kind={kindOf(q).id} size={32} />
        </span>
        <p>
          <LitText text={wordsOf(q, lang)} kind={kindOf(q).id} />
        </p>
        {list.length > 1 ? <em>+{list.length - 1}</em> : null}
      </div>
      <AnimatePresence>
        {refusal ? (
          <motion.p
            key="no"
            className="fr-lf-say"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
          >
            {refusal}
          </motion.p>
        ) : parent ? (
          <motion.p
            key={parent.id}
            className="fr-lf-say"
            data-f={FAMILY[kindOf(parent).id]}
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={settle}
          >
            {ar ? 'هيتسأل بسبب' : 'Asked because of'} «{wordsOf(parent, lang)}»
          </motion.p>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
