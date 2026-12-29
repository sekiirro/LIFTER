'use client';

/** An exercise's video. One is shared with everybody; a workspace can put its own in its place, and take it off again. */
import {
  ArrowLeft,
  ChevronDown,
  ExternalLink,
  Play,
  Plus,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Exercise } from '../../../lib/exercise-catalog/types';
import { Line } from './Line';
import { VIDEO_KINDS, nameOf, videoOf, type VideoKind } from './model';
import { Pop } from './parts';
import type { WorkspaceVideo } from './port';
import { useLibrary, type Store } from './store';

/** Past this many a list of workspaces is searched, not read. */
const MANY = 7;

/** With nothing to show, a video is offered beside the other things that can be added. */
export const hasVideoRow = (
  s: Pick<Store, 'workspace' | 'videos'>,
  e: Exercise,
) => !!e.video || (!s.workspace && !!s.videos[e.key]);

/** Plays where it stands, and says where it comes from. */
function Player({
  url,
  name,
  children,
}: {
  url: string;
  /** Whose video it is, for the player's own name. */ name: string;
  children?: ReactNode;
}) {
  const { t } = useLibrary();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<'wait' | 'ready' | 'slow'>('wait');
  const id = useId();
  const it = videoOf(url);
  useEffect(() => {
    if (!open || state !== 'wait') return;
    const late = setTimeout(() => setState('slow'), 12_000);
    return () => clearTimeout(late);
  }, [open, state]);
  if (!it.ok)
    return (
      <span className="xlb-video">
        <a href={url} target="_blank" rel="noreferrer" dir="ltr">
          {url}
        </a>
        {children}
      </span>
    );
  return (
    <>
      <span className="xlb-video">
        <button
          type="button"
          className="xlb-link xlb-play"
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          onClick={() => (setState('wait'), setOpen(!open))}
        >
          {open ? <X aria-hidden size={15} /> : <Play aria-hidden size={15} />}
          {open ? t.stopPlay : t.play}
        </button>
        <a
          href={it.url}
          target="_blank"
          rel="noreferrer"
          aria-label={t.openOn[it.host]}
        >
          {t.host[it.host]} <ExternalLink aria-hidden size={14} />
        </a>
        {children}
      </span>
      {open && (
        <span id={id} className="xlb-screen" data-state={state}>
          <iframe
            src={it.embed}
            title={`${t.video}: ${name}`}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            onLoad={() => setState('ready')}
          />
          {state === 'slow' && <span role="status">{t.slow}</span>}
        </span>
      )}
    </>
  );
}

const useLink = () => {
  const { t } = useLibrary();
  return {
    check: (v: string) => (videoOf(v).ok ? null : t.videoBad),
    /** The link as it is stored. */
    clean: (v: string) => {
      const it = videoOf(v);
      return it.ok ? it.url : v;
    },
  };
};

