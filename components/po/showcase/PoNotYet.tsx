'use client';

import { poCopy } from '../../../lib/platform-owner/copy';
import { useShellCopy } from '../../shell/wo/hooks';

/** Placeholder for showcase destinations that are built in a later task. */
export function PoNotYet() {
  const { locale } = useShellCopy();
  const t = poCopy(locale);
  return (
    <div className="po-cc-error" role="status">
      <h1 className="m-0 text-title-2 text-label">{t.waitingBackend}</h1>
      <p className="m-0 text-body text-label-secondary">{t.notSaved}</p>
    </div>
  );
}
