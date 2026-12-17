'use client';

import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { KitchenScene } from '../../../lib/client-portal/kitchen';
import { spring } from '../core/motion';
import { usePrefersReducedMotion } from '../core/usePrefersReducedMotion';
import styles from './ChefStage.module.css';
import { useWorkspaceThemeAsset } from '../core/WorkspaceThemeAssets';

/**
 * P6-2 ChefStage — the supplied chef illustrations brought to life.
 *
 * The source art is flattened (one bitmap per scene, no layers), so the
 * character itself cannot be articulated without visible ghosting of the
 * original limb under a moved copy (tested and rejected; see DESIGN-DECISIONS
 * D-CHEF-1). Life comes from: squash-and-stretch breathing anchored at the
 * feet, a contact shadow that answers it, and per-scene procedural layers
 * placed on the art (steam, falling ingredients, stir ripple, bubbles,
 * tasting sparkles, lid-open steam burst, smoke + embers + panic jitter,
 * plate glint + one-shot confetti). Everything pauses offscreen, on hidden
 * tabs and under reduced motion (static art + faint still steam).
 *
 * Positions are % of the 480×539 art box and use physical `left` on purpose:
 * the illustration is never mirrored in RTL.
 */

const ART = { w: 480, h: 539 };
const SRC: Record<KitchenScene, string> = {
  d1: 'chef-d1-prep',
  d2: 'chef-d2-start',
  d3: 'chef-d3-secret',
  d4: 'chef-d4-taste',
  d5: 'chef-d5-almost',
  burnt: 'chef-burnt',
  ready: 'chef-ready',
};

type Pt = { x: number; y: number };
/** Pot mouths / hotspots measured on the 480px art. */
const POT: Record<KitchenScene, Pt> = {
  d1: { x: 21, y: 49 },
  d2: { x: 26, y: 47 },
  d3: { x: 20, y: 49 },
  d4: { x: 21, y: 50 },
  d5: { x: 21, y: 50 },
  burnt: { x: 19, y: 48 },
  ready: { x: 19, y: 50 },
};

function v(vars: Record<string, string | number>): CSSProperties {
  return vars as CSSProperties;
}

function Steam({
  at,
  count = 3,
  tone = 'light',
  strength = 1,
}: {
  at: Pt;
  count?: number;
  tone?: 'light' | 'smoke';
  strength?: number;
}) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          className={tone === 'smoke' ? styles.smoke : styles.steam}
          style={v({
            left: `${at.x + (i - (count - 1) / 2) * 3}%`,
            top: `${at.y - 2}%`,
            '--d': `${(i * 1.15).toFixed(2)}s`,
            '--dx': `${(i % 2 ? 1 : -1) * (6 + i * 2)}px`,
            '--s': strength,
          })}
        />
      ))}
    </>
  );
}

const DICE = [
  '#e84a3a',
  '#5cb85c',
  '#f2c230',
  '#f08a24',
  '#e84a3a',
  '#5cb85c',
  '#f2c230',
];

