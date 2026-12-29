'use client';

/* The lab on a template of the workspace. A template is saved as a version that never changes, and only when the coach says
   so. Until then every change waits on this device: a closed tab, a reload or a lost connection takes nothing away. */
import { openShelf, type Shelf } from '../../lib/device/drafts';
import { isSignOut, stillHere } from '../../lib/device/here';
import { settled } from '../../lib/workout-lab/ops';
import { speaksArabic } from '../../lib/workout-lab/spoken';
import type { Program } from '../../lib/workout-lab/types';
import type { WorkoutDocumentV1 } from '../../lib/workout-planner/document';
import { writeWorkoutLabTemplate } from '../workout-planner/workout-lab-actions';
import { NOBODY, type Plan, type SceneData, type Version } from './client';
import { bringIn, opened, ownOf, prepare, when, write } from './real';
import { readWorkoutLabBeyond } from './server/actions';
import type { TemplateData } from './server/load';
import { createLab, type Lab, type Live, type Locale } from './store';
import { backToSaved, unsaved } from './Template';

export type TemplateInit = {
  template: true;
  workspaceId: string;
  userId: string;
  data: TemplateData;
};
export const templateShelfOf = (init: TemplateInit) =>
  openShelf(init.userId, {
    kind: 'workout_template',
    workspace: init.workspaceId,
  });
type Kept = { version: number; name: string; document: string };
const BLANK: Program = { note: '', days: [] };

