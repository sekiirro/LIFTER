'use server';

import { isShowcaseEnabled } from '../../../../../lib/design/showcase';

/** Showcase only: never touches data; lets the inbox interactions be previewed. */
export async function demoMarkRead(): Promise<{ status: string }> {
  return { status: isShowcaseEnabled(process.env) ? 'read' : 'denied' };
}
export async function demoDismiss(): Promise<{ status: string }> {
  return { status: isShowcaseEnabled(process.env) ? 'dismissed' : 'denied' };
}
