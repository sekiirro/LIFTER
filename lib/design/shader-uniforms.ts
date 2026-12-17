import type { Hex } from './color';
import { lifterAccent, modes } from './tokens';

type RGB = [number, number, number];

/** Prefer a theme token; use the browser-computed surface when it is unavailable. */
export function resolveShaderCssColor(token: string, computedFallback: string) {
  return token.trim() || computedFallback.trim();
}

export function tokenRGB(hex: Hex, space: 'srgb' | 'linear' = 'srgb'): RGB {
  const channel = (offset: number) => {
    const srgb = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    if (space === 'srgb') return srgb;
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  };
  return [channel(1), channel(3), channel(5)];
}

export function shaderUniforms(
  mode: keyof typeof modes,
  space: 'srgb' | 'linear' = 'srgb',
) {
  const tokens = modes[mode];
  return {
    background: tokenRGB(tokens.bg, space),
    surface: tokenRGB(tokens.card, space),
    ink: tokenRGB(tokens.text, space),
    accent: tokenRGB(lifterAccent.fill, space),
    accentInk: tokenRGB(lifterAccent[mode], space),
  };
}
