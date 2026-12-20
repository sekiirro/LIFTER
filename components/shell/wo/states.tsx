'use client';

/*
 * Not-found / permission-denied / fetch-error states (ERR-01, ERR-02).
 * Three DISTINCT states: different icon, copy and actions.
 *  - GhostNotFound: C11 xubohuah Ghost 404 (structure + motion kept, local asset).
 *  - PermissionDenied: lock icon, back / home. No retry (retrying cannot grant access).
 *  - FetchError: warning icon, Try again (re-fetches the segment) / home.
 */
import { AnimatePresence, motion } from 'framer-motion';
import { Lock, TriangleAlert } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { buttonVariants } from '../../ds/Button';
import { cn } from '../../../lib/utils';
import { useReducedMotionPref, useShellCopy } from './hooks';

const ease = [0.43, 0.13, 0.23, 0.96] as const;
const containerVariants = {
  hidden: { opacity: 0, y: 30 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.7,
      ease,
      delayChildren: 0.1,
      staggerChildren: 0.1,
    },
  },
};
const itemVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.6, ease } },
};
const numberVariants = {
  hidden: (direction: number) => ({
    opacity: 0,
    x: direction * 40,
    y: 15,
    rotate: direction * 5,
  }),
  visible: {
    opacity: 0.7,
    x: 0,
    y: 0,
    rotate: 0,
    transition: { duration: 0.8, ease },
  },
};
const ghostVariants = {
  hidden: { scale: 0.8, opacity: 0, y: 15, rotate: -5 },
  visible: {
    scale: 1,
    opacity: 1,
    y: 0,
    rotate: 0,
    transition: { duration: 0.6, ease },
  },
  hover: {
    scale: 1.1,
    y: -10,
    rotate: [0, -5, 5, -5, 0],
    transition: {
      duration: 0.8,
      ease: 'easeInOut' as const,
      rotate: {
        duration: 2,
        ease: 'linear' as const,
        repeat: Infinity,
        repeatType: 'reverse' as const,
      },
    },
  },
  floating: {
    y: [-5, 5],
    transition: {
      y: {
        duration: 2,
        ease: 'easeInOut' as const,
        repeat: Infinity,
        repeatType: 'reverse' as const,
      },
    },
  },
};

function Frame({
  fullScreen,
  children,
}: {
  fullScreen?: boolean;
  children: ReactNode;
}) {
  return (
    <main
      className={cn(
        'flex flex-col items-center justify-center bg-background px-4 text-label',
        fullScreen ? 'min-h-svh' : 'min-h-[calc(100svh-120px)]',
      )}
    >
      {children}
    </main>
  );
}

export function GhostNotFound({
  fullScreen = false,
  empty,
}: {
  fullScreen?: boolean;
  empty?: { title: string; description: string };
}) {
  const { s } = useShellCopy();
  const reduced = useReducedMotionPref();
  const router = useRouter();
  const content = (
    <AnimatePresence mode="wait">
      <motion.div
        className="text-center"
        variants={containerVariants}
        initial={reduced ? false : 'hidden'}
        animate="visible"
        exit="hidden"
      >
        <div
          className={cn(
            'flex items-center justify-center gap-4',
            empty ? 'mb-4 md:mb-5' : 'mb-8 md:mb-12 md:gap-6',
          )}
          aria-hidden
        >
          {!empty && (
            <motion.span
              className="select-none text-[80px] font-bold text-label opacity-70 [font-feature-settings:'tnum'] md:text-[120px]"
              variants={numberVariants}
              custom={-1}
            >
              4
            </motion.span>
          )}
          <motion.div
            variants={ghostVariants}
            whileHover={reduced ? undefined : 'hover'}
            animate={reduced ? 'visible' : ['visible', 'floating']}
          >
            <Image
              src="/assets/ghost-404.png"
              alt=""
              width={96}
              height={120}
              className="h-[80px] w-auto select-none object-contain md:h-[120px]"
              style={{ width: 'auto' }}
              draggable={false}
              priority
            />
          </motion.div>
          {!empty && (
            <motion.span
              className="select-none text-[80px] font-bold text-label opacity-70 [font-feature-settings:'tnum'] md:text-[120px]"
              variants={numberVariants}
              custom={1}
            >
              4
            </motion.span>
          )}
        </div>
        <motion.h1
          className={cn(
            'text-label',
            empty ? 'mb-1.5 text-title-3 font-semibold' : 'mb-3 text-title-1',
          )}
          variants={itemVariants}
        >
          {empty?.title ?? s.notFoundTitle}
        </motion.h1>
        <motion.p
          className={cn(
            'mx-auto max-w-md text-label-secondary',
            empty ? 'mb-0 text-subheadline' : 'mb-8 text-body',
          )}
          variants={itemVariants}
        >
          {empty?.description ?? s.notFoundBody}
        </motion.p>
        {!empty && (
          <motion.div
            variants={itemVariants}
            className="flex flex-wrap items-center justify-center gap-3"
          >
            <button
              type="button"
              onClick={() => {
                if (window.history.length > 1) router.back();
                else router.push('/');
              }}
              className={buttonVariants({
                variant: 'gray',
                size: 'xl',
                shape: 'capsule',
                className: 'max-lg:min-h-11 max-lg:min-w-11',
              })}
            >
              {s.notFoundBack}
            </button>
            <Link
              href="/"
              className={buttonVariants({
                variant: 'filled',
                size: 'xl',
                shape: 'capsule',
                className: 'max-lg:min-h-11 max-lg:min-w-11',
              })}
            >
              {s.notFoundHome}
            </Link>
          </motion.div>
        )}
      </motion.div>
    </AnimatePresence>
  );
  return empty ? (
    <section
      className="mx-auto grid w-full max-w-[1720px] justify-items-center px-4 pb-16 pt-12 md:px-6 md:pt-16"
      role="status"
    >
      {content}
    </section>
  ) : (
    <Frame fullScreen={fullScreen}>{content}</Frame>
  );
}

