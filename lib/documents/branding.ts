/**
 * Dynamic document branding engine.
 * Preserves the exact `brandTokens(hex)` color-derivation algorithm from the
 * authoritative Opus reference (`LIFTER-Digital-Books.html:1267-1279`), paired
 * with LIFTER's OKLCH contrast helpers for Studio warnings.
 */
import { contrastRatio, parseHex, type Hex } from '../design/color';
import { documentColors } from '../design/tokens';
import type { DocumentBrandInfo, DocumentBrandTokens } from './types';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const v = parseInt(full, 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((x) =>
        Math.max(0, Math.min(255, Math.round(x)))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}

export function mixHex(a: string, b: string, weight: number): string {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  return rgbToHex(
    A[0] * (1 - weight) + B[0] * weight,
    A[1] * (1 - weight) + B[1] * weight,
    A[2] * (1 - weight) + B[2] * weight,
  );
}

export function relativeLuminance(hex: string): number {
  const parts = hexToRgb(hex).map((value) => {
    const v = value / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return (
    0.2126 * (parts[0] ?? 0) +
    0.7152 * (parts[1] ?? 0) +
    0.0722 * (parts[2] ?? 0)
  );
}

/** Exact Opus `brandTokens(hex)` propagation formula. */
export function brandTokens(
  rawHex: string,
  fallback: string = documentColors.brandBlue,
): DocumentBrandTokens {
  const parsed =
    parseHex(rawHex) ?? parseHex(fallback) ?? (documentColors.brandBlue as Hex);
  const hex = parsed.toUpperCase();
  return {
    brand: hex,
    brandHi: mixHex(hex, documentColors.white, 0.35),
    brandLo: mixHex(hex, documentColors.black, 0.35),
    brandSoft: mixHex(hex, documentColors.white, 0.88),
    brandInk:
      relativeLuminance(hex) > 0.35
        ? documentColors.nearBlack
        : documentColors.white,
  };
}

/** CSS custom properties object for attaching directly to a `.bk` root element. */
export function brandCssVars(
  tokens: DocumentBrandTokens,
): Record<string, string> {
  return {
    '--brand': tokens.brand,
    '--brand-hi': tokens.brandHi,
    '--brand-lo': tokens.brandLo,
    '--brand-soft': tokens.brandSoft,
    '--brand-ink': tokens.brandInk,
  };
}

/** Evaluate contrast suitability for PO Theme Studio feedback (non-destructive). */
export function evaluateDocumentAccentContrast(rawHex: string): {
  onDarkPaper: number;
  onLightPaper: number;
  onButtonInk: number;
  lowContrastOnDark: boolean;
  lowContrastOnLight: boolean;
} {
  const tokens = brandTokens(rawHex);
  const brandHex = tokens.brand as Hex;
  const inkHex = tokens.brandInk as Hex;
  const onDarkPaper = contrastRatio(brandHex, documentColors.darkPaper);
  const onLightPaper = contrastRatio(brandHex, documentColors.white);
  const onButtonInk = contrastRatio(brandHex, inkHex);
  return {
    onDarkPaper: Math.round(onDarkPaper * 100) / 100,
    onLightPaper: Math.round(onLightPaper * 100) / 100,
    onButtonInk: Math.round(onButtonInk * 100) / 100,
    lowContrastOnDark: onDarkPaper < 3.0,
    lowContrastOnLight: onLightPaper < 3.0,
  };
}

export function deriveMonogram(workspaceName: string): string {
  const trimmed = workspaceName.trim();
  if (!trimmed) return 'LF';
  const words = trimmed.split(/\s+/).filter(Boolean);
  const first = words[0];
  if (
    words.length >= 2 &&
    first &&
    /^[A-Za-z0-9]+$/.test(first) &&
    first.length <= 2
  ) {
    return first.toUpperCase();
  }
  return words
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? '')
    .join('')
    .toUpperCase();
}

export function isSafeLogoUrl(url: string | null | undefined): string | null {
  if (!url || typeof url !== 'string') return null;
  if (
    url.startsWith('data:image/png;base64,') ||
    url.startsWith('data:image/webp;base64,')
  ) {
    return url;
  }
  if (url.startsWith('/') && !url.startsWith('//')) return url;
  return null;
}

export function buildDocumentBrand(input: {
  workspaceName: string;
  accentHex: string;
  logoUrl?: string | null;
  useWorkspaceLogo?: boolean;
  fallbackAccent?: string;
}): DocumentBrandInfo {
  const tokens = brandTokens(input.accentHex, input.fallbackAccent);
  return {
    workspaceName: input.workspaceName.trim() || 'LIFTER',
    monogram: deriveMonogram(input.workspaceName),
    logoUrl:
      input.useWorkspaceLogo === false ? null : isSafeLogoUrl(input.logoUrl),
    accentHex: tokens.brand,
    tokens,
  };
}
