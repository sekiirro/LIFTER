'use client';

import { motion, useInView } from 'motion/react';
import { usePrefersReducedMotion } from './usePrefersReducedMotion';
import { useRef, useState } from 'react';
import { spring } from './motion';
import styles from './Mascot.module.css';
import { useWorkspaceThemeAsset } from './WorkspaceThemeAssets';

/**
 * LIFTER chef mascot. Decorative (alt=""), enters with a character spring and
 * floats gently while visible; motion stops offscreen and for reduced motion.
 */
export function Mascot({
  className,
  priority = false,
  float = true,
  sizes = '(min-width: 1024px) 420px, 60vw',
}: {
  className?: string;
  priority?: boolean;
  float?: boolean;
  sizes?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const themedSrc = useWorkspaceThemeAsset('mascot');
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const themedFailed = failedSrc === themedSrc;
  const inView = useInView(ref, { margin: '-10% 0px' });
  const reduce = usePrefersReducedMotion();
  const floating = float && inView && !reduce;
  return (
    <motion.div
      ref={ref}
      className={`${styles.wrap} ${className ?? ''}`}
      initial={{ opacity: 0, y: 24, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ ...spring.character, delay: 0.15 }}
    >
      <motion.div
        className={styles.float}
        animate={floating ? { y: [0, -8, 0] } : { y: 0 }}
        transition={
          floating
            ? { duration: 6, repeat: Infinity, ease: 'easeInOut' }
            : spring.ui
        }
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP set with srcset */}
        <img
          src={
            themedSrc && !themedFailed
              ? themedSrc
              : '/client-portal/mascot-640.webp'
          }
          srcSet={
            themedSrc && !themedFailed
              ? undefined
              : '/client-portal/mascot-320.webp 320w, /client-portal/mascot-640.webp 640w, /client-portal/mascot-1280.webp 1280w'
          }
          sizes={sizes}
          width={640}
          height={794}
          alt=""
          decoding="async"
          fetchPriority={priority ? 'high' : 'auto'}
          className={styles.img}
          draggable={false}
          onError={
            themedSrc && !themedFailed
              ? () => setFailedSrc(themedSrc)
              : undefined
          }
        />
      </motion.div>
      <div className={styles.shadow} aria-hidden />
    </motion.div>
  );
}
