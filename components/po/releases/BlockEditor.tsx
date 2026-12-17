'use client';

/* One block's settings in the Changelog Studio inspector (P10-3). */
import { ArrowDown, ArrowUp, Copy, Plus, Trash2 } from 'lucide-react';
import {
  HIGHLIGHT_ICONS,
  uid,
  type Block,
  type ButtonAction,
  type Portal,
  type Tour,
} from '../../../lib/platform-owner/releases';
import {
  blockKey,
  type ReleasesCopy,
} from '../../../lib/platform-owner/releases-copy';
import { pagesFor } from '../../../lib/platform-owner/tour-pages';
import { TextField } from '../../ds/TextField';
import { HIGHLIGHT_ICON } from '../../releases/Announcement';
import { BilingualField, IconButton, MediaInput } from './studio-kit';

type ActionKind = ButtonAction['kind'];

function ActionEditor({
  value,
  onChange,
  c,
  tours,
  portal,
  locale,
}: {
  value: ButtonAction;
  onChange: (next: ButtonAction) => void;
  c: ReleasesCopy;
  tours: Tour[];
  portal: Portal;
  locale: 'en' | 'ar';
}) {
  const pages = pagesFor(portal);
  const set = (kind: ActionKind) =>
    onChange(
      kind === 'open'
        ? { kind, path: pages[0]?.path ?? '/' }
        : kind === 'tour'
          ? { kind, tourId: tours[0]?.id ?? '' }
          : { kind },
    );
  return (
    <div className="grid gap-2">
      <label className="grid gap-1.5">
        <span className="text-subheadline text-label-secondary">
          {c.action}
        </span>
        <select
          className="rs-select"
          value={value.kind}
          onChange={(e) => set(e.target.value as ActionKind)}
        >
          <option value="next">{c.act_next}</option>
          <option value="close">{c.act_close}</option>
          <option value="open">{c.act_open}</option>
          <option value="tour">{c.act_tour}</option>
        </select>
      </label>
      {value.kind === 'open' ? (
        <label className="grid gap-1.5">
          <span className="text-subheadline text-label-secondary">
            {c.pagePath}
          </span>
          <select
            className="rs-select"
            value={value.path}
            onChange={(e) => onChange({ kind: 'open', path: e.target.value })}
          >
            {pages.map((p) => (
              <option key={p.path} value={p.path}>
                {(locale === 'ar' ? p.name.ar : p.name.en) + ' · ' + p.path}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {value.kind === 'tour' ? (
        tours.length === 0 ? (
          <p className="m-0 text-footnote text-label-secondary">{c.noTours}</p>
        ) : (
          <label className="grid gap-1.5">
            <span className="text-subheadline text-label-secondary">
              {c.pickTour}
            </span>
            <select
              className="rs-select"
              value={value.tourId}
              onChange={(e) =>
                onChange({ kind: 'tour', tourId: e.target.value })
              }
            >
              <option value="" disabled>
                —
              </option>
              {tours.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name || c.untitledTour}
                </option>
              ))}
            </select>
          </label>
        )
      ) : null}
    </div>
  );
}

export function BlockEditor({
  block,
  onChange,
  onMove,
  onDuplicate,
  onRemove,
  first,
  last,
  c,
  tours,
  portal,
  locale,
  uploadMedia,
}: {
  block: Block;
  onChange: (next: Block) => void;
  onMove: (dir: -1 | 1) => void;
  onDuplicate: () => void;
  onRemove: () => void;
  first: boolean;
  last: boolean;
  c: ReleasesCopy;
  tours: Tour[];
  portal: Portal;
  locale: 'en' | 'ar';
  uploadMedia?: (dataUrl: string) => Promise<string | null>;
}) {
  const setMedia = async (src: string, apply: (next: string) => void) => {
    if (!src.startsWith('data:') || !uploadMedia) return apply(src);
    const uploaded = await uploadMedia(src);
    if (uploaded) apply(uploaded);
  };
  const media = {
    chooseLabel: c.chooseImage,
    replaceLabel: c.replaceImage,
    removeLabel: c.remove,
    tooBig: c.imageTooBig,
  };
  return (
    <section className="rs-block" aria-label={c[blockKey(block.type)]}>
      <header className="rs-block-head">
        <span className="text-footnote font-semibold text-label-secondary">
          {c[blockKey(block.type)]}
        </span>
        <span className="rs-block-tools">
          <IconButton
            label={c.moveUp}
            onClick={() => onMove(-1)}
            disabled={first}
          >
            <ArrowUp size={14} aria-hidden />
          </IconButton>
          <IconButton
            label={c.moveDown}
            onClick={() => onMove(1)}
            disabled={last}
          >
            <ArrowDown size={14} aria-hidden />
          </IconButton>
          <IconButton label={c.duplicate} onClick={onDuplicate}>
            <Copy size={14} aria-hidden />
          </IconButton>
          <IconButton label={c.remove} onClick={onRemove} tone="danger">
            <Trash2 size={14} aria-hidden />
          </IconButton>
        </span>
      </header>

      {block.type === 'heading' || block.type === 'text' ? (
        <BilingualField
          value={block.text}
          multiline={block.type === 'text'}
          labels={[c.english, c.arabic]}
          onChange={(text) => onChange({ ...block, text })}
        />
      ) : null}

      {block.type === 'image' ? (
        <>
          <MediaInput
            label={c.imageUrl}
            value={block.src}
            onChange={(src) =>
              void setMedia(src, (next) => onChange({ ...block, src: next }))
            }
            {...media}
          />
          <BilingualField
            value={block.alt}
            labels={[c.altEn, c.altAr]}
            onChange={(alt) => onChange({ ...block, alt })}
          />
          {block.src.startsWith('data:') ? (
            <p className="m-0 text-footnote text-label-secondary">
              {c.mediaLocal}
            </p>
          ) : null}
        </>
      ) : null}

      {block.type === 'compare' ? (
        <>
          <div className="rs-pair">
            <MediaInput
              label={c.beforeImage}
              value={block.before}
              onChange={(before) =>
                void setMedia(before, (next) =>
                  onChange({ ...block, before: next }),
                )
              }
              {...media}
            />
            <MediaInput
              label={c.afterImage}
              value={block.after}
              onChange={(after) =>
                void setMedia(after, (next) =>
                  onChange({ ...block, after: next }),
                )
              }
              {...media}
            />
          </div>
          <BilingualField
            value={block.beforeLabel}
            labels={[`${c.beforeLabel} · EN`, `${c.beforeLabel} · AR`]}
            onChange={(beforeLabel) => onChange({ ...block, beforeLabel })}
          />
          <BilingualField
            value={block.afterLabel}
            labels={[`${c.afterLabel} · EN`, `${c.afterLabel} · AR`]}
            onChange={(afterLabel) => onChange({ ...block, afterLabel })}
          />
          <BilingualField
            value={block.alt}
            labels={[c.altEn, c.altAr]}
            onChange={(alt) => onChange({ ...block, alt })}
          />
          <label className="grid gap-1.5">
            <span className="text-subheadline text-label-secondary">
              {c.startPosition} ·{' '}
              <span className="tabular-nums">{block.position}%</span>
            </span>
            <input
              type="range"
              min={5}
              max={95}
              step={5}
              value={block.position}
              className="rs-range"
              onChange={(e) =>
                onChange({ ...block, position: Number(e.target.value) })
              }
            />
          </label>
          {block.before.startsWith('data:') ||
          block.after.startsWith('data:') ? (
            <p className="m-0 text-footnote text-label-secondary">
              {c.mediaLocal}
            </p>
          ) : null}
        </>
      ) : null}

      {block.type === 'video' ? (
        <>
          <TextField
            size="md"
            label={c.videoUrl}
            dir="ltr"
            inputMode="url"
            value={block.src}
            error={
              block.src &&
              !/^https:\/\//.test(block.src) &&
              !block.src.startsWith('/')
                ? c.videoUrl
                : undefined
            }
            onChange={(e) => onChange({ ...block, src: e.target.value.trim() })}
          />
          <BilingualField
            value={block.caption}
            labels={[c.captionEn, c.captionAr]}
            onChange={(caption) => onChange({ ...block, caption })}
          />
        </>
      ) : null}

      {block.type === 'highlights' ? (
        <div className="grid gap-3">
          {block.items.map((item, i) => (
            <div key={item.id} className="rs-sub">
              <div className="rs-block-head">
                <div className="rs-icons" role="radiogroup" aria-label={c.icon}>
                  {HIGHLIGHT_ICONS.map((icon) => {
                    const Icon = HIGHLIGHT_ICON[icon];
                    return (
                      <button
                        key={icon}
                        type="button"
                        role="radio"
                        aria-checked={item.icon === icon}
                        aria-label={icon}
                        className="rs-icon-pick"
                        onClick={() =>
                          onChange({
                            ...block,
                            items: block.items.map((it, j) =>
                              j === i ? { ...it, icon } : it,
                            ),
                          })
                        }
                      >
                        <Icon size={14} aria-hidden />
                      </button>
                    );
                  })}
                </div>
                <IconButton
                  label={c.remove}
                  tone="danger"
                  disabled={block.items.length === 1}
                  onClick={() =>
                    onChange({
                      ...block,
                      items: block.items.filter((_, j) => j !== i),
                    })
                  }
                >
                  <Trash2 size={14} aria-hidden />
                </IconButton>
              </div>
              <BilingualField
                value={item.title}
                labels={[c.titleEn, c.titleAr]}
                onChange={(title) =>
                  onChange({
                    ...block,
                    items: block.items.map((it, j) =>
                      j === i ? { ...it, title } : it,
                    ),
                  })
                }
              />
              <BilingualField
                value={item.body}
                multiline
                labels={[c.english, c.arabic]}
                onChange={(body) =>
                  onChange({
                    ...block,
                    items: block.items.map((it, j) =>
                      j === i ? { ...it, body } : it,
                    ),
                  })
                }
              />
            </div>
          ))}
          <button
            type="button"
            className="rs-add"
            onClick={() =>
              onChange({
                ...block,
                items: [
                  ...block.items,
                  {
                    id: uid('h'),
                    icon: 'sparkles',
                    title: { en: '', ar: '' },
                    body: { en: '', ar: '' },
                  },
                ],
              })
            }
          >
            <Plus size={14} aria-hidden /> {c.addHighlight}
          </button>
        </div>
      ) : null}

      {block.type === 'buttons' ? (
        <div className="grid gap-3">
          <div className="rs-sub">
            <span className="text-footnote font-semibold text-label">
              {c.primaryButton}
            </span>
            <BilingualField
              value={block.primary.label}
              labels={[c.labelEn, c.labelAr]}
              onChange={(label) =>
                onChange({ ...block, primary: { ...block.primary, label } })
              }
            />
            <ActionEditor
              value={block.primary.action}
              c={c}
              tours={tours}
              portal={portal}
              locale={locale}
              onChange={(action) =>
                onChange({ ...block, primary: { ...block.primary, action } })
              }
            />
          </div>
          {block.secondary ? (
            <div className="rs-sub">
              <div className="rs-block-head">
                <span className="text-footnote font-semibold text-label">
                  {c.secondaryButton}
                </span>
                <IconButton
                  label={c.remove}
                  tone="danger"
                  onClick={() => onChange({ ...block, secondary: null })}
                >
                  <Trash2 size={14} aria-hidden />
                </IconButton>
              </div>
              <BilingualField
                value={block.secondary.label}
                labels={[c.labelEn, c.labelAr]}
                onChange={(label) =>
                  onChange({
                    ...block,
                    secondary: { ...block.secondary!, label },
                  })
                }
              />
              <ActionEditor
                value={block.secondary.action}
                c={c}
                tours={tours}
                portal={portal}
                locale={locale}
                onChange={(action) =>
                  onChange({
                    ...block,
                    secondary: { ...block.secondary!, action },
                  })
                }
              />
            </div>
          ) : (
            <button
              type="button"
              className="rs-add"
              onClick={() =>
                onChange({
                  ...block,
                  secondary: {
                    label: { en: 'Maybe later', ar: 'بعدين' },
                    action: { kind: 'close' },
                  },
                })
              }
            >
              <Plus size={14} aria-hidden /> {c.addSecondary}
            </button>
          )}
        </div>
      ) : null}
    </section>
  );
}
