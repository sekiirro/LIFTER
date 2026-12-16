'use client';

/*
 * Release editor (P10-3): screens rail · live canvas · inspector. The canvas is the real
 * announcement runtime, so what is edited is exactly what people will see. Advanced settings
 * (audience, delivery) sit one tab deeper than the content (progressive disclosure).
 */
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  Copy,
  Heading,
  Image as ImageIcon,
  LayoutList,
  Minus,
  MousePointerClick,
  Play,
  Plus,
  SplitSquareHorizontal,
  Text as TextIcon,
  Trash2,
  Video,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  BLOCK_TYPES,
  PORTALS,
  cloneBlock,
  cloneScreen,
  move,
  newBlock,
  screensFor,
  uid,
  type BlockType,
  type Delivery,
  type Dismissal,
  type Portal,
  type Presentation,
  type Release,
  type Screen,
  type Tour,
} from '../../../lib/platform-owner/releases';
import {
  blockKey,
  fillR,
  portalKey,
  portalOneKey,
  type ReleasesCopy,
} from '../../../lib/platform-owner/releases-copy';
import { Button } from '../../ds/Button';
import { SegmentedControl } from '../../ds/SegmentedControl';
import { TextField } from '../../ds/TextField';
import { Toggle } from '../../ds/Toggle';
import { releaseReachAction } from '../../../app/(app)/(gated)/studio/releases/actions';
import { BlockEditor } from './BlockEditor';
import { PreviewStage, type Device } from './PreviewStage';
import { BilingualField, ChipToggles, IconButton } from './studio-kit';

const BLOCK_ICON: Record<BlockType, LucideIcon> = {
  heading: Heading,
  text: TextIcon,
  image: ImageIcon,
  compare: SplitSquareHorizontal,
  video: Video,
  highlights: LayoutList,
  divider: Minus,
  buttons: MousePointerClick,
};

type Tab = 'details' | 'screen' | 'audience' | 'delivery';

export type WorkspaceSearch = (
  text: string,
) => Promise<{ id: string; label: string }[]>;

