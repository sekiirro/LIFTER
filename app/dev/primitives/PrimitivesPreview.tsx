'use client';

import { useState } from 'react';
import {
  AlertDialog,
  AlertNotification,
  AnimatedNavTabs,
  DayPicker,
  ExpiringBadge,
  GlassDatePicker,
  LanguageSwitcher,
  LoadingButton,
  CopyButton,
  InlineEdit,
  EmptyState,
  PasswordStrengthInput,
  PublishButton,
  ThemeSwitcher,
} from '../../../components/ui';
import type {
  Frequency,
  NavTab,
  PasswordStrength,
} from '../../../components/ui';
import styles from './primitives-preview.module.css';

const previewNow = () => 1764800000000;
const words = {
  en: {
    title: 'P1 primitives',
    intro: 'Development preview · reusable UI components',
    preferences: 'Preferences',
    theme: 'Switch theme',
    language: 'Language',
    alerts: 'Alert notifications',
    loadingButton: 'Loading Button',
    copyButton: 'Motion Copy Button',
    inlineEdit: 'Inline Edit',
    emptyState: 'Empty State Kit details',
    copy: 'Copy',
    copied: 'Copied',
    copyUnavailable: 'Copy unavailable',
    edit: 'Edit',
    save: 'Save',
    cancelEdit: 'Cancel',
    emptyTitle: 'No items yet',
    emptyBody: 'New items will appear here when available.',
    create: 'Create item',
    info: 'A quick note',
    success: 'Changes saved',
    warning: 'Review required',
    error: 'Something needs attention',
    alertBody: 'This message is dismissible and adapts to the current theme.',
    dialog: 'Discard these changes?',
    dialogBody: 'Your unsaved edits will be lost.',
    cancel: 'Keep editing',
    confirm: 'Discard changes',
    tabs: ['Overview', 'Activity', 'Settings'],
    overview: 'Account summary',
    activity: 'Recent activity',
    settings: 'Workspace preferences',
    publish: {
      idle: 'Hold to publish',
      holding: 'Keep holding…',
      publishing: 'Publishing…',
      published: 'Published',
    },
    expiring: 'Plan renewal',
    expired: 'Expired',
    date: 'Choose a date',
    password: 'New password',
    strengths: ['Not rated', 'Weak', 'Fair', 'Good', 'Strong'] as const,
    frequency: 'Frequency',
    apply: 'Apply frequency',
    states: 'Component states',
    dialogSection: 'Alert Dialog',
    publishSection: 'Publish Button',
    tabsSection: 'Animated Navigation Tabs',
    expirySection: 'Expiring Badge',
    dateSection: 'Glass Date Picker',
    daySection: 'Day Picker',
    passwordSection: 'Password Strength Input',
  },
  ar: {
    title: 'مكوّنات الواجهة',
    intro: 'معاينة تطويرية · عناصر واجهة قابلة لإعادة الاستخدام',
    preferences: 'التفضيلات',
    theme: 'تغيير الوضع',
    language: 'اللغة',
    alerts: 'تنبيهات',
    loadingButton: 'زر التحميل',
    copyButton: 'زر النسخ المتحرك',
    inlineEdit: 'تعديل مباشر',
    emptyState: 'حالة الفراغ',
    copy: 'انسخ',
    copied: 'اتنسخ',
    copyUnavailable: 'النسخ مش متاح',
    edit: 'تعديل',
    save: 'حفظ',
    cancelEdit: 'إلغاء',
    emptyTitle: 'مفيش عناصر لسه',
    emptyBody: 'العناصر الجديدة هتظهر هنا لما تبقى متاحة.',
    create: 'إنشاء عنصر',
    info: 'معلومة سريعة',
    success: 'اتحفظت التغييرات',
    warning: 'محتاجين نراجع ده',
    error: 'فيه حاجة محتاجة انتباه',
    alertBody: 'التنبيه ده ممكن تقفله وبيتماشى مع الوضع الحالي.',
    dialog: 'نلغي التغييرات دي؟',
    dialogBody: 'التعديلات اللي متحفظتش هتضيع.',
    cancel: 'كمّل تعديل',
    confirm: 'إلغاء التغييرات',
    tabs: ['نظرة عامة', 'النشاط', 'الإعدادات'],
    overview: 'ملخص الحساب',
    activity: 'آخر النشاط',
    settings: 'تفضيلات مساحة العمل',
    publish: {
      idle: 'اضغط مطولًا للنشر',
      holding: 'كمّل ضغط…',
      publishing: 'جاري النشر…',
      published: 'اتنشر',
    },
    expiring: 'تجديد الباقة',
    expired: 'منتهية',
    date: 'اختار تاريخ',
    password: 'كلمة مرور جديدة',
    strengths: ['مش متقيّمة', 'ضعيفة', 'مقبولة', 'كويسة', 'قوية'] as const,
    frequency: 'التكرار',
    apply: 'تطبيق التكرار',
    states: 'حالات المكوّنات',
    dialogSection: 'حوار تنبيهي',
    publishSection: 'زر النشر',
    tabsSection: 'تبويبات التنقل',
    expirySection: 'شارة انتهاء الصلاحية',
    dateSection: 'منتقي التاريخ الزجاجي',
    daySection: 'منتقي الأيام',
    passwordSection: 'حقل قوة كلمة المرور',
  },
} as const;

