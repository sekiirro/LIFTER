import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { AlertDialog } from '../../components/ui/AlertDialog';
import { CopyButton } from '../../components/ui/CopyButton';
import { InlineEdit } from '../../components/ui/InlineEdit';
import { LoadingButton } from '../../components/ui/LoadingButton';
import { AlertNotification } from '../../components/ui/AlertNotification';
import {
  AnimatedNavTabs,
  getTabArrowIndex,
} from '../../components/ui/AnimatedNavTabs';
import { DayPicker, getFrequencyKeyIndex } from '../../components/ui/DayPicker';
import { ExpiringBadge } from '../../components/ui/ExpiringBadge';
import {
  GlassDatePicker,
  getCalendarKeyDate,
} from '../../components/ui/GlassDatePicker';
import { LanguageSwitcher } from '../../components/ui/LanguageSwitcher';
import { PasswordStrengthInput } from '../../components/ui/PasswordStrengthInput';
import { PublishButton } from '../../components/ui/PublishButton';
import { ThemeSwitcher } from '../../components/ui/ThemeSwitcher';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const html = (node: React.ReactElement) => renderToStaticMarkup(node);

describe('P1 reusable primitives', () => {
  it('renders async loading, copy, and edit controls with accessible names', () => {
    expect(
      html(<LoadingButton onAction={() => undefined}>Save</LoadingButton>),
    ).toContain('Save');
    expect(html(<CopyButton value="demo" />)).toContain('Copy');
    const edit = html(
      <InlineEdit
        value="Workspace"
        label="Workspace name"
        onSave={() => undefined}
      />,
    );
    expect(edit).toContain('Workspace name');
    expect(edit).toContain('aria-readonly="true"');
  });

  it('offers only dark and light from the icon-only theme switch', () => {
    const result = html(<ThemeSwitcher value="dark" label="Theme" />);
    expect(result).toContain('aria-pressed="true"');
    expect(result).toContain('Switch to light mode');
    expect(result).not.toContain('system');
    expect(result).toContain('<button');
    expect(result).toContain('aria-label="Switch to light mode"');
  });

  it('renders an EN/AR segmented control with the existing locale mechanism', () => {
    const result = html(<LanguageSwitcher value="ar" label="Language" />);
    expect(result).toContain('aria-pressed="true"');
    expect(result.match(/>EN<|data-t="EN"/gu)).toHaveLength(1);
    expect(result.match(/>AR<|data-t="AR"/gu)).toHaveLength(1);
    expect(result).toContain('aria-label="EN AR — Language: الإنجليزية"');
  });

  it('renders the alert-notification variant across severity states', () => {
    for (const tone of ['info', 'success', 'warning', 'error'] as const) {
      expect(html(<AlertNotification tone={tone} title="Notice" />)).toContain(
        `data-tone="${tone}"`,
      );
    }
  });

  it('renders an accessible destructive alert-dialog shell', () => {
    const result = html(
      <AlertDialog
        open
        onOpenChange={vi.fn()}
        title="Remove?"
        description="Review this action."
        cancelLabel="Cancel"
        confirmLabel="Remove"
        onConfirm={vi.fn()}
      />,
    );
    expect(result).toContain('aria-describedby=');
    expect(result).toContain('Remove?');
    expect(result).toContain('Cancel');
  });

  it('exposes hold progress and a keyboard instruction on the publish button', () => {
    const result = html(<PublishButton />);
    expect(result).toContain('data-publish-state="idle"');
    expect(result).toContain('Press and hold Space');
    expect(result).toContain('aria-keyshortcuts="Space"');
  });

  it('moves tab arrows in the visual direction for LTR and RTL', () => {
    expect(getTabArrowIndex('ArrowRight', 0, 3, 'ltr')).toBe(1);
    expect(getTabArrowIndex('ArrowRight', 0, 3, 'rtl')).toBe(2);
    expect(getTabArrowIndex('Home', 2, 3, 'rtl')).toBe(0);
    expect(getTabArrowIndex('Tab', 1, 3, 'ltr')).toBeNull();
  });

  it('renders semantic tabs with one active tab and panel', () => {
    const result = html(
      <AnimatedNavTabs
        items={[
          { id: 'a', label: 'Overview' },
          { id: 'b', label: 'Activity' },
        ]}
        value="a"
        onValueChange={vi.fn()}
        dir="rtl"
      />,
    );
    expect(result).toContain('role="tablist"');
    expect(result).toContain('aria-selected="true"');
    expect(result).toContain('role="tabpanel"');
    expect(result).toContain('dir="rtl"');
  });

  it('supports expiry and an expired state with Western-digit safe output', () => {
    const now = () => 1000;
    expect(
      html(<ExpiringBadge expiresAt={10000} now={now} label="Renewal" />),
    ).toContain('data-phase="ok"');
    expect(
      html(
        <ExpiringBadge
          expiresAt={999}
          now={now}
          label="Renewal"
          expiredLabel="Expired"
        />,
      ),
    ).toContain('data-phase="expired"');
    expect(
      html(
        <ExpiringBadge expiresAt={999} now={now} label="الباقة" locale="ar" />,
      ),
    ).toContain('الباقة منتهية');
  });

  it('moves calendar days with direction-aware arrow keys and pages by month', () => {
    const date = new Date(2026, 0, 15);
    expect(getCalendarKeyDate(date, 'ArrowLeft', 'ltr')?.getDate()).toBe(14);
    expect(getCalendarKeyDate(date, 'ArrowLeft', 'rtl')?.getDate()).toBe(16);
    expect(getCalendarKeyDate(date, 'PageDown', 'ltr')?.getMonth()).toBe(1);
    expect(getCalendarKeyDate(date, 'Escape', 'ltr')).toBeNull();
  });

  it('renders the date picker with an accessible, closed calendar trigger', () => {
    const result = html(<GlassDatePicker locale="ar" label="اختار تاريخ" />);
    expect(result).toContain('aria-haspopup="dialog"');
    expect(result).toContain('aria-expanded="false"');
    expect(result).toContain('dir="rtl"');
  });

  it('moves the frequency radio selection with RTL-aware arrow keys', () => {
    expect(getFrequencyKeyIndex('ArrowRight', 0, 4, 'ltr')).toBe(1);
    expect(getFrequencyKeyIndex('ArrowRight', 0, 4, 'rtl')).toBe(3);
    expect(getFrequencyKeyIndex('End', 0, 4, 'ltr')).toBe(3);
    expect(getFrequencyKeyIndex('Enter', 1, 4, 'ltr')).toBeNull();
  });

  it('renders the frequency selector with Arabic labels and weekly state', () => {
    const result = html(
      <DayPicker locale="ar" value="weekly" selectedDays={[0, 1, 2]} />,
    );
    expect(result).toContain('التكرار');
    expect(result).toContain('أسبوعي');
    expect(result).toContain('الاثنين');
    expect(result).toContain('aria-expanded="false"');
  });

  it('associates password strength text with the masked password field', () => {
    const result = html(
      <PasswordStrengthInput label="Password" strength={3} />,
    );
    expect(result).toContain('type="password"');
    expect(result).toContain('aria-describedby=');
    expect(result).toContain('Good');
    expect(result).toContain('data-level="3"');
  });
});
