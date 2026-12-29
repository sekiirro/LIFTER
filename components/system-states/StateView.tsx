'use client';

import { ArrowLeft, ArrowRight, Users } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { buttonVariants } from '../ds/Button';
import { cn } from '../../lib/utils';
import { useShellCopy } from '../shell/wo/hooks';
import { Bars, Blank, Ring, Shut, Trio } from './marks';
import { stateWords, type StateWords } from './words';
import './states.css';

export type Kind = 'lost' | 'denied' | 'failed' | 'suspended' | 'none';
export type Lay = 'a' | 'b' | 'c';
/** `ask` answers true when the page, or the gym, is there again. */
type Props = {
  kind: Kind;
  lay: Lay;
  ask?: () => Promise<boolean>;
  onAct?: () => void;
  onOther?: () => void;
  alone?: boolean;
};

const tries = (k: Kind) => k === 'failed' || k === 'suspended' || k === 'none';

export function StateView({ kind, lay, ask, onAct, onOther, alone }: Props) {
  const { locale, dir } = useShellCopy();
  const w: StateWords = stateWords[locale];
  const [phase, setPhase] = useState<'rest' | 'asking' | 'back'>('rest');
  const [times, setTimes] = useState(0);
  const [lean, setLean] = useState(0);
  const run = useRef(0);
  const say = w[kind];

  const go = useCallback(async () => {
    if (!tries(kind)) return onAct?.();
    if (phase !== 'rest') return;
    const id = ++run.current;
    setPhase('asking');
    const ok = await (ask?.() ?? Promise.resolve(false));
    if (run.current !== id) return;
    if (ok) return setPhase('back');
    setTimes((n) => n + 1);
    setPhase('rest');
  }, [ask, kind, onAct, phase]);
  useEffect(() => () => void run.current++, []);

  /* From the ghost, the act is towards the words. */
  const toWords = lay === 'a' ? (dir === 'rtl' ? 1 : -1) : 0;
  const mark: ReactNode =
    kind === 'lost' ? (
      <Trio lean={lean} drop={lay !== 'a' && lean ? 1 : 0} />
    ) : kind === 'denied' ? (
      <Shut />
    ) : kind === 'failed' ? (
      <Ring
        state={
          phase === 'asking' ? 'trying' : phase === 'back' ? 'whole' : 'open'
        }
      />
    ) : kind === 'suspended' ? (
      <Bars
        state={
          phase === 'asking' ? 'asking' : phase === 'back' ? 'open' : 'still'
        }
      />
    ) : (
      <Blank
        state={
          phase === 'asking' ? 'asking' : phase === 'back' ? 'full' : 'still'
        }
      />
    );

  const again =
    times > 0 && kind === 'failed'
      ? w.still
      : times > 0 && kind === 'suspended'
        ? w.stillStopped
        : times > 0 && kind === 'none'
          ? w.stillNone
          : say.title;
  const busy = phase === 'asking';
  const Fwd = dir === 'rtl' ? ArrowLeft : ArrowRight;
  const words = (
    <div className="sy-words">
      <h1 tabIndex={-1}>{again}</h1>
      <p>{say.body}</p>
      <div className="sy-acts">
        <button
          type="button"
          aria-disabled={busy || undefined}
          onClick={() => void go()}
          onPointerEnter={() => setLean(toWords || 0.001)}
          onPointerLeave={() => setLean(0)}
          onFocus={() => setLean(toWords || 0.001)}
          onBlur={() => setLean(0)}
          className={cn(
            buttonVariants({ size: 'xl', shape: 'capsule' }),
            'sy-act max-lg:min-h-11 max-lg:min-w-11',
          )}
        >
          {/* Both words hold the place, so the button never changes its width under the finger. */}
          <span className="sy-two" data-on={busy ? 'b' : 'a'}>
            <span>
              {say.act}
              {tries(kind) ? null : <Fwd size={18} aria-hidden />}
            </span>
            {tries(kind) ? (
              <span aria-hidden={!busy}>
                {kind === 'failed' ? w.trying : w.checking}
              </span>
            ) : null}
          </span>
        </button>
        {say.other ? (
          <button
            type="button"
            onClick={onOther}
            className="sy-other max-lg:min-h-11"
          >
            {say.other}
          </button>
        ) : null}
      </div>
      <span role="status" className="sr-only">
        {busy
          ? kind === 'failed'
            ? w.trying
            : w.checking
          : times > 0
            ? `${again} (${times})`
            : ''}
      </span>
    </div>
  );

  return (
    <main
      className="sy"
      data-lay={lay}
      data-kind={kind}
      data-alone={alone || undefined}
      data-back={phase === 'back' || undefined}
      data-state-page
    >
      {lay === 'c' && !alone ? (
        <header className="sy-place">
          <span>
            <Users size={20} aria-hidden />
          </span>
          {locale === 'ar' ? 'العملاء' : 'Clients'}
        </header>
      ) : null}
      <div className="sy-stage">
        <div className="sy-art">{mark}</div>
        {words}
      </div>
      {lay === 'c' && !alone ? (
        <div className="sy-rows" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <span key={i}>
              <i />
              <i />
              <i />
            </span>
          ))}
        </div>
      ) : null}
    </main>
  );
}
