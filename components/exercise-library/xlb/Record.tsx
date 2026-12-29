'use client';

/** One exercise: its name, its numbers, what it is, and the exercises beside it. */
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  MoreHorizontal,
  Plus,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type TouchEvent } from 'react';
import { fold } from '../../../lib/exercise-catalog/search';
import type { Exercise } from '../../../lib/exercise-catalog/types';
import {
  NUMBER_FIELDS,
  factsOf,
  inText,
  runsOf,
  nameOf,
  sayPrescription,
  uneven,
  writeNumber,
  type NumberField,
} from './model';
import { MAX_CATALOG_NOTE_LENGTH } from '../../../lib/catalog/schemas';
import { Num } from './Num';
import {
  MuscleChooser,
  MusclesSentence,
  Name,
  Picker,
  Pop,
  Row,
  Tool,
  useBody,
} from './parts';
import type { Seen } from './port';
import { Line } from './Line';
import { Video, VideoFor, hasVideoRow } from './Video';
import { useLibrary } from './store';

const unitOf = (
  f: NumberField,
  e: Exercise,
  t: ReturnType<typeof useLibrary>['t'],
) =>
  f === 'sets'
    ? e.defaults.sets === 1
      ? t.set1
      : t.setN
    : f === 'reps'
      ? e.defaults.seconds
        ? t.holdUnit
        : t.repsUnit
      : f === 'rir'
        ? t.rirUnit
        : t.restUnit;

/** The prescription as one line of large, editable numbers. */
export function Numbers({ e }: { e: Exercise }) {
  const { t, now, shared, workspace, follow, locale } = useLibrary();
  const mine = now(e);
  const from = shared(e.key);
  const [asked, setAsked] = useState<NumberField | null>(null);
  return (
    <div className="xlb-numbers" role="group" aria-label={t.numbers}>
      {NUMBER_FIELDS.map((f) => {
        const value = writeNumber(f, mine.defaults);
        const keys =
          f === 'reps' ? (['reps', 'seconds'] as const) : ([f] as const);
        const ours =
          !!workspace &&
          !e.workspace &&
          !!from &&
          writeNumber(f, from.defaults) !== value;
        return (
          <div
            key={f}
            className="xlb-number"
            data-field={f}
            data-own={ours || undefined}
          >
            {value || asked === f ? (
              <span
                className="xlb-number-line"
                onBlur={() => setAsked(null)}
                ref={(n) => {
                  if (n && asked === f) n.querySelector('input')?.focus();
                }}
              >
                <Num
                  e={e}
                  field={f}
                  big
                  label={`${t[f]}${t.comma}${nameOf(e, locale)}. ${t.hint[f]}`}
                />
                <span className="xlb-unit">{unitOf(f, mine, t)}</span>
              </span>
            ) : (
              <button
                type="button"
                className="xlb-blank"
                onClick={() => setAsked(f)}
              >
                <i aria-hidden="true" />
                <span>{t.add[f]}</span>
                <span className="xlb-sr">
                  {t.comma}
                  {t.unknown}
                </span>
              </button>
            )}
            {ours && (
              <span className="xlb-shared-value">
                {t.sharedIs(
                  inText(writeNumber(f, from!.defaults), locale) || t.unknown,
                )}{' '}
                <button
                  type="button"
                  className="xlb-link"
                  onClick={() => follow(e.key, [...keys])}
                >
                  {t.useShared}
                </button>
              </span>
            )}
          </div>
        );
      })}
      {uneven(mine.defaults) && (
        <p className="xlb-note" role="status">
          {t.uneven(mine.defaults.rir.length, mine.defaults.sets!)}
        </p>
      )}
    </div>
  );
}

