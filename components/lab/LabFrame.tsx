'use client';

/*
 * BUILT primitive (not a PO component): LAB-01 three-panel resizable Lab frame (S92 P06).
 * Reusable by the Workout Lab (P07). Accessible splitter pattern: role="separator",
 * aria-valuenow/min/max in px, arrow / Home / End / Enter keys, pointer drag, double-click collapse.
 * Mobile / narrow container (<900px frame width, AR-2): one panel at a time as a drill-down (steps),
 * never a squeezed 3-column view, and desktop collapse state never hides mobile steps.
 * RTL: panels follow the document direction (logical flex), drag and arrow directions are mirrored.
 */
import { ChevronLeft, ChevronRight, PanelLeftClose } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import './lab-frame.css';

export type LabPanel = {
  id: string;
  label: string;
  node: ReactNode;
  /** px; the last panel is flexible and uses minSize as its guaranteed floor (default 320). */
  defaultSize?: number;
  minSize?: number;
  maxSize?: number;
  collapsible?: boolean;
  /** Header and collapsed-rail icon, and a count beside the title. */
  icon?: ReactNode;
  count?: number;
  /** Share of the frame width used until the person resizes. */
  ratio?: number;
  /** Optional right-aligned header controls (shown above the panel body). */
  actions?: ReactNode;
};

export type LabFrameLabels = {
  group: string;
  back: string;
  resize: (panel: string) => string;
  collapse: (panel: string) => string;
  expand: (panel: string) => string;
  collapsed?: string;
};

const KEY_STEP = 16;
const KEY_STEP_LARGE = 64;
const MIN_FLEX = 320;
const SEP = 12;
const RAIL = 44;
const DRILL_DOWN_MAX = 900;

type Persisted = { sizes: number[]; collapsed: boolean[] };

function parsePersisted(
  raw: string | null,
  sizeCount: number,
  panelCount: number,
): Persisted | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Persisted;
    if (
      Array.isArray(parsed.sizes) &&
      parsed.sizes.length === sizeCount &&
      parsed.sizes.every((n) => Number.isFinite(n))
    )
      return {
        sizes: parsed.sizes,
        collapsed: Array.isArray(parsed.collapsed)
          ? parsed.collapsed.length === panelCount
            ? parsed.collapsed.map(Boolean)
            : parsed.collapsed.length === panelCount - 1
              ? [...parsed.collapsed.map(Boolean), false]
              : Array.from({ length: panelCount }, () => false)
          : Array.from({ length: panelCount }, () => false),
      };
  } catch {
    /* ignore corrupt storage */
  }
  return null;
}

/**
 * Atomically derive valid rendered widths for all resizable panels from the current
 * frame width, each panel's min/max bounds, and collapse states so the flexible far-edge
 * panel is never starved below its minimum width (S06-01).
 */
export function resolvePanelSizes(
  panels: readonly LabPanel[],
  rawSizes: readonly number[],
  collapsed: readonly boolean[],
  frameWidth: number,
): number[] {
  const resizable = Math.max(0, panels.length - 1);
  if (resizable === 0) return [];
  const lastPanel = panels[panels.length - 1];
  const minFlex = collapsed[panels.length - 1]
    ? RAIL
    : (lastPanel?.minSize ?? MIN_FLEX);

  // 1. Clamp each panel to its own declared [minSize, maxSize].
  const next = Array.from({ length: resizable }, (_, i) => {
    const p = panels[i]!;
    const min = p.minSize ?? 200;
    const max = Math.max(min, p.maxSize ?? 560);
    const candidate = Number.isFinite(rawSizes[i])
      ? rawSizes[i]!
      : (p.defaultSize ?? 280);
    return Math.round(Math.min(max, Math.max(min, candidate)));
  });

  // 2. Ensure expanded + rail panels leave at least minFlex for the final flexible panel.
  const budget = Math.max(
    0,
    Math.floor(frameWidth) - minFlex - SEP * resizable,
  );
  const used = next.reduce((sum, s, i) => sum + (collapsed[i] ? RAIL : s), 0);
  let overflow = used - budget;
  if (overflow <= 0) return next;

  // First pass: shrink expanded panels from the inner boundary outward down to their minSize.
  for (let i = resizable - 1; i >= 0 && overflow > 0; i--) {
    if (collapsed[i]) continue;
    const min = panels[i]!.minSize ?? 200;
    const slack = Math.max(0, next[i]! - min);
    const cut = Math.min(slack, overflow);
    next[i] = next[i]! - cut;
    overflow -= cut;
  }

  // Second pass (extreme narrow desktop): shrink proportionally down to RAIL if still overflowing.
  for (let i = resizable - 1; i >= 0 && overflow > 0; i--) {
    if (collapsed[i]) continue;
    const slack = Math.max(0, next[i]! - RAIL);
    const cut = Math.min(slack, overflow);
    next[i] = next[i]! - cut;
    overflow -= cut;
  }

  return next;
}

