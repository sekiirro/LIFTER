'use client';

/* The face of an update, for lists: its own picture in its own light, or its own words when it has no picture. */
import { memo, useState, type CSSProperties } from 'react';
import {
  screensFor,
  type Portal,
  type Release,
} from '../../../lib/platform-owner/releases';
import type { Lang } from '../../../lib/releases/model';
import { MARKS } from './Message';
import { Raised } from './Picture';
import { Current } from '../light/Current';
import './cover.css';

/** Drawn again only when the update itself changes: a list of sixty stands still while the apps above it move. */
export const Cover = memo(function Cover({
  release,
  portal,
  lang,
  className = '',
  readWords = false,
}: {
  release: Release;
  portal?: Portal;
  lang: Lang;
  className?: string;
  /** Include the cover heading in a list button’s accessible name. */
  readWords?: boolean;
}) {
  const [ratio, setRatio] = useState(0);
  const p = portal ?? release.portals[0];
  const all = p ? screensFor(release, p) : release.screens;
  const blocks = all.flatMap((s) => s.blocks);
  const picture = blocks.find(
    (b) =>
      (b.type === 'image' && b.src) ||
      (b.type === 'compare' && b.after) ||
      (b.type === 'video' && b.src),
  );
  const points = blocks.find((b) => b.type === 'highlights');
  const head = blocks.find((b) => b.type === 'heading');
  const own =
    head && head.type === 'heading'
      ? head.text[lang].trim() || head.text[lang === 'ar' ? 'en' : 'ar'].trim()
      : '';
  // Before it has a heading, its name in the list stands there, and hardly any light.
  const words =
    own ||
    release.title[lang].trim() ||
    release.title[lang === 'ar' ? 'en' : 'ar'].trim();
  const must = release.dismissal === 'until_finished';
  const kind = picture
    ? 'picture'
    : must
      ? 'notice'
      : points
        ? 'points'
        : words
          ? 'words'
          : 'blank';
  const far = head && head.type === 'heading' && !head.text[lang].trim();
  return (
    <span
      className={`cv ${className}`}
      data-kind={kind}
      data-unlit={(!own && !picture && !points) || undefined}
      aria-hidden={
        !readWords || kind === 'picture' || kind === 'points' || !words
      }
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
    >
      <Current
        form="cover"
        scene={
          picture
            ? picture.type === 'video'
              ? 'film'
              : 'shot'
            : must
              ? 'notice'
              : points
                ? 'points'
                : release.tourIds.length
                  ? 'tour'
                  : 'words'
        }
      />
      {picture ? (
        <span
          className="cv-hang"
          data-seen={picture.type !== 'image' || ratio ? '' : undefined}
          data-lift={
            (picture.type === 'image' &&
              ratio &&
              picture.lift &&
              (ratio < 0.95 ? 'tall' : 'wide')) ||
            undefined
          }
          style={ratio ? ({ '--ratio': ratio } as CSSProperties) : undefined}
        >
          {/* eslint-disable @next/next/no-img-element -- the author's own pictures, of unknown size */}
          {picture.type === 'compare' ? (
            <i data-back="">
              <img
                src={picture.before}
                alt=""
                loading="lazy"
                decoding="async"
              />
            </i>
          ) : null}
          <i>
            {picture.type === 'compare' ? (
              <img src={picture.after} alt="" loading="lazy" decoding="async" />
            ) : picture.type === 'video' ? (
              <video
                src={`${picture.src}#t=0.1`}
                muted
                playsInline
                preload="auto"
                tabIndex={-1}
              />
            ) : picture.type === 'image' ? (
              <img
                src={picture.src}
                alt=""
                loading="lazy"
                decoding="async"
                ref={(el) => {
                  if (el?.complete && el.naturalWidth)
                    setRatio(el.naturalWidth / el.naturalHeight);
                }}
                onLoad={(e) =>
                  setRatio(
                    e.currentTarget.naturalWidth /
                      e.currentTarget.naturalHeight,
                  )
                }
              />
            ) : null}
          </i>
          {/* eslint-enable @next/next/no-img-element */}
          {picture.type === 'image' && ratio && picture.lift ? (
            <Raised
              src={picture.src}
              lift={picture.lift}
              ratio={ratio}
              up
              flat
            />
          ) : null}
        </span>
      ) : kind === 'points' && points?.type === 'highlights' ? (
        <span className="cv-points">
          {points.items.slice(0, 3).map((i) => {
            const Mark = MARKS[i.icon];
            return (
              <i key={i.id}>
                <Mark size={26} strokeWidth={1.7} />
              </i>
            );
          })}
        </span>
      ) : words ? (
        <span
          className="cv-words"
          lang={far ? (lang === 'ar' ? 'en' : 'ar') : lang}
          dir="auto"
        >
          {words}
        </span>
      ) : (
        <span className="cv-blank">
          <i />
          <i />
          <i />
        </span>
      )}
    </span>
  );
});
