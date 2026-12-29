'use client';

/* The Releases page on made-up updates that live only as long as this window. It answers with the same words as the
   server, and its connection can be cut on purpose to see what the page says then. */
import type { Row } from '../../../lib/releases/model';
import type { Audience, DeskPort, Event } from './port';
import { rowsFor, TOURS, WORKSPACES, type Scene } from './samples';

export type Line =
  'works' | 'drops_before' | 'drops_after' | 'down' | 'other_window';
type State = { rows: Row[]; line: Line; switchedOff: boolean };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function makeSample(scene: Scene) {
  let state: State = { rows: rowsFor(scene), line: 'works', switchedOff: true };
  const heard = new Set<() => void>();
  const set = (next: Partial<State>) => {
    state = { ...state, ...next };
    heard.forEach((f) => f());
  };
  const patch = (row: Row) =>
    set({
      rows: state.rows.some((r) => r.id === row.id)
        ? state.rows.map((r) => (r.id === row.id ? row : r))
        : [row, ...state.rows],
    });
  /** What really happened to one that is being asked about. */
  const truth = new Map<string, Row>();

  const port: Omit<DeskPort, 'rows' | 'tours' | 'load' | 'kept'> = {
    reload: () => window.location.reload(),
    hold: () => undefined,
    shelter: () => false,
    async save(r) {
      await wait(300);
      if (state.line === 'down') return { ok: false, code: 'connection' };
      if (state.line === 'other_window')
        return { ok: false, code: 'elsewhere' };
      patch({
        ...r,
        revision: (r.revision ?? 0) + 1,
        updatedAt: new Date().toISOString(),
      });
      return { ok: true };
    },
    async send(r, at) {
      await wait(900);
      const taken = state.rows.find(
        (x) =>
          x.id !== r.id &&
          x.version === r.version &&
          (x.status === 'published' || x.status === 'scheduled'),
      );
      if (taken) return { ok: false, code: 'version', taken };
      const sent: Row = {
        ...r,
        attempt: null,
        status: at ? 'scheduled' : 'published',
        publishAt: at ?? new Date().toISOString(),
        plannedAt: null,
        reach: {
          views: 0,
          dismissals: 0,
          completions: 0,
          tour_completions: 0,
          drop_off_step: null,
        },
      };
      if (state.line === 'other_window')
        return { ok: false, code: 'elsewhere' };
      if (state.line === 'works') {
        patch(sent);
        return { ok: true, row: sent };
      }
      truth.set(r.id, state.line === 'drops_after' ? sent : r);
      return { ok: false, code: 'unknown', key: r.id };
    },
    async check(id) {
      await wait(1500);
      if (state.line === 'down') return null;
      const now = truth.get(id);
      set({ line: 'works' });
      if (!now || now.status === 'draft') return 'not_sent';
      patch(now);
      return now.status === 'scheduled' ? 'planned' : 'out';
    },
    forget: (id) =>
      set({
        rows: state.rows.map((r) =>
          r.id === id ? { ...r, attempt: null } : r,
        ),
      }),
    async move(r, to) {
      await wait(250);
      const row: Row = {
        ...r,
        status: to,
        attempt: null,
        plannedAt: r.status === 'scheduled' ? r.publishAt : null,
        publishAt: to === 'draft' ? null : r.publishAt,
        reach: to === 'draft' ? null : r.reach,
        updatedAt: new Date().toISOString(),
      };
      patch(row);
      return { ok: true, row };
    },
    async remove(id) {
      await wait(250);
      set({ rows: state.rows.filter((r) => r.id !== id) });
      return { ok: true };
    },
    take: async (id) => {
      set({ line: 'works' });
      return state.rows.find((r) => r.id === id) ?? null;
    },
    async picture(file) {
      await wait(700);
      if (state.line === 'down') return { ok: false, code: 'connection' };
      if (
        !/^image\/(png|jpeg|webp|gif)$/.test(file.type) ||
        file.size > 2 * 1024 * 1024
      )
        return { ok: false, code: 'invalid' };
      return { ok: true, src: URL.createObjectURL(file) };
    },
    async audience(ids): Promise<Audience | null> {
      await wait(200);
      if (state.line === 'down') return null;
      const all = WORKSPACES.filter((w) => !ids || ids.includes(w.id));
      const off = state.switchedOff
        ? all.filter((w) => w.name === 'Alexandria Barbell')
        : [];
      return {
        total: all.length,
        off: off.length,
        names: off.map((w) => w.name),
      };
    },
    async workspaces(text) {
      await wait(120);
      if (state.line === 'down') return null;
      return WORKSPACES.filter((w) =>
        w.name.toLowerCase().includes(text.trim().toLowerCase()),
      ).slice(0, 8);
    },
    async history(id): Promise<Event[] | null> {
      const r = state.rows.find((x) => x.id === id);
      if (r?.status !== 'archived') return [];
      return [
        {
          at: r.publishAt!,
          from: 'draft',
          to: 'published',
          publishAt: r.publishAt,
          reach: null,
        },
        {
          at: r.updatedAt,
          from: 'published',
          to: 'archived',
          publishAt: r.publishAt,
          reach: r.reach ?? null,
        },
      ];
    },
  };
  return {
    port,
    tours: TOURS,
    get: () => state,
    setLine: (line: Line) => set({ line }),
    hear: (f: () => void) => {
      heard.add(f);
      return () => void heard.delete(f);
    },
  };
}