function Layers({ scene }: { scene: KitchenScene }) {
  const pot = POT[scene];
  switch (scene) {
    case 'd1':
      return (
        <>
          <Steam at={pot} count={2} strength={0.55} />
          {/* ingredients "being picked": hop up from the counter and settle */}
          {[
            { x: 28, y: 52, c: '#e84a3a' },
            { x: 36, y: 53, c: '#f2efe6' },
            { x: 41, y: 52, c: '#5cb85c' },
          ].map((p, i) => (
            <span
              key={i}
              className={styles.hop}
              style={v({
                left: `${p.x}%`,
                top: `${p.y}%`,
                '--c': p.c,
                '--d': `${i * 0.9}s`,
              })}
            />
          ))}
        </>
      );
    case 'd2':
      return (
        <>
          <Steam at={pot} count={3} strength={0.8} />
          {DICE.map((c, i) => (
            <span
              key={i}
              className={styles.dice}
              style={v({
                left: `${18 + (i % 4) * 2.2}%`,
                top: '33%',
                '--c': c,
                '--d': `${(i * 0.23).toFixed(2)}s`,
                '--fall': '62px',
                '--drift': `${14 + (i % 3) * 4}px`,
                '--r': `${(i % 2 ? 1 : -1) * (140 + i * 30)}deg`,
              })}
            />
          ))}
        </>
      );
    case 'd3':
      return (
        <>
          <Steam
            at={{ x: pot.x + 1, y: pot.y - 14 }}
            count={3}
            strength={0.9}
          />
          <span
            className={styles.ripple}
            style={v({ left: `${pot.x + 2}%`, top: `${pot.y + 0.5}%` })}
          />
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className={styles.bubble}
              style={v({
                left: `${pot.x - 3 + i * 2.6}%`,
                top: `${pot.y + 0.6}%`,
                '--d': `${(i * 0.55).toFixed(2)}s`,
              })}
            />
          ))}
        </>
      );
    case 'd4':
      return (
        <>
          <Steam at={pot} count={2} strength={0.6} />
          {[
            { x: 44, y: 11, s: 1 },
            { x: 49, y: 17, s: 0.7 },
            { x: 41, y: 20, s: 0.55 },
            { x: 81, y: 24, s: 0.8 },
          ].map((p, i) => (
            <span
              key={i}
              className={styles.sparkle}
              style={v({
                left: `${p.x}%`,
                top: `${p.y}%`,
                '--s': p.s,
                '--d': `${i * 0.45}s`,
              })}
            />
          ))}
        </>
      );
    case 'd5':
      return (
        <>
          <Steam at={pot} count={5} strength={1.25} />
          {[
            { x: 76, y: 17, s: 0.9 },
            { x: 66, y: 22, s: 0.6 },
          ].map((p, i) => (
            <span
              key={i}
              className={styles.sparkle}
              style={v({
                left: `${p.x}%`,
                top: `${p.y}%`,
                '--s': p.s,
                '--d': `${i * 0.7}s`,
              })}
            />
          ))}
        </>
      );
    case 'burnt':
      return (
        <>
          <Steam
            at={{ x: pot.x - 2, y: pot.y - 6 }}
            count={4}
            tone="smoke"
            strength={1.2}
          />
          {[0, 1, 2, 3, 4].map((i) => (
            <span
              key={i}
              className={styles.ember}
              style={v({
                left: `${pot.x - 4 + i * 2.2}%`,
                top: `${pot.y}%`,
                '--d': `${(i * 0.37).toFixed(2)}s`,
                '--dx': `${(i - 2) * 5}px`,
              })}
            />
          ))}
        </>
      );
    case 'ready':
      return (
        <>
          <span
            className={styles.halo}
            style={v({ left: '64%', top: '46%' })}
          />
          <span
            className={styles.glint}
            style={v({ left: '64%', top: '46%' })}
          />
          {Array.from({ length: 14 }, (_, i) => (
            <span
              key={i}
              className={styles.confetti}
              style={v({
                left: `${30 + ((i * 37) % 50)}%`,
                top: '8%',
                '--c': DICE[i % DICE.length]!,
                '--d': `${((i % 7) * 0.06).toFixed(2)}s`,
                '--dx': `${((i * 53) % 90) - 45}px`,
                '--fall': `${180 + ((i * 29) % 120)}px`,
                '--r': `${(i % 2 ? 1 : -1) * (220 + i * 20)}deg`,
              })}
            />
          ))}
        </>
      );
  }
}

export function ChefStage({
  scene,
  alt,
  priority = false,
  sizes = '(min-width: 1024px) 460px, 78vw',
  className,
}: {
  scene: KitchenScene;
  /** Accessible description of the scene; '' makes the art decorative. */
  alt: string;
  priority?: boolean;
  sizes?: string;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = usePrefersReducedMotion();
  const [running, setRunning] = useState(true);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    let visible = true;
    const sync = () =>
      setRunning(visible && document.visibilityState === 'visible');
    const io = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? true;
      sync();
    });
    io.observe(node);
    document.addEventListener('visibilitychange', sync);
    return () => {
      io.disconnect();
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);

  const name = SRC[scene];
  const themedSrc = useWorkspaceThemeAsset(name);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const themedFailed = failedSrc === themedSrc;
  return (
    <div
      ref={ref}
      className={`${styles.stage} ${className ?? ''}`}
      data-scene={scene}
      data-running={running && !reduce ? '' : undefined}
      data-reduced={reduce ? '' : undefined}
      style={v({ aspectRatio: `${ART.w} / ${ART.h}` })}
    >
      <div className={styles.floor} aria-hidden />
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={scene}
          className={styles.scene}
          initial={
            reduce
              ? { opacity: 0 }
              : { opacity: 0, y: 18, scale: 0.97, filter: 'blur(6px)' }
          }
          animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
          exit={
            reduce
              ? { opacity: 0 }
              : {
                  opacity: 0,
                  scale: 0.98,
                  filter: 'blur(4px)',
                  transition: { duration: 0.2 },
                }
          }
          transition={spring.character}
        >
          <div className={styles.body}>
            {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP set with srcset */}
            <img
              src={
                themedSrc && !themedFailed
                  ? themedSrc
                  : `/client-portal/${name}-960.webp`
              }
              srcSet={
                themedSrc && !themedFailed
                  ? undefined
                  : `/client-portal/${name}-480.webp 480w, /client-portal/${name}-960.webp 960w, /client-portal/${name}-1440.webp 1440w`
              }
              sizes={sizes}
              width={ART.w}
              height={ART.h}
              alt={alt}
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
          </div>
          <div className={styles.fx} aria-hidden>
            <Layers scene={scene} />
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
