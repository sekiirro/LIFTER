'use client';

/*
 * Load from template: a searchable selector with a preview pane (command-palette pattern, adapted from the approved
 * rafa-porto command palette interaction: listbox + roving selection + search). Choosing a template creates a NEW
 * client plan draft from that template version; it never overwrites an existing plan and never publishes.
 */
import { LayoutTemplate, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import type { Locale } from '../../../../lib/design/preferences';
import type { getMessages } from '../../../../lib/i18n';
import { displayCalories } from '../../../../lib/plans/nutrition/macros';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '../../../ds/Overlays';
import {
  listNutritionTemplates,
  previewNutritionTemplate,
  type NutritionTemplateSummary,
} from '../nutrition-lab-actions';

type M = ReturnType<typeof getMessages>;
type Preview = Awaited<ReturnType<typeof previewNutritionTemplate>>;
type Result = { status: string } | void;

const nameOf = (t: NutritionTemplateSummary, locale: Locale) =>
  t.name[locale] || t.name.en || t.name.ar || '—';
const keyOf = (t: NutritionTemplateSummary) => `${t.kind}:${t.id}:${t.version}`;

export function TemplatePicker({
  m,
  locale,
  workspaceId,
  action,
  onClose,
}: {
  m: M;
  locale: Locale;
  workspaceId: string;
  action: (formData: FormData) => Promise<Result>;
  onClose: () => void;
}) {
  const [templates, setTemplates] = useState<
    NutritionTemplateSummary[] | null | undefined
  >(undefined);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ key: string; data: Preview } | null>(
    null,
  );
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    let live = true;
    listNutritionTemplates(workspaceId)
      .then((rows) => live && setTemplates(rows))
      .catch(() => live && setTemplates(null));
    return () => {
      live = false;
    };
  }, [workspaceId]);

  const shown = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return (templates ?? []).filter(
      (t) => !needle || nameOf(t, locale).toLocaleLowerCase().includes(needle),
    );
  }, [templates, query, locale]);
  const active = shown.find((t) => keyOf(t) === selected) ?? shown[0] ?? null;
  const activeKey = active ? keyOf(active) : null;

  useEffect(() => {
    if (!active) return;
    let live = true;
    const key = keyOf(active);
    previewNutritionTemplate(
      workspaceId,
      active.kind,
      active.id,
      active.version,
    )
      .then((data) => live && setPreview({ key, data }))
      .catch(() => live && setPreview({ key, data: null }));
    return () => {
      live = false;
    };
  }, [active, workspaceId]);

  const previewReady = preview && preview.key === activeKey ? preview : null;

  function move(delta: number) {
    if (!shown.length) return;
    const index = Math.max(
      0,
      shown.findIndex((t) => keyOf(t) === activeKey),
    );
    const next = shown[(index + delta + shown.length) % shown.length]!;
    setSelected(keyOf(next));
    queueMicrotask(() =>
      listRef.current
        ?.querySelector<HTMLElement>(`[data-key="${keyOf(next)}"]`)
        ?.scrollIntoView({ block: 'nearest' }),
    );
  }

  function load() {
    if (!active) return;
    setFailed(false);
    const data = new FormData();
    data.set('kind', active.kind);
    data.set('id', active.id);
    data.set('version', String(active.version));
    start(async () => {
      const result = await action(data);
      if (result && result.status) setFailed(true);
    });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="nl-dialog nl-tpl"
        aria-describedby="nl-tpl-desc"
      >
        <DialogTitle className="nl-dialog-title">
          {m['s100.cl.tplTitle']}
        </DialogTitle>
        <DialogDescription id="nl-tpl-desc" className="nl-muted">
          {m['s100.cl.tplHint']}
        </DialogDescription>
        <div className="nl-tpl-body">
          <div className="nl-tpl-list">
            <label className="nl-tpl-search">
              <Search aria-hidden size={15} />
              <input
                type="search"
                autoFocus
                value={query}
                placeholder={m['s100.cl.tplSearch']}
                aria-label={m['s100.cl.tplSearch']}
                role="combobox"
                aria-expanded="true"
                aria-controls="nl-tpl-options"
                aria-activedescendant={
                  activeKey ? `tpl-${activeKey}` : undefined
                }
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowDown') {
                    event.preventDefault();
                    move(1);
                  } else if (event.key === 'ArrowUp') {
                    event.preventDefault();
                    move(-1);
                  } else if (event.key === 'Enter' && active && !pending) {
                    event.preventDefault();
                    load();
                  }
                }}
              />
            </label>
            {templates === undefined ? (
              <p className="nl-muted" role="status">
                {m['s100.cl.tplLoading']}
              </p>
            ) : templates === null ? (
              <p role="alert" className="nl-error">
                {m['s100.cl.tplError']}
              </p>
            ) : shown.length === 0 ? (
              <p className="nl-muted">
                {templates.length === 0
                  ? m['s100.cl.tplEmpty']
                  : m['s100.cl.tplNoMatch']}
              </p>
            ) : (
              <ul
                id="nl-tpl-options"
                role="listbox"
                ref={listRef}
                aria-label={m['s100.cl.tplTitle']}
              >
                {shown.map((t) => (
                  <li
                    key={keyOf(t)}
                    id={`tpl-${keyOf(t)}`}
                    data-key={keyOf(t)}
                    role="option"
                    aria-selected={keyOf(t) === activeKey}
                    onClick={() => setSelected(keyOf(t))}
                    onDoubleClick={load}
                  >
                    <span className="nl-food-icon" aria-hidden="true">
                      <LayoutTemplate size={15} />
                    </span>
                    <span className="nl-result-text">
                      <strong dir="auto">{nameOf(t, locale)}</strong>
                      <span>
                        {m['s100.cl.tplMeta']
                          .replace('{v}', String(t.version))
                          .replace('{n}', String(t.cycles))
                          .replace('{m}', String(t.meals))}
                      </span>
                    </span>
                    {t.kind === 'global' && (
                      <span className="nl-pill" data-state="published">
                        {m['s100.cl.tplGlobal']}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <aside className="nl-tpl-preview" aria-live="polite">
            {active ? (
              <>
                <h3 dir="auto">{nameOf(active, locale)}</h3>
                <p className="nl-muted">
                  {m['s100.cl.tplVersion'].replace(
                    '{v}',
                    String(active.version),
                  )}
                  {' · '}
                  {m['s100.cl.tplItems'].replace('{n}', String(active.items))}
                </p>
                {previewReady?.data ? (
                  <ul className="nl-tpl-days">
                    {previewReady.data.map((day, index) => (
                      <li key={index}>
                        <span dir="auto">
                          {day.name[locale] || day.name.en || `#${index + 1}`}
                        </span>
                        <bdi dir="ltr">
                          {Number(displayCalories(day.kcal)).toLocaleString(
                            locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US',
                          )}{' '}
                          {m['s93.nlab.kcal']}
                        </bdi>
                      </li>
                    ))}
                  </ul>
                ) : previewReady ? (
                  <p className="nl-muted">
                    {m['s100.cl.tplPreviewUnavailable']}
                  </p>
                ) : (
                  <div className="nl-skel" aria-hidden="true" />
                )}
                <p className="nl-muted">{m['s100.cl.tplSafe']}</p>
              </>
            ) : (
              <p className="nl-muted">{m['s100.cl.tplPick']}</p>
            )}
          </aside>
        </div>
        {failed && (
          <p role="alert" className="nl-error">
            {m['s100.cl.tplFailed']}
          </p>
        )}
        <div className="nl-dialog-actions">
          <button type="button" className="nl-link" onClick={onClose}>
            {m['s100.cl.tplCancel']}
          </button>
          <button
            type="button"
            className="nl-create"
            disabled={!active || pending}
            onClick={load}
          >
            {pending ? m['s100.cl.tplCreating'] : m['s100.cl.tplCreate']}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
