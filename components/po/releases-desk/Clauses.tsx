'use client';

/* The two decisions about people, in whole sentences. Pressing one changes it; the final check repeats them. */
import { ChevronDown, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  PORTALS,
  screensFor,
  type Portal,
  type Release,
} from '../../../lib/platform-owner/releases';
import { inOrder, type Lang } from '../../../lib/releases/model';
import { APP, deskCopy, fill, howClause, people, whoClause, cap } from './copy';
import { useDesk } from './port';
import { Btn, Pop } from './ui';

export function setPortals(r: Release, portals: Portal[]): Release {
  const list = inOrder(portals);
  if (r.contentMode === 'shared') return { ...r, portals: list };
  const by = { ...r.screensByPortal };
  for (const p of list)
    by[p] ??= structuredClone(
      r.screens.length ? r.screens : Object.values(by)[0]!,
    );
  return { ...r, portals: list, screensByPortal: by };
}

function Radio({
  name,
  on,
  onChange,
  title,
  body,
}: {
  name: string;
  on: boolean;
  onChange: () => void;
  title: string;
  body?: string;
}) {
  return (
    <label className="rd-pick" data-on={on || undefined}>
      <input type="radio" name={name} checked={on} onChange={onChange} />
      <span>
        {title}
        {body ? <small>{body}</small> : null}
      </span>
    </label>
  );
}

type Place = { id: string; name: string };
/** The chosen workspaces first, then what is looked for. There may be hundreds, so they are asked for by name. */
function Workspaces({
  chosen,
  onChange,
  lang,
}: {
  chosen: Place[];
  onChange: (list: Place[]) => void;
  lang: Lang;
}) {
  const c = deskCopy(lang);
  const { workspaces } = useDesk();
  const [text, setText] = useState('');
  const [turn, setTurn] = useState(0);
  const [got, setGot] = useState<{ text: string; list: Place[] | null } | null>(
    null,
  );
  useEffect(() => {
    let on = true;
    const t = window.setTimeout(
      () => void workspaces(text).then((list) => on && setGot({ text, list })),
      text ? 220 : 0,
    );
    return () => {
      on = false;
      window.clearTimeout(t);
    };
  }, [text, turn, workspaces]);
  // Those chosen when it opened keep their place at the top, so nothing jumps while they are being picked.
  const [top] = useState(chosen);
  const has = (id: string) => chosen.some((w) => w.id === id);
  const found = got?.list ?? [];
  const seen = text
    ? found
    : [
        ...top,
        ...chosen.filter(
          (w) =>
            !top.some((x) => x.id === w.id) &&
            !found.some((x) => x.id === w.id),
        ),
        ...found.filter((w) => !top.some((x) => x.id === w.id)),
      ];
  const many = Boolean(text) || found.length >= 8;
  return (
    <div className="rd-ws" aria-busy={got?.text !== text || undefined}>
      {many ? (
        <label className="rd-ws-find">
          <Search size={16} aria-hidden />
          <input
            className="rd-input"
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={c.wsFind}
            aria-label={c.wsFind}
          />
        </label>
      ) : null}
      {seen.map((w) => (
        <label key={w.id} className="rd-pick" data-on={has(w.id) || undefined}>
          <input
            type="checkbox"
            checked={has(w.id)}
            onChange={(e) =>
              onChange(
                e.target.checked
                  ? [...chosen, w]
                  : chosen.filter((x) => x.id !== w.id),
              )
            }
          />
          <bdi>{w.name}</bdi>
        </label>
      ))}
      {got && got.list === null ? (
        <p className="rd-bad" role="alert">
          {c.wsFail}{' '}
          <button type="button" onClick={() => setTurn((n) => n + 1)}>
            {c.again}
          </button>
        </p>
      ) : got && text && got.text === text && !found.length ? (
        <p className="rd-soft" role="status">
          {c.wsNone}
        </p>
      ) : many && !text ? (
        <p className="rd-soft">{c.wsMore}</p>
      ) : null}
    </div>
  );
}

