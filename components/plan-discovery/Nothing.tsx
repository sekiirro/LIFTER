'use client';

/* When there is nothing to show, the same drawing says why, and the nearest real plan is one press away. */
import { BookmarkPlus, CloudOff, LockKeyhole, RotateCw, X } from 'lucide-react';
import { discoveryCopy, num } from './copy';
import { wantedOf } from './held';
import { css } from './kit';
import { words } from './words';
import type { Unified } from './use-unified';
import type { RoomState } from './Room';
import { Plates } from './Row';
import { Mark } from './signs';

export function Waiting({ d }: { d: Unified }) {
  const c = discoveryCopy(d.locale);
  if (d.status === 'loading')
    return (
      <section
        className="d3-board d3-waiting"
        role="status"
        aria-label={c.loading}
      >
        {[
          [3, 2, 4, 3],
          [2, 1, 4, 2, 1],
          [4, 2, 5, 3, 1],
          [2, 4, 3],
          [3, 1, 4, 3],
          [2, 1, 1, 4, 3],
        ].map((day, i) => (
          <div key={i} className="d3-row" style={css({ '--row': i })}>
            <u />
            <span>
              <u />
              <u />
            </span>
            <ol
              className="d3-plates"
              style={css({ '--len': 0.42 + ((i * 7) % 5) * 0.09 })}
            >
              {day.map((w, k) => (
                <li
                  key={k}
                  className="d3-plate"
                  style={css({ '--w': w, '--i': k })}
                >
                  <i className="d3-skin" />
                </li>
              ))}
            </ol>
          </div>
        ))}
      </section>
    );
  const denied = d.status === 'denied';
  return (
    <section className="nt-empty" role={denied ? undefined : 'alert'}>
      <span className="nt-empty-icon">
        {denied ? (
          <LockKeyhole size={26} aria-hidden />
        ) : (
          <CloudOff size={26} aria-hidden />
        )}
      </span>
      <h2>{denied ? c.deniedTitle : c.errorTitle}</h2>
      <p>{denied ? c.deniedBody : c.errorBody}</p>
      {!denied && (
        <button type="button" className="nt-go" onClick={d.retry}>
          <RotateCw size={17} aria-hidden />
          {c.retry}
        </button>
      )}
    </section>
  );
}
export function Nothing({ state }: { state: RoomState }) {
  const { d } = state;
  const c = discoveryCopy(d.locale);
  const w = words(d.locale);
  const wanted = wantedOf(d);
  const ways = d.answer?.ways ?? [];
  const nearest = wanted.kcal === null ? null : d.answer?.nearest;
  if (!d.query.parts.length) return <Empty state={state} />;
  const version = nearest?.versions[0];
  const max = version
    ? Math.max(version.days[0]!.all.kcal, wanted.kcal!) * 1.06
    : 1;
  return (
    <section className="nt-empty d3-nothing">
      <h2>{d.query.parts.length > 1 ? c.noneTitle : c.noneOne}</h2>
      {ways.length > 0 && (
        <>
          <p>
            {ways.length > 1 || ways[0]!.drop.length === 1
              ? c.noneBody
              : c.noneBodyMany}
          </p>
          <div className="nt-ways">
            {ways.map((way) => {
              const parts = way.drop
                .map((i) => d.query.parts[i]!)
                .filter(Boolean);
              return (
                <button
                  key={way.drop.join()}
                  type="button"
                  onClick={() => d.remove(...parts)}
                >
                  <X size={15} aria-hidden />
                  <s>
                    {parts.map((p) => d.text.slice(p.start, p.end)).join(' + ')}
                  </s>
                  <b>{num(way.count)}</b>
                </button>
              );
            })}
          </div>
        </>
      )}
      {version && (
        <button
          type="button"
          className="d3-nearest"
          onClick={() => d.setText(nearest!.name)}
        >
          <span>
            <Mark
              source={nearest!.source}
              name={nearest!.name}
              goal={nearest!.goal}
              size={36}
            />
            <span>
              <small>{w.nearest}</small>
              <b>
                <bdi>{nearest!.name}</bdi>
              </b>
            </span>
            <small>
              {w.away(
                num(
                  Math.abs(
                    Math.round(version.days[0]!.all.kcal) - wanted.kcal!,
                  ),
                ),
              )}
            </small>
          </span>
          <span style={css({ '--at': wanted.kcal! / max })}>
            <Plates version={version} max={max} locale={d.locale} />
            <u aria-hidden />
          </span>
        </button>
      )}
      <button type="button" className="nt-plain" onClick={() => d.setText('')}>
        {c.noneAll}
      </button>
    </section>
  );
}

/** The sun's way over a day with nothing in it yet. Drawn once, then still. */
function EmptyDay() {
  const wide = 348 / 4;
  return (
    <svg className="nt-empty-day" viewBox="0 0 420 132" aria-hidden>
      <path d="M36 92C92 6 328 6 384 92" pathLength={1} />
      <circle data-sun cx="36" cy="92" r="9" />
      {[0, 1, 2, 3].map((i) => (
        <rect
          key={i}
          x={36 + i * wide + 2}
          y="100"
          width={wide - 4}
          height="28"
          rx="8"
          style={{ animationDelay: `${260 + i * 80}ms` }}
        />
      ))}
    </svg>
  );
}
/** Nothing saved yet. A first template starts from a client's plan, when there is one to start from. */
function Empty({ state }: { state: RoomState }) {
  const { d, actions } = state;
  const c = discoveryCopy(d.locale);
  const w = words(d.locale);
  const others = d.by.clients.count > 0;
  return (
    <section className="nt-empty" data-first>
      <EmptyDay />
      <h2>
        {d.source === 'clients'
          ? c.emptyClients
          : others
            ? w.firstTitle
            : c.emptyTitle}
      </h2>
      {d.source === 'templates' && (
        <>
          {others && <p>{w.firstBody}</p>}
          <div>
            {others && (
              <button
                type="button"
                className="nt-go"
                onClick={() => d.setSource('clients')}
              >
                <BookmarkPlus size={17} aria-hidden />
                {c.fromClients}
              </button>
            )}
            {actions && (
              <button
                type="button"
                className={others ? 'nt-soft' : 'nt-go'}
                onClick={actions.create}
              >
                {c.emptyAction}
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
