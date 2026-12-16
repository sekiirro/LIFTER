import { randomUUID } from 'node:crypto';
import { admin, anonClient, checked, createStaff, sql } from './harness';
import { testStaffDisplayName } from '../helpers/staff-display-name';

async function createWorkspaceOwner(label: string, workspaceCount: number) {
  const email = `f14-dashboard-${label}-${randomUUID()}@example.test`;
  const password = `F14!${randomUUID()}aA9`;
  const created = await admin().auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (created.error || !created.data.user)
    throw new Error('Dashboard owner fixture creation failed');
  const userId = created.data.user.id;
  checked(
    await admin().from('staff_profiles').insert({
      user_id: userId,
      role: 'workspace_owner',
      display_name: testStaffDisplayName(),
    }),
  );
  const workspaces = [];
  for (let index = 0; index < workspaceCount; index += 1) {
    const workspace = checked(
      await admin()
        .from('workspaces')
        .insert({
          name: `F14 ${label} ${index + 1}`,
          slug: `f14-${label}-${randomUUID()}`,
          created_by: userId,
        })
        .select('id,name')
        .single(),
    );
    workspaces.push(workspace as { id: string; name: string });
  }
  checked(
    await admin()
      .from('workspace_memberships')
      .insert(
        workspaces.map((workspace) => ({
          workspace_id: workspace.id,
          user_id: userId,
          granted_by: userId,
        })),
      ),
  );
  const client = anonClient();
  const signedIn = await client.auth.signInWithPassword({ email, password });
  if (signedIn.error || !signedIn.data.session)
    throw new Error('Dashboard owner sign-in failed');
  for (const [index, workspace] of workspaces.entries()) {
    const revision = checked(
      await client.rpc('branding_draft_save', {
        workspace_id: workspace.id,
        expected_revision: 0,
        fields: {
          name: { ar: `المسودة ${index + 1}`, en: `Draft ${index + 1}` },
          color: index === 0 ? '#2563EB' : '#FF00FF',
        },
      }),
    ) as number;
    checked(
      await client.rpc('branding_publish', {
        workspace_id: workspace.id,
        expected_revision: revision,
      }),
    );
  }
  return { email, password, session: signedIn.data.session, workspaces };
}

export async function createBrandingDashboardFixtures() {
  const editor = await createWorkspaceOwner('editor', 5);
  const staff = await createWorkspaceOwner('staff', 1);
  const platformOwner = await createStaff('platform_owner', 'f14-theme');
  const themeWorkspaceId = staff.workspaces[0]!.id;
  const themeRevision = checked(
    await platformOwner.client.rpc('po_theme_draft_save', {
      workspace_id: themeWorkspaceId,
      expected_revision: 0,
      preset_id: 'lifter',
      color: '#2563EB',
      corner_style: 'standard',
      background_tone: 'neutral',
    }),
  ) as number;
  checked(
    await platformOwner.client.rpc('po_theme_publish', {
      workspace_id: themeWorkspaceId,
      expected_revision: themeRevision,
    }),
  );
  const staffClient = anonClient();
  const installed = await staffClient.auth.setSession(staff.session);
  if (installed.error)
    throw new Error('Dashboard staff session install failed');
  const staffTheme = await staffClient.rpc('workspace_theme_current_read', {
    workspace_id: themeWorkspaceId,
  });
  if (
    staffTheme.error ||
    staffTheme.data?.published !== true ||
    staffTheme.data.color !== '#2563EB'
  )
    throw new Error('Dashboard staff theme fixture did not publish');
  return {
    editor,
    staff,
    close: async () => await sql().end(),
  };
}
