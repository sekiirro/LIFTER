'use client';

/* One of the four apps with an update open in it: the app's own page (its last capture) and the real message. */
import { ArrowLeft, X } from 'lucide-react';
import { memo, useMemo, useState, type ReactNode } from 'react';
import type {
  ButtonAction,
  Portal,
  Release,
} from '../../../lib/platform-owner/releases';
import { screensFor } from '../../../lib/platform-owner/releases';
import type { Lang } from '../../../lib/releases/model';
import { HoleAs, MessageCard } from '../../releases/message/Message';
import { newsCopy, newsDay } from '../../releases/whats-new/copy';
import '../../releases/whats-new/whats-new.css';
import { deskCopy, fill } from './copy';
import { pictureOf } from '../tours-studio/known';

export type Look = {
  lang: Lang;
  theme: 'light' | 'dark';
  device: 'desktop' | 'phone';
};
/** The client's app is a phone app; the others open where the owner looks. */
export const deviceOf = (portal: Portal, look: Look) =>
  portal === 'client' ? 'phone' : look.device;

/** The last capture of the app's own page. */
export function pageOf(portal: Portal, look: Look): string | null {
  const device = deviceOf(portal, look);
  const set = { locale: look.lang, theme: look.theme };
  const client = pictureOf('client', '/home', 'phone', set, true);
  // The sales home is four links on an empty page. Its registration links are the page sales people work in.
  return (
    (portal === 'client'
      ? client
      : (pictureOf(
          portal,
          portal === 'sales' ? '/registration-links' : '/',
          device,
          set,
          true,
        ) ?? client)) ?? null
  );
}

export function AppPage({
  portal,
  look,
  width,
}: {
  portal: Portal;
  look: Look;
  width?: number;
}) {
  const src = pageOf(portal, look);
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element -- a capture that is already the right size
    <img
      className="rd-page"
      src={src}
      alt=""
      draggable={false}
      decoding="sync"
      style={{
        inlineSize: width ?? (deviceOf(portal, look) === 'phone' ? 390 : 1280),
      }}
    />
  ) : null;
}

/** One of the four, drawn again only when something in it really changes: going from one app to another does not. */
export const StageWindow = memo(function StageWindow({
  release,
  portal,
  lang,
  theme,
  device,
  scale,
  message,
  live,
  writing,
  index,
  onIndex,
  onPress,
}: {
  release: Release;
  portal: Portal;
  lang: Lang;
  theme: 'light' | 'dark';
  device: Look['device'];
  scale: number;
  message: boolean;
  live: boolean;
  writing?: boolean;
  index?: number;
  onIndex?: (n: number) => void;
  onPress: (p: Portal, a: ButtonAction) => void;
}) {
  return (
    <AppWindow
      release={release}
      portal={portal}
      look={{ lang, theme, device }}
      scale={scale}
      message={message}
      live={live}
      writing={writing}
      index={index}
      onIndex={onIndex}
      onPress={(a) => onPress(portal, a)}
    />
  );
});

/** What's New as it stands open beside somebody's page. Where an update that waits is really read. */
export function StillPanel({
  release,
  lang,
  children,
}: {
  release: Release;
  lang: Lang;
  children: ReactNode;
}) {
  const c = newsCopy(lang);
  return (
    <>
      <div className="wn-dim wn-still" />
      <div
        className="wn wn-still"
        data-reading=""
        dir={lang === 'ar' ? 'rtl' : 'ltr'}
        lang={lang}
      >
        <div className="wn-top">
          <span className="wn-back">
            <ArrowLeft size={18} aria-hidden className="ms-flip" />
            {c.back}
          </span>
          <p className="wn-day">
            {newsDay(release.publishAt ?? new Date().toISOString(), lang)}{' '}
            <bdi>{release.version}</bdi>
          </p>
          <span className="wn-x">
            <X size={18} aria-hidden />
          </span>
        </div>
        <div className="wn-page">{children}</div>
      </div>
    </>
  );
}

export function AppWindow({
  release,
  portal,
  look,
  scale,
  message,
  index = 0,
  onIndex,
  onPress,
  children,
  className = '',
  live,
  writing,
}: {
  release: Release;
  portal: Portal;
  look: Look;
  scale: number;
  /** False: only the app's own page, for an app that does not get it. */
  message: boolean;
  index?: number;
  onIndex?: (n: number) => void;
  onPress?: (a: ButtonAction) => void;
  children?: ReactNode;
  className?: string;
  /** The buttons work. Otherwise it is a picture and nothing in it can be reached. */
  live?: boolean;
  /** Its words are being written: it can be reached, and nothing in it moves by itself. */
  writing?: boolean;
}) {
  const place = release.presentation;
  const waits = release.delivery === 'history';
  const hole = useMemo(
    () => (l: Lang) =>
      fill(deskCopy(l).hole, { l: l === 'ar' ? 'بالعربي' : 'English' }),
    [],
  );
  const [own, setOwn] = useState(0);
  const at = onIndex ? index : own;
  const go = onIndex ?? setOwn;
  const screens = screensFor(release, portal);
  const card = (inside: boolean) => (
    <MessageCard
      inside={inside}
      still={!live || writing}
      must={release.dismissal === 'until_finished' && !waits}
      as={place}
      screens={screens}
      lang={look.lang}
      index={at}
      onIndex={go}
      onClose={() => go(0)}
      onPress={(a) => {
        if (writing) return;
        if (a.kind === 'next') go(Math.min(at + 1, screens.length - 1));
        else if (a.kind === 'close') go(0);
        else onPress?.(a);
      }}
    />
  );
  return (
    <div
      className={`rd-window ${className}`}
      data-scope-theme={look.theme}
      data-device={deviceOf(portal, look)}
    >
      <div
        className="rd-world"
        inert={!live && !children && !writing}
        style={{
          inlineSize: `${100 / scale}%`,
          blockSize: `${100 / scale}%`,
          scale: String(scale),
        }}
        dir={look.lang === 'ar' ? 'rtl' : 'ltr'}
        lang={look.lang}
      >
        <AppPage portal={portal} look={look} />
        {message && !waits && (place !== 'spotlight' || children) ? (
          <div className="ms-dim" />
        ) : null}
        {children ?? (
          <HoleAs.Provider value={writing ? null : hole}>
            {!message ? null : waits ? (
              <StillPanel release={release} lang={look.lang}>
                {card(true)}
              </StillPanel>
            ) : (
              <div className="ms-root" data-layer="inside">
                <div className="ms-lay" data-as={place}>
                  <div className="ms-hold">{card(false)}</div>
                </div>
              </div>
            )}
          </HoleAs.Provider>
        )}
      </div>
    </div>
  );
}
