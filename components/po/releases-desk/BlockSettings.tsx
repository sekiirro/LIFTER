'use client';

/* What a block needs besides its words: pictures, where a button leads, marks. */
import { Plus, Trash2 } from 'lucide-react';
import { useId } from 'react';
import {
  HIGHLIGHT_ICONS,
  blank,
  uid,
  type Bilingual,
  type Block,
  type ButtonAction,
  type Lift,
  type Portal,
  type Tour,
} from '../../../lib/platform-owner/releases';
import { pagesForAll, type Lang } from '../../../lib/releases/model';
import { MARKS } from '../../releases/message/Message';
import { Aim } from './Aim';
import { deskCopy, fill, people } from './copy';
import { Btn } from './ui';

/** Pictures of the app itself, ready to use. */
const SHELF = [
  'checkins',
  'priorities',
  'requests',
  'reports',
  'client-home',
  'progress-before',
  'progress-after',
];

function Picture({
  label,
  src,
  onChange,
  onFile,
  busy,
  lang,
}: {
  label: string;
  src: string;
  onChange: (s: string) => void;
  onFile: (f: File) => void;
  busy: boolean;
  lang: Lang;
}) {
  const c = deskCopy(lang);
  return (
    <fieldset>
      <legend>{label}</legend>
      <div className="rd-shelf" role="radiogroup" aria-label={label}>
        {SHELF.map((f) => {
          const at = `/platform-owner/releases/shelf/${f}.webp`;
          return (
            <button
              key={f}
              type="button"
              role="radio"
              aria-checked={src === at}
              aria-label={f.replace('-', ' ')}
              onClick={() => onChange(at)}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- small sample picture */}
              <img src={at} alt="" />
            </button>
          );
        })}
      </div>
      <label className="rd-file">
        {c.fromComputer}
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onFile(file);
            e.target.value = '';
          }}
        />
      </label>
      {busy ? (
        <p className="rd-soft" role="status">
          {c.uploading}
        </p>
      ) : null}
    </fieldset>
  );
}

/** What changed in it: a box drawn around that part, which then rises out of the picture. */
function Changed({
  src,
  value,
  onChange,
  lang,
}: {
  src: string;
  value?: Lift;
  onChange: (l: Lift | undefined) => void;
  lang: Lang;
}) {
  const c = deskCopy(lang);
  return (
    <fieldset>
      <legend>{c.draw}</legend>
      <p className="rd-soft" id="rd-draw-how">
        {c.drawBody}
      </p>
      <div className="rd-aim">
        {/* eslint-disable-next-line @next/next/no-img-element -- the author's own picture */}
        <img src={src} alt="" draggable={false} />
        <Aim value={value} onChange={onChange} lang={lang} />
      </div>
      {value ? (
        <Btn look="quiet" onClick={() => onChange(undefined)}>
          {c.drawOff}
        </Btn>
      ) : null}
    </fieldset>
  );
}

function Both({
  label,
  value,
  onChange,
  lang,
}: {
  label: string;
  value: Bilingual;
  onChange: (b: Bilingual) => void;
  lang: Lang;
}) {
  const c = deskCopy(lang);
  return (
    <fieldset>
      <legend>{label}</legend>
      {(lang === 'ar' ? (['ar', 'en'] as const) : (['en', 'ar'] as const)).map(
        (l) => (
          <input
            key={l}
            className="rd-input"
            value={value[l]}
            dir={l === 'ar' ? 'rtl' : 'ltr'}
            lang={l}
            aria-label={`${label}, ${c.inOther[l]}`}
            placeholder={c.inOther[l]}
            onChange={(e) => onChange({ ...value, [l]: e.target.value })}
          />
        ),
      )}
    </fieldset>
  );
}

