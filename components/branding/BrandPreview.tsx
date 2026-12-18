/*
 * P18W brand preview. CUSTOM (no suitable 21st match: see docs/p18w/PRE-DESIGN-AUDIT.md need 14).
 * Uses deriveBrand (FR-007) to paint the staff dashboard, registration and client portal placeholder in the light and
 * dark treatments of the draft colour, shows attached logo/banner thumbnails, and explains any contrast adjustment.
 * Server-renderable, no state. Colours come from deriveBrand only; every neutral comes from canonical Apple tokens via data-scope-theme.
 */
import Image from 'next/image';
import type { CSSProperties } from 'react';
import { deriveBrand } from '../../lib/design/color';
import type { Messages } from '../../lib/i18n';
import { Bidi } from '../ui/Bidi';

type Mode = 'light' | 'dark';

function Surface({
  mode,
  color,
  name,
  logoUrl,
  bannerUrl,
  messages,
}: {
  mode: Mode;
  color: string;
  name: string;
  logoUrl?: string | null;
  bannerUrl?: string | null;
  messages: Messages;
}) {
  const brand = deriveBrand(color)[mode];
  const vars = {
    '--pv-fill': brand.fill,
    '--pv-on': brand.onFill,
    '--pv-text': brand.text,
    '--pv-ring': brand.ring,
  } as CSSProperties;
  return (
    <div
      data-scope-theme={mode}
      data-preview-mode={mode}
      style={vars}
      className="flex min-w-0 flex-col gap-3 rounded-xl bg-grouped p-3 text-label continuous"
    >
      <p className="m-0 text-footnote font-medium text-label-secondary">
        {
          messages[
            mode === 'light' ? 's93.set.previewLight' : 's93.set.previewDark'
          ]
        }
      </p>
      <div className="flex flex-col gap-1">
        <p className="m-0 text-caption-1 text-label-secondary">
          {messages['s93.set.previewStaff']}
        </p>
        <div className="flex items-center gap-2 rounded-lg bg-grouped-secondary px-3 py-2 continuous">
          {logoUrl ? (
            <Image
              src={logoUrl}
              alt=""
              unoptimized
              width={24}
              height={24}
              className="size-6 shrink-0 rounded object-contain"
              data-preview-logo={mode}
            />
          ) : (
            <span
              aria-hidden="true"
              className="size-3 shrink-0 rounded-full"
              style={{ backgroundColor: 'var(--pv-fill)' }}
            />
          )}
          <span className="min-w-0 flex-1 truncate text-subheadline font-semibold">
            <Bidi>{name}</Bidi>
          </span>
          <span
            className="shrink-0 rounded-full px-2.5 py-0.5 text-caption-1 font-medium"
            style={{ backgroundColor: 'var(--pv-fill)', color: 'var(--pv-on)' }}
          >
            {messages['s93.set.previewNav']}
          </span>
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <p className="m-0 text-caption-1 text-label-secondary">
          {messages['s93.set.previewRegistration']}
        </p>
        <div className="flex flex-col gap-2 rounded-lg bg-grouped-secondary p-3 continuous">
          {bannerUrl ? (
            <Image
              src={bannerUrl}
              alt=""
              unoptimized
              width={480}
              height={160}
              className="h-14 w-full rounded-md object-cover"
              data-preview-banner={mode}
            />
          ) : null}
          <span className="truncate text-headline">
            <Bidi>{name}</Bidi>
          </span>
          <span className="flex flex-wrap items-center justify-between gap-2">
            <span
              className="text-subheadline font-medium underline underline-offset-2"
              style={{ color: 'var(--pv-text)' }}
            >
              {messages['auth.forgotPassword']}
            </span>
            <span
              className="inline-flex h-8 shrink-0 items-center rounded-lg px-3 text-subheadline font-medium"
              style={{
                backgroundColor: 'var(--pv-fill)',
                color: 'var(--pv-on)',
              }}
            >
              {messages['s93.set.previewCta']}
            </span>
          </span>
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <p className="m-0 text-caption-1 text-label-secondary">
          {messages['s93.set.previewPortal']}
        </p>
        <p
          className="m-0 rounded-lg border border-dashed px-3 py-2 text-footnote text-label-secondary continuous"
          style={{ borderColor: 'var(--pv-ring)' }}
        >
          {messages['s93.set.previewPortalNote']}
        </p>
      </div>
    </div>
  );
}

function HexList({ hexes }: { hexes: string[] }) {
  return (
    <>
      {hexes.map((hex, index) => (
        <span key={hex}>
          {index > 0 ? ' / ' : null}
          <bdi dir="ltr" className="tabular-nums">
            {hex}
          </bdi>
        </span>
      ))}
    </>
  );
}

export function BrandPreview({
  color,
  name,
  logoUrl,
  bannerUrl,
  messages,
}: {
  color: string;
  name: string;
  logoUrl?: string | null;
  bannerUrl?: string | null;
  messages: Messages;
}) {
  const brand = deriveBrand(color);
  const lightChanged =
    brand.light.fill !== brand.source || brand.light.text !== brand.source;
  const darkChanged =
    brand.dark.fill !== brand.source || brand.dark.text !== brand.source;
  const fillHexes = Array.from(
    new Set([
      ...(lightChanged ? [brand.light.fill] : []),
      ...(darkChanged ? [brand.dark.fill] : []),
    ]),
  );
  const textHexes = Array.from(
    new Set([
      ...(lightChanged ? [brand.light.text] : []),
      ...(darkChanged ? [brand.dark.text] : []),
    ]),
  );
  const hasVisibleAdjustment = lightChanged || darkChanged;
  const note = hasVisibleAdjustment
    ? messages['s93.set.contrastNote']
        .split(/({source}|{fill}|{text})/)
        .map((part, index) => {
          if (part === '{source}') {
            return (
              <bdi key={index} dir="ltr" className="tabular-nums">
                {brand.source}
              </bdi>
            );
          }
          if (part === '{fill}') {
            return <HexList key={index} hexes={fillHexes} />;
          }
          if (part === '{text}') {
            return <HexList key={index} hexes={textHexes} />;
          }
          return part;
        })
    : messages['s93.set.contrastOk'];
  return (
    <div
      className="@container flex min-w-0 flex-col gap-3"
      data-brand-preview=""
    >
      <div className="grid grid-cols-1 gap-3 @[34rem]:grid-cols-2">
        <Surface
          mode="light"
          color={color}
          name={name}
          logoUrl={logoUrl}
          bannerUrl={bannerUrl}
          messages={messages}
        />
        <Surface
          mode="dark"
          color={color}
          name={name}
          logoUrl={logoUrl}
          bannerUrl={bannerUrl}
          messages={messages}
        />
      </div>
      <p
        className="m-0 text-footnote text-label-secondary"
        data-contrast-note=""
      >
        {note}
      </p>
    </div>
  );
}
