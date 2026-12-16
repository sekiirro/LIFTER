'use client';

import { useState, useEffect, useRef, useId, type ReactNode } from 'react';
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
}: {
  value: string;
  options: readonly [CinematicOption, CinematicOption];
  label: string;
  onChange: (value: string) => void;
  direction?: 'ltr' | 'rtl';
  darkTheme?: boolean;
}) {
  // State Management
  const filterId = useId();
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
    <div className="relative inline-block">
      {/* SVG Filter for Film Grain Texture */}
      <svg className="absolute w-0 h-0">
        <defs>
          {/* Light mode grain - subtle */}
          <filter id={`${filterId}-grain-light`}>
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.9"
              numOctaves="4"
              result="noise"
            />
            <feColorMatrix
              in="noise"
              type="saturate"
              values="0"
              result="desaturatedNoise"
            />
            <feComponentTransfer in="desaturatedNoise" result="lightGrain">
              <feFuncA type="linear" slope="0.3" />
            </feComponentTransfer>
            <feBlend in="SourceGraphic" in2="lightGrain" mode="overlay" />
          </filter>

          {/* Dark mode grain - more visible */}
          <filter id={`${filterId}-grain-dark`}>
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.9"
              numOctaves="4"
              result="noise"
            />
            <feColorMatrix
              in="noise"
              type="saturate"
              values="0"
              result="desaturatedNoise"
            />
            <feComponentTransfer in="desaturatedNoise" result="darkGrain">
              <feFuncA type="linear" slope="0.5" />
            </feComponentTransfer>
            <feBlend in="SourceGraphic" in2="darkGrain" mode="overlay" />
          </filter>
        </defs>
      </svg>

      {/* Pill-shaped track container */}
      <motion.button
        ref={toggleRef}
        onClick={handleToggle}
        type="button"
        className="relative flex h-[64px] w-[104px] items-center rounded-full p-[6px] transition-[filter] duration-200 [@media(hover:hover)_and_(pointer:fine)]:hover:brightness-105 focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--brand-ring)]"
        style={{
          background:
            'radial-gradient(ellipse at top left, var(--color-card) 0%, var(--color-surface-secondary) 40%, var(--color-card) 100%)',
          boxShadow: `
            inset 5px 5px 12px color-mix(in srgb, var(--color-text) 18%, transparent),
            inset -5px -5px 12px var(--color-glass-highlight),
            inset 8px 8px 16px color-mix(in srgb, var(--color-text) 18%, transparent),
            inset -8px -8px 16px var(--color-glass-highlight),
            inset 0 2px 4px color-mix(in srgb, var(--color-text) 18%, transparent),
            inset 0 -2px 4px var(--color-glass-highlight),
            inset 0 0 20px color-mix(in srgb, var(--color-text) 18%, transparent),
            0 1px 2px var(--color-glass-highlight),
            0 2px 4px color-mix(in srgb, var(--color-text) 18%, transparent),
            0 8px 16px color-mix(in srgb, var(--color-text) 18%, transparent),
            0 16px 32px color-mix(in srgb, var(--color-text) 18%, transparent),
            0 24px 48px color-mix(in srgb, var(--color-text) 18%, transparent)
          `,
          border: '2px solid var(--color-glass-rim)',
          color: 'var(--color-text)',
          position: 'relative',
        }}
        aria-label={label}
        aria-pressed={selectedIndex === 1}
        whileTap={reduceMotion ? undefined : { scale: 0.98 }}
      >
        {/* Deep inner groove/rim effect */}
        <div
          className="absolute inset-[3px] rounded-full pointer-events-none"
          style={{
            boxShadow:
              'inset 0 2px 6px color-mix(in srgb, var(--color-text) 18%, transparent), inset 0 -1px 3px var(--color-glass-highlight)',
          }}
        />

        {/* Multi-layer glossy overlay */}
        <div
          className="absolute inset-0 rounded-full pointer-events-none"
          style={{
            background: `
              radial-gradient(ellipse at top, var(--color-glass-highlight) 0%, transparent 50%),
              linear-gradient(to bottom, var(--color-glass-highlight) 0%, transparent 30%, transparent 70%, color-mix(in srgb, var(--color-text) 18%, transparent) 100%)
            `,
            mixBlendMode: 'overlay',
          }}
        />

        {/* Ambient occlusion effect */}
        <div
          className="absolute inset-0 rounded-full pointer-events-none"
          style={{
            boxShadow:
              'inset 0 0 15px color-mix(in srgb, var(--color-text) 18%, transparent)',
          }}
        />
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
              {option.value === value && option.thumb ? null : option.content}
            </span>
          ))}
        </div>

        {/* Circular Thumb with Bouncy Spring Physics */}
        <motion.div
          className="relative z-10 flex h-[44px] w-[44px] items-center justify-center rounded-full overflow-hidden"
          style={{
            background:
              'linear-gradient(145deg, var(--color-card) 0%, var(--color-surface-secondary) 50%, var(--color-card) 100%)',
            boxShadow: `
              inset 2px 2px 4px var(--color-glass-highlight),
              inset -2px -2px 4px color-mix(in srgb, var(--color-text) 18%, transparent),
              inset 0 1px 2px var(--color-glass-highlight),
              0 1px 2px var(--color-glass-highlight),
              0 8px 32px color-mix(in srgb, var(--color-text) 18%, transparent),
              0 4px 12px color-mix(in srgb, var(--color-text) 18%, transparent),
              0 2px 4px color-mix(in srgb, var(--color-text) 18%, transparent)
            `,
            border: '2px solid var(--color-glass-rim)',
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
          {/* Glossy shine overlay on thumb */}
          <div
            className="absolute inset-0 rounded-full pointer-events-none"
            style={{
              background:
                'linear-gradient(to bottom, var(--color-glass-highlight) 0%, transparent 40%, color-mix(in srgb, var(--color-text) 18%, transparent) 100%)',
              mixBlendMode: 'overlay',
            }}
          />
          {/* Particle Layer - expanding circles from center with grainy texture */}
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
                      'radial-gradient(circle, var(--brand-fill) 0%, transparent 70%)',
                    mixBlendMode: 'normal',
                  }}
                  initial={{ scale: 0, opacity: 0 }}
                  animate={{ scale: isDark ? 6 : 8, opacity: [0, 1, 0] }}
                  transition={{
                    duration: isDark ? 0.5 : particle.duration,
                    delay: particle.delay,
                    ease: 'easeOut',
                  }}
                >
                  {/* Grainy texture overlay */}
                  <div
                    className="absolute inset-0 rounded-full opacity-40"
                    style={{
                      backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E")`,
                      mixBlendMode: 'overlay',
                    }}
                  />
                </motion.div>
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
  );
}
