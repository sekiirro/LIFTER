'use client';

/** A form as a string of small controls: what it asks, in order, at a glance. Follow-ups hang from the question that opens them. */
import { AnimatePresence, motion } from 'motion/react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { kindOf } from '../../lib/forms/engine/kinds';
import { placeForm, type Placed } from '../../lib/forms/engine/tree';
import type {
  StaffFormDraft,
  StaffFormQuestion,
} from '../../lib/forms/staff-contracts';
import { useWords } from './shared/studio';
import { FAMILY, Glyph } from './glyphs';
import { LitText } from './Lit';
import { follow } from './move';

export const wordsOf = (
  q: Pick<StaffFormQuestion, 'label'>,
  lang: 'ar' | 'en',
) => q.label[lang] || q.label.ar || q.label.en || '…';

export const Strand = memo(function Strand({
  form,
  size = 28,
  max = 18,
  fly = true,
  fit = false,
}: {
  form: StaffFormDraft;
  size?: number;
  max?: number;
  fly?: boolean;
  fit?: boolean;
}) {
  const { lang } = useWords();
  const box = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState<{ q: StaffFormQuestion; x: number } | null>(
    null,
  );
  // On one line it shows as much as the line holds and counts the rest. Where it may wrap, it wraps.
  const [room, setRoom] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!fit || !el) return;
    const ro = new ResizeObserver(() =>
      setRoom(getComputedStyle(el).flexWrap === 'wrap' ? null : el.clientWidth),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, [fit]);
  const groups = useMemo(() => {
    let left = max;
    const wide = (r: { item: Placed; ids: string[] }) =>
      (r.item.depth > 0 ? size * 0.72 + 8 : size + 3) +
      (r.ids.length > 2 ? 10 : 0);
    const parts = placeForm(form)
      .map((s) => {
        // Three or more of the same kind in a row say it once: five measurements are "a tape, five times".
        const runs: { item: Placed; ids: string[] }[] = [];
        for (const item of s.items) {
          const last = runs.at(-1);
          if (
            last &&
            item.depth === 0 &&
            last.item.depth === 0 &&
            !item.descendants.length &&
            !last.item.descendants.length &&
            kindOf(item.question).id === kindOf(last.item.question).id
          )
            last.ids.push(item.question.id);
          else runs.push({ item, ids: [item.question.id] });
        }
        const flat = runs.flatMap((r) =>
          r.ids.length > 2
            ? [r]
            : r.ids.map((id) => ({
                item: s.items.find((i) => i.question.id === id)!,
                ids: [id],
              })),
        );
        return { id: s.id, items: flat };
      })
      .filter((s) => s.items.length);
    if (room !== null) {
      const whole = parts.reduce(
        (n, s) => n + s.items.reduce((m, r) => m + wide(r), 0) + 9,
        -9,
      );
      if (whole > room) {
        let used = 44;
        left = 0;
        fill: for (const s of parts) {
          for (const r of s.items) {
            used += wide(r);
            if (used > room) break fill;
            left += 1;
          }
          used += 9;
        }
        left = Math.min(left, max);
      }
    }
    return parts
      .map((s) => {
        const items = s.items.slice(0, Math.max(0, left));
        left -= items.length;
        return { id: s.id, items };
      })
      .filter((s) => s.items.length);
  }, [form, max, room, size]);
  const rest =
    form.questions.length -
    groups.reduce(
      (n, s) => n + s.items.reduce((m, r) => m + r.ids.length, 0),
      0,
    );
  return (
    <div
      className="fr-st"
      // Not measured yet: it may not run over what stands beside it.
      data-raw={(fit && room === null) || undefined}
      ref={box}
      style={{ '--g': `${size}px` } as React.CSSProperties}
      onPointerLeave={() => setOver(null)}
      onPointerOver={(e) => {
        const el = (e.target as HTMLElement).closest<HTMLElement>('[data-q]');
        if (!el || !box.current || e.pointerType === 'touch') return;
        const q = form.questions.find((x) => x.id === el.dataset.q);
        if (!q) return;
        setOver({
          q,
          x:
            el.getBoundingClientRect().left +
            el.offsetWidth / 2 -
            box.current.getBoundingClientRect().left,
        });
      }}
    >
      {groups.map((s, at) => (
        <span key={s.id} className="fr-st-part">
          {s.items.map(({ item: i, ids }) => {
            const kind = kindOf(i.question).id;
            const parent = i.parentId
              ? form.questions.find((x) => x.id === i.parentId)
              : undefined;
            return (
              <i
                key={i.question.id}
                data-q={i.question.id}
                data-g={fly ? `${form.id}:${i.question.id}` : undefined}
                data-gs={
                  fly && ids.length > 1
                    ? ids.map((id) => `${form.id}:${id}`).join(' ')
                    : undefined
                }
                data-sub={i.depth > 0 || undefined}
                data-f={parent ? FAMILY[kindOf(parent).id] : undefined}
              >
                <Glyph
                  kind={kind}
                  size={i.depth > 0 ? Math.round(size * 0.72) : size}
                />
                {ids.length > 1 ? <b dir="ltr">×{ids.length}</b> : null}
              </i>
            );
          })}
          {/* Beside the last one drawn, never alone on a line of its own. */}
          {rest > 0 && at === groups.length - 1 ? (
            <em className="fr-st-rest" data-calm="160" dir="ltr">
              +{rest}
            </em>
          ) : null}
        </span>
      ))}
      <AnimatePresence>
        {over ? (
          <motion.span
            className="fr-st-say"
            initial={{ opacity: 0, x: over.x, y: 5 }}
            animate={{ opacity: 1, x: over.x, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.09 } }}
            transition={{ x: follow, y: follow, opacity: { duration: 0.1 } }}
            aria-hidden
          >
            <bdi>
              <LitText text={wordsOf(over.q, lang)} kind={kindOf(over.q).id} />
            </bdi>
          </motion.span>
        ) : null}
      </AnimatePresence>
    </div>
  );
});
