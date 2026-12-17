/** Workspace slug derived from a name until the user edits the slug by hand (create form). Unchanged rule from F3/P18. */
export function workspaceSlugFromName(name: string) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)
    .replace(/-+$/g, '');
}