export function PrimitivesPreview({
  theme: initialTheme,
  locale: initialLocale,
}: {
  theme: 'dark' | 'light';
  locale: 'en' | 'ar';
}) {
  const [theme, setTheme] = useState(initialTheme);
  const [strength, setStrength] = useState<PasswordStrength>(0);
  const [locale, setLocale] = useState(initialLocale);
  const [tab, setTab] = useState('overview');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [published, setPublished] = useState(0);
  const [password, setPassword] = useState('');
  const [frequency, setFrequency] = useState<Frequency>('weekly');
  const lang = words[locale];
  const tabs: NavTab[] = [
    { id: 'overview', label: lang.tabs[0], content: lang.overview },
    { id: 'activity', label: lang.tabs[1], content: lang.activity },
    { id: 'settings', label: lang.tabs[2], content: lang.settings },
  ];
  const expires = new Date(previewNow() + 2 * 86400000);
  const expired = new Date(previewNow() - 86400000);

  return (
    <main
      className={styles.page}
      lang={locale}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      data-theme={theme}
    >
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>LIFTER · DEV ONLY</p>
          <h1>{lang.title}</h1>
          <p>{lang.intro}</p>
        </div>
      </header>

      <section className={styles.section} aria-labelledby="switcher-title">
        <h2 id="switcher-title">{lang.preferences}</h2>
        <div className={styles.surface}>
          <ThemeSwitcher
            value={theme}
            locale={locale}
            label={lang.theme}
            onChange={setTheme}
          />
          <LanguageSwitcher
            value={locale}
            label={lang.language}
            onChange={setLocale}
          />
        </div>
      </section>

      <section className={styles.section} aria-label={lang.loadingButton}>
        <h2>{lang.loadingButton}</h2>
        <div className={styles.surface}>
          <LoadingButton
            onAction={() => Promise.resolve()}
            pendingLabel={locale === 'ar' ? 'جاري الحفظ…' : 'Saving…'}
            successLabel={locale === 'ar' ? 'اتحفظ' : 'Saved'}
            errorLabel={locale === 'ar' ? 'حاول تاني' : 'Try again'}
          >
            {locale === 'ar' ? 'حفظ التغييرات' : 'Save changes'}
          </LoadingButton>
        </div>
      </section>

      <section className={styles.section} aria-label={lang.copyButton}>
        <h2>{lang.copyButton}</h2>
        <div className={styles.surface}>
          <CopyButton
            value="LIFTER-DEMO-REF"
            labels={{
              copy: lang.copy,
              copied: lang.copied,
              unavailable: lang.copyUnavailable,
            }}
          />
        </div>
      </section>

      <section className={styles.section} aria-label={lang.inlineEdit}>
        <h2>{lang.inlineEdit}</h2>
        <div className={styles.surface}>
          <InlineEdit
            value={locale === 'ar' ? 'اسم مساحة العمل' : 'Workspace name'}
            onSave={() => undefined}
            label={locale === 'ar' ? 'اسم مساحة العمل' : 'Workspace name'}
            editLabel={lang.edit}
            saveLabel={lang.save}
            cancelLabel={lang.cancelEdit}
          />
        </div>
      </section>

      <section className={styles.section} aria-label={lang.emptyState}>
        <h2>{lang.emptyState}</h2>
        <div className={styles.surface}>
          <EmptyState
            title={lang.emptyTitle}
            description={lang.emptyBody}
            actionLabel={lang.create}
            onAction={() => undefined}
          />
        </div>
      </section>

      <section className={styles.section} aria-labelledby="alerts-title">
        <h2 id="alerts-title">{lang.alerts}</h2>
        <div className={styles.stack}>
          <AlertNotification
            title={lang.info}
            dismissLabel={
              locale === 'ar' ? 'اقفل التنبيه' : 'Dismiss notification'
            }
          >
            {lang.alertBody}
          </AlertNotification>
          <AlertNotification
            tone="success"
            title={lang.success}
            dismissible={false}
          />
          <AlertNotification
            tone="warning"
            title={lang.warning}
            dismissible={false}
          />
          <AlertNotification
            tone="error"
            title={lang.error}
            dismissible={false}
          />
        </div>
      </section>

      <section className={styles.section} aria-labelledby="dialog-title">
        <h2 id="dialog-title">{lang.dialogSection}</h2>
        <div className={styles.surface}>
          <button
            className={styles.demoButton}
            type="button"
            onClick={() => setDialogOpen(true)}
          >
            {lang.confirm}
          </button>
          <AlertDialog
            open={dialogOpen}
            onOpenChange={setDialogOpen}
            title={lang.dialog}
            description={lang.dialogBody}
            cancelLabel={lang.cancel}
            confirmLabel={lang.confirm}
            onConfirm={() => setDialogOpen(false)}
          />
        </div>
      </section>

      <section className={styles.section} aria-labelledby="publish-title">
        <h2 id="publish-title">{lang.publishSection}</h2>
        <div className={styles.surface}>
          <PublishButton
            onPublish={() => setPublished((value) => value + 1)}
            labels={lang.publish}
          />
          <p role="status" aria-live="polite">
            {published
              ? `${lang.publish.published}: ${published}`
              : lang.publish.idle}
          </p>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="tabs-title">
        <h2 id="tabs-title">{lang.tabsSection}</h2>
        <div className={styles.surface}>
          <AnimatedNavTabs
            items={tabs}
            value={tab}
            onValueChange={setTab}
            dir={locale === 'ar' ? 'rtl' : 'ltr'}
            label={lang.tabs[0]}
          />
        </div>
      </section>

      <section className={styles.section} aria-labelledby="expiry-title">
        <h2 id="expiry-title">{lang.expirySection}</h2>
        <div className={styles.surface}>
          <ExpiringBadge
            expiresAt={expires}
            startedAt={previewNow() - 5 * 86400000}
            now={previewNow}
            label={lang.expiring}
            locale={locale}
          />
          <ExpiringBadge
            expiresAt={expired}
            now={previewNow}
            label={lang.expiring}
            expiredLabel={lang.expired}
            locale={locale}
          />
        </div>
      </section>

      <section className={styles.section} aria-labelledby="date-title">
        <h2 id="date-title">{lang.dateSection}</h2>
        <div className={styles.surface}>
          <GlassDatePicker
            locale={locale}
            label={lang.date}
            placeholder={lang.date}
          />
        </div>
      </section>

      <section className={styles.section} aria-labelledby="day-title">
        <h2 id="day-title">{lang.daySection}</h2>
        <div className={styles.surface}>
          <DayPicker
            locale={locale}
            value={frequency}
            onChange={setFrequency}
            selectedDays={[1, 3, 5]}
            onDaysChange={() => undefined}
            labels={{ frequency: lang.frequency, save: lang.apply }}
          />
        </div>
      </section>

      <section className={styles.section} aria-labelledby="password-title">
        <h2 id="password-title">{lang.passwordSection}</h2>
        <div className={styles.surface}>
          <PasswordStrengthInput
            label={lang.password}
            strength={strength}
            strengthLabels={lang.strengths}
            value={password}
            onChange={setPassword}
          />
        </div>
        <div className={styles.strengthStates} aria-label={lang.states}>
          {lang.strengths.map((name, index) => (
            <button
              key={name}
              type="button"
              aria-pressed={strength === index}
              className={styles.localeButton}
              onClick={() => setStrength(index as PasswordStrength)}
            >
              {name}
            </button>
          ))}
        </div>
      </section>
    </main>
  );
}
