import { notFound } from 'next/navigation';
import { MobileNavPreview } from './preview';

export default function MobileNavPreviewPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <MobileNavPreview />;
}