export function openTemplate(
  init: TemplateInit,
  locale: Locale,
  shelf: Shelf,
): { lab: Lab; close: () => void } {
  const { workspaceId, userId, data } = init,
    ar = locale === 'ar';
  prepare(data.library, workspaceId);
  const base = `/workout-templates?workspace=${encodeURIComponent(workspaceId)}`;
  const links = {
    list: base,
    fresh: `${base}&template=new`,
    one: (id: string) => `${base}&template=${id}`,
  };

  /* ---- what waits on this device ---- */
  let id = data.open?.id ?? null,
    version = data.open?.version ?? 0;
  const read = (): Kept | null => {
    const k = shelf.read<Kept>(id ?? 'new');
    return k && typeof k.document === 'string' ? k : null;
  };
  const keep = (of: string | null, k: Kept | null) =>
    k ? shelf.write(of ?? 'new', k) : shelf.drop(of ?? 'new');

  /* A template speaks one language in the lines the lab adds: the one it already speaks, or this coach's. */
  const said =
    data.open &&
    speaksArabic(
      data.open.document.days.flatMap((d) =>
        d.items.map((i) => String((i as Record<string, unknown>).notes ?? '')),
      ),
    );
  const tongue = said ?? ar;
  const saved = data.open ? opened(data.open.document, true) : BLANK;
  const versions: Version[] = (data.open?.versions ?? []).map((v, i) => ({
    v: v.number,
    id: v.id,
    when: when(v.at),
    name: v.name,
    program: i || v.number !== version ? opened(v.document) : saved,
  }));
  /* The open version is always the first one, even if its history could not be read. */
  if (data.open && versions[0]?.v !== version)
    versions.unshift({
      v: version,
      id: `${id}:${version}`,
      when: { ar: '', en: '' },
      name: data.open.name,
      program: saved,
    });
  const waiting = read();
  let program = saved,
    name = data.open?.name ?? '',
    found = false;
  if (waiting)
    try {
      program = opened(JSON.parse(waiting.document) as WorkoutDocumentV1, true);
      name = waiting.name;
      found = true;
    } catch {
      keep(id, null);
    }
  const scene: SceneData = {
    client: NOBODY,
    template: true,
    workspaceId,
    links,
    name,
    program,
    versions,
    planId: id ?? 'new',
    shelf: data.others.map((o): Plan => {
      const program = opened(o.document),
        at = when(o.at);
      return {
        id: o.id,
        name: o.name,
        program,
        versions: [{ v: o.version, when: at, program, name: o.name }],
        when: at,
        past: [],
        future: [],
      };
    }),
  };
  const lab = createLab(scene, 'live', locale);
  if (found && unsaved(lab.get()))
    /* Somebody saved a newer version meanwhile: this one is not written over it. */
    if (waiting!.version !== version) lab.set({ save: 'stale' });
    else
      lab.set({
        toast: {
          text: lab.t(
            'رجّعنالك تعديلاتك اللي لسه متحفظتش',
            'Your unsaved changes are back',
          ),
          undo: true,
          back: () => backToSaved(lab),
          at: Date.now(),
        },
      });

  let timer: ReturnType<typeof setTimeout> | undefined;
  const note = () => {
    clearTimeout(timer);
    timer = undefined;
    const s = lab.get();
    keep(
      id,
      unsaved(s)
        ? { version, name: s.name, document: write(settled(s.program), tongue) }
        : null,
    );
    isKept();
  };
  const isKept = () => {
    const kept = shelf.standing() !== 'lost';
    if (lab.get().kept !== kept) lab.set({ kept });
  };
  shelf.onChange(isKept);
  let last = lab.get();
  const off = lab.subscribe(() => {
    const s = lab.get();
    if (
      s.program === last.program &&
      s.name === last.name &&
      s.versions === last.versions
    )
      return;
    last = s;
    clearTimeout(timer);
    timer = setTimeout(note, 300);
  });
  const flush = () => {
    if (timer) note();
  };
  const hide = () => {
    if (document.visibilityState === 'hidden') {
      flush();
      if (own.dirty()) void own.flush();
    }
  };
  const out = (e: Event) => {
    if (isSignOut(e)) flush();
  };
  window.addEventListener('beforeunload', out);
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', hide);

  /* The same content sent twice, after an answer that got lost, is saved once. */
  let sent = { print: '', key: '' };
  const own = ownOf(userId, data.own, (v) => lab.showMine(v));
  const none = () => Promise.reject(new Error('templates'));
  let mine: { from: unknown; key: string } | null = null;
  let asked = false,
    stopped = false;
  const live: Live = {
    who: userId,
    own,
    /* The subscription above sees every change. */
    changed: () => undefined,
    more() {
      if (asked) return;
      asked = true;
      lab.set({ more: 'coming' });
      void readWorkoutLabBeyond({ workspaceId, clientId: null })
        .catch(() => null)
        .then((list) => {
          if (stopped) return;
          if (!list) {
            asked = false;
            return lab.set({ more: 'failed' });
          }
          bringIn(list);
          lab.set({ more: 'here' });
        });
    },
    async publish() {
      /* Somebody else is signed in now: nothing of this page may be saved under their name. */
      if (!stillHere()) return { why: 'permission' };
      const s = lab.get(),
        document = write(settled(s.program), tongue),
        title = s.name.trim(),
        print = JSON.stringify([id, version, title, document]);
      if (sent.print !== print) sent = { print, key: crypto.randomUUID() };
      const r = await writeWorkoutLabTemplate({
        workspaceId,
        ...(id ? { templateId: id, version } : {}),
        title,
        document: JSON.parse(document),
        operationKey: sent.key,
      });
      if (r.status !== 'ok')
        return {
          why:
            r.status === 'stale_version'
              ? 'stale'
              : r.status === 'not_permitted'
                ? 'permission'
                : 'failed',
        };
      const fresh = !id;
      if (fresh) keep(null, null);
      id = r.id;
      version = r.version;
      if (fresh) {
        lab.set({ planId: id });
        window.history.replaceState(window.history.state, '', links.one(id));
      }
      return { v: r.version, id: `${r.id}:${r.version}` };
    },
    keepMine() {
      const s = lab.get();
      if (s.copying || !stillHere()) return;
      if (mine?.from !== s.program)
        mine = { from: s.program, key: crypto.randomUUID() };
      lab.set({ copying: true });
      void writeWorkoutLabTemplate({
        workspaceId,
        title: `${s.name.trim().slice(0, 108)} ${lab.t('(نسختي)', '(mine)')}`,
        document: JSON.parse(write(settled(s.program), tongue)),
        operationKey: mine.key,
      })
        .catch(() => ({ status: 'unavailable' as const }))
        .then((r) => {
          if (r.status !== 'ok') {
            lab.set({ copying: false });
            return lab.say(
              lab.t(
                'القالب ماتعملش. جرّب تاني',
                'The template could not be made. Try again',
              ),
            );
          }
          leaveBehind();
          window.location.assign(links.one(r.id));
        });
    },
    openNewest() {
      leaveBehind();
      window.location.reload();
    },
    behind: () => lab.get().save === 'stale',
    leftAt: () => null,
    newest: () => null,
    again: () => undefined,
    print: () => undefined,
    excel: none,
    prompt: none,
  };
  /** What waits here is not wanted any more, and closing the page must not write it again. */
  const leaveBehind = () => {
    off();
    clearTimeout(timer);
    timer = undefined;
    keep(id, null);
  };
  lab.attach(live);
  /* The coach's habits and the plans to borrow from arrive once the page stands. */
  const idle = setTimeout(live.more, 1200);
  return {
    lab,
    close() {
      stopped = true;
      clearTimeout(idle);
      off();
      flush();
      window.removeEventListener('beforeunload', out);
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', hide);
      own.close();
      shelf.close();
    },
  };
}