export function LabFrame({
  panels,
  step,
  onStepChange,
  labels,
  storageKey,
  ariaLabel,
  dir,
  focusMode = false,
  focusRails = false,
  mobileTabs = false,
  className,
}: {
  panels: readonly LabPanel[];
  /** Index of the panel shown on mobile / narrow drill-down. */
  step: number;
  onStepChange: (next: number) => void;
  labels: LabFrameLabels;
  /** Per-user key for persisted sizes (device storage); omit for session-only. */
  storageKey?: string;
  ariaLabel: string;
  dir: 'ltr' | 'rtl';
  /** Temporarily shows only the final editor panel without changing saved widths or collapsed state. */
  focusMode?: boolean;
  /** Focus mode keeps the other panels as collapsed rails instead of hiding them. */
  focusRails?: boolean;
  /** Narrow layout switches panels with tabs instead of drill-down. */
  mobileTabs?: boolean;
  className?: string;
}) {
  const base = useId();
  const root = useRef<HTMLDivElement>(null);
  const mobileTitleRef = useRef<HTMLHeadingElement>(null);
  const prevStepRef = useRef(step);
  const pendingFocusRef = useRef<{
    index: number;
    target: 'rail' | 'collapse';
  } | null>(null);
  const railRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const collapseRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const bodyRefs = useRef<Array<HTMLDivElement | null>>([]);

  const resizable = panels.length - 1;
  const [local, setLocal] = useState<Persisted | null>(null);
  const [width, setWidth] = useState(1280);
  const isDrillDown = width < DRILL_DOWN_MAX;

  // Persisted sizes are read through an external-store snapshot (null on the server) so hydration matches.
  const persistedRaw = useSyncExternalStore(
    () => () => {},
    () => {
      if (!storageKey) return null;
      try {
        return window.localStorage.getItem(storageKey);
      } catch {
        return null;
      }
    },
    () => null,
  );
  const persisted = useMemo(
    () => parsePersisted(persistedRaw, resizable, panels.length),
    [persistedRaw, resizable, panels.length],
  );
  const rawSizes = useMemo(
    () =>
      local?.sizes ??
      persisted?.sizes ??
      panels
        .slice(0, resizable)
        .map((p) =>
          p.ratio && width > 0
            ? Math.round(width * p.ratio)
            : (p.defaultSize ?? 280),
        ),
    [local?.sizes, persisted?.sizes, panels, resizable, width],
  );
  const collapsed = useMemo(
    () => local?.collapsed ?? persisted?.collapsed ?? panels.map(() => false),
    [local?.collapsed, persisted?.collapsed, panels],
  );

  useEffect(() => {
    if (!storageKey) return;
    for (const [index, panel] of panels.entries()) {
      const body = bodyRefs.current[index];
      if (!body) continue;
      try {
        const saved = window.localStorage.getItem(
          `${storageKey}.scroll.${panel.id}`,
        );
        if (saved !== null) body.scrollTop = Math.max(0, Number(saved) || 0);
      } catch {
        /* storage unavailable: current-view scrolling remains available */
      }
    }
  }, [storageKey, panels, collapsed, focusMode]);

  // Atomically clamp rendered sizes on hydrate, resize, and expand (S06-01).
  const sizes = useMemo(
    () => resolvePanelSizes(panels, rawSizes, collapsed, width),
    [panels, rawSizes, collapsed, width],
  );

  const [dragging, setDragging] = useState<number | null>(null);
  const drag = useRef<{ x: number; size: number } | null>(null);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const nextWidth = entry?.contentRect.width;
      if (nextWidth && nextWidth > 0) {
        setWidth(nextWidth);
        /* Sizes animate only after the first measured layout (no load shift). */
        window.setTimeout(() => el.setAttribute('data-ready', ''), 100);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Move focus to the step heading when drilling forward/back on narrow viewports (S06-05).
  useEffect(() => {
    if (prevStepRef.current !== step) {
      prevStepRef.current = step;
      if (isDrillDown) {
        mobileTitleRef.current?.focus();
      }
    }
  }, [step, isDrillDown]);

  // Restore focus predictably after collapsing or expanding a panel (S06-09).
  useEffect(() => {
    const pending = pendingFocusRef.current;
    if (!pending) return;
    pendingFocusRef.current = null;
    if (pending.target === 'rail') {
      railRefs.current[pending.index]?.focus();
    } else {
      collapseRefs.current[pending.index]?.focus();
    }
  }, [collapsed]);

  const persist = useCallback(
    (nextSizes: number[], nextCollapsed: boolean[]) => {
      if (!storageKey) return;
      try {
        window.localStorage.setItem(
          storageKey,
          JSON.stringify({ sizes: nextSizes, collapsed: nextCollapsed }),
        );
      } catch {
        /* storage unavailable: session-only */
      }
    },
    [storageKey],
  );

  const limits = useCallback(
    (index: number) => {
      const p = panels[index]!;
      const lastPanel = panels[panels.length - 1];
      const minFlex = collapsed[panels.length - 1]
        ? RAIL
        : (lastPanel?.minSize ?? MIN_FLEX);
      const min = p.minSize ?? 200;
      let max = p.maxSize ?? 560;
      const others = sizes.reduce(
        (sum, s, i) => (i === index ? sum : sum + (collapsed[i] ? RAIL : s)),
        0,
      );
      max = Math.min(
        max,
        Math.floor(width) - others - minFlex - SEP * resizable,
      );
      return { min, max: Math.max(min, max) };
    },
    [panels, sizes, collapsed, resizable, width],
  );

  const setSize = useCallback(
    (index: number, value: number) => {
      const { min, max } = limits(index);
      const nextVal = Math.round(Math.min(max, Math.max(min, value)));
      const copy = sizes.slice();
      copy[index] = nextVal;
      const resolved = resolvePanelSizes(panels, copy, collapsed, width);
      setLocal({ sizes: resolved, collapsed });
      persist(resolved, collapsed);
    },
    [limits, persist, collapsed, sizes, panels, width],
  );

  const toggle = useCallback(
    (index: number, force?: boolean, moveFocus = false) => {
      const copy = collapsed.slice();
      const nextCollapsed = force ?? !copy[index];
      copy[index] = nextCollapsed;
      const resolved = resolvePanelSizes(panels, sizes, copy, width);
      if (moveFocus) {
        pendingFocusRef.current = {
          index,
          target: nextCollapsed ? 'rail' : 'collapse',
        };
      }
      setLocal({ sizes: resolved, collapsed: copy });
      persist(resolved, copy);
    },
    [persist, sizes, collapsed, panels, width],
  );

  const sign = () => (dir === 'rtl' ? -1 : 1);

  function onPointerDown(index: number, event: ReactPointerEvent) {
    if (event.button !== 0) return;
    if (collapsed[index]) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, size: sizes[index]! };
    setDragging(index);
  }
  function onPointerMove(index: number, event: ReactPointerEvent) {
    if (!drag.current || dragging !== index) return;
    setSize(
      index,
      drag.current.size + (event.clientX - drag.current.x) * sign(),
    );
  }
  function onPointerUp() {
    drag.current = null;
    setDragging(null);
  }
  function onKeyDown(index: number, event: ReactKeyboardEvent) {
    const p = panels[index]!;
    const delta = event.shiftKey ? KEY_STEP_LARGE : KEY_STEP;
    const { min, max } = limits(index);
    const grow = dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
    const shrink = dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
    if (event.key === grow || event.key === shrink) {
      event.preventDefault();
      if (collapsed[index]) {
        if (event.key === grow) toggle(index, false);
        return;
      }
      const next = sizes[index]! + (event.key === grow ? delta : -delta);
      if (next < min && p.collapsible) toggle(index, true);
      else setSize(index, next);
    } else if (event.key === 'Home') {
      event.preventDefault();
      if (collapsed[index]) toggle(index, false);
      setSize(index, min);
    } else if (event.key === 'End') {
      event.preventDefault();
      if (collapsed[index]) toggle(index, false);
      setSize(index, max);
    } else if ((event.key === 'Enter' || event.key === ' ') && p.collapsible) {
      event.preventDefault();
      toggle(index);
    }
  }

  const BackIcon = dir === 'rtl' ? ChevronRight : ChevronLeft;
  const displayCollapsed = focusMode
    ? panels.map((_, index) => index !== panels.length - 1)
    : collapsed;
  const lastIndex = panels.length - 1;
  const lastCollapsed = !isDrillDown && Boolean(displayCollapsed[lastIndex]);
  const fallbackIndex = lastCollapsed
    ? displayCollapsed
        .slice(0, resizable)
        .map((value, index) => (value ? -1 : index))
        .reduce((lastOpen, index) => (index >= 0 ? index : lastOpen), -1)
    : -1;
  const flexWidth =
    focusMode && !focusRails
      ? Math.floor(width)
      : lastCollapsed
        ? RAIL
        : Math.max(
            panels[lastIndex]?.minSize ?? MIN_FLEX,
            Math.floor(width) -
              sizes.reduce(
                (sum, s, i) => sum + (displayCollapsed[i] ? RAIL : s),
                0,
              ) -
              SEP * resizable,
          );

  return (
    <div className="lab-host">
      <div
        ref={root}
        className={className ? `lab-frame ${className}` : 'lab-frame'}
        data-dragging={dragging !== null || undefined}
        data-drilldown={isDrillDown || undefined}
        data-focus={(focusMode && !focusRails) || undefined}
        data-last-collapsed={lastCollapsed || undefined}
        role="group"
        aria-label={ariaLabel}
        dir={dir}
      >
        <div className="lab-mobile-bar" data-tabs={mobileTabs || undefined}>
          {mobileTabs ? (
            <div className="lab-tabs" role="group" aria-label={ariaLabel}>
              {panels.map((p, i) => (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={i === step}
                  onClick={() => onStepChange(i)}
                >
                  {p.icon}
                  {p.label}
                </button>
              ))}
            </div>
          ) : (
            <>
              {step > 0 ? (
                <button
                  type="button"
                  className="lab-back"
                  onClick={() => onStepChange(step - 1)}
                >
                  <BackIcon aria-hidden size={16} />
                  {labels.back}
                </button>
              ) : (
                <span />
              )}
              <h2
                ref={mobileTitleRef}
                tabIndex={-1}
                className="lab-mobile-title"
              >
                {panels[step]?.label}
              </h2>
              <span className="lab-mobile-dots" aria-hidden>
                {panels.map((p, i) => (
                  <i key={p.id} data-on={i === step || undefined} />
                ))}
              </span>
            </>
          )}
        </div>
        {panels.map((panel, index) => {
          const last = index === panels.length - 1;
          // Desktop collapse is desktop-only; drill-down always renders active panel content (S06-02).
          const isCollapsed = !isDrillDown && Boolean(displayCollapsed[index]);
          const size = last ? flexWidth : sizes[index]!;
          const { min, max } = last ? { min: 0, max: 0 } : limits(index);
          const panelId = `${base}-${panel.id}`;
          const nextPanel = !last ? panels[index + 1] : undefined;
          const nextPanelId = nextPanel ? `${base}-${nextPanel.id}` : undefined;
          const controlsIds = nextPanelId
            ? `${panelId} ${nextPanelId}`
            : panelId;
          const valueText = isCollapsed
            ? (labels.collapsed ?? 'Collapsed')
            : index === resizable - 1 && nextPanel
              ? `${size}px · ${nextPanel.label} ${flexWidth}px`
              : `${size}px`;
          return (
            <div
              className="lab-slot"
              key={panel.id}
              data-slot={panel.id}
              data-active={index === step || undefined}
            >
              <section
                id={panelId}
                className="lab-panel"
                data-panel-id={panel.id}
                data-collapsed={isCollapsed || undefined}
                data-last={last || undefined}
                aria-label={panel.label}
                style={
                  last && !isCollapsed
                    ? undefined
                    : {
                        flex: index === fallbackIndex ? '1 1 0' : '0 0 auto',
                        flexBasis: isCollapsed
                          ? RAIL
                          : index === fallbackIndex
                            ? undefined
                            : size,
                        width: isCollapsed
                          ? RAIL
                          : index === fallbackIndex
                            ? undefined
                            : size,
                      }
                }
              >
                {isCollapsed ? (
                  <button
                    ref={(el) => {
                      railRefs.current[index] = el;
                    }}
                    type="button"
                    className="lab-rail"
                    aria-label={labels.expand(panel.label)}
                    onClick={() => toggle(index, false, true)}
                  >
                    {panel.icon}
                    <span className="lab-rail-text">{panel.label}</span>
                  </button>
                ) : (
                  <>
                    <header className="lab-panel-head">
                      <h2 className="lab-panel-title">
                        {panel.icon}
                        {panel.label}
                        {panel.count !== undefined && (
                          <span className="lab-panel-count">{panel.count}</span>
                        )}
                      </h2>
                      <div className="lab-panel-actions">
                        {panel.actions}
                        {panel.collapsible ? (
                          <button
                            ref={(el) => {
                              collapseRefs.current[index] = el;
                            }}
                            type="button"
                            className="lab-collapse"
                            aria-label={labels.collapse(panel.label)}
                            onClick={() => toggle(index, true, true)}
                          >
                            <PanelLeftClose
                              aria-hidden
                              size={16}
                              className="lab-collapse-icon"
                            />
                          </button>
                        ) : null}
                      </div>
                    </header>
                    <div
                      className="lab-panel-body"
                      ref={(el) => {
                        bodyRefs.current[index] = el;
                      }}
                      onScroll={(event) => {
                        if (!storageKey) return;
                        try {
                          window.localStorage.setItem(
                            `${storageKey}.scroll.${panel.id}`,
                            String(event.currentTarget.scrollTop),
                          );
                        } catch {
                          /* storage unavailable: current-view scrolling remains available */
                        }
                      }}
                    >
                      {panel.node}
                    </div>
                  </>
                )}
              </section>
              {!last && (
                <div
                  role="separator"
                  tabIndex={0}
                  aria-orientation="vertical"
                  aria-label={labels.resize(panel.label)}
                  aria-controls={controlsIds}
                  aria-valuemin={isCollapsed ? 0 : min}
                  aria-valuemax={max}
                  aria-valuenow={isCollapsed ? 0 : size}
                  aria-valuetext={valueText}
                  className="lab-sep"
                  data-active={dragging === index || undefined}
                  onPointerDown={(e) => onPointerDown(index, e)}
                  onPointerMove={(e) => onPointerMove(index, e)}
                  onPointerUp={onPointerUp}
                  onPointerCancel={onPointerUp}
                  onKeyDown={(e) => onKeyDown(index, e)}
                  onDoubleClick={() => panel.collapsible && toggle(index)}
                >
                  <span className="lab-grip" aria-hidden />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
