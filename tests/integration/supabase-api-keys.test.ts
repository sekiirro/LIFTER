import { describe, it } from 'vitest';

describe('local Supabase new API keys', () => {
  it('provides publishable and secret keys to the application env aliases', () => {
    const publishable = process.env.PUBLISHABLE_KEY;
    const secret = process.env.SECRET_KEY;
    if (!publishable?.startsWith('sb_publishable_'))
      throw new Error('local_publishable_key_missing_or_legacy');
    if (!secret?.startsWith('sb_secret_'))
      throw new Error('local_secret_key_missing_or_legacy');
    process.stdout.write(
      'Local key fields: PUBLISHABLE_KEY=sb_publishable_ SECRET_KEY=sb_secret_\n',
    );
  });
});
