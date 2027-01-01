'use client';

/** The two ways to reach a client: copy their number, or open Telegram. Nothing is dialled, sent, written down or counted (COORDINATION 15). */
import { Check, Send } from 'lucide-react';
import { Popover } from 'radix-ui';
import { useEffect, useRef, useState } from 'react';
import { telegramHref } from '../../../lib/trainer-portal/contact';
import { useShellCopy } from '../../shell/wo/hooks';
import { Tip } from './Tip';
import './clients.css';

/** A phone with the two sheets of "copy", in the weight of the icons beside it. */
const PhoneCopy = () => (
  <svg
    viewBox="0 0 24 24"
    width={18}
    height={18}
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    <path d="M11.500 15.600a1 1 0 0 0 1.200-.3l.3-.4a1.800 1.800 0 0 1 1.450-.7h2.700a1.800 1.800 0 0 1 1.800 1.800v2.700a1.800 1.800 0 0 1-1.800 1.800A15.300 15.300 0 0 1 1.850 5.200a1.800 1.800 0 0 1 1.800-1.800h2.700a1.800 1.800 0 0 1 1.800 1.800v2.700a1.800 1.800 0 0 1-.72 1.440l-.42.32a1 1 0 0 0-.26 1.240 12.600 12.600 0 0 0 4.750 4.700" />
    <rect x="15.500" y="5" width="7" height="7" rx="1.600" />
    <path d="M12.500 8V3.600A1.600 1.600 0 0 1 14.100 2h4.400" />
  </svg>
);

function CopyPhone({ name, phone }: { name: string; phone: string }) {
  const { locale } = useShellCopy(),
    ar = locale === 'ar',
    t = (en: string, arabic: string) => (ar ? arabic : en);
  const [said, setSaid] = useState<'' | 'copied' | 'refused'>(''),
    [tip, setTip] = useState(false),
    button = useRef<HTMLButtonElement>(null),
    timer = useRef<ReturnType<typeof setTimeout> | null>(null),
    here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);
  const copy = async () => {
    if (timer.current) clearTimeout(timer.current);
    let ok = false;
    try {
      await navigator.clipboard.writeText(phone);
      ok = true;
    } catch {
      /* Refused, or a browser without it: the number itself is shown instead. */
    }
    if (!here.current) return;
    setTip(false);
    setSaid(ok ? 'copied' : 'refused');
    if (ok) timer.current = setTimeout(() => setSaid(''), 1800);
  };
  const done = said === 'copied';
  return (
    <Popover.Root
      open={said === 'refused'}
      onOpenChange={(open) => !open && setSaid('')}
    >
      <Tip
        words={
          done
            ? t('Number copied', 'اتنسخ الرقم')
            : t('Copy phone number', 'نسخ رقم الموبايل')
        }
        hold={done}
        open={tip && said !== 'refused'}
        onOpen={setTip}
      >
        <Popover.Anchor asChild>
          <button
            ref={button}
            type="button"
            className="tpc-way"
            data-done={done || undefined}
            aria-label={t(
              `Copy ${name}’s phone number`,
              `نسخ رقم موبايل ${name}`,
            )}
            onClick={() => void copy()}
            /* The hand has gone on: the answer makes room for what comes next. */
            onPointerLeave={(e) => {
              if (done && e.pointerType === 'mouse') setSaid('');
            }}
          >
            <i>
              <PhoneCopy />
            </i>
            <i>
              <Check size={18} strokeWidth={2.25} aria-hidden />
            </i>
          </button>
        </Popover.Anchor>
      </Tip>
      <span role="status" className="sr-only">
        {done ? t(`${name}’s number is copied`, `اتنسخ رقم ${name}`) : ''}
      </span>
      <Popover.Portal>
        <Popover.Content
          className="tpc-number"
          dir={ar ? 'rtl' : 'ltr'}
          lang={locale}
          side="top"
          sideOffset={6}
          collisionPadding={12}
          aria-label={t(`${name}’s phone number`, `رقم موبايل ${name}`)}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            const field = (e.currentTarget as HTMLElement).querySelector(
              'input',
            );
            field?.focus();
            field?.select();
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            button.current?.focus();
          }}
        >
          <p>
            {t(
              'The browser did not allow copying. Copy it from here.',
              'المتصفح ما سمحش بالنسخ. انسخه من هنا.',
            )}
          </p>
          <input
            readOnly
            dir="ltr"
            value={phone}
            aria-label={t('Phone number', 'رقم الموبايل')}
            onFocus={(e) => e.currentTarget.select()}
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function OpenTelegram({
  name,
  href,
  handle,
}: {
  name: string;
  href: string;
  handle: string;
}) {
  const { locale } = useShellCopy(),
    t = (en: string, ar: string) => (locale === 'ar' ? ar : en),
    [tip, setTip] = useState(false);
  return (
    <Tip
      words={
        <>
          {t('Open Telegram chat', 'افتح شات تيليجرام')}{' '}
          <bdi dir="ltr">@{handle}</bdi>
        </>
      }
      open={tip}
      onOpen={setTip}
    >
      <a
        className="tpc-way"
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={t(
          `Open Telegram chat with ${name}, in a new tab`,
          `افتح شات تيليجرام مع ${name}، في صفحة جديدة`,
        )}
      >
        <Send size={18} aria-hidden />
      </a>
    </Tip>
  );
}

export function Contact({
  name,
  phone,
  telegram,
  head = false,
}: {
  name: string;
  phone: string | null | undefined;
  telegram: string | null;
  /** In the head of the client's file, where an empty place is explained. */
  head?: boolean;
}) {
  const { locale } = useShellCopy(),
    chat = telegramHref(telegram);
  if (!phone && !chat)
    return head ? (
      <p className="tpc-none">
        {locale === 'ar'
          ? 'مفيش رقم موبايل ولا تيليجرام متسجّل'
          : 'No phone or Telegram on record'}
      </p>
    ) : null;
  return (
    <span className="tpc-reach" data-head={head || undefined}>
      {phone && <CopyPhone key={phone} name={name} phone={phone} />}
      {chat && (
        <OpenTelegram
          name={name}
          href={chat}
          handle={telegram!.trim().replace(/^@/, '')}
        />
      )}
    </span>
  );
}
