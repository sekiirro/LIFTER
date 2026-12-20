'use client';

/*
 * Changelog Studio (P10-3). Library of releases → template picker → editor → publish.
 * Two modes, never mixed:
 *  - `preview` (showcase): synthetic releases; publish/schedule are simulated.
 *  - `local` (real PO route): drafts are kept in this browser only and publishing is
 *    unavailable until release storage exists (PO-BG-14). The page says so plainly.
 */
import {
  Archive,
  ArchiveRestore,
  Copy,
  FilePlus2,
  Megaphone,
  Plus,
  Sparkles,
  SplitSquareHorizontal,
  Wand2,
  TriangleAlert,
  Route,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { searchWorkspacesAction } from '../../../app/(app)/(gated)/team/po-actions';
import {
  TEMPLATES,
  duplicateRelease,
  effectiveStatus,
  newRelease,
  validateRelease,
  type Release,
  type ReleaseStatus,
  type TemplateId,
  type Tour,
} from '../../../lib/platform-owner/releases';
import {
  fillR,
  portalOneKey,
  releasesCopy,
  templateKey,
} from '../../../lib/platform-owner/releases-copy';
import {
  loadLocalReleases,
  loadLocalTours,
  saveLocalReleases,
  serverReleaseStore,
} from '../../../lib/platform-owner/release-store';
import { Button } from '../../ds/Button';
import { PageHeader } from '../../ds/PageHeader';
import { SegmentedControl } from '../../ds/SegmentedControl';
import { TextField } from '../../ds/TextField';
import { useShellCopy } from '../../shell/wo/hooks';
import { AlertNotification } from '../../ui/AlertNotification';
import { ResponsiveDialog } from '../../ui/ResponsiveDialog';
import { WaitingNote } from '../workspaces/WaitingNote';
import { AdaptiveSegments } from '../shell/AdaptiveSegments';
import { ReleaseEditor, type WorkspaceSearch } from './ReleaseEditor';
import '../workspaces/workspaces.css';
import './release-studio.css';

type Filter = 'all' | ReleaseStatus;

const TEMPLATE_ICON: Record<TemplateId, LucideIcon> = {
  blank: FilePlus2,
  simple: Sparkles,
  feature: Wand2,
  compare: SplitSquareHorizontal,
  redesign: Megaphone,
  interactive: Route,
  important: TriangleAlert,
};

/** Cairo wall time "YYYY-MM-DDTHH:mm" → ISO instant (Cairo is UTC+2 or +3 with DST). */
function cairoToIso(local: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return null;
  const guess = new Date(`${local}:00Z`);
  const offsetFor = (d: Date) => {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Africa/Cairo',
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).formatToParts(d);
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
    const asUtc = Date.UTC(
      get('year'),
      get('month') - 1,
      get('day'),
      get('hour'),
      get('minute'),
    );
    return asUtc - d.getTime();
  };
  return new Date(guess.getTime() - offsetFor(guess)).toISOString();
}

