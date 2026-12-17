import { describe, expect, it } from 'vitest';
import {
  isVendorCommitAPath,
  parseVendoredManifest,
  shouldSkipPinnedUpstreamPayload,
  shouldSkipVendoredFile,
} from '../../scripts/format-check-changed.mjs';

const file = '.agents/skills/example/SKILL.md';
const sha = 'a'.repeat(64);
const manifestText = JSON.stringify({
  skills: [{ installed_files: [{ path: file, upstream_sha256: sha }] }],
});

describe('vendored skill format exemption', () => {
  it('skips a listed file when its bytes match pinned upstream', () => {
    const manifest = parseVendoredManifest(manifestText);
    expect(shouldSkipVendoredFile(file, sha, manifest)).toBe(true);
  });

  it('checks a listed file after any byte changes', () => {
    const manifest = parseVendoredManifest(manifestText);
    expect(shouldSkipVendoredFile(file, 'b'.repeat(64), manifest)).toBe(false);
  });

  it('checks an unlisted path', () => {
    const manifest = parseVendoredManifest(manifestText);
    expect(
      shouldSkipVendoredFile('.agents/skills/other/SKILL.md', sha, manifest),
    ).toBe(false);
  });

  it('checks paths outside the vendored skill tree', () => {
    const manifest = parseVendoredManifest(manifestText);
    expect(shouldSkipVendoredFile('docs/SKILL.md', sha, manifest)).toBe(false);
  });

  it('rejects parent traversal paths in the manifest', () => {
    const manifest = parseVendoredManifest(
      JSON.stringify({
        skills: [
          {
            installed_files: [
              { path: '.agents/skills/../outside.md', upstream_sha256: sha },
            ],
          },
        ],
      }),
    );
    expect(manifest).toBeNull();
    expect(shouldSkipVendoredFile(file, sha, manifest)).toBe(false);
  });

  it('fails closed when the manifest is missing or malformed', () => {
    expect(shouldSkipVendoredFile(file, sha, null)).toBe(false);
    expect(parseVendoredManifest('{')).toBeNull();
    expect(shouldSkipVendoredFile(file, sha, parseVendoredManifest('{'))).toBe(
      false,
    );
  });

  it('always checks the manifest itself', () => {
    const manifest = parseVendoredManifest(
      JSON.stringify({
        skills: [
          {
            installed_files: [
              {
                path: '.agents/skills/P9-SKILLS-LOCK.json',
                upstream_sha256: sha,
              },
            ],
          },
        ],
      }),
    );
    expect(
      shouldSkipVendoredFile(
        '.agents/skills/P9-SKILLS-LOCK.json',
        sha,
        manifest,
      ),
    ).toBe(false);
  });
});

describe('pinned upstream metadata format exemption', () => {
  const file = 'components/vendor/lavikatiyar__activity-stats-card/get.json';
  const sha =
    'e940453f0fdc708953f1b052a53c6d0d2b1d73fafd31bd20e254222c815a2a48';

  it('skips exact upstream bytes only', () => {
    expect(shouldSkipPinnedUpstreamPayload(file, sha)).toBe(true);
    expect(shouldSkipPinnedUpstreamPayload(file, 'b'.repeat(64))).toBe(false);
    expect(
      shouldSkipPinnedUpstreamPayload(
        'components/vendor/lavikatiyar__activity-stats-card/Component.tsx',
        sha,
      ),
    ).toBe(false);
  });
});

describe('S91-PO-4 Commit A exemption', () => {
  it('exempts only components/vendor/<slug>/commit-a/**', () => {
    expect(
      isVendorCommitAPath('components/vendor/x__y/commit-a/source/get.json'),
    ).toBe(true);
    expect(isVendorCommitAPath('components/vendor/x__y/PROVENANCE.md')).toBe(
      false,
    );
    expect(
      isVendorCommitAPath('components/vendor/x/commit-a/../../a.json'),
    ).toBe(false);
    expect(isVendorCommitAPath('app/commit-a/a.json')).toBe(false);
  });
});
