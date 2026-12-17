import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  admin,
  anonClient,
  checked as harnessChecked,
  createStaff,
  sql,
} from './harness';

const db = sql();
let fixture: {
  po: Awaited<ReturnType<typeof createStaff>>;
  actors: Record<
    string,
    | Awaited<ReturnType<typeof createStaff>>
    | { client: ReturnType<typeof anonClient> }
  >;
};
beforeAll(async () => {
  const po = await createStaff('platform_owner', 'po-package-description');
  const owner = await createStaff(
    'workspace_owner',
    'po-package-description-owner',
  );
  const trainer = await createStaff(
    'trainer',
    'po-package-description-trainer',
  );
  const client = await createStaff(null, 'po-package-description-client');
  fixture = {
    po,
    actors: { owner, trainer, client, anonymous: { client: anonClient() } },
  };
});
afterAll(async () => {
  await db.end();
});

describe('PO package version descriptions', () => {
  async function createSyntheticCategory() {
    const suffix = randomUUID();
    const workspace = harnessChecked(
      await admin()
        .from('workspaces')
        .insert({
          name: `Fixture package description ${suffix}`,
          slug: `pb7-${suffix}`,
          created_by: fixture.po.userId,
        })
        .select('id')
        .single(),
    ) as { id: string };
    const id = harnessChecked(
      await fixture.po.client.rpc('create_package_category', {
        workspace_id: workspace.id,
        market: 'International',
        category_type: 'Year-round',
      }),
    ) as string;
    return { id, workspace_id: workspace.id };
  }

  it('publishes bilingual plain text descriptions as immutable version terms', async () => {
    const category = await createSyntheticCategory();
    const descriptions = {
      description_ar: `وصف ${randomUUID()}`,
      description_en: `Description ${randomUUID()}`,
    };
    const args = {
      workspace_id: category.workspace_id,
      package_id: category.id,
      duration_months: null,
      duration_days: 73,
      tier_rank: 1,
      name_ar: 'test-package-ar',
      name_en: 'test-package-en',
      price_minor: '12345',
      currency: 'USD',
      commission_rate_bp: 100,
      ...descriptions,
    };
    const first = harnessChecked(
      await fixture.po.client.rpc(
        'publish_package_version_with_description',
        args,
      ),
    );
    expect(
      harnessChecked(
        await fixture.po.client.rpc(
          'publish_package_version_with_description',
          args,
        ),
      ),
    ).toBe(first);
    const second = harnessChecked(
      await fixture.po.client.rpc('publish_package_version_with_description', {
        ...args,
        description_en: `${descriptions.description_en} revised`,
      }),
    );
    expect(second).not.toBe(first);
    const versions = await db`
      select id,version,description_ar,description_en from public.package_versions
      where offer_id=(select id from public.package_offers where current_version_id=${second}) order by version
    `;
    expect(versions).toEqual([
      { id: first, version: 1, ...descriptions },
      {
        id: second,
        version: 2,
        description_ar: descriptions.description_ar,
        description_en: `${descriptions.description_en} revised`,
      },
    ]);
    expect(
      await db`select description_ar,description_en from public.package_versions_safe where id=${second}`,
    ).toEqual([
      {
        description_ar: descriptions.description_ar,
        description_en: `${descriptions.description_en} revised`,
      },
    ]);
    const [offer] =
      await db`select id from public.package_offers where current_version_id=${second}`;
    harnessChecked(
      await fixture.po.client.rpc('set_package_offer_available', {
        workspace_id: category.workspace_id,
        offer_id: offer!.id,
        available: true,
      }),
    );
    const token = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    harnessChecked(
      await fixture.po.client.rpc('issue_registration_link', {
        workspace_id: category.workspace_id,
        package_version_id: second,
        token_hash: tokenHash,
        installments: null,
      }),
    );
    const publicProjection = await anonClient().rpc(
      'registration_link_package_description',
      { token },
    );
    expect(publicProjection.error).toBeNull();
    expect(publicProjection.data).toEqual({
      status: 'ok',
      name_ar: 'test-package-ar',
      name_en: 'test-package-en',
      description_ar: descriptions.description_ar,
      description_en: `${descriptions.description_en} revised`,
    });
  });

  it('rejects markup and overlong descriptions, and denies every non-PO role', async () => {
    const category = await createSyntheticCategory();
    const base = {
      workspace_id: category.workspace_id,
      package_id: category.id,
      duration_months: null,
      duration_days: 71,
      tier_rank: 2,
      name_ar: 'test-package-ar',
      name_en: 'test-package-en',
      price_minor: '5000',
      currency: 'USD',
      commission_rate_bp: 0,
      description_ar: '',
      description_en: '',
    };
    for (const description_en of ['<script>bad</script>', 'x'.repeat(1001)]) {
      const result = await fixture.po.client.rpc(
        'publish_package_version_with_description',
        {
          ...base,
          description_en,
        },
      );
      expect(result.error?.code).toBe('22023');
    }
    for (const [name, actor] of Object.entries(fixture.actors)) {
      const result = await actor.client.rpc(
        'publish_package_version_with_description',
        base,
      );
      expect(result.error?.code, name).toBe('42501');
    }
  });

  it('keeps legacy publications description-safe and prevents in-place edits', async () => {
    const category = await createSyntheticCategory();
    const result = await fixture.po.client.rpc('publish_package_version', {
      workspace_id: category.workspace_id,
      package_id: category.id,
      duration_months: null,
      duration_days: 79,
      tier_rank: 3,
      name_ar: 'test-package-ar',
      name_en: 'test-package-en',
      price_minor: '4000',
      currency: 'USD',
      commission_rate_bp: 0,
    });
    expect(result.error).toBeNull();
    const versionId = result.data as string;
    const update = await admin()
      .from('package_versions')
      .update({ description_en: 'mutated' })
      .eq('id', versionId);
    expect(update.error).toBeTruthy();
  });
});
