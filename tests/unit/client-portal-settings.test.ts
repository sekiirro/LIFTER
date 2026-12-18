import { describe, expect, it } from 'vitest';
import { getMessages } from '../../lib/i18n';
import { settingsStrings } from '../../lib/client-portal/settings';

describe('settingsStrings', () => {
  it('keeps the approved F24 copy for the e2e-pinned settings contract', () => {
    for (const locale of ['en', 'ar'] as const) {
      const m = getMessages(locale);
      const s = settingsStrings(locale, m);
      expect(s.title).toBe(m['accountSettings.title']);
      expect(s.username.label).toBe(m['clientSignup.username']);
      expect(s.mayAppear).toBe(m['leaderboard.optOut.mayAppear']);
      expect(s.mayAppearBody).toBe(m['leaderboard.optOut.mayAppearBody']);
      expect(s.turnOff).toBe(m['leaderboard.optOut.turnOffParticipation']);
      expect(s.optOutSuccess).toBe(m['leaderboard.optOut.success']);
      expect(s.optedOut).toBe(m['leaderboard.optedOut']);
      expect(
        Object.values(s).every(
          (v) =>
            typeof v === 'object' || (typeof v === 'string' && v.length > 0),
        ),
      ).toBe(true);
    }
  });
});
