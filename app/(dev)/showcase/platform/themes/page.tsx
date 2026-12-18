import { ThemeStudio } from '../../../../../components/po/themes/ThemeStudio';
import { parseThemeTab } from '../../../../../lib/platform-owner/themes';
import { SHOWCASE_WORKSPACES } from '../../../../../lib/platform-owner/fixtures';

/** Theme studio preview: save/publish simulated; assets and login stay on this device. */
export default async function ShowcaseThemeStudio({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const ws = SHOWCASE_WORKSPACES[0]!;
  return (
    <ThemeStudio
      preview
      workspace={{ id: ws.id, name: ws.label }}
      tab={parseThemeTab((await searchParams).tab)}
      draft={{
        revision: 3,
        brandingRevision: 3,
        presetId: 'nile',
        nameAr: '',
        nameEn: '',
        color: '#0F766E',
        corners: 'standard',
        surface: 'neutral',
        bannerAltAr: '',
        bannerAltEn: '',
      }}
      live={{
        revision: 2,
        color: '#0071E3',
        corners: 'standard',
        surface: 'neutral',
      }}
    />
  );
}
