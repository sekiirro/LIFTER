/*
 * Updates and tours: the shapes the database keeps, and what makes a new one. Pure: nothing here reads or writes it.
 */

export const PORTALS = [
  'trainer',
  'workspace_owner',
  'sales',
  'client',
] as const;
export type Portal = (typeof PORTALS)[number];

export type Bilingual = { en: string; ar: string };
export const blank = (): Bilingual => ({ en: '', ar: '' });

export type ButtonAction =
  | { kind: 'next' }
  | { kind: 'close' }
  | { kind: 'open'; path: string }
  | { kind: 'tour'; tourId: string };

export type Lift = { x: number; y: number; w: number; h: number };

export type Block =
  | { id: string; type: 'heading'; text: Bilingual }
  | { id: string; type: 'text'; text: Bilingual }
  | {
      id: string;
      type: 'image';
      src: string;
      alt: Bilingual;
      /** The part that changed, in shares of the picture: it rises out of it, large enough to read. */
      lift?: Lift;
    }
  | {
      id: string;
      type: 'compare';
      before: string;
      after: string;
      beforeLabel: Bilingual;
      afterLabel: Bilingual;
      alt: Bilingual;
      position: number;
    }
  | { id: string; type: 'video'; src: string; caption: Bilingual }
  | {
      id: string;
      type: 'highlights';
      items: {
        id: string;
        icon: HighlightIcon;
        title: Bilingual;
        body: Bilingual;
      }[];
    }
  | { id: string; type: 'divider' }
  | {
      id: string;
      type: 'buttons';
      primary: { label: Bilingual; action: ButtonAction };
      secondary: { label: Bilingual; action: ButtonAction } | null;
    };

export type BlockType = Block['type'];
export const BLOCK_TYPES: readonly BlockType[] = [
  'heading',
  'text',
  'image',
  'compare',
  'video',
  'highlights',
  'divider',
  'buttons',
];

export const HIGHLIGHT_ICONS = [
  'sparkles',
  'zap',
  'eye',
  'layout',
  'shield',
  'bell',
  'chart',
  'dumbbell',
] as const;
export type HighlightIcon = (typeof HIGHLIGHT_ICONS)[number];

export type Screen = { id: string; blocks: Block[] };

export type Presentation = 'modal' | 'sheet' | 'spotlight';
export type Delivery = 'automatic' | 'history';
export type Dismissal = 'once' | 'until_finished';
export type ReleaseStatus = 'draft' | 'scheduled' | 'published' | 'archived';

export type Release = {
  id: string;
  version: string;
  title: Bilingual;
  summary: Bilingual;
  status: ReleaseStatus;
  /** ISO instant; set when scheduled or published. */
  publishAt: string | null;
  portals: Portal[];
  /** One experience for every portal, or a separate one per portal. */
  contentMode: 'shared' | 'per_portal';
  screens: Screen[];
  screensByPortal: Partial<Record<Portal, Screen[]>>;
  /** `labels` keeps the picked workspace names for display; ids are what the server targets. */
  audience:
    | { scope: 'all' }
    | {
        scope: 'workspaces';
        workspaceIds: string[];
        labels: Record<string, string>;
      };
  presentation: Presentation;
  delivery: Delivery;
  dismissal: Dismissal;
  tourIds: string[];
  template: TemplateId;
  updatedAt: string;
  /** Viewer-specific runtime state; present only on eligible release reads. */
  viewerState?: {
    seenAt: string | null;
    dismissedAt: string | null;
    finishedAt: string | null;
    tourCompletedAt: string | null;
    lastStep: number | null;
    /** It went out before this person joined: in the list, but never as something new. */
    before?: boolean;
  } | null;
};

/** What people did with an update. Everybody counts once. */
export type Reach = {
  views: number;
  dismissals: number;
  completions: number;
  tour_completions: number;
  drop_off_step: number | null;
};

/** An update as the platform owner's catalog has it. */
export type StoredRelease = Release & {
  /** Goes up with every write; a write made from an older one is refused. */
  revision: number;
  /** The time it was planned for before it went back to being a draft. */
  plannedAt: string | null;
  reach: Reach | null;
};

export type Placement = 'auto' | 'top' | 'bottom' | 'start' | 'end';

export type TourStep = {
  id: string;
  /** App path the step lives on; the runner navigates there first. */
  path: string;
  /** `data-tour` value; null = centred step with no spotlight. */
  anchor: string | null;
  title: Bilingual;
  body: Bilingual;
  placement: Placement;
  spotlight: boolean;
  /** Wait for the person to click the highlighted element instead of Next. Never on consequential controls. */
  waitForClick: boolean;
  /** Skip safely when the element is missing (otherwise show the step centred). */
  optional: boolean;
};