function StateScreen({
  icon,
  title,
  body,
  tone,
  actions,
  fullScreen,
  role,
}: {
  icon: ReactNode;
  title: string;
  body: string;
  tone: 'neutral' | 'red';
  actions: ReactNode;
  fullScreen?: boolean;
  role?: 'alert';
}) {
  return (
    <Frame fullScreen={fullScreen}>
      <div
        role={role}
        className="flex max-w-md flex-col items-center gap-3 text-center"
      >
        <span
          aria-hidden
          className={cn(
            'grid size-14 place-items-center rounded-full',
            tone === 'red'
              ? 'bg-red-tinted text-red-text'
              : 'bg-fill-tertiary text-label-secondary',
          )}
        >
          {icon}
        </span>
        <h1 className="m-0 text-title-2 text-label">{title}</h1>
        <p className="m-0 text-body text-label-secondary">{body}</p>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          {actions}
        </div>
      </div>
    </Frame>
  );
}

export function PermissionDenied({
  fullScreen = false,
  title,
  body,
  links,
}: {
  fullScreen?: boolean;
  /** Route-specific copy (P14W); defaults to the generic shell denied copy. */
  title?: string;
  body?: string;
  /** Route-specific next steps replacing the default Back / Home pair. */
  links?: readonly { href: string; label: string }[];
}) {
  const { s } = useShellCopy();
  const router = useRouter();
  return (
    <StateScreen
      fullScreen={fullScreen}
      tone="neutral"
      icon={<Lock className="size-6" />}
      title={title ?? s.deniedTitle}
      body={body ?? s.deniedBody}
      actions={
        links ? (
          links.map((link, index) => (
            <Link
              key={link.href}
              href={link.href}
              className={buttonVariants({
                variant: index === 0 ? 'filled' : 'gray',
                size: 'lg',
                className: 'max-lg:min-h-11 max-lg:min-w-11',
              })}
            >
              {link.label}
            </Link>
          ))
        ) : (
          <>
            <button
              type="button"
              onClick={() => router.back()}
              className={buttonVariants({
                variant: 'gray',
                size: 'lg',
                className: 'max-lg:min-h-11 max-lg:min-w-11',
              })}
            >
              {s.deniedBack}
            </button>
            <Link
              href="/"
              className={buttonVariants({
                variant: 'filled',
                size: 'lg',
                className: 'max-lg:min-h-11 max-lg:min-w-11',
              })}
            >
              {s.deniedHome}
            </Link>
          </>
        )
      }
    />
  );
}

export function FetchError({
  retry,
  fullScreen = false,
  title,
  body,
  retryLabel,
}: {
  retry: () => void;
  fullScreen?: boolean;
  title?: string;
  body?: string;
  retryLabel?: string;
}) {
  const { s } = useShellCopy();
  return (
    <StateScreen
      role="alert"
      fullScreen={fullScreen}
      tone="red"
      icon={<TriangleAlert className="size-6" />}
      title={title ?? s.errorTitle}
      body={body ?? s.errorBody}
      actions={
        <>
          <button
            type="button"
            onClick={retry}
            className={buttonVariants({
              variant: 'filled',
              size: 'lg',
              className: 'max-lg:min-h-11 max-lg:min-w-11',
            })}
          >
            {retryLabel ?? s.errorRetry}
          </button>
          <Link
            href="/"
            className={buttonVariants({
              variant: 'gray',
              size: 'lg',
              className: 'max-lg:min-h-11 max-lg:min-w-11',
            })}
          >
            {s.errorHome}
          </Link>
        </>
      }
    />
  );
}
