import { describe, expect, it } from 'vitest';
import {
  activeOwnerDestination,
  activeOwnerSidebarLink,
  flattenOwnerSidebarLinks,
  isOwnerSidebarGroupActive,
  ownerSidebarGroups,
} from '../../components/shell/owner-navigation';

const workspaceId = 'f8fc82f2-1d99-44a9-a4a6-a75047018adb';

describe('T-SHELL-01 owner sidebar destinations', () => {
  it('keeps only unique, canonical destinations and preserves tab/workspace queries', () => {
    const groups = ownerSidebarGroups('workspace_owner', workspaceId);
    const links = groups.flatMap((group) =>
      flattenOwnerSidebarLinks(group.links),
    );
    const hrefs = links.map((link) => link.href);

    expect(new Set(hrefs).size).toBe(hrefs.length);
    expect(hrefs).toContain(`/exercise-library?workspace=${workspaceId}`);
    expect(hrefs).toContain(
      `/exercise-library?tab=templates&workspace=${workspaceId}`,
    );
    expect(hrefs).toContain(`/food-library?workspace=${workspaceId}`);
    expect(hrefs).toContain(`/nutrition-templates?workspace=${workspaceId}`);
    expect(hrefs).not.toContain(`/settings?workspace=${workspaceId}`);
  });

  it('offers trainers no Registration Links destination (TP-PO-1)', () => {
    const links = ownerSidebarGroups('trainer', workspaceId).flatMap((group) =>
      flattenOwnerSidebarLinks(group.links),
    );
    expect(links.some((link) => link.id === 'registration-links')).toBe(false);
  });

  it.each(['workspace_owner', 'sales', 'platform_owner'] as const)(
    'shows Registration Links for the %s role because it has the capability',
    (role) => {
      const links = ownerSidebarGroups(role, workspaceId).flatMap((group) =>
        flattenOwnerSidebarLinks(group.links),
      );
      expect(links.some((link) => link.id === 'registration-links')).toBe(true);
    },
  );

  it('selects the nested exercise and food tab destinations without changing canonical paths', () => {
    const groups = ownerSidebarGroups('workspace_owner');
    const libraryGroup = groups.find((group) => group.id === 'libraries');
    expect(libraryGroup?.label).toBe('libraries');
    expect(
      libraryGroup?.links.map((link) => [
        link.id,
        link.children?.map((child) => child.id),
      ]),
    ).toEqual([
      ['exercise-group', ['exercise-library', 'workout-templates']],
      ['food-group', ['food-library', 'nutrition-templates']],
    ]);

    const links = groups.flatMap((group) =>
      flattenOwnerSidebarLinks(group.links),
    );
    const find = (id: string) => links.find((link) => link.id === id)!;

    expect(
      activeOwnerSidebarLink(
        find('workout-templates'),
        '/exercise-library',
        'templates',
      ),
    ).toBe(true);
    expect(
      activeOwnerSidebarLink(
        find('exercise-library'),
        '/exercise-library',
        'templates',
      ),
    ).toBe(false);
    expect(
      activeOwnerSidebarLink(
        find('nutrition-templates'),
        '/nutrition-templates',
        'templates',
      ),
    ).toBe(true);
    expect(
      activeOwnerSidebarLink(
        find('food-library'),
        '/food-library',
        'templates',
      ),
    ).toBe(false);
  });

  it('keeps Revenue as a parent with the existing Revenue, Payments, and Reports routes', () => {
    const business = ownerSidebarGroups('workspace_owner').find(
      (group) => group.id === 'business',
    )!;
    const revenue = business.links.find((link) => link.id === 'revenue-group');

    expect(revenue?.children?.map((link) => link.href)).toEqual([
      '/revenue',
      '/payments',
      '/reports',
    ]);
  });

  it('expands and highlights Team -> Check-ins on /workforce/check-ins', () => {
    const groups = ownerSidebarGroups('workspace_owner', workspaceId);
    const teamGroup = groups
      .find((group) => group.id === 'team')
      ?.links.find((link) => link.id === 'team-group');
    expect(teamGroup?.children).toBeDefined();
    expect(
      isOwnerSidebarGroupActive(teamGroup!.children!, '/workforce/check-ins'),
    ).toBe(true);
    const checkinsLink = teamGroup!.children!.find(
      (link) => link.id === 'check-ins',
    )!;
    expect(
      activeOwnerSidebarLink(checkinsLink, '/workforce/check-ins', null),
    ).toBe(true);
    expect(activeOwnerDestination('/workforce/check-ins')).toBe('team');
  });

  it('points WO Team -> Check-ins at /trainer-check-ins and keeps both routes active', () => {
    const groups = ownerSidebarGroups('workspace_owner', workspaceId);
    const checkinsLink = groups
      .find((group) => group.id === 'team')
      ?.links.find((link) => link.id === 'team-group')
      ?.children?.find((link) => link.id === 'check-ins');
    expect(checkinsLink).toBeDefined();
    if (!checkinsLink) return;
    expect(checkinsLink.href).toBe(
      `/trainer-check-ins?workspace=${encodeURIComponent(workspaceId)}`,
    );
    expect(
      activeOwnerSidebarLink(checkinsLink, '/trainer-check-ins', null),
    ).toBe(true);
    expect(activeOwnerDestination('/trainer-check-ins')).toBe('team');
  });
});
