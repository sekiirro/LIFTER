/** The address of the nutrition templates. */

export function templatesHref(
  workspaceId?: string | null,
  template?: string | null,
) {
  const params = new URLSearchParams();
  if (workspaceId) params.set('workspace', workspaceId);
  if (template) params.set('template', template);
  return '/nutrition-templates' + (params.size ? '?' + params : '');
}