function SeenIn({ e }: { e: Exercise }) {
  const { port, t } = useLibrary();
  const [got, setGot] = useState<{
    key: string;
    rows: Seen[];
    chosen: [string, string, number] | null;
    evidence: { note: string; url: string | null } | null;
  } | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let live = true;
    port.seen(e.key).then(
      (r) => live && setGot({ key: e.key, ...r }),
      () => {},
    );
    return () => void (live = false);
  }, [port, e.key]);
  if (!got || got.key !== e.key || !got.rows.length) return null;
  const say = (r: Seen) => {
    const pair = (x: unknown) =>
      Array.isArray(x)
        ? `${x[0]}–${x[1]}`
        : x && typeof x === 'object'
          ? `${(x as { min: number }).min}–${(x as { max: number }).max}`
          : null;
    const reps = pair(r[3]) ?? (pair(r[4]) ? `${pair(r[4])} s` : null);
    return (
      [
        r[2] === null
          ? null
          : reps
            ? `${r[2]} × ${reps}`
            : `${r[2]} ${r[2] === 1 ? t.set1 : t.setN}`,
        r[2] === null ? reps : null,
        r[5].length ? `RIR ${r[5].join(' / ')}` : null,
      ]
        .filter(Boolean)
        .join(t.comma) || t.unclear
    );
  };
  return (
    <Pop
      wide
      open={open}
      onOpenChange={setOpen}
      label={t.seen(got.rows.length)}
      trigger={
        <button type="button" className="xlb-quiet">
          {t.seen(got.rows.length)}
        </button>
      }
    >
      <ul className="xlb-seen">
        {got.rows.map((r, i) => (
          <li key={i}>
            <span>
              <bdi>{r[0]}</bdi>{' '}
              <small>
                <bdi>{r[1].replace(/([a-z])([A-Z0-9])/g, '$1 $2')}</bdi>
              </small>
            </span>
            <span dir="ltr">{say(r)}</span>
            {got.chosen && got.chosen[0] === r[0] && got.chosen[1] === r[1] && (
              <small className="xlb-seen-chosen">{t.seenChosen}</small>
            )}
          </li>
        ))}
      </ul>
      {got.evidence && (
        <p className="xlb-evidence" lang="en" dir="ltr">
          {got.evidence.note}
          {got.evidence.url && (
            <>
              {' '}
              <a href={got.evidence.url} target="_blank" rel="noreferrer">
                {new URL(got.evidence.url).hostname.replace('www.', '')}
              </a>
            </>
          )}
        </p>
      )}
    </Pop>
  );
}

