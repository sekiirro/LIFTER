/** Made-up workspaces and decisions for the shell's previews. Development only. */
import { SHOWCASE_WORKSPACES } from '../../../lib/platform-owner/fixtures';
import type { PoPriority } from '../../../lib/platform-owner/priority-types';
import { finishOf, type DeckWorkspace } from '../deck/core';

const hash = (s: string) =>
  [...s].reduce((n, ch) => (n * 31 + ch.codePointAt(0)!) >>> 0, 7);
const workspace = (
  id: string,
  label: string,
  finish = finishOf(id),
): DeckWorkspace => ({
  id,
  label,
  finish,
  clients: 12 + (hash(label) % 260),
  since: 2021 + (hash(id) % 5),
});

const DEMO_WORKSPACES: DeckWorkspace[] = SHOWCASE_WORKSPACES.map((w, i) =>
  workspace(w.id, w.label, [1, 4, 0, 6, 3][i % 5]),
);
/** Worst realistic names: very long, one letter, Arabic, mixed scripts. */
const WORST_WORKSPACES: DeckWorkspace[] = [
  workspace(
    'ws-nile',
    'Nile Strength & Conditioning Performance Academy New Cairo',
  ),
  workspace('ws-zamalek', 'أكاديمية الزمالك للأداء الرياضي واللياقة البدنية'),
  workspace('ws-alex', 'X'),
  workspace('ws-riyadh', 'آيرون جيم Iron Gym'),
  workspace('ws-giza', 'Giza Iron House'),
  ...Array.from({ length: 9 }, (_, i) =>
    workspace(`ws-extra-${i}`, `Coastal Fitness Branch ${i + 6}`),
  ),
];
const PLACES =
  'Maadi,Heliopolis,Dokki,Sheikh Zayed,October,New Cairo,Mansoura,Tanta,Smouha,Gleem,Hurghada,Luxor,Aswan,Ismailia,Suez,Port Said,Madinaty,Rehab,Katameya,Nasr City'.split(
    ',',
  );
const KINDS =
  'Strength Club,Performance Lab,Barbell House,Athletics,Fitness Studio,Movement Co,Boxing Gym,Ladies Club,Conditioning,Training Hall'.split(
    ',',
  );
const MANY: DeckWorkspace[] = [
  ...DEMO_WORKSPACES,
  ...Array.from({ length: 195 }, (_, i) =>
    workspace(
      `ws-s${i}`,
      `${PLACES[(i * 7) % 20]} ${KINDS[(i + Math.floor(i / 20)) % 10]}`,
    ),
  ),
];
/** `?data=` in the preview: 5 by default, then 50, 200, or worst-case names. */
export function workspacesFor(data: string | null): DeckWorkspace[] {
  if (data === 'worst') return WORST_WORKSPACES;
  if (data === '50') return MANY.slice(0, 50);
  return data === '200' ? MANY : DEMO_WORKSPACES;
}

export const DECISIONS: PoPriority[] = (
  [
    ['registration', 'ws-nile', 5, '2026-12-23T08:10:00Z', false],
    ['fx_pending', 'ws-riyadh', 4, '2026-12-23T06:45:00Z', false],
    ['capacity', 'ws-giza', 1, '2026-12-22T17:20:00Z', false],
    ['payroll', null, 2, '2026-12-22T09:00:00Z', false],
    ['registration', 'ws-zamalek', 2, '2026-12-21T13:30:00Z', true],
  ] as const
).map(([kind, workspaceId, quantity, createdAt, read]) => ({
  eventKey: `${kind}:${workspaceId ?? 'platform'}`,
  kind,
  workspaceId,
  workspaceName: workspaceId ?? 'Platform',
  createdAt,
  quantity,
  href: '',
  read,
}));
/** Fixed clock so previews are repeatable. */
export const NOW = Date.parse('2026-12-23T10:00:00Z');
