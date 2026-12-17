'use client';

import {
  Bell,
  ChevronRight,
  Plus,
  Search,
  Settings,
  Trash2,
} from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
  Divider,
  Icon,
  ListGroup,
  ListRow,
  Menu,
  MenuContent,
  MenuItem,
  MenuTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
  SectionHeader,
  SegmentedControl,
  SheetContent,
  Skeleton,
  StatusPill,
  Surface,
  TextField,
  Toggle,
  Toolbar,
  statusTone,
  type StatusKey,
} from '../../../components/ds';
import { canonical } from '../../../lib/design/tokens';
import { useLocaleMessages } from '../../../lib/i18n/LocaleProvider';

const sysColours = Object.keys(canonical.system);
const grayNames = Object.keys(canonical.grays);
const typeKeys = Object.keys(canonical.typeScale.ios);

const copy = {
  en: {
    title: 'Foundations',
    lede: 'Apple HIG semantic tokens. One source, light and dark, English and Arabic.',
    sample: 'Client subscription expires in 3 days',
    names: 'Sara Ahmed',
    label: 'Label',
    save: 'Save changes',
    cancel: 'Cancel',
    close: 'Close',
    remove: 'Remove',
    search: 'Search clients',
    nameField: 'Full name',
    hint: 'As it appears on the invoice',
    error: 'Some information is wrong!',
    rows: ['Subscription', 'Package', 'Trainer'],
    segments: ['Day', 'Week', 'Month'],
    notify: 'Notifications',
    notifyHint: 'Renewal and follow-up alerts',
    sheetBtn: 'Sheet',
    surfaceLabel: 'Surface (genuine containment)',
    sections: {
      colour: 'Colour: light and dark side by side',
      colourNote:
        'Each system colour swatch: graphic value, tinted fill (pill background), AA text variant.',
      pairs: 'Semantic foreground / background pairs',
      type: 'Typography: English and Arabic',
      typeVariants: 'Emphasized, italic, and rounded specimens',
      scale: 'Spacing, radius, elevation, and icon scales',
      controls: 'Controls and states',
      motion: 'Motion',
      focus: 'Focus ring',
      focusNote: '2px tint ring, 2px offset on every focusable element',
    },
    modes: { light: 'Light', dark: 'Dark' },
    motion: {
      play: 'Play',
      reducedNote:
        'prefers-reduced-motion collapses every duration to 0.01ms and turns springs into opacity cross-fades.',
      unitMs: 'ms',
      unitSec: 's',
      durationsHeading: 'Durations',
      springsHeading: 'Springs',
      bounce: 'bounce',
    },
    focusControls: {
      tabToMe: 'Tab to me',
      link: 'Link',
    },
    scaleHeadings: {
      spacing: 'Spacing (4 pt grid)',
      radius: 'Radii (.continuous)',
      elevation: 'Elevation',
      icons: 'Icon sizes',
    },
    pairLabels: {
      primary: 'Primary label on background',
      secondary: 'Secondary label on secondary bg',
      onTint: 'On tint fill',
      destructive: 'On destructive fill',
    },
    typeSpecimenLabels: {
      emphasized: 'Emphasized (.t-em)',
      italic: 'Italic (SF Pro Italic)',
      roundedEn: 'SF Pro Rounded',
      roundedAr: 'SF Arabic Rounded',
    },
    status: {
      active: 'Active',
      pending: 'Pending',
      expiring: 'Expiring soon',
      expired: 'Expired',
      frozen: 'Frozen',
      awaitingActivation: 'Awaiting activation',
      packageHighest: 'Highest tier',
      packageMiddle: 'Middle tier',
      packageLowest: 'Lowest tier',
      urgencyHigh: 'High',
      urgencyMid: 'Medium',
      urgencyLow: 'Low',
    } as Record<StatusKey, string>,
  },
  ar: {
    title: 'الأساسيات',
    lede: 'عناصر التصميم من معايير Apple. مصدر واحد، فاتح وداكن، عربي وإنجليزي.',
    sample: 'اشتراك العميل هينتهي بعد 3 أيام',
    names: 'سارة أحمد',
    label: 'التسمية',
    save: 'حفظ التغييرات',
    cancel: 'إلغاء',
    close: 'إغلاق',
    remove: 'مسح',
    search: 'دوّر على عميل',
    nameField: 'الاسم بالكامل',
    hint: 'زي ما هو مكتوب في الفاتورة',
    error: 'بعض البيانات غلط',
    rows: ['الاشتراك', 'الباقة', 'المدرب'],
    segments: ['يوم', 'أسبوع', 'شهر'],
    notify: 'الإشعارات',
    notifyHint: 'تنبيهات التجديد والمتابعة',
    sheetBtn: 'لوحة جانبية',
    surfaceLabel: 'سطح احتواء فعلي',
    sections: {
      colour: 'الألوان: الفاتح والداكن جنب بعض',
      colourNote:
        'كل لون نظام فيه: القيمة الرسومية، الخلفية الملونة، ونص متباين AA.',
      pairs: 'أزواج النص والخلفية الدلالية',
      type: 'الخطوط: عربي وإنجليزي',
      typeVariants: 'عينات الخط العريض والمائل والمستدير',
      scale: 'مقاسات المسافات والزوايا والظلال والأيقونات',
      controls: 'عناصر التحكم والحالات',
      motion: 'الحركة',
      focus: 'حلقة التركيز',
      focusNote: 'حلقة تركيز 2px بمسافة 2px على كل عنصر قابل للتركيز',
    },
    modes: { light: 'فاتح', dark: 'داكن' },
    motion: {
      play: 'تشغيل',
      reducedNote:
        'تقليل الحركة بيحوّل كل المدد لـ 0.01 مللي ثانية ويحوّل النوابض لتلاشي تدريجي.',
      unitMs: 'مللي ثانية',
      unitSec: 'ث',
      durationsHeading: 'المدد الزمنية',
      springsHeading: 'الحركة النابضية',
      bounce: 'ارتداد',
    },
    focusControls: {
      tabToMe: 'انتقل بالمفتاح',
      link: 'رابط',
    },
    scaleHeadings: {
      spacing: 'المسافات (شبكة 4 نقاط)',
      radius: 'استدارة الزوايا',
      elevation: 'الظلال العائمة',
      icons: 'مقاسات الأيقونات',
    },
    pairLabels: {
      primary: 'نص أساسي على الخلفية',
      secondary: 'نص ثانوي على خلفية ثانوية',
      onTint: 'نص على اللون الرئيسي',
      destructive: 'نص على زر الحذف',
    },
    typeSpecimenLabels: {
      emphasized: 'خط عريض',
      italic: 'خط مائل (إنجليزي)',
      roundedEn: 'خط إنجليزي مستدير',
      roundedAr: 'خط عربي مستدير',
    },
    status: {
      active: 'نشط',
      pending: 'قيد المراجعة',
      expiring: 'قرب ينتهي',
      expired: 'منتهي',
      frozen: 'مجمد',
      awaitingActivation: 'في انتظار التفعيل',
      packageHighest: 'أعلى باقة',
      packageMiddle: 'باقة وسط',
      packageLowest: 'أقل باقة',
      urgencyHigh: 'عالية',
      urgencyMid: 'متوسطة',
      urgencyLow: 'منخفضة',
    } as Record<StatusKey, string>,
  },
} as const;

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4 py-8">
      <h2 id={id} className="t-title-2 t-em">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Swatch({
  name,
  varName,
  meta,
}: {
  name: string;
  varName: string;
  meta?: string;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div
        className="h-12 rounded-lg border border-separator continuous"
        style={{ background: `var(${varName})` }}
        aria-hidden="true"
      />
      <div className="min-w-0">
        <code
          dir="ltr"
          lang="en"
          className="t-caption-1 block break-words text-label"
        >
          {name}
        </code>
        {meta ? (
          <span
            dir="ltr"
            lang="en"
            className="t-caption-2 block break-words text-label-secondary"
          >
            {meta}
          </span>
        ) : null}
      </div>
    </div>
  );
}

