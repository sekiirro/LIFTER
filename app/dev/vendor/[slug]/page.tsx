import { notFound } from 'next/navigation';
import { PageTransitionHarness } from '../../../(dev)/dev/vendor/page-transition/PageTransitionHarness';
import { UpstreamDemoHarness } from '../../../../components/vendor/rhllom__cinematic-theme-switcher/upstream/UpstreamDemoHarness';
import { isShowcaseEnabled } from '../../../../lib/design/showcase';
import { TypingTextFidelityDemo } from '../_legacy-demos/TypingTextFidelityDemo';
import { AreaKpiFidelityDemo } from '../_legacy-demos/AreaKpiFidelityDemo';
import { ActivityStatsFidelityDemo } from '../_legacy-demos/ActivityStatsFidelityDemo';
import { PublishButtonFidelityDemo } from '../_legacy-demos/PublishButtonFidelityDemo';
import TypingTextUpstreamDemo from '@upstream/typing-demo';
import AreaChartUpstreamDemo from '@upstream/area-demo';
import ActivityStatsUpstreamDemo from '@upstream/activity-demo';
import PublishButtonUpstreamDemo from '@upstream/publish-demo';
import { AnimateSidebarUpstreamDemo } from '../../../../components/shell/AnimateSidebarUpstreamDemo';

import { blocked } from '../_gen/registry';

const demos = {
  'animate-ui-base-ui-sidebar': AnimateSidebarUpstreamDemo,
  'animate-ui__typing-text': TypingTextUpstreamDemo,
  'sean0205__area-charts-1': AreaChartUpstreamDemo,
  'lavikatiyar__activity-stats-card': ActivityStatsUpstreamDemo,
  'rafa-porto__publish-button': PublishButtonUpstreamDemo,
  'animate-ui__typing-text-lifter': TypingTextFidelityDemo,
  'sean0205__area-charts-1-lifter': AreaKpiFidelityDemo,
  'lavikatiyar__activity-stats-card-lifter': ActivityStatsFidelityDemo,
  'rafa-porto__publish-button-lifter': PublishButtonFidelityDemo,
};

export default async function VendorPreview({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  if (!isShowcaseEnabled(process.env)) notFound();
  if (slug in blocked)
    return (
      <main className="p-8" data-vendor-harness={slug} data-state="BLOCKED">
        <h1 className="t-title-2">{slug}: harness BLOCKED</h1>
        <p className="t-body mt-2 text-label-secondary">{blocked[slug]}</p>
      </main>
    );
  if (slug === 'page-transition') return <PageTransitionHarness />;
  if (slug === 'rhllom-cinematic-theme-switcher')
    return <UpstreamDemoHarness />;
  const Demo = demos[slug as keyof typeof demos];
  if (!Demo) notFound();
  if (slug === 'animate-ui-base-ui-sidebar') return <Demo />;
  const isLifterPlacement = slug.endsWith('-lifter');
  return (
    <main
      className={`mx-auto w-full p-4 sm:p-8 ${isLifterPlacement ? 'max-w-5xl' : 'max-w-none'}`}
    >
      <Demo />
    </main>
  );
}