export function ReleaseStudio({
  mode,
  initialReleases = [],
  initialTours = [],
  initialError = null,
  previewWorkspaces = [],
}: {
  mode: 'preview' | 'local' | 'server';
  initialReleases?: Release[];
  initialTours?: Tour[];
  initialError?: string | null;
  previewWorkspaces?: { id: string; label: string }[];
}) {
  const { locale, dir } = useShellCopy();
  const c = releasesCopy(locale);
  const [releases, setReleases] = useState<Release[]>(initialReleases);
  const [tours, setTours] = useState<Tour[]>(initialTours);
  const [loaded, setLoaded] = useState(mode !== 'local');
  const [filter, setFilter] = useState<Filter>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [when, setWhen] = useState<'now' | 'later'>('now');
  const [at, setAt] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [saveFailed, setSaveFailed] = useState(initialError !== null);
  const [serverError, setServerError] = useState<string | null>(initialError);
  const prevServerReleases = useRef(initialReleases);
  const now = useMemo(() => new Date(), [releases]); // eslint-disable-line react-hooks/exhaustive-deps

  // Local mode: drafts live in this browser (PO-BG-14).
  useEffect(() => {
    if (mode !== 'local') return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read browser-only drafts after hydration (PO-BG-14)
    setReleases(loadLocalReleases());
    setTours(loadLocalTours());
    setLoaded(true);
  }, [mode]);
  useEffect(() => {
    if (mode !== 'server' || !loaded) return;
    if (prevServerReleases.current === releases) return;
    const prev = prevServerReleases.current;
    prevServerReleases.current = releases;
    const changed = releases.filter((r) => !prev.includes(r));
    if (changed.length === 0) return;
    const timer = window.setTimeout(() => {
      void Promise.all(
        changed.map((release) => serverReleaseStore.saveRelease(release)),
      ).then((results) => {
        setSaveFailed(results.some((result) => !result.ok));
        const failed = results.find((result) => !result.ok);
        setServerError(failed && !failed.ok ? failed.code : null);
      });
    }, 450);
    return () => window.clearTimeout(timer);
  }, [mode, loaded, releases]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reflects the browser storage write result
    if (mode === 'local' && loaded) setSaveFailed(!saveLocalReleases(releases));
  }, [mode, loaded, releases]);
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(id);
  }, [toast]);

  const search: WorkspaceSearch = async (text) => {
    if (mode === 'preview') {
      const q = text.toLocaleLowerCase();
      return previewWorkspaces
        .filter((w) => w.label.toLocaleLowerCase().includes(q))
        .slice(0, 8);
    }
    const result = await searchWorkspacesAction(text);
    return result.status === 'ok'
      ? result.hits.map((w) => ({ id: w.id, label: w.name }))
      : [];
  };

  const open = releases.find((r) => r.id === openId) ?? null;
  const update = (next: Release) =>
    setReleases((list) =>
      list.map((r) =>
        r.id === next.id ? { ...next, updatedAt: new Date().toISOString() } : r,
      ),
    );

  const statusText = (r: Release) => c[`status_${effectiveStatus(r, now)}`];
  const dateFmt = new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB',
    {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Africa/Cairo',
    },
  );
  const when_ = (r: Release) => {
    const s = effectiveStatus(r, now);
    if (s === 'scheduled' && r.publishAt)
      return fillR(c.goesLive, { date: dateFmt.format(new Date(r.publishAt)) });
    if (s === 'published' && r.publishAt)
      return fillR(c.wentLive, { date: dateFmt.format(new Date(r.publishAt)) });
    return fillR(c.edited, { date: dateFmt.format(new Date(r.updatedAt)) });
  };

  const visible = releases
    .filter((r) => filter === 'all' || effectiveStatus(r, now) === filter)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const create = (template: TemplateId) => {
    const r = { ...newRelease(template, new Date()), id: crypto.randomUUID() };
    setReleases((list) => [r, ...list]);
    setChoosing(false);
    setOpenId(r.id);
  };

  const duplicate = (r: Release) => {
    const copy = {
      ...duplicateRelease(r, new Date()),
      id: crypto.randomUUID(),
    };
    setReleases((list) => [copy, ...list]);
    setOpenId(copy.id);
    setToast(c.duplicated);
  };

  const setStatus = async (
    r: Release,
    status: ReleaseStatus,
    publishAt: string | null = r.publishAt,
  ) => {
    if (mode === 'server') {
      const result = await serverReleaseStore.saveRelease({
        ...r,
        status,
        publishAt,
      });
      if (!result.ok) {
        setServerError(result.code);
        setSaveFailed(true);
        return;
      }
    }
    update({ ...r, status, publishAt });
    setServerError(null);
    setSaveFailed(false);
    setToast(
      status === 'archived'
        ? c.archived
        : status === 'draft'
          ? c.restored
          : mode === 'preview'
            ? c.simulatedPublish
            : locale === 'ar'
              ? status === 'scheduled'
                ? 'اتجدول'
                : 'اتنشر'
              : status === 'scheduled'
                ? 'Scheduled'
                : 'Published',
    );
  };

  // Publish dialog validation uses the release as it would be saved.
  const target = open
    ? when === 'later'
      ? { ...open, status: 'scheduled' as const, publishAt: cairoToIso(at) }
      : {
          ...open,
          status: 'published' as const,
          publishAt: new Date().toISOString(),
        }
    : null;
  const issues = target ? validateRelease(target, new Date(), tours) : [];
  const scheduleInvalid = when === 'later' && !cairoToIso(at);

  return (
    <main className="po-wd rs" dir={dir} data-release-studio="">
      {open ? (
        <ReleaseEditor
          key={open.id}
          release={open}
          onChange={update}
          onBack={() => setOpenId(null)}
          onPublish={() => {
            setWhen('now');
            setAt('');
            setPublishing(true);
          }}
          onDuplicate={() => duplicate(open)}
          tours={tours}
          c={c}
          locale={locale}
          search={search}
          statusLabel={statusText(open)}
          uploadMedia={
            mode === 'server'
              ? async (dataUrl) => {
                  const result = await serverReleaseStore.uploadMedia(dataUrl);
                  return result.ok ? result.url : null;
                }
              : undefined
          }
        />
      ) : (
        <>
          <PageHeader
            icon={<Megaphone />}
            title={c.releases}
            subtitle={c.releasesLead}
            actions={
              <Button
                size="lg"
                shape="capsule"
                onClick={() => setChoosing(true)}
              >
                <Plus size={18} aria-hidden /> {c.newRelease}
              </Button>
            }
          />

          {mode === 'local' ? (
            <WaitingNote title={c.localNote} body={c.localNoteBody} />
          ) : null}
          {saveFailed ? (
            <AlertNotification
              tone="error"
              title={
                mode === 'server'
                  ? locale === 'ar'
                    ? 'ماقدرناش نحفظ الإصدار ده. جرّب تاني.'
                    : 'Couldn’t save this release. Try again.'
                  : c.saveFailed
              }
              dismissible={false}
            />
          ) : null}
          {serverError ? (
            <p className="m-0 text-footnote text-red-text" role="alert">
              {(c as Record<string, string>)[`issue_${serverError}`] ??
                serverError}
            </p>
          ) : null}

          <AdaptiveSegments<Filter>
            narrowBelow="md"
            aria-label={c.releases}
            size="sm"
            value={filter}
            onValueChange={setFilter}
            segments={[
              { value: 'all', label: c.allFilter },
              { value: 'draft', label: c.draftFilter },
              { value: 'scheduled', label: c.scheduledFilter },
              { value: 'published', label: c.liveFilter },
              { value: 'archived', label: c.archivedFilter },
            ]}
          />

          {!loaded ? null : releases.length === 0 ? (
            <div className="po-wd-empty rs-empty">
              <Megaphone
                size={28}
                aria-hidden
                className="text-label-tertiary"
              />
              <p className="m-0 text-title-3 font-semibold text-label">
                {c.emptyTitle}
              </p>
              <p className="m-0 text-subheadline text-label-secondary">
                {c.emptyBody}
              </p>
              <Button
                size="lg"
                shape="capsule"
                onClick={() => setChoosing(true)}
              >
                {c.newRelease}
              </Button>
            </div>
          ) : visible.length === 0 ? (
            <p className="m-0 text-subheadline text-label-secondary">
              {c.emptyFilter}
            </p>
          ) : (
            <ul className="rs-library">
              {visible.map((r) => {
                const s = effectiveStatus(r, now);
                const Icon = TEMPLATE_ICON[r.template];
                const title =
                  (locale === 'ar' ? r.title.ar : r.title.en) || c.untitled;
                const summary = locale === 'ar' ? r.summary.ar : r.summary.en;
                return (
                  <li key={r.id} className="rs-card">
                    <button
                      type="button"
                      className="rs-card-open"
                      onClick={() => setOpenId(r.id)}
                    >
                      <span className="rs-card-top">
                        <span className="rs-card-icon" aria-hidden>
                          <Icon size={18} />
                        </span>
                        <span className="rs-version">
                          {r.version || c.noVersion}
                        </span>
                        <span className="rs-status" data-status={s}>
                          {c[`status_${s}`]}
                        </span>
                      </span>
                      <span className="text-headline text-label">{title}</span>
                      {summary ? (
                        <span className="rs-card-summary">{summary}</span>
                      ) : null}
                      <span className="rs-card-meta">
                        {r.portals.map((p) => c[portalOneKey(p)]).join(' · ')}
                        {r.audience.scope === 'workspaces'
                          ? ` · ${r.audience.workspaceIds.length}`
                          : ''}
                      </span>
                      <span className="text-footnote text-label-secondary">
                        {when_(r)}
                      </span>
                    </button>
                    <span className="rs-card-tools">
                      <button
                        type="button"
                        className="rs-chip"
                        onClick={() => duplicate(r)}
                      >
                        <Copy size={13} aria-hidden /> {c.duplicate}
                      </button>
                      {s === 'archived' ? (
                        <button
                          type="button"
                          className="rs-chip"
                          onClick={() => void setStatus(r, 'draft', null)}
                        >
                          <ArchiveRestore size={13} aria-hidden /> {c.restore}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="rs-chip"
                          onClick={() => void setStatus(r, 'archived')}
                        >
                          <Archive size={13} aria-hidden /> {c.archive}
                        </button>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      <ResponsiveDialog
        open={choosing}
        onOpenChange={setChoosing}
        title={c.chooseTemplate}
        description={c.chooseTemplateLead}
        closeLabel={c.close}
      >
        <div className="rs-templates">
          {(['blank', ...TEMPLATES] as TemplateId[]).map((t) => {
            const Icon = TEMPLATE_ICON[t];
            return (
              <button
                key={t}
                type="button"
                className="rs-template"
                onClick={() => create(t)}
              >
                <span className="rs-card-icon" aria-hidden>
                  <Icon size={18} />
                </span>
                <span className="text-subheadline font-semibold text-label">
                  {c[templateKey(t)]}
                </span>
                <span className="text-footnote text-label-secondary">
                  {c[`${templateKey(t)}_body`]}
                </span>
              </button>
            );
          })}
        </div>
      </ResponsiveDialog>

      <ResponsiveDialog
        open={publishing && open !== null}
        onOpenChange={setPublishing}
        title={fillR(c.publishTitle, { version: open?.version || c.noVersion })}
        closeLabel={c.close}
      >
        {mode === 'local' ? (
          <div className="grid gap-4">
            <WaitingNote title={c.publishWaiting} body={c.publishWaitingBody} />
            <Button
              variant="gray"
              size="lg"
              shape="capsule"
              onClick={() => setPublishing(false)}
            >
              {c.done}
            </Button>
          </div>
        ) : open ? (
          <div className="grid gap-4">
            <SegmentedControl<'now' | 'later'>
              aria-label={c.publish}
              value={when}
              onValueChange={setWhen}
              segments={[
                { value: 'now', label: c.publishNow },
                { value: 'later', label: c.publishLater },
              ]}
            />
            {when === 'later' ? (
              <TextField
                label={c.publishAt}
                type="datetime-local"
                dir="ltr"
                value={at}
                onChange={(e) => setAt(e.target.value)}
              />
            ) : null}
            <p className="m-0 text-footnote text-label-secondary">
              {open.portals.map((p) => c[portalOneKey(p)]).join(' · ')} ·{' '}
              {open.audience.scope === 'all'
                ? c.scopeAll
                : `${open.audience.workspaceIds.length} ${c.workspacesScope}`}
            </p>
            {issues.length ? (
              <div className="rs-issues" role="alert">
                <p className="m-0 text-subheadline font-semibold text-label">
                  {c.publishFix}
                </p>
                <ul>
                  {issues.map((i) => (
                    <li key={i}>{c[`issue_${i}`]}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                variant="gray"
                size="lg"
                shape="capsule"
                onClick={() => setPublishing(false)}
              >
                {c.cancel}
              </Button>
              <Button
                size="lg"
                shape="capsule"
                disabled={issues.length > 0 || scheduleInvalid}
                onClick={() => {
                  if (!target) return;
                  void setStatus(open, target.status, target.publishAt);
                  setPublishing(false);
                }}
              >
                {when === 'later' ? c.scheduleConfirm : c.publishConfirm}
              </Button>
            </div>
          </div>
        ) : null}
      </ResponsiveDialog>

      {toast ? (
        <div className="rs-toast" role="status">
          {toast}
        </div>
      ) : null}
      {mode === 'preview' ? (
        <span className="sr-only">{c.previewData}</span>
      ) : null}
    </main>
  );
}
