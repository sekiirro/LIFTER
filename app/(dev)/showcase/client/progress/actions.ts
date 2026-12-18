'use server';

import { isShowcaseEnabled } from '../../../../../lib/design/showcase';
import type { MeasurementWriteResult } from '../../../../../lib/progress-coaching/correction-input';

/** Showcase only: never writes anything; answers like the real action so the dialogs can be previewed. */
export async function demoRecordAction(): Promise<MeasurementWriteResult> {
  return {
    status: isShowcaseEnabled(process.env) ? 'recorded' : 'unavailable',
  };
}

export async function demoUpdateAction(): Promise<MeasurementWriteResult> {
  return { status: isShowcaseEnabled(process.env) ? 'updated' : 'unavailable' };
}
