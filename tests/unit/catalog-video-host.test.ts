import { describe, expect, it } from 'vitest';
import { isAllowedCatalogVideoUrl } from '../../lib/catalog/video-variation';

describe('hosts a catalogue video may come from', () => {
  it('accepts only HTTPS YouTube or Google Drive hosts without credentials', () => {
    expect(isAllowedCatalogVideoUrl('https://youtu.be/abcdefghijk')).toBe(true);
    expect(
      isAllowedCatalogVideoUrl('https://drive.google.com/file/d/123'),
    ).toBe(true);
    for (const url of [
      'http://youtube.com/watch?v=1',
      'https://youtube.com.evil.example/watch?v=1',
      'https://evil.example/?next=youtube.com',
      'https://user:pass@youtube.com/watch?v=1',
      'https://m.youtube.com/watch?v=1',
    ])
      expect(isAllowedCatalogVideoUrl(url)).toBe(false);
  });

  it('T061 rejects docs.google.com while allowing Drive videos', () => {
    expect(
      isAllowedCatalogVideoUrl('https://docs.google.com/document/d/id'),
    ).toBe(false);
    expect(isAllowedCatalogVideoUrl('https://drive.google.com/file/d/id')).toBe(
      true,
    );
  });

  it('rejects allowed-host URLs with a query or fragment immediately after the host', () => {
    expect(isAllowedCatalogVideoUrl('https://youtube.com?x=1')).toBe(false);
    expect(isAllowedCatalogVideoUrl('https://youtube.com#x')).toBe(false);
    expect(isAllowedCatalogVideoUrl('https://youtube.com/?x=1')).toBe(true);
  });
});