export function WhoClause({
  release: r,
  onChange,
  lang,
  view,
  open,
  onOpen,
  big,
}: {
  release: Release;
  onChange: (r: Release) => void;
  lang: Lang;
  view: Portal;
  open: boolean;
  onOpen: (o: boolean) => void;
  big?: boolean;
}) {
  const c = deskCopy(lang);
  const some = r.audience.scope === 'workspaces';
  const chosen =
    r.audience.scope === 'workspaces' ? r.audience.workspaceIds : [];
  const labels = r.audience.scope === 'workspaces' ? r.audience.labels : {};
  const setWs = (list: Place[]) =>
    onChange({
      ...r,
      audience: {
        scope: 'workspaces',
        workspaceIds: list.map((w) => w.id),
        labels: Object.fromEntries(list.map((w) => [w.id, w.name])),
      },
    });
  const mine = chosen.map((id) => ({ id, name: labels[id] ?? id }));
  const keep = r.portals.includes(view) ? view : (r.portals[0] ?? 'trainer');
  return (
    <Pop
      open={open}
      onOpenChange={onOpen}
      lang={lang}
      label={c.who}
      trigger={
        <button
          type="button"
          className="rd-clause"
          data-big={big || undefined}
          data-bad={
            r.portals.length === 0 || (some && chosen.length === 0) || undefined
          }
        >
          <span>{whoClause(r, lang)}</span>
          <ChevronDown size={16} aria-hidden />
        </button>
      }
    >
      <fieldset>
        <legend>{c.who}</legend>
        {PORTALS.map((p) => (
          <label
            key={p}
            className="rd-pick"
            data-on={r.portals.includes(p) || undefined}
          >
            <input
              type="checkbox"
              checked={r.portals.includes(p)}
              onChange={(e) =>
                onChange(
                  setPortals(
                    r,
                    e.target.checked
                      ? [...r.portals, p]
                      : r.portals.filter((x) => x !== p),
                  ),
                )
              }
            />
            <span>{APP[p][lang]}</span>
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend>{c.where}</legend>
        <Radio
          name="where"
          on={!some}
          onChange={() => onChange({ ...r, audience: { scope: 'all' } })}
          title={c.allWs}
        />
        <Radio
          name="where"
          on={some}
          onChange={() => setWs(mine)}
          title={c.someWs}
        />
        {some ? (
          <Workspaces chosen={mine} onChange={setWs} lang={lang} />
        ) : null}
      </fieldset>
      {r.portals.length > 1 ? (
        <fieldset>
          <legend>{c.words}</legend>
          <Radio
            name="words"
            on={r.contentMode === 'shared'}
            title={c.oneSet}
            body={
              r.contentMode === 'shared'
                ? undefined
                : fill(c.oneNote, { who: people([keep], lang) })
            }
            onChange={() =>
              onChange({
                ...r,
                contentMode: 'shared',
                screens: structuredClone(screensFor(r, keep)),
                screensByPortal: {},
              })
            }
          />
          <Radio
            name="words"
            on={r.contentMode === 'per_portal'}
            title={c.ownSet}
            body={r.contentMode === 'shared' ? c.ownNote : undefined}
            onChange={() =>
              onChange({
                ...r,
                contentMode: 'per_portal',
                screensByPortal: Object.fromEntries(
                  r.portals.map((p) => [p, structuredClone(r.screens)]),
                ),
              })
            }
          />
        </fieldset>
      ) : null}
      <Btn look="main" onClick={() => onOpen(false)}>
        {c.done}
      </Btn>
    </Pop>
  );
}

export function HowClause({
  release: r,
  onChange,
  lang,
  big,
}: {
  release: Release;
  onChange: (r: Release) => void;
  lang: Lang;
  big?: boolean;
}) {
  const c = deskCopy(lang);
  const [open, setOpen] = useState(false);
  const auto = r.delivery === 'automatic';
  return (
    <Pop
      open={open}
      onOpenChange={setOpen}
      lang={lang}
      label={c.how}
      trigger={
        <button type="button" className="rd-clause" data-big={big || undefined}>
          <span>{howClause(r, lang)}</span>
          <ChevronDown size={16} aria-hidden />
        </button>
      }
    >
      <fieldset>
        <legend>{c.how}</legend>
        <Radio
          name="how"
          on={!auto}
          onChange={() => onChange({ ...r, delivery: 'history' })}
          title={c.quiet}
          body={c.quietBody}
        />
        <Radio
          name="how"
          on={auto}
          onChange={() => onChange({ ...r, delivery: 'automatic' })}
          title={c.auto}
          body={c.autoBody}
        />
      </fieldset>
      {auto ? (
        <>
          <fieldset>
            <legend>{c.place}</legend>
            <div className="rd-places">
              {(['modal', 'sheet', 'spotlight'] as const).map((p) => (
                <label key={p} data-on={r.presentation === p || undefined}>
                  <input
                    type="radio"
                    name="place"
                    checked={r.presentation === p}
                    onChange={() => onChange({ ...r, presentation: p })}
                  />
                  <i data-as={p} aria-hidden>
                    <b />
                  </i>
                  <span>{c[p]}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>{c.after}</legend>
            <Radio
              name="after"
              on={r.dismissal === 'once'}
              onChange={() => onChange({ ...r, dismissal: 'once' })}
              title={c.once}
            />
            <Radio
              name="after"
              on={r.dismissal === 'until_finished'}
              onChange={() => onChange({ ...r, dismissal: 'until_finished' })}
              title={c.until}
            />
          </fieldset>
        </>
      ) : null}
      <Btn look="main" onClick={() => setOpen(false)}>
        {c.done}
      </Btn>
    </Pop>
  );
}

/** What stops one app from getting it, or how it gets it. */
export function gets(r: Release, p: Portal, lang: Lang): string {
  const c = deskCopy(lang);
  return !r.portals.includes(p)
    ? c.notTheirs
    : r.delivery === 'automatic'
      ? c.getsAuto
      : c.getsQuiet;
}
export const theirName = (p: Portal, lang: Lang) =>
  lang === 'ar' ? APP[p].ar : cap(people([p], 'en'));