export function Record({
  e,
  onOpen,
  onBack,
}: {
  e: Exercise;
  onOpen: (e: Exercise) => void;
  onBack: () => void;
}) {
  const s = useLibrary();
  const {
    t,
    locale,
    catalogue,
    open,
    index,
    change,
    workspace,
    port,
    log,
    now,
    go,
  } = s;
  const body = useBody();
  const it = useMemo(() => now(e), [now, e]);
  const [muscles, setMuscles] = useState(false);
  const [menu, setMenu] = useState<null | 'menu' | 'merge'>(null);
  const [copied, setCopied] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  /** Two exercises under one name cannot be told apart in a plan. */
  const taken = (v: string) => {
    const said = fold(v);
    const other = open.find(
      (x) =>
        x.key !== e.key && [x.en, x.ar].some((n) => !!n && fold(n) === said),
    );
    return other ? t.nameTaken(nameOf(other, locale)) : null;
  };
  const canShape = port.owns && !workspace ? true : !!e.workspace;
  const walk = useMemo(
    () =>
      runsOf(
        open.filter((x) => x.movement === e.movement),
        e.primary,
        catalogue?.movements ?? {},
      )[0]?.list ?? [e],
    [e, open, catalogue],
  );
  const movement = catalogue?.movements[e.movement]?.[locale] ?? '';
  const facts = factsOf(it.traits, catalogue?.traits ?? {}, locale);
  const at = walk.findIndex((x) => x.key === e.key);
  /* What changed since the sibling just looked at is marked, so nobody has to remember. */
  const [last, setLast] = useState(it);
  const [differs, setDiffers] = useState<readonly NumberField[]>([]);
  if (last.key !== it.key) {
    setLast(it);
    setDiffers(
      NUMBER_FIELDS.filter(
        (f) => writeNumber(f, last.defaults) !== writeNumber(f, it.defaults),
      ),
    );
    setMuscles(false);
    setMenu(null);
    setRenaming(false);
  } else if (last !== it) setLast(it);
  useEffect(() => {
    const key = (k: KeyboardEvent) => {
      if (
        (k.target as HTMLElement).closest(
          'input, textarea, [contenteditable=true], [role=dialog]',
        ) ||
        k.ctrlKey ||
        k.metaKey ||
        k.altKey
      )
        return;
      if (k.key === 'ArrowRight' || k.key === 'ArrowLeft') {
        const next =
          walk[
            at + (k.key === 'ArrowRight' ? 1 : -1) * (locale === 'ar' ? -1 : 1)
          ];
        if (!next) return;
        k.preventDefault();
        onOpen(next);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [walk, at, onOpen, locale]);
  const put = (c: Parameters<typeof change>[0][number]['change']) =>
    change([{ key: e.key, change: c }]);
  const other = locale === 'ar' ? it.en : it.ar;
  const alternatives = it.alternatives
    .map((k) => index.get(k))
    .filter((x): x is Exercise => !!x);
  const suggestions = useMemo(
    () =>
      index
        .alternatives(it, { limit: 6 })
        .filter((a) => !it.alternatives.includes(a.exercise.key))
        .map((a) => ({
          exercise: a.exercise,
          note: t.whyAlt[
            a.reasons.find(
              (r) => r === 'same_movement' || r === 'same_region',
            ) ?? a.reasons[0]!
          ],
        })),
    [index, it, t],
  );
  const reach = e.workspace && workspace ? t.only(workspace.name) : null;
  const history = log.filter((l) => l.key === e.key);
  /* The shared note, when this workspace wrote its own over it or took it off. */
  const sharedNote =
    workspace && !e.workspace && s.shared(e.key)?.notes !== it.notes
      ? (s.shared(e.key)?.notes ?? null)
      : null;
  /* What happens to the whole record is said in one place, with a way back. */
  const archiveIt = async () => {
    setMenu(null);
    const before = [s.shared(e.key) ?? e];
    if (!(await s.setState(e.key, 'archived')))
      return s.setDock({ state: 'told', text: t.notDone, bad: true });
    s.setDock({
      state: 'told',
      text: t.archivedOne(nameOf(it, locale)),
      before,
    });
    onBack();
  };
  const merge = async (into: Exercise) => {
    setMenu(null);
    const before = [s.shared(e.key) ?? e, s.shared(into.key) ?? into];
    if (!(await s.settle(e.key, { kind: 'same', into: into.key })))
      return s.setDock({ state: 'told', text: t.notDone, bad: true });
    s.setDock({ state: 'told', text: t.mergedOne(nameOf(it, locale)), before });
    go({ open: into.key }, 'replace');
  };
  const copy = async () => {
    await navigator.clipboard
      ?.writeText(
        `${nameOf(it, locale)}: ${sayPrescription(it.defaults, locale)}`,
      )
      .catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };
  /* A thumb moves between variants: the record follows it, and goes only when it was meant. */
  const slide = useRef<HTMLDivElement>(null);
  const touch = useRef<{
    x: number;
    y: number;
    dx: number;
    on: boolean | null;
  } | null>(null);
  const start = (x: TouchEvent) => {
    if ((x.target as HTMLElement).closest('input, textarea')) return;
    touch.current = {
      x: x.touches[0]!.clientX,
      y: x.touches[0]!.clientY,
      dx: 0,
      on: null,
    };
  };
  const step = (dx: number) =>
    walk[at + (dx < 0 ? 1 : -1) * (locale === 'ar' ? -1 : 1)];
  const drag = (x: TouchEvent) => {
    const g = touch.current;
    if (!g || !slide.current) return;
    const dx = x.touches[0]!.clientX - g.x;
    const dy = x.touches[0]!.clientY - g.y;
    if (g.on === null && Math.hypot(dx, dy) > 8)
      g.on = Math.abs(dx) > Math.abs(dy) * 1.4;
    if (!g.on) return;
    g.dx = dx;
    slide.current.style.transform = `translateX(${step(dx) ? dx * 0.7 : dx * 0.16}px)`;
    slide.current.style.opacity = String(1 - Math.min(0.5, Math.abs(dx) / 500));
  };
  const drop = () => {
    const g = touch.current;
    touch.current = null;
    const el = slide.current;
    if (!g?.on || !el) return;
    const next = Math.abs(g.dx) > 64 ? step(g.dx) : undefined;
    if (next) return onOpen(next);
    const from = { transform: el.style.transform, opacity: el.style.opacity };
    el.style.transform = '';
    el.style.opacity = '';
    el.animate([from, { transform: 'none', opacity: 1 }], {
      duration: 260,
      easing: 'cubic-bezier(0.32, 0.72, 0, 1)',
    });
  };
  const tools = (
    <Pop
      label={t.more}
      open={menu !== null}
      onOpenChange={(o) => setMenu(o ? 'menu' : null)}
      wide={menu === 'merge'}
      trigger={
        <button
          type="button"
          className="xlb-round xlb-more"
          aria-label={t.more}
        >
          <MoreHorizontal aria-hidden size={18} />
        </button>
      }
    >
      {menu === 'merge' ? (
        <Picker
          label={t.mergeInto}
          start={suggestions}
          exclude={[e.key]}
          onPick={(into) => void merge(into)}
        />
      ) : (
        <div className="xlb-menu">
          {sayPrescription(it.defaults, locale) && (
            <button type="button" onClick={() => (void copy(), setMenu(null))}>
              {t.copy}
            </button>
          )}
          <button
            type="button"
            onClick={() => (setRenaming(true), setMenu(null))}
          >
            {t.rename}
          </button>
          {canShape && !workspace && (
            <button type="button" onClick={() => setMenu('merge')}>
              {t.mergeInto}
            </button>
          )}
          {canShape && (
            <button
              type="button"
              data-danger=""
              onClick={() => void archiveIt()}
            >
              {t.archive}
            </button>
          )}
        </div>
      )}
    </Pop>
  );
  return (
    <article className="xlb-record" aria-labelledby="xlb-record-name">
      <div className="xlb-record-top">
        <button
          type="button"
          className="xlb-round"
          aria-label={t.back}
          onClick={onBack}
          data-back=""
        >
          <ArrowLeft aria-hidden size={18} className="xlb-flip" />
        </button>
        {walk.length > 1 && (
          <div className="xlb-siblings">
            <span>
              {movement}
              {t.comma}
              {t.place(at + 1, walk.length)}
            </span>
            <button
              type="button"
              className="xlb-round"
              aria-label={t.previous}
              disabled={at <= 0}
              onClick={() => onOpen(walk[at - 1]!)}
            >
              <ChevronLeft aria-hidden size={19} className="xlb-flip" />
            </button>
            <button
              type="button"
              className="xlb-round"
              aria-label={t.next}
              disabled={at >= walk.length - 1}
              onClick={() => onOpen(walk[at + 1]!)}
            >
              <ChevronRight aria-hidden size={19} className="xlb-flip" />
            </button>
          </div>
        )}
        {tools}
      </div>
      <div
        className="xlb-record-body"
        key={e.key}
        ref={slide}
        onTouchStart={start}
        onTouchMove={drag}
        onTouchEnd={drop}
        onTouchCancel={drop}
      >
        <header className="xlb-record-head">
          {renaming ? (
            <div className="xlb-rename">
              <Line
                value={it.en}
                label={t.englishName}
                empty={t.englishName}
                lang="en"
                check={taken}
                onSave={(v) => v && put({ en: v })}
              />
              <Line
                value={it.ar ?? ''}
                label={t.arabicName}
                empty={t.noArabic}
                lang="ar"
                check={taken}
                onSave={(v) => put({ ar: v || null })}
              />
              <button
                type="button"
                className="xlb-second"
                onClick={() => setRenaming(false)}
              >
                {t.doneMuscles}
              </button>
            </div>
          ) : (
            <>
              <h1
                ref={title}
                id="xlb-record-name"
                data-key={e.key}
                className="xlb-record-name"
                tabIndex={-1}
              >
                <Name e={it} />
              </h1>
              <div className="xlb-record-other">
                {other ? (
                  <bdi lang={locale === 'ar' ? 'en' : 'ar'}>{other}</bdi>
                ) : (
                  <button
                    type="button"
                    className="xlb-link"
                    onClick={() => setRenaming(true)}
                  >
                    {t.noArabic}
                  </button>
                )}
                {reach && <span>{reach}</span>}
              </div>
            </>
          )}
        </header>

        <div data-differs={differs.join(' ') || undefined}>
          <Numbers e={e} />
        </div>
        {copied && (
          <p className="xlb-note" role="status">
            <Check aria-hidden size={14} /> {t.copied}
          </p>
        )}

        <div className="xlb-facts">
          <div className="xlb-fact">
            <h2>{t.tool}</h2>
            <Tool e={it} />
          </div>
          {facts.map((f) => (
            <div key={f.axis} className="xlb-fact">
              <h2>{t.axis[f.axis]}</h2>
              <p>{f.text}</p>
            </div>
          ))}
          <div className="xlb-fact">
            <h2>{t.muscles}</h2>
            <div>
              <p className="xlb-sentence">
                <MusclesSentence
                  primary={it.primary}
                  secondary={it.secondary}
                />
                {canShape && !muscles && (
                  <button
                    type="button"
                    className="xlb-link"
                    onClick={() => setMuscles(true)}
                  >
                    {t.editMuscles}
                  </button>
                )}
              </p>
              {it.kind !== 'strength' ? (
                <p className="xlb-soft">{t[it.kind]}</p>
              ) : (
                it.perSide && <p className="xlb-soft">{t.perSide}</p>
              )}
            </div>
          </div>
          {muscles && (
            <MuscleChooser
              primary={it.primary}
              secondary={it.secondary}
              onChange={(primary, secondary) => put({ primary, secondary })}
              onDone={() => setMuscles(false)}
            />
          )}

          {it.aliases.length > 0 && (
            <div className="xlb-fact">
              <h2>{t.also}</h2>
              <p className="xlb-aliases">
                {it.aliases.map((a) => (
                  <span key={a}>
                    <bdi>{a}</bdi>
                    {canShape && (
                      <button
                        type="button"
                        aria-label={t.remove(a)}
                        onClick={() =>
                          put({ aliases: it.aliases.filter((x) => x !== a) })
                        }
                      >
                        <X aria-hidden size={13} />
                      </button>
                    )}
                  </span>
                ))}
              </p>
            </div>
          )}
          {alternatives.length > 0 && (
            <div className="xlb-fact">
              <h2>{t.instead}</h2>
              <ul className="xlb-instead">
                {alternatives.map((a) => (
                  <li key={a.key}>
                    <button
                      type="button"
                      className="xlb-link-ink"
                      onPointerEnter={() => body.point(a)}
                      onPointerLeave={() => body.point(null)}
                      onFocus={() => body.point(a)}
                      onBlur={() => body.point(null)}
                      onClick={() => onOpen(a)}
                    >
                      <Name e={a} />
                    </button>
                    <button
                      type="button"
                      className="xlb-x"
                      aria-label={t.remove(nameOf(a, locale))}
                      onClick={() =>
                        put({
                          alternatives: it.alternatives.filter(
                            (k) => k !== a.key,
                          ),
                        })
                      }
                    >
                      <X aria-hidden size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {it.notes && (
            <div className="xlb-fact">
              <h2>{t.notes}</h2>
              <div>
                <Line
                  multi
                  max={MAX_CATALOG_NOTE_LENGTH}
                  value={it.notes}
                  label={t.notes}
                  empty={t.addNotes}
                  className="xlb-notes"
                  onSave={(v) => put({ notes: v || null })}
                />
                {sharedNote && (
                  <span className="xlb-shared-value">
                    <button
                      type="button"
                      className="xlb-link"
                      onClick={() => put({ notes: sharedNote })}
                    >
                      {t.useSharedNote}
                    </button>
                  </span>
                )}
              </div>
            </div>
          )}
          {hasVideoRow(s, it) && (
            <div className="xlb-fact">
              <h2>{t.video}</h2>
              <Video e={it} onChange={(video) => put({ video })} />
            </div>
          )}
          <div className="xlb-adds">
            {canShape && (
              <Line
                key={`a${it.aliases.length}`}
                value=""
                label={t.aliasField}
                empty={t.addAlias}
                onSave={(v) =>
                  v &&
                  !it.aliases.includes(v) &&
                  put({ aliases: [...it.aliases, v] })
                }
              />
            )}
            {it.alternatives.length < 3 && (
              <Pick2
                label={t.instead0}
                start={suggestions}
                exclude={[e.key, ...it.alternatives]}
                onPick={(a) =>
                  put({ alternatives: [...it.alternatives, a.key] })
                }
              />
            )}
            {!it.notes && (
              <Line
                multi
                max={MAX_CATALOG_NOTE_LENGTH}
                value=""
                label={t.notes}
                empty={t.addNotes}
                onSave={(v) => put({ notes: v || null })}
              />
            )}
            {!it.notes && sharedNote && (
              <button
                type="button"
                className="xlb-link"
                onClick={() => put({ notes: sharedNote })}
              >
                {t.useSharedNote}
              </button>
            )}
            {!hasVideoRow(s, it) && (
              <VideoFor e={it} onChange={(video) => put({ video })} />
            )}
          </div>
        </div>
        <footer className="xlb-record-foot">
          {!workspace && <SeenIn e={e} />}
          {workspace && !e.workspace && (
            <span className="xlb-soft">{t.setByLifter}</span>
          )}
          {history.length > 0 && (
            <ul className="xlb-history" aria-label={t.history}>
              {history.slice(0, 5).flatMap((h) =>
                NUMBER_FIELDS.filter(
                  (f) =>
                    h.change.defaults &&
                    (f in h.change.defaults ||
                      (f === 'reps' && 'seconds' in h.change.defaults)),
                ).map((f) => (
                  <li key={`${h.at}${f}`}>
                    {t.was(
                      `${t[f]} ${inText(writeNumber(f, { ...e.defaults, ...h.change.defaults }), locale) || t.unknown}`,
                      inText(
                        writeNumber(f, {
                          ...e.defaults,
                          ...h.before.defaults,
                        }),
                        locale,
                      ) || t.unknown,
                    )}
                  </li>
                )),
              )}
            </ul>
          )}
        </footer>
        {walk.length > 1 && (
          <section className="xlb-more-like">
            <header className="xlb-section-head xlb-section-helps">
              <h2>{t.siblings(movement)}</h2>
              <span>{t.countOf(walk.length - 1)}</span>
            </header>
            <ul className="xlb-run">
              {walk
                .filter((x) => x.key !== e.key)
                .map((x) => (
                  <Row key={x.key} e={x} onOpen={onOpen} />
                ))}
            </ul>
          </section>
        )}
      </div>
    </article>
  );
}

function Pick2({ label, ...rest }: Parameters<typeof Picker>[0]) {
  const [open, setOpen] = useState(false);
  return (
    <Pop
      wide
      label={label}
      open={open}
      onOpenChange={setOpen}
      trigger={
        <button type="button" className="xlb-line-text" data-empty="">
          <Plus aria-hidden size={15} />
          {label}
        </button>
      }
    >
      <Picker
        label={label}
        {...rest}
        onPick={(e) => (setOpen(false), rest.onPick(e))}
      />
    </Pop>
  );
}