function ColourPanel({
  mode,
  pageLocale,
}: {
  mode: 'light' | 'dark';
  pageLocale: 'en' | 'ar';
}) {
  const t = copy[pageLocale];
  return (
    <div
      data-scope-theme={mode}
      className="flex flex-col gap-5 rounded-xl bg-background p-4 text-label ring-1 ring-[var(--separator)]"
    >
      <h3 className="t-headline">{t.modes[mode]}</h3>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
        {[
          'bg',
          'bg-secondary',
          'bg-tertiary',
          'bg-grouped',
          'bg-grouped-secondary',
          'bg-grouped-tertiary',
          'label',
          'label-2',
          'label-3',
          'label-4',
          'fill',
          'fill-2',
          'fill-3',
          'fill-4',
          'separator',
          'separator-opaque',
          'overlay',
          'tint',
          'tint-fill',
          'destructive-fill',
        ].map((n) => (
          <Swatch key={n} name={n} varName={`--${n}`} />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
        {sysColours.map((k) => (
          <div key={k} className="flex min-w-0 flex-col gap-1.5">
            <div
              className="flex h-12 overflow-hidden rounded-lg continuous"
              aria-hidden="true"
            >
              <div
                className="flex-1"
                style={{ background: `var(--sys-${k})` }}
              />
              <div
                className="flex-1"
                style={{ background: `var(--tinted-${k})` }}
              />
              <div
                className="flex-1"
                style={{ background: `var(--sys-${k}-text)` }}
              />
            </div>
            <code
              dir="ltr"
              lang="en"
              className="t-caption-1 block break-words text-label"
            >
              {k}
            </code>
          </div>
        ))}
        {grayNames.map((k) => (
          <Swatch key={k} name={k} varName={`--sys-${k}`} />
        ))}
      </div>
      <div className="flex flex-col gap-2">
        <div className="t-caption-1 font-semibold text-label-secondary">
          {t.sections.pairs}
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="rounded-lg border border-separator bg-background px-3 py-2 text-footnote text-label">
            {t.pairLabels.primary}
          </div>
          <div className="rounded-lg border border-separator bg-background-secondary px-3 py-2 text-footnote text-label-secondary">
            {t.pairLabels.secondary}
          </div>
          <div className="rounded-lg bg-tint-fill px-3 py-2 text-footnote font-medium text-on-tint">
            {t.pairLabels.onTint}
          </div>
          <div className="rounded-lg bg-[var(--destructive-fill)] px-3 py-2 text-footnote font-medium text-on-color">
            {t.pairLabels.destructive}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(statusTone) as StatusKey[]).map((k) => (
          <StatusPill key={k} status={k} dot>
            {t.status[k]}
          </StatusPill>
        ))}
      </div>
    </div>
  );
}

function TypeRow({ k }: { k: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const arRef = useRef<HTMLDivElement>(null);
  const [metrics, setMetrics] = useState({ en: '\u00A0', ar: '\u00A0' });
  useEffect(() => {
    const read = (el: HTMLElement | null) => {
      if (!el) return '\u00A0';
      const c = getComputedStyle(el);
      return `${parseFloat(c.fontSize)}/${parseFloat(c.lineHeight)} ${c.fontWeight}${parseFloat(c.letterSpacing) ? ` ${+parseFloat(c.letterSpacing).toFixed(2)}` : ''}`;
    };
    const update = () =>
      setMetrics({ en: read(ref.current), ar: read(arRef.current) });
    update();
    const mq = matchMedia('(min-width: 1024px) and (pointer: fine)');
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  return (
    <div className="grid grid-cols-1 items-baseline gap-x-6 gap-y-1 border-t border-separator py-3 md:grid-cols-[10rem_1fr_1fr]">
      <div className="t-caption-1 text-label-secondary">
        <code dir="ltr" lang="en" className="block">
          {k}
        </code>
        <div
          dir="ltr"
          lang="en"
          className="t-caption-2 min-h-[var(--type-caption-2-leading)]"
        >
          EN {metrics.en}
        </div>
        <div
          dir="ltr"
          lang="en"
          className="t-caption-2 min-h-[var(--type-caption-2-leading)]"
        >
          AR {metrics.ar}
        </div>
      </div>
      <div ref={ref} lang="en" dir="ltr" className={`t-${k} min-w-0`}>
        {copy.en.sample}
      </div>
      <div ref={arRef} lang="ar" dir="rtl" className={`t-${k} min-w-0`}>
        {copy.ar.sample}
      </div>
    </div>
  );
}

function ScaleSpecimens({ pageLocale }: { pageLocale: 'en' | 'ar' }) {
  const t = copy[pageLocale];
  const spaceSteps = Object.entries(canonical.space);
  const radiusSteps = Object.entries(canonical.radius);
  const iconSizes = ['sm', 'md', 'lg', 'xl'] as const;
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <div className="flex flex-col gap-2">
        <h3 className="t-headline">{t.scaleHeadings.spacing}</h3>
        <div className="flex flex-col gap-1.5">
          {spaceSteps.map(([step, px]) => (
            <div key={step} className="flex items-center gap-3">
              <code
                dir="ltr"
                lang="en"
                className="t-caption-2 w-16 shrink-0 text-label-secondary"
              >
                {step} ({px}px)
              </code>
              <div
                className="h-3 rounded-xs bg-tint"
                style={{ width: `${Math.max(px, 2)}px` }}
                aria-hidden="true"
              />
            </div>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <h3 className="t-headline">{t.scaleHeadings.radius}</h3>
          <div className="flex flex-wrap gap-3">
            {radiusSteps.map(([name, px]) => (
              <div key={name} className="flex flex-col items-center gap-1">
                <div
                  className="size-10 border border-separator bg-grouped-secondary continuous"
                  style={{ borderRadius: `var(--radius-${name})` }}
                  aria-hidden="true"
                />
                <code
                  dir="ltr"
                  lang="en"
                  className="t-caption-2 text-label-secondary"
                >
                  {name} {px}px
                </code>
              </div>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <h3 className="t-headline">{t.scaleHeadings.elevation}</h3>
          <div className="grid grid-cols-3 gap-3">
            {(['none', 'popover', 'sheet'] as const).map((el) => (
              <div
                key={el}
                className="flex h-14 items-center justify-center rounded-xl bg-grouped-secondary px-2 continuous"
                style={{ boxShadow: `var(--shadow-${el})` }}
              >
                <code dir="ltr" lang="en" className="t-caption-2 text-label">
                  {el}
                </code>
              </div>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <h3 className="t-headline">{t.scaleHeadings.icons}</h3>
          <div className="flex flex-wrap items-end gap-4">
            {iconSizes.map((sz) => (
              <div key={sz} className="flex flex-col items-center gap-1">
                <Icon as={Bell} size={sz} className="text-label" />
                <code
                  dir="ltr"
                  lang="en"
                  className="t-caption-2 text-label-secondary"
                >
                  {sz} ({canonical.control.icon[sz]}px)
                </code>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function ControlsColumn({ lang }: { lang: 'en' | 'ar' }) {
  const t = copy[lang];
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const [seg, setSeg] = useState('Week');
  const [on, setOn] = useState(true);
  const segs = [
    { value: 'Day', label: t.segments[0] },
    { value: 'Week', label: t.segments[1] },
    { value: 'Month', label: t.segments[2] },
  ];
  const rowDetails: ReactNode[] =
    lang === 'ar'
      ? [
          'نشط',
          <span key="pkg">
            <bdi dir="ltr">Pro</bdi> 3 شهور
          </span>,
          'عمر حسن',
        ]
      : ['Active', 'Pro 3 months', 'Omar Hassan'];

  return (
    <div lang={lang} dir={dir} className="flex min-w-0 flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2">
        {(['filled', 'tinted', 'gray', 'plain'] as const).map((v) => (
          <Button key={v} variant={v}>
            {t.save}
          </Button>
        ))}
        <Button variant="filled" destructive>
          {t.remove}
        </Button>
        <Button variant="tinted" destructive>
          {t.remove}
        </Button>
        <Button variant="gray" disabled>
          {t.cancel}
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {(['sm', 'md', 'lg', 'xl'] as const).map((s) => (
          <Button key={s} size={s}>
            {s.toUpperCase()}
          </Button>
        ))}
        <Button size="md" shape="capsule">
          <Icon as={Plus} size="sm" />
          {t.save}
        </Button>
        <Button variant="gray" size="md" aria-label={t.search}>
          <Icon as={Search} />
        </Button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={t.nameField} hint={t.hint} defaultValue={t.names} />
        <TextField label={t.nameField} error={t.error} defaultValue={t.names} />
        <TextField
          label={t.nameField}
          placeholder={t.search}
          start={<Icon as={Search} className="text-label-secondary" />}
        />
        <TextField label={t.nameField} disabled defaultValue={t.names} />
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <SegmentedControl
          aria-label={t.label}
          segments={segs}
          value={seg}
          onValueChange={setSeg}
        />
        <Toggle
          label={t.notify}
          description={t.notifyHint}
          checked={on}
          onCheckedChange={setOn}
          className="min-w-64"
        />
      </div>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(statusTone) as StatusKey[]).map((k) => (
          <StatusPill key={k} status={k}>
            {t.status[k]}
          </StatusPill>
        ))}
      </div>
      <ListGroup header={t.label}>
        {t.rows.map((row, i) => (
          <ListRow
            key={row}
            title={row}
            end={
              <span className="t-body text-label-secondary">
                {rowDetails[i]}
              </span>
            }
          />
        ))}
        <ListRow
          as="button"
          title={t.notify}
          detail={t.notifyHint}
          end={
            <Icon
              as={ChevronRight}
              className="text-label-tertiary"
              data-icon-mirror=""
            />
          }
        />
      </ListGroup>
      <Toolbar
        aria-label={t.label}
        start={
          <Button variant="plain" size="sm">
            {t.cancel}
          </Button>
        }
        title={t.title}
        end={<Button size="sm">{t.save}</Button>}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="gray">
              <Icon as={Bell} />
              {t.notify}
            </Button>
          </PopoverTrigger>
          <PopoverContent aria-label={t.notify} dir={dir}>
            <p className="t-subheadline px-2 py-1.5">{t.notifyHint}</p>
          </PopoverContent>
        </Popover>
        <Menu dir={dir}>
          <MenuTrigger asChild>
            <Button variant="gray">
              <Icon as={Settings} />
              {t.label}
            </Button>
          </MenuTrigger>
          <MenuContent>
            {t.rows.map((r) => (
              <MenuItem key={r}>{r}</MenuItem>
            ))}
            <MenuItem destructive>
              <Icon as={Trash2} />
              {t.remove}
            </MenuItem>
          </MenuContent>
        </Menu>
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="tinted">{t.remove}…</Button>
          </DialogTrigger>
          <DialogContent dir={dir}>
            <DialogTitle className="t-headline">{t.remove}</DialogTitle>
            <DialogDescription className="t-subheadline mt-1 text-label-secondary">
              {t.sample}
            </DialogDescription>
            <div className="mt-5 flex justify-end gap-2">
              <DialogClose asChild>
                <Button variant="gray">{t.cancel}</Button>
              </DialogClose>
              <DialogClose asChild>
                <Button destructive>{t.remove}</Button>
              </DialogClose>
            </div>
          </DialogContent>
        </Dialog>
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="gray">{t.sheetBtn}</Button>
          </DialogTrigger>
          <SheetContent dir={dir} closeLabel={t.close}>
            <DialogTitle className="t-headline">{t.title}</DialogTitle>
            <DialogDescription className="t-subheadline mt-1 text-label-secondary">
              {t.lede}
            </DialogDescription>
          </SheetContent>
        </Dialog>
      </div>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-4 w-1/2" />
        <Surface className="p-4">
          <span className="t-subheadline">{t.surfaceLabel}</span>
        </Surface>
        <Divider />
      </div>
    </div>
  );
}

function MotionSamples({ pageLocale }: { pageLocale: 'en' | 'ar' }) {
  const [go, setGo] = useState(false);
  const reduced = useReducedMotion();
  const t = copy[pageLocale];
  const durations = canonical.motion.duration;
  const springs = canonical.motion.spring;
  const isRtl = pageLocale === 'ar';

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="gray" size="sm" onClick={() => setGo((v) => !v)}>
          {t.motion.play}
        </Button>
        <span className="t-footnote text-label-secondary">
          {t.motion.reducedNote}
        </span>
      </div>
      <div className="flex flex-col gap-2.5">
        <h3 className="t-subheadline font-semibold text-label-secondary">
          {t.motion.durationsHeading}
        </h3>
        {Object.entries(durations).map(([name, ms]) => (
          <div key={name} className="flex items-center gap-3">
            <span className="t-caption-1 w-32 shrink-0 text-label-secondary">
              <code dir="ltr" lang="en">
                {name}
              </code>{' '}
              {ms} {t.motion.unitMs}
            </span>
            <div
              className="relative h-5 min-w-0 flex-1 overflow-hidden rounded-full bg-fill-quaternary"
              style={{ containerType: 'inline-size' }}
            >
              <div
                className="absolute inset-y-0.5 start-0.5 size-4 rounded-full bg-tint"
                style={{
                  transform: go
                    ? 'translateX(calc((100cqi - 1.25rem) * var(--seg-dir, 1)))'
                    : 'translateX(0)',
                  transition: `transform var(--duration-${name}) var(--ease-out)`,
                }}
              />
            </div>
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-2.5">
        <h3 className="t-subheadline font-semibold text-label-secondary">
          {t.motion.springsHeading}
        </h3>
        {Object.entries(springs).map(([name, s]) => (
          <div key={name} className="flex items-center gap-3">
            <span className="t-caption-1 w-32 shrink-0 text-label-secondary">
              <code dir="ltr" lang="en">
                spring.{name}
              </code>{' '}
              ({s.duration}
              {t.motion.unitSec}, {t.motion.bounce} {s.bounce})
            </span>
            <div
              className="relative h-5 min-w-0 flex-1 overflow-hidden rounded-full bg-fill-quaternary"
              style={{ containerType: 'inline-size' }}
            >
              <motion.div
                className="absolute inset-y-0.5 start-0.5 size-4 rounded-full bg-[var(--sys-purple)]"
                animate={
                  reduced
                    ? { opacity: go ? 0.4 : 1, x: 0 }
                    : {
                        x: go
                          ? isRtl
                            ? 'calc(-100cqi + 1.25rem)'
                            : 'calc(100cqi - 1.25rem)'
                          : 0,
                        opacity: 1,
                      }
                }
                transition={
                  reduced
                    ? { duration: 0.00001 }
                    : {
                        type: 'spring',
                        duration: s.duration,
                        bounce: s.bounce,
                      }
                }
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Foundations() {
  const { locale } = useLocaleMessages();
  const pageLocale: 'en' | 'ar' = locale === 'ar' ? 'ar' : 'en';
  const t = copy[pageLocale];

  return (
    <main className="mx-auto w-full max-w-[var(--content-width)] px-[var(--margin-page)] pb-24 pt-8">
      <h1 className="t-large-title t-em">{t.title}</h1>
      <p className="t-body mt-1 text-label-secondary">{t.lede}</p>

      <Section id="colour" title={t.sections.colour}>
        <div className="grid gap-4 lg:grid-cols-2">
          <ColourPanel mode="light" pageLocale={pageLocale} />
          <ColourPanel mode="dark" pageLocale={pageLocale} />
        </div>
        <p className="t-footnote text-label-secondary">
          {t.sections.colourNote}
        </p>
      </Section>

      <Section id="type" title={t.sections.type}>
        <div>
          {typeKeys.map((k) => (
            <TypeRow key={k} k={k} />
          ))}
        </div>
        <div className="mt-4 flex flex-col gap-3 border-t border-separator pt-4">
          <h3 className="t-headline">{t.sections.typeVariants}</h3>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-xl bg-grouped-secondary p-4">
              <div className="t-caption-1 text-label-secondary">
                {t.typeSpecimenLabels.emphasized}
              </div>
              <div className="t-title-3 t-em mt-1">{t.sample}</div>
            </div>
            <div
              lang="en"
              dir="ltr"
              className="rounded-xl bg-grouped-secondary p-4"
            >
              <div className="t-caption-1 text-label-secondary">
                {t.typeSpecimenLabels.italic}
              </div>
              <div className="t-title-3 mt-1 italic">{copy.en.sample}</div>
            </div>
            <div
              lang="en"
              dir="ltr"
              className="rounded-xl bg-grouped-secondary p-4"
            >
              <div className="t-caption-1 text-label-secondary">
                {t.typeSpecimenLabels.roundedEn}
              </div>
              <div
                className="t-title-3 mt-1"
                style={{ fontFamily: 'var(--font-rounded)' }}
              >
                {copy.en.sample}
              </div>
            </div>
            <div
              lang="ar"
              dir="rtl"
              className="rounded-xl bg-grouped-secondary p-4"
            >
              <div className="t-caption-1 text-label-secondary">
                {t.typeSpecimenLabels.roundedAr}
              </div>
              <div
                className="t-title-3 mt-1"
                style={{ fontFamily: 'var(--font-arabic-rounded)' }}
              >
                {copy.ar.sample}
              </div>
            </div>
          </div>
        </div>
      </Section>

      <Section id="scales" title={t.sections.scale}>
        <ScaleSpecimens pageLocale={pageLocale} />
      </Section>

      <Section id="controls" title={t.sections.controls}>
        <div className="grid gap-10 lg:grid-cols-2">
          <ControlsColumn lang="en" />
          <ControlsColumn lang="ar" />
        </div>
      </Section>

      <Section id="motion" title={t.sections.motion}>
        <MotionSamples pageLocale={pageLocale} />
      </Section>

      <Section id="focus" title={t.sections.focus}>
        <div className="flex flex-wrap gap-3">
          <Button>{t.focusControls.tabToMe}</Button>
          <Button variant="gray">{t.focusControls.tabToMe}</Button>
          <a href="#focus" className="t-body text-[var(--tint-text)]">
            {t.focusControls.link}
          </a>
        </div>
        <SectionHeader title={t.sections.focusNote} />
      </Section>
    </main>
  );
}
