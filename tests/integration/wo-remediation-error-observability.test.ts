import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  call,
  clientContext,
  registered,
  request,
  sql,
  type Context,
} from './registration-approval-operations-fixture';

const db = sql();
let context: Context;

beforeAll(async () => {
  context = await clientContext();
});
afterAll(async () => db.end());

describe('W3 error observability', () => {
  it('returns not_permitted for an unauthorized F12 operation', async () => {
    const client = await registered(context);
    const result = await call(
      context.actors.woB.client,
      'reject',
      request(context, client, 'reject'),
    );
    expect(result).toEqual({ status: 'not_permitted' });
  });

  it('returns invalid_translation when a draft is missing bilingual copy', async () => {
    const formId = randomUUID();
    const [policy] =
      await db`select version from app_private.terms_policy_versions
      where policy_kind='terms' and status='published' order by created_at desc limit 1`;
    expect(policy?.version).toBeTruthy();
    const definition = {
      title: { en: 'Intake', ar: 'استمارة' },
      sections: [{ id: 'section', title: { en: 'About', ar: '' } }],
      questions: [
        {
          id: 'q1',
          sectionId: 'section',
          type: 'shortText',
          required: true,
          label: { en: 'Name', ar: 'الاسم' },
        },
      ],
    };
    await db`insert into public.forms(id,workspace_id,name)
      values(${formId},${context.wsA.id},'W3 incomplete translation')`;
    await db`insert into public.form_versions(
      workspace_id,form_id,version_number,terms_policy_version,definition,status
    ) values(${context.wsA.id},${formId},1,${policy!.version},${db.json(definition)},'draft')`;

    const result = await context.actors.woA.client.rpc(
      'publish_workspace_form',
      {
        p_workspace_id: context.wsA.id,
        p_form_id: formId,
        p_request_id: randomUUID(),
      },
    );
    expect(result.error).toBeNull();
    expect(result.data).toEqual({ status: 'invalid_translation' });
  });
});
