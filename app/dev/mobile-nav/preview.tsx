'use client';

import { useEffect, useState } from 'react';
import {
  BookOpen,
  ChartNoAxesColumn,
  ClipboardList,
  Dumbbell,
  Ellipsis,
  House,
  Package,
  Settings,
  Trophy,
  Users,
  UsersRound,
  Zap,
} from 'lucide-react';
import {
  LiquidNavbar,
  NimbusIcons,
  type LiquidNavItem,
} from '../../../components/shell/LiquidGlassNavbar';
import OriginalLiquidNavbar, {
  NimbusIcons as OriginalNimbusIcons,
} from './OriginalLiquidNavbar';
import { getMessages } from '../../../lib/i18n';
import type { Locale } from '../../../lib/design/preferences';
import styles from './preview.module.css';

const keys = [
  'home',
  'priority',
  'clients',
  'forms',
  'exercise',
  'food',
  'packages',
  'revenue',
  'team',
  'leaderboard',
  'settings',
] as const;
const icons = [
  House,
  Zap,
  Users,
  ClipboardList,
  Dumbbell,
  BookOpen,
  Package,
  ChartNoAxesColumn,
  UsersRound,
  Trophy,
  Settings,
] as const;
const fx = [
  'glow',
  'drop',
  'pop',
  'wave',
  'spin',
  'pop',
  'pop',
  'wave',
  'pop',
  'pop',
  'pop',
] as const;

export function MobileNavPreview() {
  const [locale, setLocale] = useState<Locale>('en');
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [reference, setReference] = useState(false);
  const [active, setActive] = useState(0);
  const messages = getMessages(locale);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
  }, [locale, theme]);

  const items: LiquidNavItem[] = keys.map((key, index) => {
    const Icon = icons[index]!;
    return {
      label: messages[`wo.${key}` as keyof typeof messages] ?? key,
      href: `#${key}`,
      icon: key === 'home' ? NimbusIcons.home : <Icon size={18} aria-hidden />,
      fx: fx[index],
    };
  });
  const mobile = items.filter(
    (_, index) => index === 0 || index === 1 || index === 2 || index === 7,
  );
  mobile.push({
    label: messages['wo.more'],
    icon: <Ellipsis size={20} aria-hidden />,
    expanded: false,
  });

  const originalItems = [
    { label: 'Home', icon: OriginalNimbusIcons.home, fx: 'glow' as const },
    { label: 'Explore', icon: OriginalNimbusIcons.globe, fx: 'spin' as const },
    { label: 'Flights', icon: OriginalNimbusIcons.plane, fx: 'plane' as const },
    { label: 'Weather', icon: OriginalNimbusIcons.drop, fx: 'drop' as const },
    { label: 'Profile', icon: OriginalNimbusIcons.user, fx: 'wave' as const },
  ];

  return (
    <main
      className={styles.preview}
      lang={locale}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
    >
      <div className={styles.controls} aria-label="Preview settings">
        <button
          type="button"
          onClick={() => setLocale(locale === 'en' ? 'ar' : 'en')}
        >
          {locale.toUpperCase()}
        </button>
        <button
          type="button"
          onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
        >
          {theme}
        </button>
        <button
          type="button"
          aria-pressed={!reference}
          onClick={() => setReference(false)}
        >
          LIFTER
        </button>
        <button
          type="button"
          aria-pressed={reference}
          onClick={() => setReference(true)}
        >
          21st
        </button>
      </div>
      <div className={styles.content}>
        <span className={styles.eyebrow}>LIFTER</span>
        <h1>{messages['wo.home']}</h1>
        <p>{messages['wo.navigation']}</p>
      </div>
      <section className={styles.comparison} aria-label="Navbar preview">
        <div className={styles.sample}>
          <span>{reference ? '21st.dev · original' : 'LIFTER · adapted'}</span>
          {reference ? (
            <OriginalLiquidNavbar
              tone={theme}
              defaultActive={0}
              sound={false}
              items={originalItems}
            />
          ) : (
            <LiquidNavbar
              className={styles.navbar}
              label={messages['wo.navigation']}
              tone={theme}
              active={active}
              onChange={setActive}
              items={mobile}
            />
          )}
        </div>
      </section>
    </main>
  );
}