function WorkspacePicker({
  release,
  onChange,
  c,
  search,
}: {
  release: Release;
  onChange: (next: Release) => void;
  c: ReleasesCopy;
  search: WorkspaceSearch;
}) {
  const [text, setText] = useState('');
  const [results, setResults] = useState<{ id: string; label: string }[]>([]);
  const audience =
    release.audience.scope === 'workspaces' ? release.audience : null;
  const run = async (value: string) => {
    setText(value);
    setResults(value.trim().length >= 2 ? await search(value.trim()) : []);
  };
  return (
    <div className="grid gap-3">
      <SegmentedControl<'all' | 'workspaces'>
        aria-label={c.workspacesScope}
        size="sm"
        value={release.audience.scope}
        onValueChange={(scope) =>
          onChange({
            ...release,
            audience:
              scope === 'all'
                ? { scope }
                : { scope, workspaceIds: [], labels: {} },
          })
        }
        segments={[
          { value: 'all', label: c.scopeAll },
          { value: 'workspaces', label: c.scopeSome },
        ]}
      />
      {audience ? (
        <>
          <TextField
            size="md"
            label={c.findWorkspace}
            value={text}
            onChange={(e) => void run(e.target.value)}
          />
          {results.length ? (
            <ul className="rs-results">
              {results.map((w) => {
                const on = audience.workspaceIds.includes(w.id);
                return (
                  <li key={w.id}>
                    <button
                      type="button"
                      className="rs-result"
                      aria-pressed={on}
                      onClick={() =>
                        onChange({
                          ...release,
                          audience: on
                            ? {
                                ...audience,
                                workspaceIds: audience.workspaceIds.filter(
                                  (id) => id !== w.id,
                                ),
                              }
                            : {
                                ...audience,
                                workspaceIds: [...audience.workspaceIds, w.id],
                                labels: { ...audience.labels, [w.id]: w.label },
                              },
                        })
                      }
                    >
                      <bdi>{w.label}</bdi>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : null}
          {audience.workspaceIds.length ? (
            <div className="rs-chips">
              {audience.workspaceIds.map((id) => (
                <button
                  key={id}
                  type="button"
                  className="rs-chip"
                  aria-pressed
                  onClick={() =>
                    onChange({
                      ...release,
                      audience: {
                        ...audience,
                        workspaceIds: audience.workspaceIds.filter(
                          (x) => x !== id,
                        ),
                      },
                    })
                  }
                >
                  <bdi>{audience.labels[id] ?? id}</bdi> ×
                </button>
              ))}
            </div>
          ) : (
            <p className="m-0 text-footnote text-label-secondary">
              {c.noWorkspacePicked}
            </p>
          )}
        </>
      ) : null}
    </div>
  );
}

export function ReleaseEditor({
  release,
  onChange,
  onBack,
  onPublish,
  onDuplicate,
  tours,
  c,
  locale,
  search,
  statusLabel,
  uploadMedia,
}: {
  release: Release;
  onChange: (next: Release) => void;
  onBack: () => void;
  onPublish: () => void;
  onDuplicate: () => void;
  tours: Tour[];
  c: ReleasesCopy;
  locale: 'en' | 'ar';
  search: WorkspaceSearch;
  statusLabel: string;
  uploadMedia?: (dataUrl: string) => Promise<string | null>;
}) {
  const [tab, setTab] = useState<Tab>('screen');
  const [reach, setReach] = useState<{
    views: number;
    dismissals: number;
    completions: number;
    tour_completions: number;
    drop_off_step: number | null;
  } | null>(null);
  useEffect(() => {
    let live = true;
    void releaseReachAction(release.id).then((result) => {
      if (live && result.ok) setReach(result.reach);
    });
    return () => {
      live = false;
    };
  }, [release.id]);
  const [screenIndex, setScreenIndex] = useState(0);
  const [editPortal, setEditPortal] = useState<Portal>(
    release.portals[0] ?? 'trainer',
  );
  const [previewPortal, setPreviewPortal] = useState<Portal>(
    release.portals[0] ?? 'trainer',
  );
  const [previewLocale, setPreviewLocale] = useState<'en' | 'ar'>(locale);
  const [device, setDevice] = useState<Device>('desktop');
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [journey, setJourney] = useState(false);
  const [adding, setAdding] = useState(false);

  const perPortal = release.contentMode === 'per_portal';
  const portal = perPortal ? editPortal : previewPortal;
  const screens = screensFor(release, portal);
  const index = Math.min(screenIndex, Math.max(screens.length - 1, 0));
  const current = screens[index];
  const locked =
    release.status === 'published' || release.status === 'archived';

  const setScreens = (next: Screen[]) => {
    if (!perPortal) return onChange({ ...release, screens: next });
    onChange({
      ...release,
      screensByPortal: { ...release.screensByPortal, [editPortal]: next },
    });
  };
  const setCurrent = (next: Screen) =>
    setScreens(screens.map((s, i) => (i === index ? next : s)));

  const portalOptions = PORTALS.map((p) => ({
    value: p,
    label: c[portalKey(p)],
  }));
  const previewPortals = release.portals.length
    ? release.portals
    : (['trainer'] as Portal[]);

  return (
    <div className="rs-editor">
      <header className="rs-editor-head">
        <button type="button" className="rs-back" onClick={onBack}>
          <ChevronLeft size={18} aria-hidden className="po-flip" /> {c.releases}
        </button>
        <div className="grid min-w-0">
          <h1 className="m-0 truncate text-title-2 text-label">
            {(locale === 'ar' ? release.title.ar : release.title.en) ||
              c.untitled}
          </h1>
          <span className="text-footnote text-label-secondary">
            {release.version || c.noVersion} · {statusLabel}
          </span>
        </div>
        <div className="rs-head-actions">
          <Button
            variant="gray"
            size="md"
            shape="capsule"
            onClick={onDuplicate}
          >
            <Copy size={15} aria-hidden /> {c.duplicate}
          </Button>
          <Button
            size="md"
            shape="capsule"
            onClick={onPublish}
            disabled={locked}
          >
            {c.publish}
          </Button>
        </div>
      </header>

      <div className="rs-grid">
        {/* Screens rail */}
        <nav className="rs-rail" aria-label={c.screens}>
          {perPortal ? (
            <label className="grid gap-1">
              <span className="text-footnote text-label-secondary">
                {c.editingFor}
              </span>
              <select
                className="rs-select"
                value={editPortal}
                onChange={(e) => {
                  setEditPortal(e.target.value as Portal);
                  setPreviewPortal(e.target.value as Portal);
                  setScreenIndex(0);
                }}
              >
                {release.portals.map((p) => (
                  <option key={p} value={p}>
                    {c[portalKey(p)]}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <ol className="rs-screens">
            {screens.map((s, i) => {
              const head = s.blocks.find((b) => b.type === 'heading');
              const title =
                head && head.type === 'heading'
                  ? locale === 'ar'
                    ? head.text.ar
                    : head.text.en
                  : '';
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    className="rs-screen"
                    aria-current={i === index || undefined}
                    onClick={() => {
                      setScreenIndex(i);
                      setJourney(false);
                      setTab('screen');
                    }}
                  >
                    <span className="rs-screen-n tabular-nums">{i + 1}</span>
                    <span className="grid min-w-0 gap-1">
                      <span className="truncate text-subheadline font-semibold text-label">
                        {title || fillR(c.screenN, { n: i + 1 })}
                      </span>
                      <span className="rs-screen-icons" aria-hidden>
                        {s.blocks.map((b) => {
                          const Icon = BLOCK_ICON[b.type];
                          return <Icon key={b.id} size={12} />;
                        })}
                      </span>
                    </span>
                  </button>
                  {i === index && !locked ? (
                    <span className="rs-screen-tools">
                      <IconButton
                        label={c.moveUp}
                        disabled={i === 0}
                        onClick={() => (
                          setScreens(move(screens, i, i - 1)),
                          setScreenIndex(i - 1)
                        )}
                      >
                        <ArrowUp size={14} aria-hidden />
                      </IconButton>
                      <IconButton
                        label={c.moveDown}
                        disabled={i === screens.length - 1}
                        onClick={() => (
                          setScreens(move(screens, i, i + 1)),
                          setScreenIndex(i + 1)
                        )}
                      >
                        <ArrowDown size={14} aria-hidden />
                      </IconButton>
                      <IconButton
                        label={c.duplicateScreen}
                        onClick={() => {
                          const next = [...screens];
                          next.splice(i + 1, 0, cloneScreen(s));
                          setScreens(next);
                          setScreenIndex(i + 1);
                        }}
                      >
                        <Copy size={14} aria-hidden />
                      </IconButton>
                      <IconButton
                        label={c.deleteScreen}
                        tone="danger"
                        disabled={screens.length === 1}
                        onClick={() => {
                          setScreens(screens.filter((_, j) => j !== i));
                          setScreenIndex(Math.max(0, i - 1));
                        }}
                      >
                        <Trash2 size={14} aria-hidden />
                      </IconButton>
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ol>
          <button
            type="button"
            className="rs-add"
            disabled={locked}
            onClick={() => {
              setScreens([
                ...screens,
                {
                  id: uid('s'),
                  blocks: [newBlock('heading'), newBlock('buttons')],
                },
              ]);
              setScreenIndex(screens.length);
              setTab('screen');
            }}
          >
            <Plus size={14} aria-hidden /> {c.addScreen}
          </button>
        </nav>

        {/* Live canvas + preview matrix */}
        <section className="rs-canvas" aria-label={c.preview}>
          <div className="rs-matrix">
            <select
              className="rs-select rs-select-sm"
              aria-label={c.portals}
              value={previewPortal}
              onChange={(e) => {
                setPreviewPortal(e.target.value as Portal);
                if (perPortal) setEditPortal(e.target.value as Portal);
              }}
            >
              {previewPortals.map((p) => (
                <option key={p} value={p}>
                  {c[portalOneKey(p)]}
                </option>
              ))}
            </select>
            <SegmentedControl<'en' | 'ar'>
              aria-label={c.english}
              size="sm"
              value={previewLocale}
              onValueChange={setPreviewLocale}
              segments={[
                { value: 'en', label: 'EN' },
                { value: 'ar', label: 'ع' },
              ]}
            />
            <SegmentedControl<Device>
              aria-label={c.deviceLabel}
              size="sm"
              value={device}
              onValueChange={setDevice}
              segments={[
                { value: 'desktop', label: c.device_desktop },
                { value: 'tablet', label: c.device_tablet },
                { value: 'phone', label: c.device_phone },
              ]}
            />
            <SegmentedControl<'light' | 'dark'>
              aria-label={c.themeLabel}
              size="sm"
              value={theme}
              onValueChange={setTheme}
              segments={[
                { value: 'light', label: c.light },
                { value: 'dark', label: c.dark },
              ]}
            />
            <Button
              variant={journey ? 'filled' : 'tinted'}
              size="sm"
              shape="capsule"
              onClick={() => setJourney((j) => !j)}
            >
              <Play size={13} aria-hidden /> {c.previewJourney}
            </Button>
          </div>
          <PreviewStage
            key={`${journey ? 'journey' : 'screen'}:${previewPortal}`}
            release={release}
            portal={previewPortal}
            locale={previewLocale}
            device={device}
            theme={theme}
            tours={tours}
            c={c}
            screenIndex={index}
            journey={journey}
            onScreenChange={journey ? undefined : setScreenIndex}
          />
          <p className="m-0 text-footnote text-label-secondary">
            {c.previewNote}
          </p>
        </section>

        {/* Inspector */}
        <aside className="rs-inspector">
          <SegmentedControl<Tab>
            aria-label={c.tabScreen}
            size="sm"
            value={tab}
            onValueChange={setTab}
            segments={[
              { value: 'screen', label: c.tabScreen },
              { value: 'details', label: c.tabDetails },
              { value: 'audience', label: c.tabAudience },
              { value: 'delivery', label: c.tabDelivery },
            ]}
          />
          {locked ? (
            <p className="rs-locked m-0 text-footnote text-label-secondary">
              {c.lockedNote}
            </p>
          ) : null}
          <fieldset className="rs-inspector-body" disabled={locked}>
            {tab === 'details' ? (
              <div className="grid gap-4">
                <TextField
                  size="md"
                  label={c.version}
                  hint={c.versionHint}
                  dir="ltr"
                  value={release.version}
                  onChange={(e) =>
                    onChange({ ...release, version: e.target.value })
                  }
                />
                <BilingualField
                  value={release.title}
                  labels={[c.titleEn, c.titleAr]}
                  onChange={(title) => onChange({ ...release, title })}
                />
                <BilingualField
                  value={release.summary}
                  multiline
                  hint={c.summaryHint}
                  labels={[c.summaryEn, c.summaryAr]}
                  onChange={(summary) => onChange({ ...release, summary })}
                />
                {reach ? (
                  <div
                    className="rs-sub grid grid-cols-2 gap-3"
                    aria-label={c.analytics}
                  >
                    {[
                      [locale === 'ar' ? 'المشاهدات' : 'Views', reach.views],
                      [
                        locale === 'ar' ? 'تأجيلات' : 'Dismissals',
                        reach.dismissals,
                      ],
                      [
                        locale === 'ar' ? 'إكمال الإعلان' : 'Completions',
                        reach.completions,
                      ],
                      [
                        locale === 'ar' ? 'آخر خطوة' : 'Last step',
                        reach.drop_off_step ?? '—',
                      ],
                    ].map(([label, value]) => (
                      <div key={String(label)} className="grid gap-1">
                        <span className="text-footnote text-label-secondary">
                          {label}
                        </span>
                        <strong className="text-title-3 tabular-nums text-label">
                          {value}
                        </strong>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}

            {tab === 'screen' && current ? (
              <div className="grid gap-3">
                {current.blocks.length === 0 ? (
                  <p className="m-0 text-subheadline text-label-secondary">
                    {c.noBlocks}
                  </p>
                ) : null}
                {current.blocks.map((block, i) => (
                  <BlockEditor
                    key={block.id}
                    block={block}
                    c={c}
                    tours={tours}
                    portal={portal}
                    locale={locale}
                    uploadMedia={uploadMedia}
                    first={i === 0}
                    last={i === current.blocks.length - 1}
                    onChange={(next) =>
                      setCurrent({
                        ...current,
                        blocks: current.blocks.map((b, j) =>
                          j === i ? next : b,
                        ),
                      })
                    }
                    onMove={(dir) =>
                      setCurrent({
                        ...current,
                        blocks: move(current.blocks, i, i + dir),
                      })
                    }
                    onDuplicate={() => {
                      const blocks = [...current.blocks];
                      blocks.splice(i + 1, 0, cloneBlock(block));
                      setCurrent({ ...current, blocks });
                    }}
                    onRemove={() =>
                      setCurrent({
                        ...current,
                        blocks: current.blocks.filter((_, j) => j !== i),
                      })
                    }
                  />
                ))}
                {adding ? (
                  <div
                    className="rs-block-menu"
                    role="group"
                    aria-label={c.addBlock}
                  >
                    {BLOCK_TYPES.map((type) => {
                      const Icon = BLOCK_ICON[type];
                      return (
                        <button
                          key={type}
                          type="button"
                          className="rs-block-option"
                          onClick={() => {
                            // Buttons stay last on a screen; new content goes above them.
                            const at = current.blocks.findIndex(
                              (b) => b.type === 'buttons',
                            );
                            const blocks = [...current.blocks];
                            blocks.splice(
                              at === -1 || type === 'buttons'
                                ? blocks.length
                                : at,
                              0,
                              newBlock(type),
                            );
                            setCurrent({ ...current, blocks });
                            setAdding(false);
                          }}
                        >
                          <Icon size={16} aria-hidden />
                          <span>{c[blockKey(type)]}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <button
                    type="button"
                    className="rs-add"
                    onClick={() => setAdding(true)}
                  >
                    <Plus size={14} aria-hidden /> {c.addBlock}
                  </button>
                )}
              </div>
            ) : null}

            {tab === 'audience' ? (
              <div className="grid gap-5">
                <ChipToggles<Portal>
                  label={c.portals}
                  options={portalOptions}
                  value={release.portals}
                  onChange={(portals) => {
                    onChange({ ...release, portals });
                    if (portals[0] && !portals.includes(previewPortal))
                      setPreviewPortal(portals[0]);
                    if (portals[0] && !portals.includes(editPortal))
                      setEditPortal(portals[0]);
                  }}
                />
                <div className="grid gap-2">
                  <span className="text-subheadline text-label-secondary">
                    {c.contentMode}
                  </span>
                  <SegmentedControl<'shared' | 'per_portal'>
                    aria-label={c.contentMode}
                    size="sm"
                    value={release.contentMode}
                    onValueChange={(contentMode) => {
                      // Switching to per-portal starts every portal from the shared screens.
                      const byPortal = { ...release.screensByPortal };
                      if (contentMode === 'per_portal')
                        for (const p of release.portals)
                          byPortal[p] ??= release.screens.map(cloneScreen);
                      onChange({
                        ...release,
                        contentMode,
                        screensByPortal: byPortal,
                      });
                      setScreenIndex(0);
                    }}
                    segments={[
                      { value: 'shared', label: c.contentShared },
                      { value: 'per_portal', label: c.contentPerPortal },
                    ]}
                  />
                </div>
                <div className="grid gap-2">
                  <span className="text-subheadline text-label-secondary">
                    {c.workspacesScope}
                  </span>
                  <WorkspacePicker
                    release={release}
                    onChange={onChange}
                    c={c}
                    search={search}
                  />
                </div>
              </div>
            ) : null}

            {tab === 'delivery' ? (
              <div className="grid gap-5">
                <div className="grid gap-2">
                  <span className="text-subheadline text-label-secondary">
                    {c.presentation}
                  </span>
                  <div
                    className="rs-pres"
                    role="radiogroup"
                    aria-label={c.presentation}
                  >
                    {(['modal', 'sheet', 'spotlight'] as Presentation[]).map(
                      (p) => (
                        <button
                          key={p}
                          type="button"
                          role="radio"
                          aria-checked={release.presentation === p}
                          className="rs-pres-option"
                          data-kind={p}
                          onClick={() =>
                            onChange({ ...release, presentation: p })
                          }
                        >
                          <span className="rs-pres-art" aria-hidden>
                            <span />
                          </span>
                          <span className="text-footnote font-semibold">
                            {c[`pres_${p}`]}
                          </span>
                        </button>
                      ),
                    )}
                  </div>
                </div>
                <div className="grid gap-2">
                  <span className="text-subheadline text-label-secondary">
                    {c.delivery}
                  </span>
                  <SegmentedControl<Delivery>
                    aria-label={c.delivery}
                    size="sm"
                    value={release.delivery}
                    onValueChange={(delivery) =>
                      onChange({ ...release, delivery })
                    }
                    segments={[
                      { value: 'automatic', label: c.del_automatic },
                      { value: 'history', label: c.del_history },
                    ]}
                  />
                </div>
                {release.delivery === 'automatic' ? (
                  <div className="grid gap-2">
                    <span className="text-subheadline text-label-secondary">
                      {c.dismissal}
                    </span>
                    <SegmentedControl<Dismissal>
                      aria-label={c.dismissal}
                      size="sm"
                      value={release.dismissal}
                      onValueChange={(dismissal) =>
                        onChange({ ...release, dismissal })
                      }
                      segments={[
                        { value: 'once', label: c.dis_once },
                        {
                          value: 'until_finished',
                          label: c.dis_until_finished,
                        },
                      ]}
                    />
                  </div>
                ) : null}
                <div className="grid gap-2">
                  <span className="text-subheadline text-label-secondary">
                    {c.linkedTours}
                  </span>
                  {tours.length === 0 ? (
                    <p className="m-0 text-footnote text-label-secondary">
                      {c.noTours}
                    </p>
                  ) : (
                    <div className="grid gap-1">
                      {tours.map((t) => (
                        <Toggle
                          key={t.id}
                          label={t.name || c.untitledTour}
                          description={c[portalKey(t.portal)]}
                          checked={release.tourIds.includes(t.id)}
                          onCheckedChange={(on) =>
                            onChange({
                              ...release,
                              tourIds: on
                                ? [...release.tourIds, t.id]
                                : release.tourIds.filter((x) => x !== t.id),
                            })
                          }
                        />
                      ))}
                    </div>
                  )}
                  <p className="m-0 text-footnote text-label-secondary">
                    {c.linkedToursHint}
                  </p>
                </div>
              </div>
            ) : null}
          </fieldset>
        </aside>
      </div>
    </div>
  );
}
