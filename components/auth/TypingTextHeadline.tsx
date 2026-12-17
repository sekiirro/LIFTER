'use client';

/*
 * C17 Animate UI Typing Text, Commit B adaptation (S91-PO-9 / LOG-TT-1).
 * Upstream: components/vendor/animate-ui__typing-text/commit-a/upstream/registry/primitives/texts/typing/index.tsx
 * Preserved: character-by-character typing timer (100ms default), blinking cursor (1s linear [0,0.5,0.5,1]),
 * TypingTextContext isTyping state.
 * Permitted deltas: reserved invisible ghost line box (zero CLS), immediate complete copy under
 * prefers-reduced-motion, accessible full-text label so screen readers never stutter.
 */
import * as React from 'react';
import { motion, useReducedMotion, type HTMLMotionProps } from 'motion/react';
import {
  useIsInView,
  type UseIsInViewOptions,
} from '../vendor/animate-ui__typing-text/commit-a/upstream/registry/hooks/use-is-in-view';
import { getStrictContext } from '../vendor/animate-ui__typing-text/commit-a/upstream/registry/lib/get-strict-context';

type TypingTextContextType = {
  isTyping: boolean;
  setIsTyping: (isTyping: boolean) => void;
};

const [TypingTextProvider, useTypingText] =
  getStrictContext<TypingTextContextType>('TypingTextContext');

export type TypingTextProps = React.ComponentProps<'span'> & {
  duration?: number;
  delay?: number;
  loop?: boolean;
  holdDelay?: number;
  text: string | string[];
} & UseIsInViewOptions;

export function TypingText({
  ref,
  children,
  duration = 100,
  delay = 0,
  inView = false,
  inViewMargin = '0px',
  inViewOnce = true,
  loop = false,
  holdDelay = 1000,
  text,
  ...props
}: TypingTextProps) {
  const mounted = React.useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const reduced = useReducedMotion();
  const isReduced = mounted && reduced === true;
  const { ref: localRef, isInView } = useIsInView(
    ref as React.Ref<HTMLElement>,
    {
      inView,
      inViewOnce,
      inViewMargin,
    },
  );

  const primaryText = typeof text === 'string' ? text : (text[0] ?? '');
  const [isTyping, setIsTyping] = React.useState(false);
  const [started, setStarted] = React.useState(false);
  const [displayedText, setDisplayedText] = React.useState<string>('');

  React.useEffect(() => {
    if (isReduced || !isInView) return;
    const timeoutId = setTimeout(() => {
      setStarted(true);
    }, delay);
    return () => clearTimeout(timeoutId);
  }, [isInView, delay, isReduced]);

  React.useEffect(() => {
    if (isReduced || !started) return;

    const timeoutIds: Array<ReturnType<typeof setTimeout>> = [];
    const texts: string[] = typeof text === 'string' ? [text] : text;

    const typeText = (str: string, onComplete: () => void) => {
      setIsTyping(true);
      let currentIndex = 0;
      const type = () => {
        if (currentIndex <= str.length) {
          setDisplayedText(str.substring(0, currentIndex));
          currentIndex++;
          const id = setTimeout(type, duration);
          timeoutIds.push(id);
        } else {
          setIsTyping(false);
          onComplete();
        }
      };
      type();
    };

    const eraseText = (str: string, onComplete: () => void) => {
      setIsTyping(true);
      let currentIndex = str.length;
      const erase = () => {
        if (currentIndex >= 0) {
          setDisplayedText(str.substring(0, currentIndex));
          currentIndex--;
          const id = setTimeout(erase, duration);
          timeoutIds.push(id);
        } else {
          setIsTyping(false);
          onComplete();
        }
      };
      erase();
    };

    const animateTexts = (index: number) => {
      typeText(texts[index] ?? '', () => {
        const isLast = index === texts.length - 1;
        if (isLast && !loop) {
          return;
        }
        const id = setTimeout(() => {
          eraseText(texts[index] ?? '', () => {
            const nextIndex = isLast ? 0 : index + 1;
            animateTexts(nextIndex);
          });
        }, holdDelay);
        timeoutIds.push(id);
      });
    };

    animateTexts(0);

    return () => {
      timeoutIds.forEach(clearTimeout);
    };
  }, [text, duration, started, loop, holdDelay, isReduced]);

  const rendered = isReduced ? primaryText : displayedText;

  return (
    <TypingTextProvider value={{ isTyping, setIsTyping }}>
      <span ref={localRef} data-slot="typing-text" {...props}>
        <motion.span>{rendered}</motion.span>
        {isReduced ? null : children}
      </span>
    </TypingTextProvider>
  );
}

export type TypingTextCursorProps = Omit<HTMLMotionProps<'span'>, 'children'>;

export function TypingTextCursor({
  style,
  variants,
  ...props
}: TypingTextCursorProps) {
  const { isTyping } = useTypingText();

  return (
    <motion.span
      data-slot="typing-text-cursor"
      aria-hidden="true"
      variants={{
        blinking: {
          opacity: [0, 0, 1, 1],
          transition: {
            duration: 1,
            repeat: Infinity,
            repeatDelay: 0,
            ease: 'linear',
            times: [0, 0.5, 0.5, 1],
          },
        },
        visible: {
          opacity: 1,
        },
        ...variants,
      }}
      animate={isTyping ? 'visible' : 'blinking'}
      style={{
        display: 'inline-block',
        height: '0.88em',
        marginInlineStart: '2px',
        verticalAlign: '-0.08em',
        width: '2px',
        borderRadius: '9999px',
        backgroundColor: 'currentColor',
        ...style,
      }}
      {...props}
    />
  );
}

export function TypingTextHeadline({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  return (
    <p className={className} style={{ display: 'grid', alignItems: 'start' }}>
      <span className="sr-only">{text}</span>
      {/* Invisible ghost reserves the final wrapped line box so typing produces zero layout shift. */}
      <span
        aria-hidden="true"
        style={{
          gridArea: '1 / 1',
          visibility: 'hidden',
          pointerEvents: 'none',
        }}
      >
        {text}
      </span>
      <span aria-hidden="true" style={{ gridArea: '1 / 1' }}>
        <TypingText key={text} text={text} duration={100} loop={false}>
          <TypingTextCursor />
        </TypingText>
      </span>
    </p>
  );
}
