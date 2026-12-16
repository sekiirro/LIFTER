/*
 * P18W: pure editor model shared by /settings and /branding (no React, no server code).
 * Keeps ONE draft revision for fields + uploads (audit GAP-2), dirty tracking and the
 * save/publish error mapping. Server contracts are unchanged (lib/branding/service.ts).
 */
import type { BrandingAssetActionResult } from './client-contract';
import { DEFAULT_BRAND, parseHex } from '../design/color';

export type BrandingEditorValues = {
  nameAr: string;
  nameEn: string;
  color: string;
  bannerAltAr: string;
  bannerAltEn: string;
};

export type BrandingEditorBaseline = BrandingEditorValues & {
  revision: number;
};

export type BrandingMutationResult =
  | { ok: true; status: 'saved' | 'published'; revision: number }
  | {
      ok: false;
      code: 'stale' | 'invalid' | 'invalid_branding' | 'unavailable';
    };

export type BrandingEditorActions = {
  save: (
    input: BrandingEditorValues & {
      workspaceId: string;
      expectedRevision: number;
    },
  ) => Promise<BrandingMutationResult>;
  publish: (input: {
    workspaceId: string;
    expectedRevision: number;
  }) => Promise<BrandingMutationResult>;
};

export function normalizeColor(input: string): string {
  return (parseHex(input) ?? DEFAULT_BRAND).toUpperCase();
}

export function isDirty(
  values: BrandingEditorValues,
  baseline: BrandingEditorValues,
): boolean {
  const colorValue = (
    parseHex(values.color.trim()) ?? values.color.trim()
  ).toUpperCase();
  const baselineColor = (
    parseHex(baseline.color.trim()) ?? baseline.color.trim()
  ).toUpperCase();
  return (
    values.nameAr !== baseline.nameAr ||
    values.nameEn !== baseline.nameEn ||
    colorValue !== baselineColor ||
    values.bannerAltAr !== baseline.bannerAltAr ||
    values.bannerAltEn !== baseline.bannerAltEn
  );
}

export type EditorFieldErrors = {
  name?: 'required';
  bannerAlt?: 'required';
  color?: 'invalid';
};

/** Client guard mirroring normalizeBrandDraft: one name locale is required; a banner needs one alt-text locale. */
export function validateEditorValues(
  values: BrandingEditorValues,
  hasBanner: boolean,
): EditorFieldErrors {
  const errors: EditorFieldErrors = {};
  // An empty or invalid colour must never be silently replaced by the default colour on save.
  if (parseHex(values.color.trim()) === null) errors.color = 'invalid';
  if (!values.nameAr.trim() && !values.nameEn.trim()) errors.name = 'required';
  if (hasBanner && !values.bannerAltAr.trim() && !values.bannerAltEn.trim())
    errors.bannerAlt = 'required';
  return errors;
}

/** A successful upload/remove moves the draft revision; the editor adopts it so the next save is not stale. */
export function adoptUploadRevision(
  current: number,
  result: BrandingAssetActionResult,
): number {
  return result.ok ? result.newRevision : current;
}