/** The row of a video that is there: play it, change it, and whose it is. */
export function Video({
  e,
  onChange,
}: {
  e: Exercise;
  onChange: (url: string | null) => void;
}) {
  const { t, locale, workspace, ownVideo, shared, videos } = useLibrary();
  const { check, clean } = useLink();
  const [open, setOpen] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  /* Back to a control of the row that is there now: the one that was pressed may be gone. */
  const close = () => {
    setOpen(false);
    requestAnimationFrame(() => {
      const at = document.activeElement;
      if (!at || at === document.body)
        row.current
          ?.querySelector<HTMLElement>('[data-change], button')
          ?.focus({ preventScroll: true });
    });
  };
  const field = (
    <Line
      value=""
      label={t.videoField}
      empty={t.videoForAll}
      check={check}
      onSave={(v) => v && onChange(clean(v))}
      onClose={close}
    />
  );
  const over = !!workspace && !e.workspace;
  const mine = over && ownVideo(e) !== null;
  const back = over ? (shared(e.key)?.video ?? null) : null;
  return (
    <div ref={row} className="xlb-video-row">
      {open ? (
        field
      ) : e.video ? (
        <Player key={e.video} url={e.video} name={nameOf(e, locale)}>
          {(!over || mine) && (
            <button
              type="button"
              className="xlb-quiet"
              data-change=""
              onClick={() => setOpen(true)}
            >
              {t.replace}
            </button>
          )}
          {(!over || (mine && !back)) && (
            <button
              type="button"
              className="xlb-quiet"
              onClick={() => onChange(null)}
            >
              {t.takeOff}
            </button>
          )}
        </Player>
      ) : (
        <Line
          value=""
          label={t.videoField}
          empty={t.videoForAll}
          check={check}
          onSave={(v) => v && onChange(clean(v))}
        />
      )}
      {open && (
        <span className="xlb-video-whose">
          {workspace ? t.onlyIn(workspace.name) : t.videoForAll}
        </span>
      )}
      {!open && (
        <span className="xlb-video-whose">
          {!workspace ? (
            <>
              <span>
                {!e.video
                  ? t.noShared
                  : videos[e.key]
                    ? t.sameForRest
                    : t.sameForAll}
              </span>
              <EachWorkspace e={e} />
            </>
          ) : e.workspace ? (
            <span>{t.onlyIn(workspace.name)}</span>
          ) : mine ? (
            <>
              <span>{t.onlyIn(workspace.name)}</span>
              {back && (
                <>
                  <a href={back} target="_blank" rel="noreferrer">
                    {t.seeShared} <ExternalLink aria-hidden size={13} />
                  </a>
                  <button
                    type="button"
                    className="xlb-link"
                    onClick={() => onChange(null)}
                  >
                    {t.followVideo}
                  </button>
                </>
              )}
            </>
          ) : (
            <>
              <span>{t.itIsShared}</span>
              <button
                type="button"
                className="xlb-link"
                data-change=""
                onClick={() => setOpen(true)}
              >
                {t.anotherHere}
              </button>
            </>
          )}
        </span>
      )}
    </div>
  );
}

/** No video yet: the ways to give it one, each saying for whom. */
export function VideoFor({
  e,
  onChange,
}: {
  e: Exercise;
  onChange: (url: string | null) => void;
}) {
  const { t, workspace } = useLibrary();
  const { check, clean } = useLink();
  return (
    <>
      <Line
        value=""
        label={t.videoField}
        empty={workspace ? t.addVideo : t.videoForAll}
        check={check}
        onSave={(v) => v && onChange(clean(v))}
      />
      {!workspace && <EachWorkspace e={e} add />}
    </>
  );
}

/** The Platform Owner looks at one exercise in every workspace, and gives one of them its own video from here. */
function EachWorkspace({ e, add }: { e: Exercise; add?: boolean }) {
  const { t, videos } = useLibrary();
  const [open, setOpen] = useState(false);
  const n = videos[e.key] ?? 0;
  return (
    <Pop
      wide
      open={open}
      onOpenChange={setOpen}
      label={t.byWorkspace}
      trigger={
        add ? (
          <button type="button" className="xlb-line-text" data-empty="">
            <Plus aria-hidden size={15} />
            {t.videoForOne}
          </button>
        ) : (
          <button type="button" className="xlb-link">
            {t.withOwn(n)}
          </button>
        )
      }
    >
      <Workspaces e={e} />
    </Pop>
  );
}

