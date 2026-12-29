'use client';

/** SAMPLE ONLY. Settings and Studio Appearance on made-up data (/showcase/settings). */
import { useMemo, useState, type ReactNode } from 'react';
import type { StudioModel } from '../../../../lib/platform-owner/workspace-studio-model';
import { stagePort } from '../../documents/Stage';
import { LiveStudio } from '../../studio/LiveStudio';
import { OwnLook, type OwnReading } from '../../../settings/OwnLook';
import { useDeckContext } from '../../deck/context';
import { OwnerDeck } from '../../deck/OwnerDeck';
import { parsePrefs, type DeckBoot, type DeckPort } from '../../deck/port';
import { PoSettings, Settings } from '../PoSettings';
import {
  lookOf,
  lookPort,
  ownPort,
  placesOf,
  settingsPort,
  useDb,
} from './sim';
import type { OwnScene, Scene } from './scenes';

export function SettingsStage({ scene }: { scene: Scene }) {
  const port = useMemo(() => settingsPort(scene), [scene]);
  return <PoSettings port={port} />;
}

export function AppearanceStage({ scene, ws }: { scene: Scene; ws: string }) {
  const [port] = useState(() => lookPort(scene, ws));
  const [first] = useState<Promise<StudioModel | null>>(() =>
    typeof window === 'undefined' ? new Promise(() => {}) : port.read(),
  );
  const books = useMemo(() => stagePort('live', ws), [ws]);
  return <LiveStudio id={ws} first={first} books={books} look={port} />;
}

/** The owner's frame, wearing whatever this made-up server says is published. */
export function OwnFrame({
  scene,
  children,
}: {
  scene: OwnScene;
  children: ReactNode;
}) {
  const db = useDb(scene);
  const boot = useMemo<DeckBoot>(() => {
    const all = placesOf(scene).map((g, i) => {
      const look = lookOf(db?.[g.id], 'wo', '');
      return {
        ...g,
        finish: i,
        clients: i ? 48 : 1200,
        since: 2022,
        look: {
          color: look.colour ?? undefined,
          cornerStyle: look.corners,
          backgroundTone: look.tone,
        },
      };
    });
    return {
      userId: `wo-settings-${scene}`,
      profile: { name: 'Hossam El-Masry', email: 'owner@example.test' },
      workspaces: all,
      total: all.length,
      home: all[0]!.id,
      prefs: parsePrefs(undefined),
      facts: FACTS,
    };
  }, [db, scene]);
  return (
    <OwnerDeck boot={boot} port={PORT} base={`/showcase/settings/wo/${scene}`}>
      {db ? children : null}
    </OwnerDeck>
  );
}
const NONE = { items: [], unread: 0 };
const FACTS = Promise.resolve({ decisions: NONE, clients: null });
const PORT: DeckPort = {
  decisions: async () => NONE,
  markRead: async () => true,
  findWorkspaces: async () => [],
  resolveWorkspace: async () => 'missing',
  findClients: async () => [],
  signOut: async () => {
    await new Promise((r) => setTimeout(r, 400));
    return false;
  },
};

export function OwnStage({ scene }: { scene: OwnScene }) {
  const ws = useDeckContext()?.ws;
  return ws ? (
    <Own key={ws.id} scene={scene} id={ws.id} label={ws.label} />
  ) : null;
}
function Own({
  scene,
  id,
  label,
}: {
  scene: OwnScene;
  id: string;
  label: string;
}) {
  const port = useMemo(() => settingsPort(scene), [scene]);
  const [own] = useState(() => ownPort(scene, id));
  const [first] = useState<Promise<OwnReading | null>>(() => own.read());
  const ws = useMemo(() => ({ id, label }), [id, label]);
  return (
    <Settings port={port} first="look">
      {({ w }) => <OwnLook ws={ws} first={first} port={own} w={w} />}
    </Settings>
  );
}
