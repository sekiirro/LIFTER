import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ar } from '../../lib/i18n/messages/ar';
import { en } from '../../lib/i18n/messages/en';
import { AuthAlertNotification } from '../../components/auth/AuthAlertNotification';
import { LabelInput } from '../../components/auth/LabelInput';
import { LoadingSubmitButton } from '../../components/auth/LoadingSubmitButton';
import { PasswordStrengthField } from '../../components/auth/PasswordStrengthField';

describe('P02 login copy (LOG-03, LOG-05)', () => {
  it('uses the approved shader copy and error message', () => {
    expect(en['auth.smokeHeadline']).toBe('Where Champions Are Built.');
    expect(en['auth.smokeSubline']).toBe(
      'A space for those who refuse to settle.',
    );
    expect(ar['auth.smokeHeadline']).toBe('هنا يُصنع الأبطال.');
    expect(ar['auth.smokeSubline']).toBe('لمن لا يرضون بأقل من الأفضل.');
    expect(en['auth.invalid_credentials']).toBe('Some information is wrong!');
    expect(ar['auth.invalid_credentials']).toBe('بعض البيانات غير صحيحة!');
  });
});

describe('P02 components', () => {
  it('alert notification is an announced alert with a named close button', () => {
    const html = renderToStaticMarkup(
      createElement(AuthAlertNotification, {
        message: en['auth.invalid_credentials'],
        closeLabel: en['auth.dismissAlert'],
        onClose: () => {},
      }),
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain('Some information is wrong!');
    expect(html).toContain('aria-label="Close notification"');
  });

  it('label input keeps its label bound to the field and exposes invalid state', () => {
    const html = renderToStaticMarkup(
      createElement(LabelInput, {
        label: 'Email',
        name: 'email',
        type: 'email',
        invalid: true,
      }),
    );
    expect(html).toMatch(/<label[^>]*for="lbi-/);
    expect(html).toContain('name="email"');
    expect(html).toContain('aria-invalid="true"');
  });

  it('submit button announces only the active label and blocks while pending', () => {
    const html = renderToStaticMarkup(
      createElement(
        LoadingSubmitButton,
        { status: 'pending', pendingLabel: 'Signing in…' } as never,
        'Sign in',
      ),
    );
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('aria-label="Signing in…"');
  });

  it('password strength reflects the shared policy (8 chars, digit, symbol)', () => {
    const html = renderToStaticMarkup(
      createElement(PasswordStrengthField, {
        messages: en,
        label: en['auth.newPassword'],
        name: 'password',
      }),
    );
    expect(html).toContain('aria-valuenow="0"');
    expect(html).toContain('At least 8 characters');
    expect(html).toContain('At least 1 symbol');
  });
});
