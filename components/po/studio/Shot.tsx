'use client';

/** One real screen of a workspace, still and small. */
import { useMemo } from 'react';
import {
  deriveBrand,
  DEFAULT_BRAND,
  type Hex,
} from '../../../lib/design/color';
import type { Locale } from '../../../lib/design/preferences';
import {
  CORNER_RADIUS,
  SURFACE_TINT,
} from '../../../lib/platform-owner/themes';
import type { Look } from '../../../lib/platform-owner/workspace-studio-model';
import { css } from './parts';
import { ScreenContext } from './screen-facts';
import { Home, Join, SignIn, Team } from './Screens';
import { words } from './words';
import './look.css';

export type ShotScreen = 'join' | 'signin' | 'staff' | 'home';
const NOW = Date.now();
const none = () => {};

export function Shot({
  look,
  label,
  screen,
  theme,
  locale,
  width,
}: {
  look: Look;
  label: string;
  screen: ShotScreen;
  theme: 'light' | 'dark';
  locale: Locale;
  width: number;
}) {
  const facts = useMemo(
    () => ({
      ws: { label },
      model: { now: NOW },
      locale,
      w: words(locale),
      names: look.names,
    }),
    [label, locale, look.names],
  );
  const b = deriveBrand((look.colour ?? DEFAULT_BRAND).toUpperCase() as Hex)[
    theme
  ];
  const shows = { images: look.images, wide: false, onPick: none };
  return (
    <ScreenContext.Provider value={facts}>
      <span
        className="st-shot"
        data-scope-theme={theme}
        aria-hidden
        style={{ inlineSize: width, blockSize: width * 2 }}
      >
        <span
          className="st-app"
          style={{
            ...css({
              '--st-b': b.fill,
              '--st-on-b': b.onFill,
              '--st-b-text': b.text,
              '--st-app': SURFACE_TINT[look.tone][theme],
              '--st-r': `${CORNER_RADIUS[look.corners]}px`,
            }),
            scale: width / 390,
          }}
        >
          <span className="st-app-screen">
            {screen === 'home' ? (
              <Home wide={false} />
            ) : screen === 'staff' ? (
              <Team wide={false} />
            ) : screen === 'join' ? (
              <Join {...shows} mode={theme} />
            ) : (
              <SignIn {...shows} own={look.signin === 'coach'} mode={theme} />
            )}
          </span>
        </span>
      </span>
    </ScreenContext.Provider>
  );
}
