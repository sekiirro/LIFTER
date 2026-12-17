import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PUBLISHED_THEME,
  parsePublishedTheme,
} from '../../../lib/platform-owner/themes';

describe('parsePublishedTheme', () => {
  it('returns the LIFTER theme for malformed or extended records', () => {
    expect(parsePublishedTheme(null)).toEqual(DEFAULT_PUBLISHED_THEME);
    expect(
      parsePublishedTheme({
        presetId: 'lifter',
        color: '#fff000',
        cornerStyle: 'standard',
        backgroundTone: 'neutral',
        success: '#00ff00',
      }),
    ).toEqual(DEFAULT_PUBLISHED_THEME);
  });

  it('normalizes valid workspace token values', () => {
    expect(
      parsePublishedTheme({
        presetId: 'nile',
        color: '#0f766e',
        cornerStyle: 'soft',
        backgroundTone: 'cool',
      }),
    ).toEqual({
      presetId: 'nile',
      color: '#0F766E',
      cornerStyle: 'soft',
      backgroundTone: 'cool',
    });
  });
});
