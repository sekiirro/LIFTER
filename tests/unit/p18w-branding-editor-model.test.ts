import { describe, expect, it } from 'vitest';
import {
  adoptUploadRevision,
  isDirty,
  normalizeColor,
  validateEditorValues,
  type BrandingEditorValues,
} from '../../lib/branding/wo-editor';
import { normalizeHex } from '../../components/ui/ColorField';
import { workspaceSlugFromName } from '../../lib/workspaces/slug';

const base: BrandingEditorValues = {
  nameAr: 'نادي النخبة',
  nameEn: 'Elite Club',
  color: '#2563EB',
  bannerAltAr: '',
  bannerAltEn: '',
};

describe('P18W branding editor model', () => {
  it('detects dirty fields and ignores colour case', () => {
    expect(isDirty(base, base)).toBe(false);
    expect(isDirty({ ...base, color: '#2563eb' }, base)).toBe(false);
    expect(isDirty({ ...base, color: '#2563EC' }, base)).toBe(true);
    for (const key of [
      'nameAr',
      'nameEn',
      'bannerAltAr',
      'bannerAltEn',
    ] as const)
      expect(isDirty({ ...base, [key]: 'x' }, base)).toBe(true);
  });

  it('requires one name locale and, only with a banner, one banner description locale', () => {
    expect(validateEditorValues(base, false)).toEqual({});
    expect(
      validateEditorValues({ ...base, nameAr: ' ', nameEn: '' }, false),
    ).toEqual({ name: 'required' });
    expect(validateEditorValues({ ...base, nameAr: '' }, false)).toEqual({});
    expect(validateEditorValues(base, true)).toEqual({ bannerAlt: 'required' });
    expect(
      validateEditorValues({ ...base, bannerAltEn: 'Banner' }, true),
    ).toEqual({});
  });

  it('adopts the new draft revision after an upload or remove, never after a failure (audit GAP-2)', () => {
    expect(
      adoptUploadRevision(3, {
        ok: true,
        assetRole: 'logo',
        newRevision: 4,
        thumbnailUrl: '/t',
      }),
    ).toBe(4);
    expect(
      adoptUploadRevision(3, {
        ok: true,
        assetRole: 'banner',
        newRevision: 5,
        thumbnailUrl: null,
      }),
    ).toBe(5);
    for (const code of [
      'stale_revision',
      'too_large',
      'invalid_type',
      'interrupted',
      'server_error',
      'forbidden',
      'bad_dimensions',
    ] as const)
      expect(adoptUploadRevision(3, { ok: false, code })).toBe(3);
  });

  it('normalises colours to #RRGGBB upper case and falls back to the default brand', () => {
    expect(normalizeColor('#abc')).toBe('#AABBCC');
    expect(normalizeColor('nope')).toBe('#0071E3');
  });

  it('normalises hex typing like the colour picker field', () => {
    expect(normalizeHex('3b82f6')).toBe('#3b82f6');
    expect(normalizeHex('#FFF')).toBe('#ffffff');
    expect(normalizeHex('#12')).toBeNull();
    expect(normalizeHex('#12345g')).toBeNull();
  });

  it('derives a create-workspace slug from the name', () => {
    expect(workspaceSlugFromName('  P9 Cairo Studio!! ')).toBe(
      'p9-cairo-studio',
    );
    expect(workspaceSlugFromName('نادي')).toBe('');
    expect(workspaceSlugFromName('a'.repeat(80)).length).toBe(50);
  });
});

describe('validateEditorValues colour', () => {
  it('rejects empty or invalid hex instead of silently saving the default colour', () => {
    const v = {
      nameAr: '',
      nameEn: 'Gym',
      color: '#zzz',
      bannerAltAr: '',
      bannerAltEn: '',
    };
    expect(validateEditorValues(v, false).color).toBe('invalid');
    expect(validateEditorValues({ ...v, color: '' }, false).color).toBe(
      'invalid',
    );
    expect(isDirty(v, { ...base, color: '#0071E3' })).toBe(true);
    expect(isDirty({ ...v, color: '' }, { ...base, color: '#0071E3' })).toBe(
      true,
    );
    expect(
      validateEditorValues({ ...v, color: '#0071e3' }, false).color,
    ).toBeUndefined();
  });
});
