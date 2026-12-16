'use client';

import { createContext, useContext } from 'react';
import type { PaletteClient } from '../../../app/(app)/trainer-actions';
import type { StaffNotice } from '../../../lib/progress-coaching/food-replacement/notice-projection';

/** True inside /showcase/trainer: synthetic data, no server actions. */
export const TpPreviewContext = createContext(false);
export const useTpPreview = () => useContext(TpPreviewContext);

/** Preview-only data sources injected by the showcase layout. */
export type TpPreviewData = {
  notices: StaffNotice[];
  clients: PaletteClient[];
};
export const TpPreviewDataContext = createContext<TpPreviewData | null>(null);
export const useTpPreviewData = () => useContext(TpPreviewDataContext);
