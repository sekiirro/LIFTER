import { SampleLinks } from '../../../../../../components/po/links/showcase/SampleLinks';

export default async function Page({
  params,
}: {
  params: Promise<{ scene: string }>;
}) {
  return <SampleLinks scene={(await params).scene} />;
}