export type Tour = {
  id: string;
  name: string;
  portal: Portal;
  steps: TourStep[];
  updatedAt: string;
};

/** A tour as the platform owner's catalog has it. People only ever get the tour itself. */
export type StoredTour = Tour & {
  /** Goes up with every write; a save made from an older one is refused. */
  revision: number;
  /** Changes to a tour people already have, not sent to them yet. */
  draft: Tour | null;
};

/* ---------------------------------------------------------------------------------------------- */

let seq = 0;
/** Stable-enough client id for drafts; the backend assigns real ids (PO-BG-14). */
export function uid(prefix: string): string {
  seq += 1;
  const rand =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${rand}${seq}`;
}

export function newBlock(type: BlockType): Block {
  const id = uid('b');
  switch (type) {
    case 'heading':
    case 'text':
      return { id, type, text: blank() };
    case 'image':
      return { id, type, src: '', alt: blank() };
    case 'compare':
      return {
        id,
        type,
        before: '',
        after: '',
        beforeLabel: { en: 'Before', ar: 'قبل' },
        afterLabel: { en: 'After', ar: 'بعد' },
        alt: blank(),
        position: 50,
      };
    case 'video':
      return { id, type, src: '', caption: blank() };
    case 'highlights':
      return {
        id,
        type,
        items: [
          { id: uid('h'), icon: 'sparkles', title: blank(), body: blank() },
        ],
      };
    case 'divider':
      return { id, type };
    case 'buttons':
      return {
        id,
        type,
        primary: {
          label: { en: 'Got it', ar: 'تمام' },
          action: { kind: 'close' },
        },
        secondary: null,
      };
  }
}

/** Deep copy with fresh ids, for duplicating blocks and screens. */
export function cloneBlock(block: Block): Block {
  const copy = structuredClone(block);
  copy.id = uid('b');
  if (copy.type === 'highlights')
    copy.items = copy.items.map((item) => ({ ...item, id: uid('h') }));
  return copy;
}

export function cloneScreen(screen: Screen): Screen {
  return { id: uid('s'), blocks: screen.blocks.map(cloneBlock) };
}

/** Move one item; out-of-range moves return the same list. */
export function move<T>(list: readonly T[], from: number, to: number): T[] {
  if (
    from < 0 ||
    from >= list.length ||
    to < 0 ||
    to >= list.length ||
    from === to
  )
    return [...list];
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item as T);
  return next;
}

/* Templates ------------------------------------------------------------------------------------ */

export const TEMPLATES = [
  'simple',
  'feature',
  'compare',
  'redesign',
  'interactive',
  'important',
] as const;
export type TemplateId = (typeof TEMPLATES)[number] | 'blank';

const L = (en: string, ar: string): Bilingual => ({ en, ar });

function screen(...blocks: Block[]): Screen {
  return { id: uid('s'), blocks };
}

function heading(en: string, ar: string): Block {
  return { id: uid('b'), type: 'heading', text: L(en, ar) };
}
function text(en: string, ar: string): Block {
  return { id: uid('b'), type: 'text', text: L(en, ar) };
}
function buttons(
  primary: [string, string, ButtonAction],
  secondary?: [string, string, ButtonAction],
): Block {
  return {
    id: uid('b'),
    type: 'buttons',
    primary: { label: L(primary[0], primary[1]), action: primary[2] },
    secondary: secondary
      ? { label: L(secondary[0], secondary[1]), action: secondary[2] }
      : null,
  };
}

/** Starting screens per template. Placeholder copy is meant to be replaced. */
export function templateScreens(template: TemplateId): Screen[] {
  const next: ButtonAction = { kind: 'next' };
  const close: ButtonAction = { kind: 'close' };
  switch (template) {
    case 'simple':
      return [
        screen(
          heading('A small improvement', 'تحسين صغير'),
          text(
            'Say what changed and why it helps, in one or two sentences.',
            'قول إيه اللي اتغيّر وبيفيد في إيه، في جملة أو اتنين.',
          ),
          buttons(['Got it', 'تمام', close]),
        ),
      ];
    case 'feature':
      return [
        screen(
          heading('Something new', 'حاجة جديدة'),
          text(
            'Introduce the feature and who it is for.',
            'عرّف الميزة وهي لمين.',
          ),
          {
            id: uid('b'),
            type: 'highlights',
            items: [
              {
                id: uid('h'),
                icon: 'sparkles',
                title: L('What it does', 'بتعمل إيه'),
                body: blank(),
              },
              {
                id: uid('h'),
                icon: 'zap',
                title: L('Why it is faster', 'ليه أسرع'),
                body: blank(),
              },
            ],
          },
          buttons(['Got it', 'تمام', close]),
        ),
      ];
    case 'compare':
      return [
        screen(
          heading('Before and after', 'قبل وبعد'),
          newBlock('compare'),
          buttons(['Got it', 'تمام', close]),
        ),
      ];
    case 'redesign':
      return [
        screen(
          heading('A fresh look', 'شكل جديد'),
          text(
            'Explain what was redesigned and what stayed the same.',
            'اشرح إيه اللي اتعمل من جديد وإيه اللي فضل زي ما هو.',
          ),
          buttons(['Next', 'التالي', next], ['Maybe later', 'بعدين', close]),
        ),
        screen(newBlock('compare'), buttons(['Next', 'التالي', next])),
        screen(
          heading('Try it now', 'جرّبه دلوقتي'),
          text(
            'Open the new page and we will show you around.',
            'افتح الصفحة الجديدة وهنفرّجك عليها.',
          ),
          buttons(
            ['Show me', 'ورّيني', { kind: 'tour', tourId: '' }],
            ['Maybe later', 'بعدين', close],
          ),
        ),
      ];
    case 'interactive':
      return [
        screen(
          heading('Let us show you', 'خليني أفرّجك'),
          text(
            'A short guided tour of the new feature.',
            'جولة قصيرة في الميزة الجديدة.',
          ),
          buttons(
            ['Start the tour', 'ابدأ الجولة', { kind: 'tour', tourId: '' }],
            ['Maybe later', 'بعدين', close],
          ),
        ),
      ];
    case 'important':
      return [
        screen(
          heading('Important', 'مهم'),
          text(
            'Say exactly what people need to know or do, and by when.',
            'قول بالظبط الناس محتاجة تعرف أو تعمل إيه، ولحد إمتى.',
          ),
          buttons(['I understand', 'فهمت', close]),
        ),
      ];
    case 'blank':
      return [screen(heading('', ''), buttons(['Got it', 'تمام', close]))];
  }
}

export function newRelease(template: TemplateId, now: Date): Release {
  return {
    id: uid('r'),
    version: '',
    title: blank(),
    summary: blank(),
    status: 'draft',
    publishAt: null,
    portals: ['trainer'],
    contentMode: 'shared',
    screens: templateScreens(template),
    screensByPortal: {},
    audience: { scope: 'all' },
    presentation: 'modal',
    delivery: 'automatic',
    dismissal: template === 'important' ? 'until_finished' : 'once',
    tourIds: [],
    template,
    updatedAt: now.toISOString(),
  };
}

export function duplicateRelease(release: Release, now: Date): Release {
  const byPortal: Partial<Record<Portal, Screen[]>> = {};
  for (const portal of PORTALS) {
    const list = release.screensByPortal[portal];
    if (list) byPortal[portal] = list.map(cloneScreen);
  }
  return {
    ...structuredClone(release),
    id: uid('r'),
    version: '',
    status: 'draft',
    publishAt: null,
    screens: release.screens.map(cloneScreen),
    screensByPortal: byPortal,
    updatedAt: now.toISOString(),
  };
}

/** The screens a given portal sees. */
export function screensFor(release: Release, portal: Portal): Screen[] {
  if (release.contentMode === 'shared') return release.screens;
  return release.screensByPortal[portal] ?? release.screens;
}

/* What stops an update from going out is in lib/releases/model.ts, for the page and the server alike. */

export const VERSION = /^\d{1,4}(\.\d{1,4}){0,3}([-+][0-9A-Za-z.]{1,20})?$/;

/** What the library shows: a scheduled release past its time reads as published. */
export function effectiveStatus(release: Release, now: Date): ReleaseStatus {
  if (
    release.status === 'scheduled' &&
    release.publishAt &&
    new Date(release.publishAt) <= now
  )
    return 'published';
  return release.status;
}

/* Tours ---------------------------------------------------------------------------------------- */

export function newTourStep(path: string, anchor: string | null): TourStep {
  return {
    id: uid('t'),
    path,
    anchor,
    title: blank(),
    body: blank(),
    placement: 'auto',
    spotlight: anchor !== null,
    waitForClick: false,
    optional: true,
  };
}

export type TourIssue = 'name' | 'steps' | 'step_text' | 'step_path';

export function validateTour(tour: Tour): TourIssue[] {
  const issues: TourIssue[] = [];
  if (!tour.name.trim()) issues.push('name');
  if (tour.steps.length === 0) issues.push('steps');
  if (tour.steps.some((s) => !s.title.en.trim() || !s.title.ar.trim()))
    issues.push('step_text');
  if (tour.steps.some((s) => !s.path.startsWith('/'))) issues.push('step_path');
  return issues;
}

/** Anchor names: lowercase words joined by dashes, namespaced by area (`wl-add-exercise`). */
export const ANCHOR = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
