// @vitest-environment jsdom
// M1 both titles editable, M3 leaving never silently drops edits.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  $,
  byLabel,
  button,
  click,
  draft,
  fakeAdapter,
  installDom,
  openForm,
  render,
  snapshotOf,
  type,
  unmount,
} from './harness';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

describe('forms studio titles and leaving', () => {
  beforeAll(installDom);
  afterEach(unmount);

  it.each(['en', 'ar'] as const)(
    'edits English and Arabic titles from the %s interface',
    async (locale) => {
      const adapter = fakeAdapter(snapshotOf([draft]));
      await render(adapter, { locale });
      await openForm('f-draft');
      await click(button(locale === 'ar' ? 'الاتنين' : 'Both'));
      const en = $<HTMLInputElement>('.tfs-title-input[lang="en"]')!;
      const ar = $<HTMLInputElement>('.tfs-title-input[lang="ar"]')!;
      await type(en, 'New English');
      await type(ar, 'عربي جديد');
      await click(button(locale === 'ar' ? 'احفظ' : 'Save'));
      expect(adapter.saveDraft).toHaveBeenLastCalledWith(
        'wo',
        expect.objectContaining({
          title: { en: 'New English', ar: 'عربي جديد' },
        }),
        expect.any(String),
      );
    },
  );

  it('saves then returns to the library', async () => {
    const adapter = fakeAdapter(snapshotOf([draft]));
    await render(adapter);
    await openForm('f-draft');
    await type($<HTMLInputElement>('.tfs-title-input')!, 'Renamed');
    await click(byLabel('All forms'));
    expect(adapter.saveDraft).toHaveBeenCalledTimes(1);
    expect($('[data-form-id="f-draft"]')?.textContent).toContain('Renamed');
  });

  it('stays open and asks before discarding when the save fails', async () => {
    const adapter = fakeAdapter(snapshotOf([draft]), {
      saveDraft: vi.fn(async () => ({ status: 'invalid' as const })),
    });
    await render(adapter);
    await openForm('f-draft');
    await type($<HTMLInputElement>('.tfs-title-input')!, 'Unsaveable');
    await click(byLabel('All forms'));
    expect($('.tfs-title-input')).not.toBeNull();
    expect($('dialog[open]')?.textContent).toContain('Leave without saving?');
    await click(button('Discard changes'));
    expect($('[data-form-id="f-draft"]')?.textContent).toContain(
      'Intake draft',
    );
  });
});
