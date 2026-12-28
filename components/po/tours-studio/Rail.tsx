'use client';

/** The tour as a script: every step's words in order, under the page they are on. */
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Ellipsis,
  GripVertical,
  ListOrdered,
  Plus,
  Trash2,
} from 'lucide-react';
import { Reorder, useDragControls, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import type { Tour, TourStep } from '../../../lib/platform-owner/releases';
import { pageFor } from '../../../lib/platform-owner/tour-pages';
import { samePath } from '../../../lib/tours/engine';
import type { StepHealth } from '../../../lib/tours/health';
import type { Look } from './known';
import { Chip } from './Picture';
import { isBlank } from './store';
import { Item, Menu, SETTLE, useWords } from './ui';

export type StepActs = {
  select: (id: string, focus?: boolean) => void;
  add: () => void;
  move: (from: number, to: number) => void;
  askMove: (id: string) => void;
  duplicate: (id: string) => void;
  remove: (id: string) => void;
};

export function Rail({
  tour,
  look,
  health,
  selected,
  acts,
  adding,
}: {
  tour: Tour;
  look: Look;
  health: StepHealth[];
  selected: string | null;
  acts: StepActs;
  adding: boolean;
}) {
  const { c } = useWords();
  const steps = tour.steps;
  const ids = steps.map((s) => s.id);
  const scroller = useRef<HTMLDivElement>(null);
  const [order, setOrder] = useState<string[] | null>(null);
  const shown = order ?? ids;
  const byId = new Map(steps.map((s) => [s.id, s]));

  useEffect(() => {
    const box = scroller.current;
    const row = box
      ?.querySelector<HTMLElement>('[aria-current="step"]')
      ?.closest<HTMLElement>('li');
    if (!box || !row) return;
    const top = row.offsetTop - box.offsetTop;
    if (
      top < box.scrollTop + 30 ||
      top + row.offsetHeight > box.scrollTop + box.clientHeight - 30
    )
      box.scrollTo({
        top: top - box.clientHeight / 2 + row.offsetHeight / 2,
        behavior: 'smooth',
      });
  }, [selected, steps.length]);

  const drop = (id: string) => {
    if (!order) return;
    const from = ids.indexOf(id);
    const to = order.indexOf(id);
    setOrder(null);
    if (from !== to) acts.move(from, to);
  };

  return (
    <div
      className="tg-rail"
      ref={scroller}
      data-dragging={order ? '' : undefined}
    >
      <Reorder.Group
        as="ol"
        axis="y"
        values={shown}
        onReorder={setOrder}
        aria-label={c.script}
        layoutScroll
      >
        {shown.map((id, i) => {
          const step = byId.get(id);
          if (!step) return null;
          const before = i > 0 ? byId.get(shown[i - 1]!) : null;
          const turn = !before || !samePath(before.path, step.path);
          return (
            <Row
              key={id}
              step={step}
              n={i + 1}
              total={steps.length}
              tour={tour}
              look={look}
              health={health.find((h) => h.id === id) ?? null}
              heading={turn}
              selected={selected === id}
              acts={acts}
              onLift={() => setOrder(ids)}
              onDrop={() => drop(id)}
            />
          );
        })}
      </Reorder.Group>
      <button
        type="button"
        className="tg-add"
        aria-pressed={adding}
        onClick={acts.add}
      >
        <span className="tg-add-mark" aria-hidden>
          <Plus size={17} strokeWidth={2.3} />
        </span>
        {steps.length ? c.pointNext : c.point}
      </button>
    </div>
  );
}

function Row({
  step,
  n,
  total,
  tour,
  look,
  health,
  heading,
  selected,
  acts,
  onLift,
  onDrop,
}: {
  step: TourStep;
  n: number;
  total: number;
  tour: Tour;
  look: Look;
  health: StepHealth | null;
  heading: boolean;
  selected: boolean;
  acts: StepActs;
  onLift: () => void;
  onDrop: () => void;
}) {
  const { c, locale } = useWords();
  const controls = useDragControls();
  const reduced = useReducedMotion();
  const page = pageFor(tour.portal, step.path);
  const other = look.locale === 'ar' ? 'en' : 'ar';
  const title = step.title[look.locale].trim();
  const fallback = step.title[other].trim();
  const problem = health?.problem ?? null;
  const gone =
    problem === 'gone_skipped' ||
    problem === 'gone_middle' ||
    problem === 'page_gone';
  const missing = (['en', 'ar'] as const).filter((l) => !step.title[l].trim());
  const label = title || fallback || c.untitled;
  return (
    <Reorder.Item
      value={step.id}
      as="li"
      className="tg-row"
      data-selected={selected || undefined}
      dragListener={false}
      dragControls={controls}
      onDragStart={onLift}
      onDragEnd={onDrop}
      layout="position"
      transition={reduced ? { duration: 0 } : SETTLE}
      whileDrag={{ zIndex: 3, boxShadow: '0 14px 30px -14px rgb(0 0 0 / 0.4)' }}
    >
      {heading ? <h3>{page?.name[locale] ?? c.removedPage}</h3> : null}
      <div className="tg-row-in">
        <button
          type="button"
          className="tg-grip"
          tabIndex={-1}
          aria-hidden
          onPointerDown={(e) => {
            e.preventDefault();
            controls.start(e);
          }}
        >
          <GripVertical size={16} />
        </button>
        <button
          type="button"
          className="tg-row-open"
          aria-current={selected ? 'step' : undefined}
          aria-label={`${c.stepN(n, total)}. ${label}${gone ? `. ${c.lostStep(n)}` : ''}`}
          data-step={step.id}
          onClick={() => acts.select(step.id, true)}
          onKeyDown={(e) => {
            if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
              e.preventDefault();
              e.stopPropagation();
              const to = n - 1 + (e.key === 'ArrowUp' ? -1 : 1);
              if (to >= 0 && to < total) acts.move(n - 1, to);
            } else if (
              e.key === 'Delete' ||
              (e.key === 'Backspace' && (e.metaKey || e.ctrlKey))
            ) {
              e.preventDefault();
              acts.remove(step.id);
            }
          }}
        >
          <Chip
            portal={tour.portal}
            path={step.path}
            anchor={step.anchor}
            look={look}
            gone={gone}
          />
          <span className="tg-row-words">
            <span
              className="tg-row-title"
              data-empty={label === c.untitled || undefined}
            >
              <bdi>{label}</bdi>
            </span>
            {gone ? (
              <span data-tone="warn">{c.lostHere}</span>
            ) : problem === 'unsafe_press' ? (
              <span data-tone="warn">{c.noPress}</span>
            ) : missing.length && !isBlank(step) ? (
              <span data-tone="warn">{c.missingLang[missing[0]!]}</span>
            ) : step.body[look.locale].trim() ? (
              <span className="tg-row-body">
                <bdi>{step.body[look.locale]}</bdi>
              </span>
            ) : null}
          </span>
          <span className="tg-row-n" aria-hidden>
            {n}
          </span>
        </button>
        <Menu
          label={label}
          trigger={
            <button
              type="button"
              className="tg-icon tg-row-more"
              data-small
              aria-label={`${c.more}: ${c.stepN(n, total)}`}
            >
              <Ellipsis size={17} aria-hidden />
            </button>
          }
        >
          <Item
            icon={<ArrowUp size={17} aria-hidden />}
            disabled={n === 1}
            onSelect={() => acts.move(n - 1, n - 2)}
          >
            {c.earlier}
          </Item>
          <Item
            icon={<ArrowDown size={17} aria-hidden />}
            disabled={n === total}
            onSelect={() => acts.move(n - 1, n)}
          >
            {c.later}
          </Item>
          {total > 3 ? (
            <Item
              icon={<ListOrdered size={17} aria-hidden />}
              onSelect={() => acts.askMove(step.id)}
            >
              {c.moveTo}
            </Item>
          ) : null}
          <Item
            icon={<Copy size={17} aria-hidden />}
            onSelect={() => acts.duplicate(step.id)}
          >
            {c.dupStep}
          </Item>
          <Item
            icon={<Trash2 size={17} aria-hidden />}
            bad
            onSelect={() => acts.remove(step.id)}
          >
            {c.delStep}
          </Item>
        </Menu>
      </div>
    </Reorder.Item>
  );
}
