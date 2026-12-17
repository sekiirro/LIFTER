import { describe, expect, it } from 'vitest';
import {
  resolveShaderCssColor,
  shaderUniforms,
  tokenRGB,
} from '../../lib/design/shader-uniforms';
import { modes } from '../../lib/design/tokens';

describe('Login smoke palette resolution', () => {
  it('prefers a theme token and falls back to the computed surface', () => {
    expect(resolveShaderCssColor('', modes.light.bg)).toBe(modes.light.bg);
    expect(resolveShaderCssColor('#112233', modes.light.bg)).toBe('#112233');
  });

  it('derives the login shader palette from the Apple tokens', () => {
    for (const mode of ['light', 'dark'] as const) {
      const u = shaderUniforms(mode);
      expect(u.background).toEqual(tokenRGB(modes[mode].bg));
      expect(u.accent).toEqual(tokenRGB('#0071E3'));
    }
  });
});
