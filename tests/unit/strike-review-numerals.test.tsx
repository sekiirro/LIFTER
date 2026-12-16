import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { StrikeReviewView } from '../../components/workforce/StrikeReviewView';
import { getMessages } from '../../lib/i18n';
import type { StrikeTrainerSummary } from '../../lib/workforce/strikes';
import { ToastProvider } from '../../components/ui/Toast';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

const localizedTrainers: StrikeTrainerSummary[] = [
  {
    userId: 'c7be199a-6a9f-4a89-8d46-4c01f90dc002',
    displayName: 'Coach Tariq',
    count: 7,
    reviewThreshold: 3,
    strikes: [
      {
        strikeId: 'strike-2',
        breachAt: '2026-11-27T10:00:00.000Z',
        trainerUserId: 'c7be199a-6a9f-4a89-8d46-4c01f90dc002',
        voided: false,
        eligibleTrainers: [],
        corrections: [],
      },
    ],
  },
];

function renderLocalized(locale: 'en' | 'ar') {
  const messages = getMessages(locale);
  return renderToStaticMarkup(
    createElement(
      ToastProvider as unknown as (props: {
        dismissLabel: string;
        children?: ReactElement;
      }) => ReactElement,
      { dismissLabel: messages['toast.dismiss'] },
      createElement(StrikeReviewView, {
        locale,
        messages,
        workspaceId: 'workspace-1',
        trainers: localizedTrainers,
        status: 'ok',
        onCorrect: vi.fn(),
      }),
    ),
  );
}

describe('strike review numeral localization', () => {
  it('renders Arabic-locale digits for count and threshold in AR', () => {
    const html = renderLocalized('ar');
    expect(html).toContain('Coach Tariq');
    expect(html).not.toContain('c7be199a-6a9f-4a89-8d46-4c01f90dc002');
    const formattedCount = new Intl.NumberFormat('ar-u-nu-latn').format(7);
    const formattedThreshold = new Intl.NumberFormat('ar-u-nu-latn').format(3);
    expect(html).toContain(`<bdi dir="ltr">${formattedCount}</bdi>`);
    expect(html).toContain(formattedThreshold);
  });

  it('leaves EN digits unchanged', () => {
    const html = renderLocalized('en');
    expect(html).toContain('<bdi dir="ltr">7</bdi>');
  });
});