function Action({
  action,
  onChange,
  portals,
  tours,
  lang,
  hasNext,
}: {
  action: ButtonAction;
  onChange: (a: ButtonAction) => void;
  portals: readonly Portal[];
  tours: readonly Tour[];
  lang: Lang;
  hasNext: boolean;
}) {
  const c = deskCopy(lang);
  const id = useId();
  const pages = pagesForAll(portals);
  const theirs = tours.filter((t) => portals.every((p) => p === t.portal));
  return (
    <div className="rd-action">
      <label htmlFor={id}>{c.press}</label>
      <select
        id={id}
        className="rd-input"
        value={action.kind}
        onChange={(e) => {
          const kind = e.target.value as ButtonAction['kind'];
          onChange(
            kind === 'open'
              ? { kind, path: pages.length === 1 ? pages[0]!.path : '' }
              : kind === 'tour'
                ? { kind, tourId: theirs.length === 1 ? theirs[0]!.id : '' }
                : { kind },
          );
        }}
      >
        <option value="close">{c.a_close}</option>
        <option value="next" disabled={!hasNext && action.kind !== 'next'}>
          {c.a_next}
        </option>
        <option value="open">{c.a_open}</option>
        <option value="tour">{c.a_tour}</option>
      </select>
      {action.kind === 'open' ? (
        <select
          className="rd-input"
          aria-label={c.whichPage}
          value={pages.some((p) => p.path === action.path) ? action.path : ''}
          onChange={(e) => onChange({ kind: 'open', path: e.target.value })}
        >
          <option value="" disabled>
            {c.whichPage}
          </option>
          {pages.map((p) => (
            <option key={p.path} value={p.path}>
              {p.name[lang]}
            </option>
          ))}
        </select>
      ) : null}
      {action.kind === 'tour' ? (
        theirs.length ? (
          <select
            className="rd-input"
            aria-label={c.whichTour}
            value={
              theirs.some((t) => t.id === action.tourId) ? action.tourId : ''
            }
            onChange={(e) => onChange({ kind: 'tour', tourId: e.target.value })}
          >
            <option value="" disabled>
              {c.whichTour}
            </option>
            {theirs.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        ) : (
          <p className="rd-bad">
            {fill(c.noTour, { who: people(portals, lang) })}
          </p>
        )
      ) : null}
    </div>
  );
}

export const hasSettings = (b: Block) =>
  ['image', 'compare', 'video', 'highlights', 'buttons'].includes(b.type);

export function BlockSettings({
  block: b,
  onChange,
  onFile,
  busy,
  portals,
  tours,
  lang,
  hasNext,
}: {
  block: Block;
  onChange: (b: Block) => void;
  /** A picture from this computer. */ onFile: (
    file: File,
    side?: 'before' | 'after',
  ) => void;
  busy: boolean;
  portals: readonly Portal[];
  tours: readonly Tour[];
  lang: Lang;
  hasNext: boolean;
}) {
  const c = deskCopy(lang);
  switch (b.type) {
    case 'image':
      return (
        <>
          <Picture
            label={c.picture}
            src={b.src}
            onChange={(src) => onChange({ ...b, src, lift: undefined })}
            onFile={(f) => onFile(f)}
            busy={busy}
            lang={lang}
          />
          {b.src ? (
            <Changed
              src={b.src}
              value={b.lift}
              onChange={(lift) => onChange({ ...b, lift })}
              lang={lang}
            />
          ) : null}
          <Both
            label={c.alt}
            value={b.alt}
            onChange={(alt) => onChange({ ...b, alt })}
            lang={lang}
          />
        </>
      );
    case 'compare':
      return (
        <>
          <Picture
            label={c.beforePic}
            src={b.before}
            onChange={(before) => onChange({ ...b, before })}
            onFile={(f) => onFile(f, 'before')}
            busy={busy}
            lang={lang}
          />
          <Picture
            label={c.afterPic}
            src={b.after}
            onChange={(after) => onChange({ ...b, after })}
            onFile={(f) => onFile(f, 'after')}
            busy={busy}
            lang={lang}
          />
          <fieldset>
            <legend>{c.startAt}</legend>
            <input
              type="range"
              min={0}
              max={100}
              value={b.position}
              aria-label={c.startAt}
              onChange={(e) =>
                onChange({ ...b, position: Number(e.target.value) })
              }
            />
          </fieldset>
          <Both
            label={c.beforePic}
            value={b.beforeLabel}
            onChange={(beforeLabel) => onChange({ ...b, beforeLabel })}
            lang={lang}
          />
          <Both
            label={c.afterPic}
            value={b.afterLabel}
            onChange={(afterLabel) => onChange({ ...b, afterLabel })}
            lang={lang}
          />
          <Both
            label={c.alt}
            value={b.alt}
            onChange={(alt) => onChange({ ...b, alt })}
            lang={lang}
          />
        </>
      );
    case 'video':
      return (
        <fieldset>
          <legend>{c.videoAt}</legend>
          <input
            className="rd-input"
            type="url"
            dir="ltr"
            value={b.src}
            aria-label={c.videoAt}
            placeholder="https://"
            onChange={(e) => onChange({ ...b, src: e.target.value })}
          />
        </fieldset>
      );
    case 'highlights':
      return (
        <>
          {b.items.map((item, i) => (
            <fieldset key={item.id}>
              <legend>{item.title[lang] || `${i + 1}`}</legend>
              <div className="rd-marks" role="radiogroup" aria-label={c.mark}>
                {HIGHLIGHT_ICONS.map((k) => {
                  const Mark = MARKS[k];
                  return (
                    <button
                      key={k}
                      type="button"
                      role="radio"
                      aria-checked={item.icon === k}
                      aria-label={k}
                      onClick={() =>
                        onChange({
                          ...b,
                          items: b.items.map((x) =>
                            x.id === item.id ? { ...x, icon: k } : x,
                          ),
                        })
                      }
                    >
                      <Mark size={18} aria-hidden />
                    </button>
                  );
                })}
                {b.items.length > 1 ? (
                  <button
                    type="button"
                    aria-label={c.dropPoint}
                    title={c.dropPoint}
                    onClick={() =>
                      onChange({
                        ...b,
                        items: b.items.filter((x) => x.id !== item.id),
                      })
                    }
                  >
                    <Trash2 size={16} aria-hidden />
                  </button>
                ) : null}
              </div>
            </fieldset>
          ))}
          <Btn
            icon={<Plus size={16} aria-hidden />}
            onClick={() =>
              onChange({
                ...b,
                items: [
                  ...b.items,
                  {
                    id: uid('h'),
                    icon: 'sparkles',
                    title: blank(),
                    body: blank(),
                  },
                ],
              })
            }
          >
            {c.addPoint}
          </Btn>
        </>
      );
    case 'buttons':
      return (
        <>
          <fieldset>
            <legend>{c.mainBtn}</legend>
            <Action
              action={b.primary.action}
              onChange={(action) =>
                onChange({ ...b, primary: { ...b.primary, action } })
              }
              {...{ portals, tours, lang, hasNext }}
            />
          </fieldset>
          {b.secondary ? (
            <fieldset>
              <legend>{c.secondBtn}</legend>
              <Action
                action={b.secondary.action}
                onChange={(action) =>
                  onChange({ ...b, secondary: { ...b.secondary!, action } })
                }
                {...{ portals, tours, lang, hasNext }}
              />
              <Btn
                look="quiet"
                onClick={() => onChange({ ...b, secondary: null })}
              >
                {c.dropSecond}
              </Btn>
            </fieldset>
          ) : (
            <Btn
              icon={<Plus size={16} aria-hidden />}
              onClick={() =>
                onChange({
                  ...b,
                  secondary: {
                    label: { en: 'Later', ar: 'بعدين' },
                    action: { kind: 'close' },
                  },
                })
              }
            >
              {c.addSecond}
            </Btn>
          )}
        </>
      );
    default:
      return null;
  }
}
