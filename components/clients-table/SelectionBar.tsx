'use client';

/*
 * P04c C01 floating selection action bar. Position, spring and enter/exit (y 100 + blur 8 -> 0, spring 400/30/0.8) are the
 * upstream bar (components/vendor/isaiahbjork__leads-data-table/commit-a/upstream/component.tsx "Bottom Action Bar"); the
 * content is adapted: selected count, select-all-matching, Export (C05) and Clear. Delta: DELTA-P04.md.
 */
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Download, X } from 'lucide-react';
import type { ClientsActionsCopy } from '../../lib/client-directory/table-actions-copy';
import type { ClientsTableCopy } from '../../lib/client-directory/table-copy';
import { fill } from '../../lib/client-directory/table-copy';
import type {
  ExportFormat,
  ExportKind,
} from '../../lib/client-directory/export-client';
import NestedMenu from './NestedMenu';
import { exportKindItems, parseExportId } from './ExportMenu';

export function SelectionBar({
  count,
  countLabel,
  dir,
  copy,
  tableCopy,
  canSelectAll,
  plansLabel,
  selectingAll,
  wide = false,
  allLabel = '',
  onSelectAll,
  onClear,
  onExport,
  act,
}: {
  count: number;
  /** Count already formatted for the locale (Western digits). */
  countLabel: string;
  dir: 'ltr' | 'rtl';
  copy: ClientsActionsCopy;
  tableCopy: ClientsTableCopy;
  canSelectAll: boolean;
  /** Says that this one exports plans, where a client file stands beside it. */
  plansLabel?: string;
  selectingAll: boolean;
  /** One row over the whole width of a phone, above whatever the frame keeps at the bottom. */
  wide?: boolean;
  /** How many "all" are. */
  allLabel?: string;
  onSelectAll: () => void;
  onClear: () => void;
  onExport: (kind: ExportKind, format: ExportFormat) => void;
  /** Stands where the export would, for a reader who takes nothing out. */
  act?: { label: string; run: () => void };
}) {
  const reduced = Boolean(useReducedMotion());
  /* A short way and no blur: on a slow phone the blur held up the tick that called it. */
  const away = wide
      ? { y: 24, opacity: 0 }
      : { y: 100, opacity: 0, filter: 'blur(8px)' },
    here = wide
      ? { y: 0, opacity: 1 }
      : { y: 0, opacity: 1, filter: 'blur(0px)' };
  return (
    <AnimatePresence>
      {count > 0 ? (
        <motion.div
          key="bar"
          role="region"
          aria-label={copy.bar.region}
          data-testid="selection-bar"
          initial={reduced ? { opacity: 0 } : away}
          animate={reduced ? { opacity: 1 } : here}
          exit={reduced ? { opacity: 0 } : away}
          transition={{
            type: 'spring',
            stiffness: 400,
            damping: 30,
            mass: 0.8,
          }}
          className="ct-bar"
          data-wide={wide || undefined}
          dir={dir}
        >
          <div className="ct-bar-inner">
            <span className="ct-bar-count" role="status">
              {fill(copy.bar.selected, { n: countLabel })}
            </span>
            <div className="ct-bar-actions">
              {canSelectAll ? (
                <button
                  type="button"
                  className="ct-bar-btn"
                  onClick={onSelectAll}
                  disabled={selectingAll}
                >
                  {selectingAll ? (
                    copy.bar.selectingAll
                  ) : wide ? (
                    <>
                      <span className="ct-bar-long">
                        {copy.bar.selectAllMatching}
                      </span>
                      <span className="ct-bar-short" aria-hidden="true">
                        {dir === 'rtl'
                          ? `اختار الـ${allLabel}`
                          : `Select all ${allLabel}`}
                      </span>
                    </>
                  ) : (
                    copy.bar.selectAllMatching
                  )}
                </button>
              ) : null}
              {act ? (
                <button
                  type="button"
                  className="ct-bar-btn ct-bar-btn-primary"
                  onClick={act.run}
                >
                  {act.label}
                </button>
              ) : (
                <NestedMenu
                  items={exportKindItems(copy)}
                  portal
                  dir={dir}
                  align="end"
                  dim={false}
                  rootTitle={plansLabel ?? copy.bar.export}
                  triggerLabel={plansLabel ?? copy.bar.export}
                  triggerClassName="ct-bar-btn ct-bar-btn-primary"
                  hideChevron
                  triggerIcon={<Download size={14} aria-hidden="true" />}
                  backLabel={tableCopy.toolbar.back}
                  emptyLabel={tableCopy.toolbar.nothingHere}
                  onSelect={(item) => {
                    const parsed = parseExportId(item.id);
                    if (parsed) onExport(parsed.kind, parsed.format);
                  }}
                />
              )}
              <button
                type="button"
                className="ct-bar-btn ct-bar-clear"
                onClick={onClear}
                aria-label={copy.bar.clear}
              >
                <X aria-hidden="true" />
                <span className="ct-bar-clear-text">{copy.bar.clear}</span>
              </button>
            </div>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
