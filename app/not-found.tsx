import type { Metadata } from 'next';
import { GhostNotFound } from '../components/shell/wo/states';

export const metadata: Metadata = { title: '404 · LIFTER' };

export default function NotFound() {
  return <GhostNotFound fullScreen />;
}
