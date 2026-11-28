'use client';

import { useRef } from 'react';
import styles from './client-portal.module.css';

/**
 * F22 P3 nutrition print frame: sizes the sandboxed F18 print document to
 * its content. `sandbox="allow-same-origin"` lets the parent read the srcdoc
 * document's height; scripts stay blocked (no `allow-scripts`), so the frame
 * still cannot run scripts, submit forms, or navigate. The CSS
 * `min-block-size` remains the floor when the content cannot be measured.
 */
export function NutritionPlanFrame({
  title,
  srcDoc,
}: {
  title: string;
  srcDoc: string;
}) {
  const frameRef = useRef<HTMLIFrameElement>(null);

  function sizeToContent() {
    const frame = frameRef.current;
    const doc = frame?.contentDocument;
    if (!frame || !doc) return;
    const height = Math.max(
      doc.documentElement.scrollHeight,
      doc.body?.scrollHeight ?? 0,
    );
    if (height > 0) frame.style.height = `${height}px`;
  }

  return (
    <iframe
      ref={frameRef}
      className={styles.planFrame}
      title={title}
      sandbox="allow-same-origin"
      srcDoc={srcDoc}
      onLoad={sizeToContent}
    />
  );
}