function Workspaces({ e }: { e: Exercise }) {
  const { t, port, setVideos, shared } = useLibrary();
  const [list, setList] = useState<WorkspaceVideo[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [at, setAt] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const take = useCallback(
    (got: WorkspaceVideo[] | null) => {
      setFailed(!got);
      if (!got) return null;
      setList(got);
      setVideos((all) => ({
        ...all,
        [e.key]: got.filter((w) => w.video).length,
      }));
      return got;
    },
    [e.key, setVideos],
  );
  const read = () => port.videosOf(e.key).then(take, () => take(null));
  useEffect(() => {
    let on = true;
    port.videosOf(e.key).then(
      (got) => on && take(got),
      () => on && take(null),
    );
    return () => void (on = false);
  }, [port, e.key, take]);
  const one = list?.find((w) => w.id === at) ?? null;
  const back = () => {
    const was = at;
    setAt(null);
    requestAnimationFrame(() =>
      box.current
        ?.querySelector<HTMLElement>(`[data-gym="${CSS.escape(was ?? '')}"]`)
        ?.focus(),
    );
  };
  if (!list)
    return (
      <div ref={box} className="xlb-ws" data-state="wait">
        {failed ? (
          <p role="alert">
            {t.workspacesFailed}{' '}
            <button
              type="button"
              className="xlb-link"
              onClick={() => (setFailed(false), void read())}
            >
              {t.retry}
            </button>
          </p>
        ) : (
          <p role="status" className="xlb-soft">
            {t.workspacesLoading}
          </p>
        )}
      </div>
    );
  if (one)
    return (
      <OneWorkspace key={one.id} e={e} at={one} read={read} onBack={back} />
    );
  /* What is saved, as in the panel of one workspace. A link typed for everybody is not there yet. */
  const forAll = shared(e.key)?.video;
  const words = q.trim().toLowerCase();
  // Those with their own come first: they are what is looked for here.
  const shown = list
    .filter((w) => w.name.toLowerCase().includes(words))
    .sort((a, b) => Number(!!b.video) - Number(!!a.video));
  return (
    <div ref={box} className="xlb-ws xlb-picker">
      <h3>{t.byWorkspace}</h3>
      {list.length > MANY && (
        <input
          autoFocus
          className="xlb-input"
          value={q}
          placeholder={t.findWorkspace}
          aria-label={t.findWorkspace}
          onChange={(c) => setQ(c.target.value)}
        />
      )}
      <ul>
        {shown.map((w) => (
          <li key={w.id}>
            <button type="button" data-gym={w.id} onClick={() => setAt(w.id)}>
              <bdi>{w.name}</bdi>
              <small data-own={w.video ? '' : undefined}>
                {t.shows[w.video ? 'own' : forAll ? 'shared' : 'none']}
              </small>
            </button>
          </li>
        ))}
        {!shown.length && words && (
          <li className="xlb-soft">{t.noWorkspace(q.trim())}</li>
        )}
      </ul>
    </div>
  );
}

function OneWorkspace({
  e,
  at,
  read,
  onBack,
}: {
  e: Exercise;
  at: WorkspaceVideo;
  read: () => Promise<WorkspaceVideo[] | null>;
  onBack: () => void;
}) {
  const { t, locale, port, shared, dock, setDock } = useLibrary();
  const { check, clean } = useLink();
  /* What is saved is what a workspace shows. A link typed for everybody and not saved yet is not. */
  const forAll = shared(e.key)?.video ?? null;
  const [text, setText] = useState('');
  const [bad, setBad] = useState<string | null>(null);
  const [state, setState] = useState<
    'idle' | 'saving' | 'saved' | 'failed' | 'moved'
  >('idle');
  /** What it had before the last save, so it can be taken back. */
  const [was, setWas] = useState<{ video: string | null } | null>(null);
  const id = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const say = useRef<HTMLParagraphElement>(null);
  /* The answer is seen, and the keyboard is still somewhere in the panel when what was pressed is gone. */
  useEffect(() => {
    if (state === 'idle' || state === 'saving') return;
    say.current?.scrollIntoView({ block: 'nearest' });
    const at = document.activeElement;
    if (!at || at === document.body || (at as HTMLButtonElement).disabled)
      title.current?.focus({ preventScroll: true });
  }, [state]);
  useEffect(() => title.current?.focus(), []);
  const put = async (video: string | null, undoing = false) => {
    if (state === 'saving') return;
    setState('saving');
    // An earlier "Saved" was about something else.
    if (dock.state === 'saved') setDock({ state: 'idle' });
    let on = at;
    let r = await port.saveVideo(e, on, video).catch(() => 'offline' as const);
    if (r === 'conflict') {
      const now = (await read())?.find((w) => w.id === at.id);
      // It could not be read again, so what it shows now is not known.
      if (!now) return setState('failed');
      // Something else of this workspace was saved in between, not its video: that is no reason to stop.
      if (now.video === on.video) {
        on = now;
        r = await port.saveVideo(e, on, video).catch(() => 'offline' as const);
      }
    }
    if (r !== 'ok') return setState(r === 'conflict' ? 'moved' : 'failed');
    await read();
    setText('');
    setWas(undoing ? null : { video: on.video });
    setState('saved');
  };
  const save = () => {
    const problem = check(text.trim());
    if (problem) return setBad(problem);
    void put(clean(text.trim()));
  };
  const sees: VideoKind = at.video ? 'own' : forAll ? 'shared' : 'none';
  const url = at.video ?? forAll;
  return (
    <div className="xlb-ws">
      <header>
        <button
          type="button"
          className="xlb-round"
          aria-label={t.allWorkspaces}
          onClick={onBack}
        >
          <ArrowLeft aria-hidden size={17} className="xlb-flip" />
        </button>
        <h3 ref={title} tabIndex={-1}>
          <bdi>{at.name}</bdi>
        </h3>
      </header>
      <div className="xlb-ws-now">
        <p>{t.sees[sees]}</p>
        {url && <Player key={url} url={url} name={nameOf(e, locale)} />}
        {at.video && (
          <button
            type="button"
            className="xlb-link"
            disabled={state === 'saving'}
            onClick={() => void put(null)}
          >
            {forAll ? t.followVideo : t.takeOff}
          </button>
        )}
      </div>
      <form
        onSubmit={(f) => {
          f.preventDefault();
          save();
        }}
      >
        <label htmlFor={id}>{t.videoField}</label>
        <input
          id={id}
          className="xlb-input"
          dir="ltr"
          inputMode="url"
          autoComplete="off"
          maxLength={300}
          value={text}
          aria-invalid={!!bad}
          aria-describedby={bad ? `${id}-bad` : undefined}
          onChange={(c) => (
            setText(c.target.value),
            setBad(null),
            setState((s) => (s === 'saving' ? s : 'idle'))
          )}
        />
        {bad && (
          <span id={`${id}-bad`} role="alert" className="xlb-problem">
            {bad}
          </span>
        )}
        <button
          type="submit"
          className="xlb-go"
          disabled={!text.trim() || state === 'saving'}
        >
          {state === 'saving' ? t.saving : t.forOnly(at.name)}
        </button>
      </form>
      <p ref={say} role="status" className="xlb-ws-say">
        {state === 'saved' ? (
          <>
            {t.savedVideo(at.name)}
            {was && (
              <button
                type="button"
                className="xlb-link"
                onClick={() => void put(was.video, true)}
              >
                {t.undo}
              </button>
            )}
          </>
        ) : state === 'failed' ? (
          <span className="xlb-problem">{t.failed}</span>
        ) : state === 'moved' ? (
          `${t.movedOn(at.name)}${text.trim() ? ` ${t.saveAgain}` : ''}`
        ) : null}
      </p>
    </div>
  );
}

/** Which exercises have a video, and whose. It stands beside the count it changes. */
export function VideoFilter({ onPress }: { onPress: () => void }) {
  const { t, workspace, place, go, open: all, isVideo } = useLibrary();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const say = workspace ? t.videoHere : t.videoAll;
  const count = (k: VideoKind) => all.filter((e) => isVideo(e, k)).length;
  const choose = (video: VideoKind | null) => (
    onPress(),
    setOpen(false),
    go({ video })
  );
  return (
    <span ref={root} className="xlb-video-filter">
      <Pop
        label={t.videos}
        open={open}
        onOpenChange={setOpen}
        trigger={
          <button
            type="button"
            className={place.video ? 'xlb-link' : 'xlb-quiet'}
          >
            {place.video
              ? `${say[place.video]}${t.comma}${count(place.video)}`
              : t.videos}
            <ChevronDown aria-hidden size={14} />
          </button>
        }
      >
        <div
          className="xlb-menu"
          role="radiogroup"
          aria-label={t.videos}
          onKeyDown={(k) => {
            const by = { ArrowDown: 1, ArrowUp: -1 }[k.key];
            if (!by) return;
            k.preventDefault();
            const all = [...k.currentTarget.querySelectorAll('button')];
            const from = all.indexOf(
              document.activeElement as HTMLButtonElement,
            );
            all[(from + by + all.length) % all.length]?.focus();
          }}
        >
          {[null, ...VIDEO_KINDS].map((k) => (
            <button
              key={k ?? 'all'}
              type="button"
              role="radio"
              aria-checked={place.video === k}
              onClick={() => choose(k)}
            >
              <span>{k ? say[k] : t.allExercises}</span>
              <small>{k ? count(k) : all.length}</small>
            </button>
          ))}
        </div>
      </Pop>
      {place.video && (
        <button
          type="button"
          className="xlb-x"
          aria-label={t.allExercises}
          onClick={() => (
            choose(null),
            root.current?.querySelector('button')?.focus()
          )}
        >
          <X aria-hidden size={14} />
        </button>
      )}
    </span>
  );
}
