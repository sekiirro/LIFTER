'use client';

/* The Releases page on made-up updates, for looking at it in every state. Only where samples are allowed. */
import { FlaskConical } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Popover } from 'radix-ui';
import { useMemo, useState, useSyncExternalStore } from 'react';
import { useShellCopy } from '../../shell/wo/hooks';
import { Desk } from './Desk';
import { DeskCtx, type DeskPort } from './port';
import { makeSample, type Line } from './sample-port';
import { SCENES, type Scene } from './samples';
import { usePageTheme } from './theme';
import './showcase.css';

const SAY: Record<Scene, string> = {
  day: 'An ordinary day',
  empty: 'Nothing yet',
  one: 'One draft',
  many: 'Sixty updates',
  long: 'Very long words',
  loading: 'Loading',
  error: 'Did not load',
};
const LINES: [Line, string][] = [
  ['works', 'Works'],
  ['drops_before', 'Drops before it arrives'],
  ['drops_after', 'Drops after it arrives'],
  ['down', 'No connection at all'],
  ['other_window', 'Another window was first'],
];
const NONE = {};

export function ReleasesShowcase({ scene }: { scene: Scene }) {
  const { locale } = useShellCopy();
  const theme = usePageTheme();
  const router = useRouter();
  const [sample] = useState(() => makeSample(scene));
  const state = useSyncExternalStore(sample.hear, sample.get, sample.get);
  const port = useMemo<DeskPort>(
    () => ({
      ...sample.port,
      rows: state.rows,
      tours: sample.tours,
      load:
        scene === 'error' ? 'error' : scene === 'loading' ? 'loading' : 'ready',
      kept: NONE,
    }),
    [sample, state, scene],
  );
  const pick = (
    name: string,
    value: string,
    options: readonly (readonly [string, string])[],
    onChange: (v: string) => void,
  ) => (
    <fieldset>
      <legend>{name}</legend>
      {options.map(([v, label]) => (
        <label key={v}>
          <input
            type="radio"
            name={name}
            checked={value === v}
            onChange={() => onChange(v)}
          />{' '}
          {label}
        </label>
      ))}
    </fieldset>
  );
  return (
    <DeskCtx.Provider value={port}>
      <Desk lang={locale === 'ar' ? 'ar' : 'en'} theme={theme} />
      <Popover.Root>
        <Popover.Trigger
          className="proto"
          aria-label="Sample: change the situation"
        >
          <FlaskConical size={16} aria-hidden /> <span>Sample</span>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            className="proto-box"
            side="top"
            align="start"
            sideOffset={8}
            collisionPadding={12}
            dir="ltr"
            lang="en"
          >
            <p>Made-up updates. Nothing is saved or sent.</p>
            {pick('Connection', state.line, LINES, (v) =>
              sample.setLine(v as Line),
            )}
            {pick(
              'Updates',
              scene,
              SCENES.map((s) => [s, SAY[s]] as const),
              (v) => router.push(`/showcase/releases/${v}/studio/releases`),
            )}
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </DeskCtx.Provider>
  );
}
