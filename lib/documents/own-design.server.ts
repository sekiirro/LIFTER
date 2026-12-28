import 'server-only';

/** The server's own look at every file of an own design, whatever the page that sent it says about it. */
import { createHash } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import {
  BRANDING_IMAGE_LIMITS,
  validateBrandingImage,
} from '../branding/image-validation';
import { OWN_DESIGN, readBones, type Problem, stops } from './own-design';

export type CheckedFile = {
  bytes: Uint8Array<ArrayBuffer>;
  sha256: string;
  contentType: 'application/pdf' | 'image/webp' | 'image/png';
  width: number | null;
  height: number | null;
};
const hashOf = (bytes: Uint8Array) =>
  createHash('sha256').update(bytes).digest('hex');

/** All that a file unpacks to together, so many small streams are no way around the limit. */
const MOST = 48 * 1024 * 1024;

export function checkOriginal(
  bytes: Uint8Array<ArrayBuffer>,
  pages: number,
): CheckedFile | Problem {
  let left = MOST;
  const bones = readBones(bytes, (packed) => {
    const out = inflateSync(packed, { maxOutputLength: Math.max(1, left) });
    left -= out.length;
    return out;
  });
  const bad = bones.problems.find(stops);
  if (bad) return bad;
  if (bones.pages < pages) return { code: 'broken' };
  return {
    bytes,
    sha256: hashOf(bytes),
    contentType: 'application/pdf',
    width: null,
    height: null,
  };
}

/** A still picture of a whole page, taken apart and put together again without anything that is not picture. */
export function checkPage(bytes: Uint8Array<ArrayBuffer>): CheckedFile | null {
  try {
    const out = validateBrandingImage(bytes, {
      role: 'banner',
      limits: {
        ...BRANDING_IMAGE_LIMITS.banner,
        maxIngressBytes: OWN_DESIGN.maxBytes,
        maxOutputBytes: OWN_DESIGN.maxBytes,
        maxWidth: 2400,
        maxHeight: 4000,
        maxPixels: 2400 * 4000,
        /* Safari writes a page as a PNG in small pieces. The size of the file is what is limited. */
        maxChunks: 4096,
      },
    });
    if (
      out.width < 900 ||
      Math.abs(out.width / out.height - OWN_DESIGN.ratio) > 0.003
    )
      return null;
    return {
      bytes: out.bytes,
      sha256: out.contentHash,
      contentType: out.mediaType,
      width: out.width,
      height: out.height,
    };
  } catch {
    return null;
  }
}
