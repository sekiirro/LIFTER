import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('../../lib/i18n', () => ({
  getMessages: () => new Proxy({}, { get: (_target, key) => String(key) }),
}));

import { FormsSendingRulesUnavailable } from '../../components/forms/FormsSendingRulesUnavailable';

describe('FormsSendingRulesUnavailable', () => {
  it('renders honest unavailable state and 6 planned rule properties without inert controls', () => {
    const html = renderToStaticMarkup(
      createElement(FormsSendingRulesUnavailable, {
        locale: 'en',
        onOpenTemplates: vi.fn(),
      }),
    );
    expect(html).toContain('forms.sendingRules.title');
    expect(html).toContain('forms.sendingRules.propName');
    expect(html).toContain('forms.sendingRules.propQuestions');
    expect(html).toContain('forms.sendingRules.propTrigger');
    expect(html).toContain('forms.sendingRules.propDelay');
    expect(html).toContain('forms.sendingRules.propRecurrence');
    expect(html).toContain('forms.sendingRules.propEnabled');
    expect(html).not.toContain('<input');
    expect(html).not.toContain('<select');
  });
});
