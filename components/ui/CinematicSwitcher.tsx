'use client';

import {
  useState,
  useEffect,
  useRef,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { motion } from 'motion/react';

interface Particle {
  id: number;
  delay: number;
  duration: number;
}

export type CinematicOption = {
  value: string;
  label: string;
  content: ReactNode;
  thumb?: ReactNode;
};

export function getCinematicThumbOffset(
  selectedIndex: number,
  direction: 'ltr' | 'rtl',
) {
  return selectedIndex === 1 ? (direction === 'rtl' ? -46 : 46) : 0;
}

export function CinematicSwitcher({
  value,
  options,
  label,
  onChange,
  direction = 'ltr',
  darkTheme = false,
  scale = 1,
}: {
  value: string;
  options: readonly [CinematicOption, CinematicOption];
  label: string;
  onChange: (value: string) => void;
  direction?: 'ltr' | 'rtl';
  darkTheme?: boolean;
  /** Uniform scale of the upstream 104x64 control (S91: toolbar density). */
  scale?: number;
}) {
  // State Management
  const [particles, setParticles] = useState<Particle[]>([]);
  const [isAnimating, setIsAnimating] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);

  // Ref to track toggle button DOM element
  const toggleRef = useRef<HTMLButtonElement>(null);
  const animationTimer = useRef<number | null>(null);

  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const isDark = darkTheme;

  // Handle hydration - prevent mismatch
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updateMotion = () => setReduceMotion(preference.matches);
    updateMotion();
    preference.addEventListener('change', updateMotion);
    return () => {
      preference.removeEventListener('change', updateMotion);
      if (animationTimer.current !== null)
        window.clearTimeout(animationTimer.current);
    };
  }, []);

  // Generate particles with different timing
  const generateParticles = () => {
    if (reduceMotion) return;
    const newParticles: Particle[] = [];
    const particleCount = 3; // Multiple layers

    for (let i = 0; i < particleCount; i++) {
      newParticles.push({
        id: i,
        delay: i * 0.1, // Stagger timing
        duration: 0.6 + i * 0.1, // Different durations for depth
      });
    }

    setParticles(newParticles);
    setIsAnimating(true);
    if (animationTimer.current !== null)
      window.clearTimeout(animationTimer.current);

    // Clear particles after animation
    animationTimer.current = window.setTimeout(() => {
      animationTimer.current = null;
      setIsAnimating(false);
      setParticles([]);
    }, 1000);
  };

  // Toggle handler - switches theme and triggers particles
  const handleToggle = () => {
    generateParticles();
    const nextOption = options[(selectedIndex + 1) % options.length];
    if (nextOption) onChange(nextOption.value);
  };

  return (
    <div
      className="relative inline-flex shrink-0 items-center justify-center align-middle"
      style={
        {
          width: 104 * scale,
          height: 64 * scale,
        } as CSSProperties
      }
    >
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: 104,
          height: 64,
          transform: scale === 1 ? undefined : `scale(${scale})`,
          transformOrigin: 'top left',
        }}
      >
        {/* Pill-shaped track container (solid canonical Apple fill; decorative gloss removed, SOL-15) */}
        <motion.button
          ref={toggleRef}
          onClick={handleToggle}
          type="button"
          className="relative flex h-[64px] w-[104px] items-center rounded-full p-[6px] transition-colors duration-200 focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--tint)]"
          style={{
            background: 'var(--fill-3)',
            border: '1px solid var(--separator)',
            color: 'var(--label)',
            position: 'relative',
          }}
          aria-label={label}
          aria-pressed={selectedIndex === 1}
          whileTap={reduceMotion ? undefined : { scale: 0.98 }}
        >
          {/* Background Icons */}
          <div
            className="absolute inset-0 flex items-center justify-between px-4"
            aria-hidden="true"
          >
            {options.map((option) => (
              <span
                key={option.value}
                className="grid min-w-0 place-items-center text-[14px] font-semibold"
              >
                {option.value === value &&
                option.thumb ? null : typeof option.content === 'string' ? (
                  /* decorative twin of the thumb text: drawn by CSS so it is not read as a second visible label (axe label-content-name-mismatch) */
                  <span
                    data-t={option.content}
                    className="after:content-[attr(data-t)]"
                  />
                ) : (
                  option.content
                )}
              </span>
            ))}
          </div>

          {/* Circular Thumb with Bouncy Spring Physics (preserved 300/20 spring) */}
          <motion.div
            className="relative z-10 flex h-[44px] w-[44px] items-center justify-center rounded-full overflow-hidden"
            style={{
              background: 'var(--bg-grouped-secondary)',
              boxShadow: 'var(--segment-thumb-shadow)',
              border: '1px solid var(--separator)',
            }}
            animate={{
              x: getCinematicThumbOffset(selectedIndex, direction),
            }}
            transition={{
              type: 'spring',
              stiffness: 300, // Fast, responsive movement
              damping: 20, // Bouncy feel with slight overshoot
              ...(reduceMotion ? { duration: 0 } : {}),
            }}
          >
            {/* Particle Layer - expanding circles from center */}
            {isAnimating &&
              particles.map((particle) => (
                <motion.div
                  key={particle.id}
                  className="absolute inset-0 flex items-center justify-center pointer-events-none"
                >
                  <motion.div
                    className="absolute rounded-full"
                    style={{
                      width: '10px',
                      height: '10px',
                      background:
                        'radial-gradient(circle, var(--tint) 0%, transparent 70%)',
                      mixBlendMode: 'normal',
                    }}
                    initial={{ scale: 0, opacity: 0 }}
                    animate={{ scale: isDark ? 4 : 5, opacity: [0, 0.35, 0] }}
                    transition={{
                      duration: isDark ? 0.5 : particle.duration,
                      delay: particle.delay,
                      ease: 'easeOut',
                    }}
                  />
                </motion.div>
              ))}

            {/* Icon */}
            {options[selectedIndex]?.thumb ? (
              <div className="relative z-10 text-[14px] font-semibold">
                {options[selectedIndex].thumb}
              </div>
            ) : null}
          </motion.div>
        </motion.button>
      </div>
    </div>
  );
}
